import { chromium } from 'playwright'

const SITE = 'https://ranadheerare.github.io/shop.in/'
const ORIGIN = 'https://ranadheerare.github.io'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })

const events = []
page.on('console', (message) => events.push(`console.${message.type()}: ${message.text()}`))
page.on('pageerror', (error) => events.push(`pageerror: ${error.message}`))
page.on('requestfailed', (request) =>
  events.push(`requestfailed: ${request.url()} → ${request.failure()?.errorText}`),
)

async function probe(label, url, screenshot) {
  console.log(`\n=== ${label} ===`)
  const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 })
  console.log('status:', response?.status())
  await page.waitForTimeout(3500)
  console.log('title:', await page.title())
  const rootLength = await page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? -1)
  console.log('root innerHTML length:', rootLength)
  console.log('body text:', (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 300))
  await page.screenshot({ path: screenshot })
}

await probe('home', SITE, 'home.png')

// Real browser → Supabase checks (CORS applies here).
const api = await page.evaluate(async () => {
  const html = await (await fetch('/shop.in/')).text()
  const assetPath = html.match(/\/shop\.in\/assets\/[^"]+\.js/)?.[0]
  if (!assetPath) return { error: 'no asset in html' }
  const js = await (await fetch(assetPath)).text()
  const key = js.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)?.[0]
  const url = js.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0]
  if (!key || !url) return { error: 'config not found in bundle' }

  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const call = async (path, init = {}) => {
    try {
      const response = await fetch(`${url}${path}`, { headers, ...init })
      return { status: response.status, body: (await response.text()).slice(0, 160) }
    } catch (error) {
      return { networkError: String(error) }
    }
  }

  return {
    url,
    shops: await call('/rest/v1/shops?select=name,slug'),
    orders: await call('/rest/v1/orders?select=id'),
    rpc: await call('/rest/v1/rpc/create_order', {
      method: 'POST',
      body: JSON.stringify({
        p_shop_slug: 'no-such-shop',
        p_customer_name: 'Probe',
        p_customer_phone: '9000000000',
        p_fulfillment: 'pickup',
        p_address: null,
        p_note: null,
        p_items: [{ item_id: '00000000-0000-4000-8000-000000000000', quantity: 1 }],
      }),
    }),
    login: await call('/functions/v1/owner-login', {
      method: 'POST',
      body: JSON.stringify({ username: 'no-such-user', pin: '123456' }),
    }),
    adminFn: await call('/functions/v1/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'list_shops' }),
    }),
  }
})

// Raw gateway checks from Node (no browser CORS enforcement).
{
  const html = await (await fetch(SITE)).text()
  const assetPath = html.match(/\/shop\.in\/assets\/[^"]+\.js/)?.[0]
  const js = await (await fetch(new URL(assetPath, SITE))).text()
  const key = js.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)?.[0]
  const url = js.match(/https:\/\/[a-z0-9]+\.supabase\.co/)?.[0]
  const show = (label, response, body) => {
    const headers = Object.fromEntries([...response.headers].filter(([k]) => k.startsWith('access-control') || k === 'www-authenticate' || k === 'content-type'))
    console.log(label, response.status, JSON.stringify(headers), (body || '').slice(0, 220))
  }

  console.log('\n=== gateway (node) ===')
  const plain = await fetch(`${url}/functions/v1/owner-login`, { method: 'OPTIONS' })
  show('OPTIONS no-headers:', plain, await plain.text())

  const preflight = await fetch(`${url}/functions/v1/owner-login`, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,apikey,authorization',
    },
  })
  show('OPTIONS preflight:', preflight, await preflight.text())

  const post = await fetch(`${url}/functions/v1/owner-login`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ username: 'no-such-user', pin: '123456' }),
  })
  show('POST apikey+auth:', post, await post.text())

  const postNoAuth = await fetch(`${url}/functions/v1/owner-login`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ username: 'no-such-user', pin: '123456' }),
  })
  show('POST apikey only:', postNoAuth, await postNoAuth.text())
}

console.log('\n=== browser → supabase ===')
console.log(JSON.stringify(api, null, 2))

await probe('admin', `${SITE}#/admin`, 'admin.png')

console.log('\n=== events ===')
console.log(events.length ? events.join('\n') : '(none)')

await browser.close()
