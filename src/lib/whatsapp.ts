import { CURRENCY, ownerLoginUrl, storefrontUrl } from './config'
import type { Order, PlacedOrder, Shop } from './types'

export function money(value: number): string {
  return `${CURRENCY}${Number(value ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`
}

export function waLink(phone: string, text: string): string {
  const digits = (phone ?? '').replace(/[^0-9]/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

/** Message the customer sends to the shop after placing an order. */
export function orderMessage(order: PlacedOrder, customer: { name: string; phone: string; address: string | null; note: string | null }): string {
  const lines = [
    `*Order #${order.order_number}* — ${order.shop.name}`,
    '',
    ...order.items.map((item) => `${item.emoji ?? '•'} ${item.name} x${item.quantity} — ${money(item.unit_price * item.quantity)}`),
    '',
    `Subtotal: ${money(order.subtotal)}`,
  ]
  if (order.delivery_fee > 0) lines.push(`Delivery: ${money(order.delivery_fee)}`)
  lines.push(`*Total: ${money(order.total)}*`, '')
  lines.push(order.fulfillment === 'delivery' ? `Delivery to: ${customer.address ?? ''}` : 'Pickup')
  lines.push(`Payment: ${order.payment_method === 'cash_on_delivery' ? 'Cash on delivery' : 'Cash at pickup'}`)
  lines.push(`Name: ${customer.name}`, `Mobile: ${customer.phone}`)
  if (customer.note) lines.push(`Note: ${customer.note}`)
  return lines.join('\n')
}

/** Message the shop owner sends to a customer from the Orders screen. */
export function ownerToCustomerMessage(order: Order, shop: Pick<Shop, 'name'>): string {
  const statusLine =
    order.status === 'accepted'
      ? 'Your order is accepted and being prepared.'
      : order.status === 'ready'
        ? 'Your order is ready!'
        : order.status === 'completed'
          ? 'Thanks for ordering. Please visit again!'
          : order.status === 'cancelled'
            ? 'Sorry, we had to cancel your order.'
            : 'We have received your order.'
  return `Hi ${order.customer_name}, ${statusLine}\n\nOrder #${order.order_number} — ${shop.name}\nTotal ${money(order.total)}\n${order.fulfillment === 'delivery' ? 'Home delivery' : 'Pickup'}`
}

/** Message a shop owner shares so customers can open the menu. */
export function shareMenuMessage(shop: Pick<Shop, 'name' | 'slug' | 'address'>): string {
  const lines = [`*${shop.name}*`, 'Browse our menu and place your order 👇', storefrontUrl(shop.slug)]
  if (shop.address) lines.push('', shop.address)
  lines.push('', 'Pay cash on delivery or at pick-up.')
  return lines.join('\n')
}

/** Opens WhatsApp with the menu message ready to send to any contact or group. */
export function shareMenuLink(shop: Pick<Shop, 'name' | 'slug' | 'address'>): string {
  return `https://wa.me/?text=${encodeURIComponent(shareMenuMessage(shop))}`
}

/** The prefilled invite an admin sends to a new shop owner. */
export function inviteMessage(input: {
  shopName: string
  username: string
  pin: string
  slug: string
}): string {
  return [
    `Welcome to Shop.in, *${input.shopName}*!`,
    '',
    `Manage your shop here: ${ownerLoginUrl()}`,
    `Username: ${input.username}`,
    `PIN: ${input.pin}`,
    '',
    `Your storefront (share this with customers): ${storefrontUrl(input.slug)}`,
    '',
    'Please change your PIN after your first login (Settings → Change PIN).',
  ].join('\n')
}
