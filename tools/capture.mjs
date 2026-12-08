// Screenshots only (no assertions) so the same script can photograph the old
// live build and the new one. Every Supabase call is mocked.
//   node tools/capture.mjs --base <url> --out .ui/after
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { mockApi } from './mock-api.mjs'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}

const BASE = argOf('base', 'http://localhost:5173')
const OUT = argOf('out', '.ui/shots')
mkdirSync(OUT, { recursive: true })

const DESKTOP = { width: 1280, height: 900 }
const browser = await chromium.launch()
const open = async (viewport = { width: 412, height: 839 }, mobile = true, scale = 2) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile })
  await context.route('**/*.supabase.co/**', mockApi)
  const page = await context.newPage()
  page.on('dialog', (dialog) => dialog.accept())
  return { context, page }
}

const run = async (suffix, viewport, mobile, scale) => {
  try {
  const { context, page } = await open(viewport, mobile, scale)
  await page.goto(`${BASE}/#/shop/demo-shop`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('text=Sona Masoori Rice', { timeout: 30_000 })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${OUT}/menu${suffix}.png` })

  await page.locator('button[aria-label^="Add Idli"]').first().click().catch(() => {})
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/menu-cart${suffix}.png` })
  await context.close()

  const owner = await open(viewport, mobile, scale)
  await owner.page.goto(`${BASE}/#/login`, { waitUntil: 'domcontentloaded' })
  await owner.page.waitForSelector('input[autocomplete=username]', { timeout: 30_000 })
  await owner.page.fill('input[autocomplete=username]', 'owner')
  await owner.page.fill('input[autocomplete=current-password]', '482913')
  await owner.page.locator('button[type=submit]').click()
  await owner.page.waitForTimeout(6000)
  await owner.page.screenshot({ path: `${OUT}/owner-orders${suffix}.png` })

  // Go by route, not by nav label, so the old and new builds both land here.
  await owner.page.goto(`${BASE}/#/app/items`, { waitUntil: 'domcontentloaded' })
  await owner.page.waitForSelector('text=Menu items', { timeout: 20_000 }).catch(() => {})
  await owner.page.waitForTimeout(2000)
  await owner.page.screenshot({ path: `${OUT}/owner-items${suffix}.png` })
  await owner.context.close()
  } catch (error) {
    console.log(`capture${suffix} stopped: ${error.message}`)
  }
}

try {
  await run('', { width: 412, height: 839 }, true, 2)
  await run('-desktop', DESKTOP, false, 1)
} finally {
  await browser.close()
}
