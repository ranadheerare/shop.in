import { useState } from 'react'
import { Alert, Badge, Button, EmptyState, Spinner } from '../../components/ui'
import type { Order, OrderStatus } from '../../lib/types'
import { money, ownerToCustomerMessage, waLink } from '../../lib/whatsapp'
import { useOrders } from '../../owner/OrdersContext'
import { useShop } from '../../owner/ShopContext'

const STATUS_STYLE: Record<OrderStatus, { label: string; tone: 'blue' | 'amber' | 'green' | 'neutral' | 'red' }> = {
  new: { label: 'New', tone: 'blue' },
  accepted: { label: 'Accepted', tone: 'amber' },
  ready: { label: 'Ready', tone: 'green' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'red' },
}

const NEXT_ACTIONS: Record<OrderStatus, { status: OrderStatus; label: string }[]> = {
  new: [
    { status: 'accepted', label: 'Accept' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  accepted: [
    { status: 'ready', label: 'Mark ready' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  ready: [
    { status: 'completed', label: 'Complete' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  completed: [],
  cancelled: [],
}

export default function OrdersPage() {
  const { shop } = useShop()
  // Polled once, above the tabs, so a new order chimes even from another tab.
  const { orders, loading, error, setStatus: applyStatus } = useOrders()
  const [showAll, setShowAll] = useState(false)

  function setStatus(order: Order, status: OrderStatus) {
    if (
      status === 'cancelled' &&
      !window.confirm(`Cancel order #${order.order_number}? The customer will not be told automatically.`)
    ) {
      return
    }
    void applyStatus(order, status)
  }

  if (loading) return <Spinner label="Loading orders…" />

  const today = new Date().toDateString()
  const todayOrders = orders.filter(
    (order) => new Date(order.created_at).toDateString() === today && order.status !== 'cancelled',
  )
  const todaySales = todayOrders.reduce((sum, order) => sum + Number(order.total), 0)

  const active = orders.filter((order) => order.status !== 'completed' && order.status !== 'cancelled')
  const visible = showAll ? orders : active

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Orders</h1>
          <p className="text-sm text-stone-600">Refreshes every 10 seconds</p>
        </div>
        <div className="flex rounded-xl border border-stone-300 bg-white p-0.5 text-xs font-semibold">
          <button
            className={`rounded-lg px-3 py-1.5 ${!showAll ? 'bg-teal-700 text-white' : 'text-stone-600'}`}
            onClick={() => setShowAll(false)}
          >
            Active {active.length}
          </button>
          <button
            className={`rounded-lg px-3 py-1.5 ${showAll ? 'bg-teal-700 text-white' : 'text-stone-600'}`}
            onClick={() => setShowAll(true)}
          >
            All
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Today</p>
          <p className="mt-1 text-xl font-semibold text-stone-900">
            {todayOrders.length} order{todayOrders.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Sales</p>
          <p className="mt-1 text-xl font-semibold text-stone-900">{money(todaySales)}</p>
          <p className="text-[11px] text-stone-500">cash, cancelled excluded</p>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      {visible.length === 0 ? (
        <EmptyState emoji="🧾" title={showAll ? 'No orders yet' : 'No active orders'}>
          New orders appear here automatically.
        </EmptyState>
      ) : (
        visible.map((order) => (
          <OrderCard key={order.id} order={order} onStatus={setStatus} shopName={shop?.name ?? ''} />
        ))
      )}
    </div>
  )
}

function OrderCard({
  order,
  onStatus,
  shopName,
}: {
  order: Order
  onStatus: (order: Order, status: OrderStatus) => void
  shopName: string
}) {
  const style = STATUS_STYLE[order.status]
  const phone = order.customer_phone.replace(/[^0-9+]/g, '')
  const customerMessage = ownerToCustomerMessage(order, { name: shopName })

  return (
    <article className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-stone-900">#{order.order_number}</p>
          <p className="text-xs text-stone-500">{formatWhen(order.created_at)}</p>
        </div>
        <Badge tone={style.tone}>{style.label}</Badge>
      </div>

      <div className="mt-3 space-y-1">
        {order.order_items.map((item) => (
          <div key={item.id} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate text-stone-700">
              {item.emoji ? `${item.emoji} ` : ''}
              {item.name} <span className="text-stone-400">×{item.quantity}</span>
            </span>
            <span className="shrink-0 text-stone-600">{money(item.line_total)}</span>
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-dashed border-stone-200 pt-2 text-sm">
        <span className="text-stone-600">
          {order.fulfillment === 'delivery' ? 'Home delivery' : 'Pickup'} ·{' '}
          {order.payment_method === 'cash_on_delivery' ? 'COD' : 'Cash'}
        </span>
        <span className="font-semibold">{money(order.total)}</span>
      </div>

      <div className="mt-3 rounded-xl bg-stone-50 p-3 text-sm">
        <p className="font-medium text-stone-900">{order.customer_name}</p>
        <p className="text-stone-600">{order.customer_phone}</p>
        {order.address && <p className="mt-1 text-stone-600">{order.address}</p>}
        {order.note && <p className="mt-1 text-stone-600">📝 {order.note}</p>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={`tel:${phone}`}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-800"
        >
          📞 Call
        </a>
        <a
          href={waLink(order.customer_phone, customerMessage)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800"
        >
          💬 WhatsApp
        </a>
        {NEXT_ACTIONS[order.status].map((action) => (
          <Button
            key={action.status}
            variant={action.status === 'cancelled' ? 'secondary' : 'primary'}
            onClick={() => onStatus(order, action.status)}
          >
            {action.label}
          </Button>
        ))}
      </div>
    </article>
  )
}

function formatWhen(iso: string): string {
  const date = new Date(iso)
  const today = new Date()
  const sameDay = date.toDateString() === today.toDateString()
  const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
  if (sameDay) return `Today ${time}`
  return `${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${time}`
}
