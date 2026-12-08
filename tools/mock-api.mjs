// Shared mock backend for the UI checks. No request here reaches the real
// project, so the live database cannot be read, written or ordered from.

export const OWNER_UID = '31bb0014-b8e8-426a-984e-a8dfc5acd76d'

const PHOTO_A =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#d1fae5"/><circle cx="100" cy="88" r="42" fill="#059669"/><rect x="52" y="140" width="96" height="14" rx="7" fill="#065f46"/></svg>')
const PHOTO_B =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fee2e2"/><circle cx="100" cy="100" r="44" fill="#dc2626"/></svg>')

export const SHOP = {
  id: '30a59788-4aef-471b-a434-1fdaf394eb94',
  owner_user_id: OWNER_UID,
  name: 'Demo Corner Store',
  slug: 'demo-shop',
  whatsapp_number: '+919000000001',
  address: '12 Example Street, Test Town',
  logo_url: null,
  is_open: true,
  delivery_enabled: true,
  delivery_fee: 20,
  min_order: 100,
  is_suspended: false,
  created_at: '2026-12-01T04:00:00Z',
}

const ITEMS = [
  { id: 'i1', shop_id: SHOP.id, name: 'Sona Masoori Rice 5 kg', emoji: '🌾', price: 320, category: 'Staples', description: 'Fine grain everyday rice', photo_url: PHOTO_A, is_available: true, created_at: '2026-12-01T04:01:00Z' },
  { id: 'i2', shop_id: SHOP.id, name: 'Toor Dal 1 kg', emoji: '🫘', price: 140, category: 'Staples', description: 'Unpolished', photo_url: PHOTO_B, is_available: true, created_at: '2026-12-01T04:02:00Z' },
  { id: 'i3', shop_id: SHOP.id, name: 'Idli Batter 500 g', emoji: '🍥', price: 30, category: 'Breakfast', description: 'Fresh today', photo_url: null, is_available: true, created_at: '2026-12-01T04:03:00Z' },
  { id: 'i4', shop_id: SHOP.id, name: 'Dosa Batter 500 g', emoji: '🥣', price: 45, category: 'Breakfast', description: null, photo_url: null, is_available: true, created_at: '2026-12-01T04:04:00Z' },
  { id: 'i5', shop_id: SHOP.id, name: 'Red Label Tea 250 g', emoji: '🍵', price: 85, category: 'Beverages', description: null, photo_url: null, is_available: true, created_at: '2026-12-01T04:05:00Z' },
  { id: 'i6', shop_id: SHOP.id, name: 'Bru Coffee 50 g', emoji: '☕', price: 55, category: 'Beverages', description: null, photo_url: null, is_available: false, created_at: '2026-12-01T04:06:00Z' },
]

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString()

const ORDERS = [
  {
    id: 'o1', order_number: 1009, shop_id: SHOP.id, customer_name: 'Test Buyer One', customer_phone: '+919000000002',
    fulfillment: 'pickup', address: null, note: null, payment_method: 'cash_at_pickup',
    subtotal: 170, delivery_fee: 0, total: 170, status: 'new', created_at: minutesAgo(4),
    order_items: [
      { id: 'oi1', order_id: 'o1', name: 'Idli Batter 500 g', emoji: '🍥', unit_price: 30, quantity: 2, line_total: 60 },
      { id: 'oi2', order_id: 'o1', name: 'Toor Dal 1 kg', emoji: '🫘', unit_price: 140, quantity: 1, line_total: 140 },
    ],
  },
  {
    id: 'o2', order_number: 1008, shop_id: SHOP.id, customer_name: 'Test Buyer Two', customer_phone: '+919000000003',
    fulfillment: 'delivery', address: '5 Sample Road, Test Town', note: 'Less spicy', payment_method: 'cash_on_delivery',
    subtotal: 320, delivery_fee: 20, total: 340, status: 'accepted', created_at: minutesAgo(22),
    order_items: [{ id: 'oi3', order_id: 'o2', name: 'Sona Masoori Rice 5 kg', emoji: '🌾', unit_price: 320, quantity: 1, line_total: 320 }],
  },
  {
    id: 'o3', order_number: 1007, shop_id: SHOP.id, customer_name: 'Test Buyer Three', customer_phone: '+919000000004',
    fulfillment: 'pickup', address: null, note: null, payment_method: 'cash_at_pickup',
    subtotal: 90, delivery_fee: 0, total: 90, status: 'completed', created_at: minutesAgo(95),
    order_items: [{ id: 'oi4', order_id: 'o3', name: 'Dosa Batter 500 g', emoji: '🥣', unit_price: 45, quantity: 2, line_total: 90 }],
  },
]

const jwt = () => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: OWNER_UID, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`
}

const SESSION = {
  access_token: jwt(),
  refresh_token: 'refresh-token',
  token_type: 'bearer',
  expires_in: 3600,
  user: {
    id: OWNER_UID,
    aud: 'authenticated',
    email: 'owner@example.com',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-12-01T04:00:00Z',
  },
}

export const state = {
  items: structuredClone(ITEMS),
  orders: structuredClone(ORDERS),
  shop: { ...SHOP },
  calls: [],
  /** Set to slow down an order status save so the UI's saving state is visible. */
  patchDelayMs: 0,
}

export function resetState() {
  state.items = structuredClone(ITEMS)
  state.orders = structuredClone(ORDERS)
  state.shop = { ...SHOP }
  state.calls = []
  state.patchDelayMs = 0
}

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
}

export async function mockApi(route) {
  const request = route.request()
  const url = new URL(request.url())
  const method = request.method()
  const path = url.pathname
  const json = (body, status = 200) =>
    route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) })

  if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })

  const body = request.postData() ? JSON.parse(request.postData()) : null
  state.calls.push(`${method} ${path}${url.search}`)

  if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
    return json({ error: 'invalid_grant' }, 400)
  }
  if (path === '/auth/v1/token' || path === '/auth/v1/user') return json(SESSION)
  if (path === '/functions/v1/owner-login') {
    return json({ access_token: SESSION.access_token, refresh_token: SESSION.refresh_token })
  }

  if (path === '/rest/v1/rpc/create_order') {
    const lines = state.items.filter((item) => body.p_items.some((line) => line.item_id === item.id))
    const subtotal = lines.reduce(
      (sum, item) => sum + item.price * (body.p_items.find((line) => line.item_id === item.id)?.quantity ?? 1),
      0,
    )
    const deliveryFee = body.p_fulfillment === 'delivery' ? state.shop.delivery_fee : 0
    return json({
      order_number: 1010,
      subtotal,
      delivery_fee: deliveryFee,
      total: subtotal + deliveryFee,
      fulfillment: body.p_fulfillment,
      payment_method: body.p_fulfillment === 'delivery' ? 'cash_on_delivery' : 'cash_at_pickup',
      items: lines.map((item) => ({
        item_id: item.id,
        name: item.name,
        emoji: item.emoji,
        unit_price: item.price,
        quantity: body.p_items.find((line) => line.item_id === item.id).quantity,
      })),
      shop: {
        name: state.shop.name,
        slug: state.shop.slug,
        whatsapp_number: state.shop.whatsapp_number,
        address: state.shop.address,
      },
    })
  }

  if (path === '/rest/v1/shops') {
    if (method === 'PATCH') {
      Object.assign(state.shop, body ?? {})
      return route.fulfill({ status: 204, headers: cors })
    }
    return json([state.shop])
  }

  if (path === '/rest/v1/shop_items') {
    if (method === 'POST') {
      const created = { id: `i${state.items.length + 1}`, shop_id: state.shop.id, created_at: new Date().toISOString(), ...body }
      state.items.push(created)
      return json([created], 201)
    }
    if (method === 'PATCH') {
      const id = url.searchParams.get('id')?.replace('eq.', '')
      const target = state.items.find((item) => item.id === id)
      if (target) Object.assign(target, body ?? {})
      return route.fulfill({ status: 204, headers: cors })
    }
    if (method === 'DELETE') {
      const id = url.searchParams.get('id')?.replace('eq.', '')
      state.items = state.items.filter((item) => item.id !== id)
      return route.fulfill({ status: 204, headers: cors })
    }
    const available = url.searchParams.get('is_available')
    return json(available === 'eq.true' ? state.items.filter((item) => item.is_available) : state.items)
  }

  if (path === '/rest/v1/orders') {
    if (method === 'PATCH') {
      if (state.patchDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, state.patchDelayMs))
      const id = url.searchParams.get('id')?.replace('eq.', '')
      const target = state.orders.find((order) => order.id === id)
      if (target) Object.assign(target, body ?? {})
      return route.fulfill({ status: 204, headers: cors })
    }
    return json(state.orders)
  }

  return json({ message: `unmocked ${method} ${path}` }, 404)
}
