export type Shop = {
  id: string
  name: string
  slug: string
  whatsapp_number: string
  address: string | null
  logo_url: string | null
  is_open: boolean
  delivery_enabled: boolean
  delivery_fee: number
  min_order: number
  is_suspended: boolean
  created_at: string
}

export type Item = {
  id: string
  shop_id: string
  name: string
  emoji: string | null
  price: number
  category: string
  description: string | null
  photo_url: string | null
  is_available: boolean
  created_at: string
}

export const ORDER_STATUSES = ['new', 'accepted', 'ready', 'completed', 'cancelled'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export type OrderItem = {
  id: string
  order_id: string
  name: string
  emoji: string | null
  unit_price: number
  quantity: number
  line_total: number
}

export type Order = {
  id: string
  order_number: number
  shop_id: string
  customer_name: string
  customer_phone: string
  fulfillment: 'pickup' | 'delivery'
  address: string | null
  note: string | null
  payment_method: 'cash_on_delivery' | 'cash_at_pickup'
  subtotal: number
  delivery_fee: number
  total: number
  status: OrderStatus
  created_at: string
  order_items: OrderItem[]
}

export type PlacedOrder = {
  order_number: number
  subtotal: number
  delivery_fee: number
  total: number
  fulfillment: 'pickup' | 'delivery'
  payment_method: 'cash_on_delivery' | 'cash_at_pickup'
  items: { item_id: string; name: string; emoji: string | null; unit_price: number; quantity: number }[]
  shop: { name: string; slug: string; whatsapp_number: string; address: string | null }
}

export type AdminShop = Shop & { username: string }
