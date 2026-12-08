// Temporary probe: share-menu link + sold-out switch, against the live build.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const SITE = 'https://ranadheerare.github.io/shop.in'
const SB = 'https://mdcvdtusvczycyyqpmyp.supabase.co'
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1kY3ZkdHVzdmN6eWN5eXFwbXlwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2MzAyNjgsImV4cCI6MjExMjIwNjI2OH0.fp8Uk367gOSbNp0XXA1zIriP_mcFOt4oSjeidVzbucg'
const SLUG = 'probe-kitchen-qa'
const SHOP_ID = '7a000000-0000-4000-8000-0000000000bb'
const USER = 'probekitchen'
const PIN = '111222'

mkdirSync('.probe', { recursive: true })
const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
  writeFileSync('.probe/soldout.log', lines.join('\n') + '\n')
}

const headers = { apikey: ANON, Authorization: `Bearer ${ANON}` }
const publicItems = async () => {
  const res = await fetch(
    `${SB}/rest/v1/shop_items?select=id,name&shop_id=eq.${SHOP_ID}&is_available=eq.true&order=name&limit=50`,
    { headers },
  )
  return res.json()
}

let browser
try {
  const before = await publicItems()
  const item = before[0]
  say(`public items before: ${before.length} (will toggle "${item.name}")`)

  browser = await chromium.launch()
  const page = await browser.newPage()

  await page.goto(`${SITE}/#/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('input[placeholder="e.g. ramesh-store"]', USER)
  await page.fill('input[placeholder="••••••"]', PIN)
  await page.click('button[type=submit]')
  await page.waitForSelector('text=Probe Kitchen', { timeout: 30_000 })
  say('owner login: OK')

  // --- sold-out switch -----------------------------------------------------
  const row = page.locator('article', { hasText: item.name }).first()
  await row.locator('button[role=switch]').click()
  await page.waitForTimeout(2000)
  const label = (await row.locator('button[role=switch]').innerText()).replace(/\s+/g, ' ').trim()
  say(`switch label after tap: "${label}"`)

  const during = await publicItems()
  const hidden = !during.some((entry) => entry.id === item.id)
  say(`hidden from storefront: ${hidden ? 'YES' : 'NO'} (public count ${before.length} → ${during.length})`)

  const customer = await browser.newPage()
  await customer.goto(`${SITE}/#/shop/${SLUG}`, { waitUntil: 'domcontentloaded' })
  await customer.waitForSelector('text=Breakfast', { timeout: 20_000 }).catch(() => {})
  const visibleToCustomer = await customer.locator(`text=${item.name}`).count()
  say(`sold-out item visible on storefront page: ${visibleToCustomer > 0 ? 'YES (wrong)' : 'NO (correct)'}`)

  // put it back
  await row.locator('button[role=switch]').click()
  await page.waitForTimeout(2000)
  const after = await publicItems()
  say(`restored: ${after.some((entry) => entry.id === item.id) ? 'YES' : 'NO'} (public count back to ${after.length})`)

  // --- share menu ----------------------------------------------------------
  await page.click('text=QR')
  await page.waitForTimeout(1500)
  const share = page.locator('a:has-text("Share menu on WhatsApp")')
  const href = (await share.getAttribute('href')) ?? ''
  const decoded = decodeURIComponent(href.split('text=')[1] ?? '')
  say(`share button present: ${(await share.count()) > 0 ? 'YES' : 'NO'}`)
  say(`share href starts with wa.me: ${href.startsWith('https://wa.me/?text=') ? 'YES' : 'NO'}`)
  say(`share text contains storefront link: ${decoded.includes(`#/shop/${SLUG}`) ? 'YES' : 'NO'}`)
  say(`share text preview: ${JSON.stringify(decoded.slice(0, 140))}`)
} catch (error) {
  say(`FAILED: ${error.message}`)
} finally {
  await browser?.close()
  writeFileSync('.probe/soldout.log', lines.join('\n') + '\n')
}
