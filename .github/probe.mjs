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

console.log('\n=== authenticated flows ===')
if (process.env.TEST_EMAIL && process.env.TEST_PASSWORD) {
  const auth = await fetch(`${SITE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email: process.env.TEST_EMAIL, password: process.env.TEST_PASSWORD }),
  })
  const session = await auth.json()
  console.log('admin password login:', auth.status, session.access_token ? 'session ok' : JSON.stringify(session).slice(0, 200))

  if (session.access_token) {
    const callAdmin = async (payload) => {
      const response = await fetch(`${SITE_URL}/functions/v1/admin`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify(payload),
      })
      return { status: response.status, body: await response.text() }
    }

    const listed = await callAdmin({ action: 'list_shops' })
    console.log('list_shops:', listed.status, listed.body.slice(0, 180))

    const username = `probe${Date.now().toString().slice(-7)}`
    const invite = await callAdmin({
      action: 'invite_shop',
      shop_name: 'Probe Tiffin',
      username,
      pin: '482913',
      whatsapp_number: '+919000000099',
      address: 'Probe street',
    })
    console.log('invite_shop:', invite.status, invite.body.slice(0, 200))
    const shopId = JSON.parse(invite.body)?.shop?.id
    const shopSlug = JSON.parse(invite.body)?.shop?.slug

    const login = await fetch(`${SITE_URL}/functions/v1/owner-login`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username, pin: '482913' }),
    })
    const loginBody = await login.json()
    console.log('owner login with issued PIN:', login.status, loginBody.access_token ? 'session ok' : JSON.stringify(loginBody).slice(0, 200))

    const wrongPin = await fetch(`${SITE_URL}/functions/v1/owner-login`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ username, pin: '000000' }),
    })
    console.log('owner login wrong PIN:', wrongPin.status, (await wrongPin.text()).slice(0, 120))

    if (loginBody.access_token) {
      const addItem = await fetch(`${SITE_URL}/rest/v1/shop_items`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${loginBody.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify([{ shop_id: shopId, name: 'Probe Dosa', emoji: '🥞', price: 55, category: 'Breakfast' }]),
      })
      const items = await addItem.json()
      console.log('owner adds item:', addItem.status, JSON.stringify(items).slice(0, 140))

      const order = await fetch(`${SITE_URL}/rest/v1/rpc/create_order`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({
          p_shop_slug: shopSlug,
          p_customer_name: 'Probe Customer',
          p_customer_phone: '9111111111',
          p_fulfillment: 'pickup',
          p_address: null,
          p_note: null,
          p_items: [{ item_id: items?.[0]?.id, quantity: 2, price: 1 }],
        }),
      })
      console.log('customer order (forged price):', order.status, (await order.text()).slice(0, 260))

      const ownerOrders = await fetch(`${SITE_URL}/rest/v1/orders?select=order_number,total,status`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${loginBody.access_token}` },
      })
      console.log('owner sees orders:', ownerOrders.status, (await ownerOrders.text()).slice(0, 160))

      const changePin = await fetch(`${SITE_URL}/functions/v1/owner-change-pin`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${loginBody.access_token}`, 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ current_pin: '482913', new_pin: '117755' }),
      })
      console.log('owner changes PIN:', changePin.status, (await changePin.text()).slice(0, 120))

      const oldPin = await fetch(`${SITE_URL}/functions/v1/owner-login`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username, pin: '482913' }),
      })
      console.log('login with OLD pin after change:', oldPin.status, (await oldPin.text()).slice(0, 120))

      const newPin = await fetch(`${SITE_URL}/functions/v1/owner-login`, {
        method: 'POST',
        headers: { apikey: anonKey, 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({ username, pin: '117755' }),
      })
      const newPinBody = await newPin.json()
      console.log('login with NEW pin:', newPin.status, newPinBody.access_token ? 'session ok' : JSON.stringify(newPinBody).slice(0, 120))

      if (shopId) console.log('suspend:', JSON.stringify(await callAdmin({ action: 'update_shop', shop_id: shopId, suspended: true })))
    }
    console.log('PROBE_SHOP_ID:' + (shopId || 'none'))
  }
} else {
  console.log('(no credentials provided, skipped)')
}

console.log('\n=== events ===')
console.log(events.length ? events.join('\n') : '(none)')

await browser.close()
