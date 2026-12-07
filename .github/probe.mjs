import { chromium } from 'playwright'

const SITE = 'https://ranadheerare.github.io/shop.in/'
const ORIGIN = 'https://ranadheerare.github.io'
const SITE_URL = 'https://mdcvdtusvczycyyqpmyp.supabase.co'

const bundleHtml = await (await fetch(SITE)).text()
const assetPath = bundleHtml.match(/\/shop\.in\/assets\/[^"]+\.js/)?.[0]
const bundle = await (await fetch(new URL(assetPath, SITE))).text()
const anonKey = bundle.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)?.[0]

const show = async (label, response) => {
  const cors = response.headers.get('access-control-allow-origin')
  const body = (await response.text()).replace(/\s+/g, ' ').slice(0, 160)
  console.log(`${label}: ${response.status} | CORS ${cors ?? '(none)'} | ${body}`)
}

console.log('=== gateway (node) ===')
await show(
  'owner-login preflight',
  await fetch(`${SITE_URL}/functions/v1/owner-login`, {
    method: 'OPTIONS',
    headers: {
      Origin: ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,apikey,authorization',
    },
  }),
)
await show(
  'owner-login wrong user',
  await fetch(`${SITE_URL}/functions/v1/owner-login`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ username: 'no-such-user', pin: '123456' }),
  }),
)
await show(
  'owner-login bad pin format',
  await fetch(`${SITE_URL}/functions/v1/owner-login`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ username: 'someone', pin: '12' }),
  }),
)
await show(
  'admin as anon',
  await fetch(`${SITE_URL}/functions/v1/admin`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, 'Content-Type': 'application/json', Origin: ORIGIN },
    body: JSON.stringify({ action: 'list_shops' }),
  }),
)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
const events = []
page.on('console', (message) => events.push(`console.${message.type()}: ${message.text()}`))
page.on('pageerror', (error) => events.push(`pageerror: ${error.message}`))
page.on('requestfailed', (request) =>
  events.push(`requestfailed: ${request.url()} → ${request.failure()?.errorText}`),
)

console.log('\n=== pages ===')
for (const [label, hash, file] of [
  ['home', '', 'home.png'],
  ['admin', '#/admin', 'admin.png'],
  ['closed shop', '#/shop/nonexistent-shop', 'shop-404.png'],
]) {
  await page.goto(SITE + hash, { waitUntil: 'load', timeout: 45000 })
  await page.waitForTimeout(3000)
  const root = await page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? -1)
  const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 160)
  console.log(`${label}: root ${root} | ${text}`)
  await page.screenshot({ path: file })
}

console.log('\n=== browser → supabase (real CORS) ===')
const api = await page.evaluate(async ({ url, key }) => {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const call = async (path, body) => {
    try {
      const response = await fetch(url + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers })
      return { status: response.status, body: (await response.text()).slice(0, 120) }
    } catch (error) {
      return { networkError: String(error) }
    }
  }
  return {
    shops: await call('/rest/v1/shops?select=name,slug'),
    orders: await call('/rest/v1/orders?select=id'),
    ownerLogin: await call('/functions/v1/owner-login', { username: 'no-such-user', pin: '123456' }),
    adminFn: await call('/functions/v1/admin', { action: 'list_shops' }),
  }
}, { url: SITE_URL, key: anonKey })
console.log(JSON.stringify(api, null, 2))

console.log('\n=== events ===')
console.log(events.length ? events.join('\n') : '(none)')

await browser.close()
