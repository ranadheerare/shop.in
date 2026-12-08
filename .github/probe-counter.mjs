// Temporary probe: manifest/install assets + today strip + wake lock, live build.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const SITE = 'https://ranadheerare.github.io/shop.in'
const SB = 'https://mdcvdtusvczycyyqpmyp.supabase.co'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1kY3ZkdHVzdmN6eWN5eXFwbXlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2MzAyNjgsImV4cCI6MjExMjIwNjI2OH0.fp8Uk367gOSbNp0XXA1zIriP_mcFOt4oSjeidVzbucg'
const SLUG = 'probe-counter-qa'
const SHOP_ID = '7b000000-0000-4000-8000-0000000000bb'
const USER = 'probecounter'
const PIN = '333444'

mkdirSync('.probe', { recursive: true })
const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
  writeFileSync('.probe/counter.log', lines.join('\n') + '\n')
}

const headers = { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }

let browser
try {
  // --- install assets ------------------------------------------------------
  const manifestRes = await fetch(`${SITE}/manifest.webmanifest`)
  const manifest = await manifestRes.json().catch(() => ({}))
  say(`manifest: ${manifestRes.status} name="${manifest.name}" display=${manifest.display} start=${manifest.start_url}`)
  for (const icon of manifest.icons ?? []) {
    const res = await fetch(`${SITE}/${icon.src}`)
    say(`icon ${icon.src}: ${res.status} ${res.headers.get('content-type')} ${(await res.arrayBuffer()).byteLength} bytes`)
  }
  const touch = await fetch(`${SITE}/apple-touch-icon.png`)
  say(`apple-touch-icon: ${touch.status} ${touch.headers.get('content-type')}`)

  // --- one real order today ------------------------------------------------
  const items = await (await fetch(
    `${SB}/rest/v1/shop_items?select=id,name,price&shop_id=eq.${SHOP_ID}&is_available=eq.true`, { headers },
  )).json()
  const orderRes = await fetch(`${SB}/rest/v1/rpc/create_order`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      p_shop_slug: SLUG,
      p_customer_name: 'Counter Probe',
      p_customer_phone: '+919000000007',
      p_fulfillment: 'pickup',
      p_address: null,
      p_note: null,
      p_items: items.map((item) => ({ item_id: item.id, quantity: 1 })),
    }),
  })
  const placed = await orderRes.json()
  say(`order placed: ${orderRes.status} #${placed.order_number} total ${placed.total}`)

  // --- owner console -------------------------------------------------------
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 420, height: 900 } })
  await page.goto(`${SITE}/#/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('input[placeholder="e.g. ramesh-store"]', USER)
  await page.fill('input[placeholder="••••••"]', PIN)
  await page.click('button[type=submit]')
  await page.waitForSelector('text=Probe Counter', { timeout: 30_000 })
  say('owner login: OK')

  const wake = await page.evaluate(() => ('wakeLock' in navigator ? 'supported' : 'not supported'))
  const banner = await page.locator('text=Keep this screen open').count()
  say(`wake lock API: ${wake}; guidance banner shown: ${banner > 0 ? 'YES' : 'NO'}`)

  await page.click('text=Orders')
  await page.waitForSelector('text=Today', { timeout: 20_000 })
  const strip = (await page.locator('main').innerText()).split('\n').slice(0, 12).join(' | ')
  say(`orders screen: ${strip}`)
  await page.screenshot({ path: '.probe/orders.png' })
} catch (error) {
  say(`FAILED: ${error.message}`)
} finally {
  await browser?.close()
  writeFileSync('.probe/counter.log', lines.join('\n') + '\n')
}
