// UI check with a fully mocked backend: no request ever reaches the live
// Supabase project, so nothing can be created or changed there.
//
//   node tools/ui-check.mjs --base http://localhost:5173 --out ui-out/after
//
// Screenshots land in <out>/ and a plain-text report in <out>/report.txt.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { SHOP, mockApi, state } from './mock-api.mjs'

const args = process.argv.slice(2)
const argOf = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}

const BASE = argOf('base', 'http://localhost:5173')
const OUT = argOf('out', 'ui-out/run')

mkdirSync(OUT, { recursive: true })
const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
  writeFileSync(`${OUT}/report.txt`, lines.join('\n') + '\n')
}

const check = (label, passed, extra = '') => {
  say(`${passed ? 'PASS' : 'FAIL'}  ${label}${extra ? ` — ${extra}` : ''}`)
  return passed
}

async function newPage(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 412, height: 839 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    ...options,
  })
  await context.route('**/*.supabase.co/**', mockApi)
  const page = await context.newPage()
  page.on('dialog', (dialog) => dialog.accept())
  return { context, page }
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` })

/** Label of the selected order tab, without its count. */
const activeTabLabel = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('button[aria-pressed="true"]')
    return el ? el.textContent.replace(/\d+/g, '').trim() : ''
  })

/** Do any tappable things sit under the toast? */
const toastOverlaps = (page) =>
  page.evaluate(() => {
    const toast = document.querySelector('[role=status] > div')
    if (!toast) return ['no toast on screen']
    const box = toast.getBoundingClientRect()
    return [...document.querySelectorAll('button:not([disabled]), a[href]')]
      .filter((el) => !el.closest('[role=status]'))
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top
      })
      .map((el) => el.getAttribute('aria-label') || el.textContent.trim().slice(0, 24))
  })

let browser
try {
  browser = await chromium.launch()

  // ---------------- customer: menu ----------------
  {
    const { context, page } = await newPage(browser)
    await page.goto(`${BASE}/#/shop/demo-shop`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('text=Sona Masoori Rice 5 kg', { timeout: 30_000 })

    check('menu: shop name in header', (await page.locator('h1', { hasText: 'Demo Corner' }).count()) > 0)
    check('menu: WhatsApp button', (await page.locator('text=Message shop on WhatsApp').count()) > 0)
    check('menu: delivery fee shown', (await page.locator('text=Delivery ₹20').count()) > 0)
    check('menu: minimum order shown', (await page.locator('text=Min ₹100').count()) > 0)
    check('menu: search always visible', (await page.locator('input[type=search]').count()) > 0)
    const chips = await page.locator('button', { hasText: 'Breakfast' }).count()
    check('menu: category tabs', chips > 0)

    const chipStyle = await page
      .locator('button', { hasText: 'Staples' })
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el)
        return { background: style.backgroundColor, opacity: style.opacity }
      })
    say(`INFO  active chip style: ${JSON.stringify(chipStyle)}`)
    const chipBox = await page.locator('button', { hasText: 'Breakfast' }).first().boundingBox()
    check('menu: category buttons are 44px tall', (chipBox?.height ?? 0) >= 44, `${Math.round(chipBox?.height ?? 0)}px`)
    check('menu: photo grid for all-photo category', (await page.locator('img[alt="Sona Masoori Rice 5 kg"]').count()) > 0)
    check('menu: sold-out item hidden', (await page.locator('text=Bru Coffee 50 g').count()) === 0)
    await shot(page, 'menu')

    // rows visible after scrolling to the list
    const rowCount = await page.locator('article').count()
    check('menu: five+ items reachable', rowCount >= 5, `${rowCount} articles`)

    // How many compact rows really fit on a 412x839 phone: measured, not guessed.
    await page.evaluate(() => document.getElementById('cat-breakfast')?.scrollIntoView())
    await page.waitForTimeout(500)
    const rowsOnScreen = await page.evaluate(() =>
      [...document.querySelectorAll('article')].filter((card) => {
        const box = card.getBoundingClientRect()
        return box.top >= 0 && box.bottom <= window.innerHeight
      }).length,
    )
    check(`menu: compact rows on one screen — ${rowsOnScreen}`, rowsOnScreen >= 5)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(400)

    // ---------------- below minimum ----------------
    await page.locator('button[aria-label="Add Idli Batter 500 g"]').first().click()
    await page.waitForTimeout(400)
    check('cart bar: below minimum message', (await page.locator('text=Add ₹70 more to order').count()) > 0)
    await shot(page, 'menu-below-minimum')

    // clear, then a real cart
    await page.locator('button[aria-label="Remove one Idli Batter 500 g"]').first().click()
    await page.waitForTimeout(300)
    await page.locator('button[aria-label="Add Sona Masoori Rice 5 kg"]').first().click()
    await page.locator('button[aria-label="Add Toor Dal 1 kg"]').first().click()
    await page.waitForTimeout(400)
    check('cart bar: total shown', (await page.locator('text=2 items · ₹460').count()) > 0)
    await shot(page, 'menu-cart-bar')

    check('menu: no "added" toasts', (await page.locator('[role=status] div').count()) === 0)

    // ---------------- cart → checkout ----------------
    await page.evaluate(() => window.scrollTo(0, 900))
    await page.waitForTimeout(200)
    await page.locator('button', { hasText: 'View cart' }).click()
    await page.waitForSelector('text=Your order')
    await page.waitForTimeout(300)
    check('checkout: opens at the top', (await page.evaluate(() => window.scrollY)) === 0)
    await page.fill('input[autocomplete=name]', 'Test Buyer')
    await page.fill('input[inputmode=tel]', '9000000002')
    await page.locator('button', { hasText: 'Pickup' }).click()
    await page.waitForTimeout(300)
    await shot(page, 'checkout')

    await page.locator('button', { hasText: 'Place order' }).click()
    await page.waitForSelector('text=Order placed', { timeout: 15_000 })
    check('confirmation: opens at the top', (await page.evaluate(() => window.scrollY)) === 0)
    check('confirmation: order number', (await page.locator('text=#1010').count()) > 0)
    const waHref = await page.locator('a', { hasText: 'Send on WhatsApp' }).getAttribute('href')
    check('confirmation: WhatsApp link', Boolean(waHref?.startsWith('https://wa.me/919000000001')), waHref?.slice(0, 48))
    await shot(page, 'confirmation')

    // details remembered for next time
    await page.locator('button', { hasText: 'Order something else' }).click()
    await page.locator('button[aria-label="Add Dosa Batter 500 g"]').first().click().catch(() => {})
    await page.waitForTimeout(300)
    const stored = await page.evaluate(() => window.localStorage.getItem('shopin.customer'))
    check('checkout: details remembered', Boolean(stored?.includes('9000000002')))
    await context.close()
  }

  // ---------------- closed shop ----------------
  {
    state.shop = { ...SHOP, is_open: false }
    const { context, page } = await newPage(browser)
    await page.goto(`${BASE}/#/shop/demo-shop`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('text=Sona Masoori Rice 5 kg', { timeout: 30_000 })
    check('closed shop: notice', (await page.locator('text=this shop is closed').count()) > 0)
    check('closed shop: add disabled', await page.locator('button[aria-label="Add Sona Masoori Rice 5 kg"]').first().isDisabled())
    check('closed shop: no cart bar', (await page.locator('text=View cart').count()) === 0)
    await shot(page, 'menu-closed')
    await context.close()
    state.shop = { ...SHOP }
  }

  // ---------------- owner ----------------
  {
    const { context, page } = await newPage(browser)
    await page.goto(`${BASE}/#/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('input[autocomplete=username]')
    check('login: PIN is masked', (await page.locator('input[type=password]').count()) === 1)
    await page.fill('input[autocomplete=username]', 'owner')
    await page.fill('input[autocomplete=current-password]', '482913')
    await shot(page, 'login')
    await page.locator('button[type=submit]').click()

    await page.waitForSelector('text=Today', { timeout: 30_000 })
    check('owner: lands on Orders', page.url().includes('/app/orders'))
    check('owner: order tabs', (await page.locator('button', { hasText: 'Preparing' }).count()) > 0)
    check('owner: relative time', (await page.locator('text=Ordered 4 min ago').count()) > 0)
    await shot(page, 'owner-orders')

    // accept → preparing, with a tap-happy owner
    const tabBefore = await activeTabLabel(page)
    state.patchDelayMs = 500
    const patchesBefore = state.calls.filter((call) => call.startsWith('PATCH /rest/v1/orders')).length
    await page
      .locator('article', { hasText: '#1009' })
      .locator('button', { hasText: 'Accept order' })
      .dblclick()
      .catch(() => {})
    await page.waitForTimeout(250)
    check('owner: action button is disabled while saving', (await page.locator('button[aria-busy=true]').count()) === 1)
    await page.waitForTimeout(1400)
    state.patchDelayMs = 0

    const accepted = state.orders.find((order) => order.id === 'o1')?.status
    check('owner: double tap leaves the order accepted', accepted === 'accepted', `status=${accepted}`)
    check(
      'owner: one update per order',
      state.calls.filter((call) => call.startsWith('PATCH /rest/v1/orders')).length === patchesBefore + 1,
    )
    check('owner: accept moves order', (await page.locator('text=Accept order').count()) === 0)
    const tabAfter = await activeTabLabel(page)
    check('owner: tab stays where it was', tabAfter === tabBefore, `"${tabBefore}" → "${tabAfter}"`)

    // the same order is now in Preparing, not in New — and New stays selected
    await page.locator('button', { hasText: 'Preparing' }).first().click()
    await page.waitForTimeout(400)
    check('owner: accepted order listed under Preparing', (await page.locator('article', { hasText: '#1009' }).count()) === 1)
    await page.locator('button', { hasText: 'New' }).first().click()
    await page.waitForTimeout(300)

    // open/closed switch
    const openSwitch = page.locator('header button[role=switch]').first()
    await openSwitch.click()
    await page.waitForTimeout(700)
    check('owner: open switch saves', state.shop.is_open === false, `shop.is_open=${state.shop.is_open}`)
    await openSwitch.click()
    await page.waitForTimeout(700)
    check('owner: open switch reverts', state.shop.is_open === true)

    // items: stock toggle, add, edit, delete
    await page.locator('a', { hasText: 'Items' }).click()
    await page.waitForSelector('text=Sona Masoori Rice 5 kg')
    await page.waitForTimeout(400)
    await shot(page, 'owner-items')

    const itemsBefore = state.items.length
    await page.locator('button[aria-label="Idli Batter 500 g: in stock, tap to mark sold out"]').first().click()
    await page.waitForTimeout(600)
    check('items: stock toggle saves', state.items.find((item) => item.id === 'i3')?.is_available === false)

    await page.locator('button', { hasText: '+ Add item' }).click()
    await page.waitForSelector('text=Add item')
    await page.fill('input[placeholder="Masala dosa"]', 'Ghee Roast Dosa')
    await page.fill('input[inputmode=decimal]', '70')
    await page.fill('input[list=item-categories]', 'Breakfast')
    await page.locator('button', { hasText: 'Save item' }).click()
    await page.waitForTimeout(700)
    check('items: add saves', state.items.length === itemsBefore + 1)
    const covered = await toastOverlaps(page)
    check('toast: covers nothing tappable', Array.isArray(covered) && covered.length === 0, JSON.stringify(covered))

    await page.waitForTimeout(2800) // let the "Added" toast expire
    await page.locator('a', { hasText: 'Settings' }).click()
    await page.waitForTimeout(900)
    await shot(page, 'owner-settings')
    await page.locator('a', { hasText: 'Items' }).click()
    await page.waitForTimeout(700)

    await page
      .locator('article', { hasText: 'Ghee Roast Dosa' })
      .locator('button[aria-label^="Edit "]')
      .click()
    await page.waitForSelector('text=Edit item')
    await page.locator('button', { hasText: 'Delete this item' }).click()
    await page.waitForTimeout(700)
    check('items: delete from edit screen', state.items.length === itemsBefore)
    await context.close()
  }

  // ---------------- home ----------------
  {
    const { context, page } = await newPage(browser)
    await page.goto(`${BASE}/#/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('text=Shop owner login')
    check('home: no super admin card', (await page.locator('text=Super admin').count()) === 0)
    await shot(page, 'home')
    await page.goto(`${BASE}/#/admin`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1500)
    check('admin route still resolves', (await page.locator('text=Something went wrong').count()) === 0)
    await context.close()
  }
} catch (error) {
  say(`FAILED: ${error.message}`)
} finally {
  await browser?.close()
  const failed = lines.filter((line) => line.startsWith('FAIL')).length
  say(`\n${failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`} (${lines.filter((l) => l.startsWith('PASS')).length} passed)`)
  writeFileSync(`${OUT}/report.txt`, lines.join('\n') + '\n')
}
