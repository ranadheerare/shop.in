// Temporary probe: storefront search + owner search/sold-out filter, live build.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const SITE = 'https://ranadheerare.github.io/shop.in'
const SLUG = 'probe-search-qa'
const USER = 'probesearch'
const PIN = '555666'

mkdirSync('.probe', { recursive: true })
const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
  writeFileSync('.probe/search.log', lines.join('\n') + '\n')
}

let browser
try {
  browser = await chromium.launch()

  // ---------------- customer side ----------------
  const page = await browser.newPage({ viewport: { width: 420, height: 900 } })
  await page.goto(`${SITE}/#/shop/${SLUG}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('text=Probe Rice 1 kg', { timeout: 25_000 })

  const searchBox = page.locator('input[type=search]')
  say(`storefront search box shown (14 items): ${(await searchBox.count()) > 0 ? 'YES' : 'NO'}`)

  const chips = await page.locator('button.rounded-full').allInnerTexts()
  say(`category chips: ${JSON.stringify(chips.slice(0, 6))}`)

  await searchBox.fill('dosa')
  await page.waitForTimeout(500)
  say(`search "dosa" → dosa:${await page.locator('text=Probe Dosa Batter').count()} rice:${await page.locator('text=Probe Rice 1 kg').count()}`)

  await searchBox.fill('soap')
  await page.waitForTimeout(500)
  say(`search "soap" (item is sold out) → no-results state: ${(await page.locator('text=Nothing matches').count()) > 0 ? 'YES' : 'NO'}`)

  await page.click('text=Show everything')
  await page.waitForTimeout(500)
  say(`after Show everything → rice visible again: ${(await page.locator('text=Probe Rice 1 kg').count()) > 0 ? 'YES' : 'NO'}`)

  await searchBox.fill('fresh')
  await page.waitForTimeout(500)
  say(`description match "fresh" → dosa batter: ${await page.locator('text=Probe Dosa Batter').count()}`)
  await page.screenshot({ path: '.probe/storefront-search.png' })

  // ---------------- owner side ----------------
  const owner = await browser.newPage({ viewport: { width: 420, height: 900 } })
  await owner.goto(`${SITE}/#/login`, { waitUntil: 'domcontentloaded' })
  await owner.fill('input[placeholder="e.g. ramesh-store"]', USER)
  await owner.fill('input[placeholder="••••••"]', PIN)
  await owner.click('button[type=submit]')
  await owner.waitForSelector('text=Probe Search Store', { timeout: 30_000 })
  await owner.waitForSelector('text=Probe Rice 1 kg', { timeout: 25_000 })

  const ownerSearch = owner.locator('input[type=search]')
  say(`owner search box shown: ${(await ownerSearch.count()) > 0 ? 'YES' : 'NO'}`)
  say(`owner rows before filter: ${await owner.locator('article').count()}`)

  await ownerSearch.fill('soap')
  await owner.waitForTimeout(500)
  say(`owner search "soap" → rows: ${await owner.locator('article').count()}`)

  await owner.fill('input[type=search]', '')
  await owner.click('text=Sold out only')
  await owner.waitForTimeout(500)
  const soldRows = await owner.locator('article').count()
  const labels = await owner.locator('article button[role=switch]').allInnerTexts()
  say(`sold-out filter → rows: ${soldRows}, switches: ${JSON.stringify(labels.map((l) => l.trim()))}`)

  await owner.click('text=Clear')
  await owner.waitForTimeout(500)
  say(`after Clear → rows: ${await owner.locator('article').count()}`)
  await owner.screenshot({ path: '.probe/owner-search.png' })
} catch (error) {
  say(`FAILED: ${error.message}`)
} finally {
  await browser?.close()
  writeFileSync('.probe/search.log', lines.join('\n') + '\n')
}
