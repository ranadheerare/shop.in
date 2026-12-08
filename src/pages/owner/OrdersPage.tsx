import { MessageCircle, Phone, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Alert, Badge, Button, EmptyState } from '../../components/ui'
import { useNow } from '../../lib/clock'
import type { Order, OrderStatus } from '../../lib/types'
import { money, ownerToCustomerMessage, waLink } from '../../lib/whatsapp'
import { useOrders } from '../../owner/OrdersContext'
import { useShop } from '../../owner/ShopContext'

type Tab = 'new' | 'accepted' | 'ready' | 'history'

const TABS: { key: Tab; label: string }[] = [
  { key: 'new', label: 'New' },
  { key: 'accepted', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'history', label: 'History' },
]

const STATUS_STYLE: Record<OrderStatus, { label: string; tone: 'blue' | 'amber' | 'green' | 'neutral' | 'red' }> = {
  new: { label: 'New', tone: 'blue' },
  accepted: { label: 'Preparing', tone: 'amber' },
  ready: { label: 'Ready', tone: 'green' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'red' },
}

/** The single next step for an order — shown as the card's primary button. */
const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  new: { status: 'accepted', label: 'Accept order' },
  accepted: { status: 'ready', label: 'Mark ready' },
  ready: { status: 'completed', label: 'Complete order' },
}

function inTab(order: Order, tab: Tab): boolean {
  if (tab === 'history') return order.status === 'completed' || order.status === 'cancelled'
  return order.status === tab
}

/** The first tab that has something in it — what the owner sees on arrival. */
function firstTabWithOrders(orders: Order[]): Tab {
  return TABS.find((entry) => orders.some((order) => inTab(order, entry.key)))?.key ?? 'new'
}

export default function OrdersPage() {
  const { shop } = useShop()
  const { orders, loading, error, setStatus: applyStatus } = useOrders()
  const [tab, setTab] = useState<Tab | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const now = useNow()

  // Pick the opening tab exactly once, as soon as the first load lands. Keeping
  // it in state is what stops a status change from jumping the owner to another
  // tab while they are still looking at this one.
  if (tab === null && !loading) setTab(firstTabWithOrders(orders))
  const activeTab = tab ?? 'new'

  async function setStatus(order: Order, status: OrderStatus) {
    if (savingId) return
    if (
      status === 'cancelled' &&
      !window.confirm(`Cancel order #${order.order_number}? The customer will not be told automatically.`)
    ) {
      return
    }
    setSavingId(order.id)
    try {
      await applyStatus(order, status)
    } finally {
      setSavingId(null)
    }
  }

  const counts = useMemo(() => {
    const result = { new: 0, accepted: 0, ready: 0, history: 0 }
    for (const order of orders) {
      if (order.status === 'new') result.new += 1
      else if (order.status === 'accepted') result.accepted += 1
      else if (order.status === 'ready') result.ready += 1
      else result.history += 1
    }
    return result
  }, [orders])

  const today = new Date(now).toDateString()
  const todayOrders = orders.filter(
    (order) => new Date(order.created_at).toDateString() === today && order.status !== 'cancelled',
  )
  const todaySales = todayOrders.reduce((sum, order) => sum + Number(order.total), 0)

  const visible = orders.filter((order) => inTab(order, activeTab))

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Orders</h1>
        <p className="text-sm text-stone-600">Updates by itself every 10 seconds</p>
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

      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
        <div className="flex min-w-max gap-1 rounded-xl border border-stone-300 bg-white p-0.5 text-xs font-semibold">
          {TABS.map((entry) => {
            const count = counts[entry.key]
            const active = activeTab === entry.key
            return (
              <button
                key={entry.key}
                onClick={() => setTab(entry.key)}
                aria-pressed={active}
                className={`flex min-h-11 items-center gap-1.5 rounded-lg px-3 ${
                  active ? 'bg-brand-700 text-white' : 'text-stone-600'
                }`}
              >
                {entry.label}
                {count > 0 && (
                  <span
                    className={`rounded-full px-1.5 text-[11px] ${
                      active ? 'bg-white/20' : entry.key === 'new' ? 'bg-red-100 text-red-700' : 'bg-stone-100'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      {loading ? (
        <OrdersSkeleton />
      ) : visible.length === 0 ? (
        <EmptyState
          emoji={activeTab === 'history' ? '📜' : '🧾'}
          title={
            activeTab === 'new' ? 'No new orders' : activeTab === 'history' ? 'Nothing finished yet' : 'Nothing here'
          }
        >
          {activeTab === 'new'
            ? 'New orders appear here with a chime, and the phone can stay on the counter.'
            : 'Orders move here as you accept and finish them.'}
        </EmptyState>
      ) : (
        visible.map((order) => (
          <OrderCard
            key={order.id}
            order={order}
            now={now}
            onStatus={setStatus}
            saving={savingId === order.id}
            shopName={shop?.name ?? ''}
          />
        ))
      )}
    </div>
  )
}

function timeAgo(iso: string, now: number): string {
  const diff = Math.max(0, now - new Date(iso).getTime())
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function OrderCard({
  order,
  now,
  onStatus,
  saving,
  shopName,
}: {
  order: Order
  now: number
  onStatus: (order: Order, status: OrderStatus) => void
  saving: boolean
  shopName: string
}) {
  const style = STATUS_STYLE[order.status]
  const next = NEXT_STEP[order.status]
  const phone = order.customer_phone.replace(/[^0-9+]/g, '')
  const customerMessage = ownerToCustomerMessage(order, { name: shopName })
  const finished = order.status === 'completed' || order.status === 'cancelled'

  return (
    <article className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-stone-900">#{order.order_number}</p>
          <p className="text-xs text-stone-500">
            {finished
              ? formatWhen(order.created_at)
              : `Ordered ${timeAgo(order.created_at, now)}`}
          </p>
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

      {!finished && next && (
        <Button
          className="mt-3 w-full"
          onClick={() => onStatus(order, next.status)}
          disabled={saving}
          aria-busy={saving}
        >
          {saving ? 'Saving…' : next.label}
        </Button>
      )}

      <div className={`mt-2 grid gap-2 ${finished ? 'grid-cols-2' : 'grid-cols-3'}`}>
        <a
          href={`tel:${phone}`}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-stone-300 text-sm font-semibold text-stone-800 active:bg-stone-100"
        >
          <Phone size={15} aria-hidden /> Call
        </a>
        <a
          href={waLink(order.customer_phone, customerMessage)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-sm font-semibold text-emerald-800 active:bg-emerald-100"
        >
          <MessageCircle size={15} aria-hidden /> WhatsApp
        </a>
        {!finished && (
          <button
            onClick={() => onStatus(order, 'cancelled')}
            disabled={saving}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-stone-200 text-sm font-semibold text-red-700 active:bg-red-50 disabled:opacity-50"
          >
            <X size={15} aria-hidden /> Cancel
          </button>
        )}
      </div>
    </article>
  )
}

function OrdersSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <div className="h-4 w-20 animate-pulse rounded bg-stone-200" />
            <div className="h-5 w-16 animate-pulse rounded-full bg-stone-100" />
          </div>
          <div className="mt-3 space-y-2">
            <div className="h-3.5 w-48 animate-pulse rounded bg-stone-100" />
            <div className="h-3.5 w-40 animate-pulse rounded bg-stone-100" />
          </div>
          <div className="mt-3 h-11 w-full animate-pulse rounded-xl bg-stone-100" />
        </div>
      ))}
    </div>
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
