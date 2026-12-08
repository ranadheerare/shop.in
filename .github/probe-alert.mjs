// Temporary probe: proves the live build alerts the owner to a new order.
import { chromium } from 'playwright'
import { createHmac } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'

const SITE = 'https://ranadheerare.github.io/shop.in'
const SB = 'https://mdcvdtusvczycyyqpmyp.supabase.co'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1kY3ZkdHVzdmN6eWN5eXFwbXlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2MzAyNjgsImV4cCI6MjExMjIwNjI2OH0.fp8Uk367gOSbNp0XXA1zIriP_mcFOt4oSjeidVzbucg'
const SLUG = 'sri-laxmi-narasimha-market-5rqt'

mkdirSync('.probe', { recursive: true })

const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
  writeFileSync('.probe/alert.log', lines.join('\n') + '\n')
}
const headers = { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }

// --- diagnostics: what exactly does login answer? ---
const permanentId = '5b0d3f61-2c8a-4f19-9a44-8f0e6b1d7c23'
const secret = '8f3c1d9a4b7e2f6c5a1d8e9b3c7f2a4d6e8b1c3f5a7d9e2b4c6f8a1d3e5b7c9f'
const derived = createHmac('sha256', secret).update(`${permanentId}:482913`).digest('hex')

const fnRes = await fetch(`${SB}/functions/v1/owner-login`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ username: 'srilaxmi', pin: '482913' }),
})
say(`owner-login: ${fnRes.status} ${(await fnRes.text()).slice(0, 300)}`)

const tokenRes = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ email: 'srilaxmi@owners.shopin.app', password: derived }),
})
say(`gotrue token: ${tokenRes.status} ${(await tokenRes.text()).slice(0, 300)}`)

let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage()
  page.on('console', (message) => {
    if (message.type() === 'error') say(`[browser error] ${message.text()}`)
  })

  // 1. owner signs in
  await page.goto(`${SITE}/#/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('input[placeholder="e.g. ramesh-store"]', 'srilaxmi')
  await page.fill('input[placeholder="••••••"]', '482913')
  await page.click('button[type=submit]')
  await page.waitForSelector('text=Sri Laxmi Narasimha Market', { timeout: 30_000 })
  say('owner login: OK, console rendered')

  await page.waitForSelector('text=Sona Masoori Rice 5 kg', { timeout: 20_000 })
    .then(() => say('items tab: demo items rendered'))
    .catch(() => say('items tab: demo items DID NOT render'))

  const titleBefore = await page.title()
  say(`title before order: "${titleBefore}"`)

  // 2. a customer orders through the public API while the owner sits on Items
  const itemsRes = await fetch(
    `${SB}/rest/v1/shop_items?select=id,name,price&is_available=eq.true&order=name&limit=2`,
    { headers },
  )
  const items = await itemsRes.json()
  if (!Array.isArray(items) || items.length === 0) throw new Error('no public items readable')

  const order = await fetch(`${SB}/rest/v1/rpc/create_order`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      p_shop_slug: SLUG,
      p_customer_name: 'Demo Probe',
      p_customer_phone: '+919000000001',
      p_fulfillment: 'pickup',
      p_address: null,
      p_note: 'alert probe',
      p_items: items.map((item) => ({ item_id: item.id, quantity: 1 })),
    }),
  })
  const placed = await order.json()
  say(`create_order: ${order.status} ${JSON.stringify(placed).slice(0, 120)}`)

  // 3. wait for the poller (10 s) to notice
  let alerted = false
  let titleDuring = ''
  let badge = ''
  for (let second = 0; second < 30; second += 1) {
    await page.waitForTimeout(1000)
    titleDuring = await page.title()
    badge = (await page.locator('nav span span').first().textContent().catch(() => '')) ?? ''
    if (/^\(\d+\)/.test(titleDuring)) {
      alerted = true
      break
    }
  }
  say(`title after order: "${titleDuring}"`)
  say(`tab title alert: ${alerted ? 'YES' : 'NO'}`)
  say(`nav badge text: "${String(badge).trim()}"`)

  // 4. the order is actually listed and can be accepted
  await page.click('text=Orders')
  await page.waitForSelector(`text=#${placed.order_number}`, { timeout: 15_000 }).catch(() => {})
  const listed = await page.locator(`text=#${placed.order_number}`).count()
  say(`order #${placed.order_number} listed: ${listed > 0 ? 'YES' : 'NO'}`)

  await page.locator('button:has-text("Accept")').first().click().catch(() => {})
  await page.waitForTimeout(2500)
  say(`title after accepting: "${await page.title()}"`)

  // 5. the customer view a shopkeeper will be shown
  const customer = await browser.newPage()
  await customer.goto(`${SITE}/#/shop/${SLUG}`, { waitUntil: 'domcontentloaded' })
  const storefrontOk = await customer
    .waitForSelector('text=Sona Masoori Rice 5 kg', { timeout: 20_000 })
    .then(() => true)
    .catch(() => false)
  const categoryCount = await customer.locator('h2').count()
  say(`storefront renders items: ${storefrontOk ? 'YES' : 'NO'}, category headings: ${categoryCount}`)
  await customer.screenshot({ path: '.probe/storefront.png', fullPage: false }).catch(() => {})
} catch (error) {
  say(`FAILED: ${error.message}`)
} finally {
  await browser?.close()
  writeFileSync('.probe/alert.log', lines.join('\n') + '\n')
}
