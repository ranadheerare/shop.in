import { chromium } from 'playwright'

const SITE = 'https://ranadheerare.github.io/shop.in/'
const SITE_URL = 'https://mdcvdtusvczycyyqpmyp.supabase.co'

const html = await (await fetch(SITE)).text()
const assetPath = html.match(/\/shop\.in\/assets\/[^"]+\.js/)?.[0]
const bundle = await (await fetch(new URL(assetPath, SITE))).text()
const anonKey = bundle.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)?.[0]

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
await page.goto(SITE, { waitUntil: 'load' })
await page.waitForTimeout(3000)
console.log(
  'home render: root',
  await page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? -1),
  '|',
  (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 80),
)

const result = await page.evaluate(
  async ({ url, key, email, password }) => {
    const log = []
    const api = async (path, init = {}) => {
      const response = await fetch(url + path, {
        ...init,
        headers: { apikey: key, 'Content-Type': 'application/json', ...(init.headers || {}) },
      })
      return { status: response.status, body: await response.text() }
    }

    // 1. admin login
    const login = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const session = await login.json()
    log.push(`admin login: ${login.status} ${session.access_token ? 'ok' : JSON.stringify(session).slice(0, 120)}`)
    if (!session.access_token) return log

    // 2. invite a shop
    const username = `imgprobe${Date.now().toString().slice(-6)}`
    const invite = await api('/functions/v1/admin', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({
        action: 'invite_shop',
        shop_name: 'Image Probe Shop',
        username,
        pin: '482913',
        whatsapp_number: '+919000000098',
      }),
    })
    const shop = JSON.parse(invite.body)?.shop
    log.push(`invite_shop: ${invite.status} shop=${shop?.id ?? 'none'}`)
    if (!shop) return log

    // 3. owner login
    const ownerLogin = await api('/functions/v1/owner-login', {
      method: 'POST',
      body: JSON.stringify({ username, pin: '482913' }),
    })
    const owner = JSON.parse(ownerLogin.body)
    log.push(`owner login: ${ownerLogin.status} ${owner.access_token ? 'ok' : 'failed'}`)
    if (!owner.access_token) return log

    // 4. upload the formats a canvas can produce
    const samples = {
      png: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      jpeg: '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
      webp: 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJQBOgCHwAP7+4AAAAA==',
    }
    const mimes = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }
    const uploaded = []

    for (const [ext, base64] of Object.entries(samples)) {
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
      const path = `${shop.id}/probe.${ext}`
      const response = await fetch(`${url}/storage/v1/object/shop-photos/${path}`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${owner.access_token}`, 'Content-Type': mimes[ext] },
        body: bytes,
      })
      log.push(`upload ${mimes[ext]}: ${response.status} ${(await response.text()).slice(0, 120)}`)
      if (response.ok) uploaded.push(path)
    }

    // 5. public read back
    for (const path of uploaded) {
      const pub = await fetch(`${url}/storage/v1/object/public/shop-photos/${path}`)
      log.push(`public read ${path}: ${pub.status} ${pub.headers.get('content-type')}`)
    }

    // 6. owner may not write into another shop's folder (policy check)
    const foreign = await fetch(`${url}/storage/v1/object/shop-photos/00000000-0000-4000-8000-000000000000/probe.png`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${owner.access_token}`, 'Content-Type': 'image/png' },
      body: Uint8Array.from(atob(samples.png), (char) => char.charCodeAt(0)),
    })
    log.push(`upload into foreign folder: ${foreign.status} ${(await foreign.text()).slice(0, 120)}`)

    // 7. tidy the objects
    for (const path of uploaded) {
      const del = await fetch(`${url}/storage/v1/object/shop-photos/${path}`, {
        method: 'DELETE',
        headers: { apikey: key, Authorization: `Bearer ${owner.access_token}` },
      })
      log.push(`delete ${path}: ${del.status}`)
    }

    log.push(`PROBE_SHOP_ID:${shop.id}`)
    return log
  },
  { url: SITE_URL, key: anonKey, email: 'probe-admin@shop-in.test', password: 'Probe!Pass-9f3a2c' },
)

console.log(result.join('\n'))
await browser.close()
