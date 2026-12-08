import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { playNewOrderChime, setOrderTitle, unlockAudio, vibrateNewOrder } from '../lib/alerts'
import { supabase } from '../lib/supabase'
import type { Order, OrderStatus } from '../lib/types'

type OrdersState = {
  orders: Order[]
  /** Orders still waiting on the owner — drives the badge and the tab title. */
  newCount: number
  loading: boolean
  error: string
  setStatus: (order: Order, status: OrderStatus) => Promise<void>
  reload: () => Promise<void>
}

const OrdersContext = createContext<OrdersState | null>(null)

/**
 * One poller for the whole owner console. It lives above the tabs so a new
 * order makes a sound and shows a badge even while the owner is on Items,
 * Settings or QR — not only when the Orders tab happens to be open.
 */
export function OrdersProvider({
  shopId,
  shopName,
  children,
}: {
  shopId: string
  shopName: string
  children: ReactNode
}) {
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const seenIds = useRef(new Set<string>())
  const initialLoadDone = useRef(false)

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(100)

    if (loadError) {
      setError(loadError.message)
      setLoading(false)
      return
    }

    const rows = (data as Order[]) ?? []

    // Orders that appeared since the previous poll. The first load is never
    // "new" — opening the app must not chime for the backlog.
    const arrived = initialLoadDone.current
      ? rows.filter((order) => !seenIds.current.has(order.id))
      : []

    rows.forEach((order) => seenIds.current.add(order.id))
    initialLoadDone.current = true

    setOrders(rows)
    setError('')
    setLoading(false)

    if (arrived.length > 0) {
      unlockAudio()
      playNewOrderChime()
      vibrateNewOrder()
    }
  }, [shopId])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 10_000)
    // Phones pause timers in the background; catch up the moment it returns.
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
    }
  }, [load])

  useEffect(() => {
    window.addEventListener('pointerdown', unlockAudio, { once: true })
    return () => window.removeEventListener('pointerdown', unlockAudio)
  }, [])

  const newCount = orders.filter((order) => order.status === 'new').length

  useEffect(() => {
    setOrderTitle(newCount, shopName)
  }, [newCount, shopName])

  useEffect(() => () => void (document.title = 'Shop.in'), [])

  const setStatus = useCallback(async (order: Order, status: OrderStatus) => {
    const { error: updateError } = await supabase.from('orders').update({ status }).eq('id', order.id)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setOrders((current) => current.map((entry) => (entry.id === order.id ? { ...entry, status } : entry)))
  }, [])

  return (
    <OrdersContext.Provider value={{ orders, newCount, loading, error, setStatus, reload: load }}>
      {children}
    </OrdersContext.Provider>
  )
}

export function useOrders(): OrdersState {
  const context = useContext(OrdersContext)
  if (!context) throw new Error('useOrders must be used inside OrdersProvider')
  return context
}
