import { chromium } from 'playwright'

const SITE = 'https://ranadheerare.github.io/shop.in/'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })

const events = []
page.on('console', (message) => events.push(`console.${message.type()}: ${message.text()}`))
page.on('pageerror', (error) => events.push(`pageerror: ${error.message}`))
page.on('requestfailed', (request) =>
  events.push(`requestfailed: ${request.url()} → ${request.failure()?.errorText}`),
)
page.on('response', (response) => {
  if (response.status() >= 400) events.push(`http ${response.status()}: ${response.url()}`)
})

async function probe(label, url, screenshot) {
  console.log(`\n=== ${label} ===`)
  const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 })
  console.log('status:', response?.status())
  await page.waitForTimeout(4000)
  console.log('title:', await page.title())
  const rootLength = await page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? -1)
  console.log('root innerHTML length:', rootLength)
  console.log('body text:', (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 400))
  await page.screenshot({ path: screenshot })
}

await probe('home', SITE, 'home.png')
await probe('admin', `${SITE}#/admin`, 'admin.png')

console.log('\n=== events ===')
console.log(events.length ? events.join('\n') : '(none)')

await browser.close()
