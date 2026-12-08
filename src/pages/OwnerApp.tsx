import { ClipboardList, QrCode, Settings, UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'
import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { OpenSwitch } from '../components/OpenSwitch'
import { Spinner } from '../components/ui'
import { useSession } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useWakeLock } from '../lib/wakeLock'
import { OrdersProvider, useOrders } from '../owner/OrdersContext'
import { ShopProvider, useShop } from '../owner/ShopContext'
import ItemsPage from './owner/ItemsPage'
import OrdersPage from './owner/OrdersPage'
import QrPage from './owner/QrPage'
import SettingsPage from './owner/SettingsPage'

const TABS = [
  { to: '/app/orders', label: 'Orders', Icon: ClipboardList },
  { to: '/app/items', label: 'Items', Icon: UtensilsCrossed },
  { to: '/app/settings', label: 'Settings', Icon: Settings },
  { to: '/app/qr', label: 'QR', Icon: QrCode },
]

export default function OwnerApp() {
  const { session, loading } = useSession()

  if (loading) return <Spinner label="Checking your session…" />
  if (!session) return <Navigate to="/login" replace />

  return (
    <ShopProvider userId={session.user.id}>
      <OwnerShell />
    </ShopProvider>
  )
}

function OwnerShell() {
  const { shop, loading } = useShop()

  if (loading) return <Spinner label="Loading your shop…" />

  if (!shop) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="text-3xl">🤔</p>
        <h1 className="mt-2 text-lg font-semibold">No shop linked to this login</h1>
        <p className="mt-1 text-sm text-stone-600">Please contact the administrator.</p>
        <button className="mt-6 text-sm font-semibold text-brand-800" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </main>
    )
  }

  if (shop.is_suspended) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="text-3xl">⏸️</p>
        <h1 className="mt-2 text-lg font-semibold">This shop is suspended</h1>
        <p className="mt-1 text-sm text-stone-600">
          Your storefront is not taking orders. Please contact the administrator to reactivate it.
        </p>
        <button className="mt-6 text-sm font-semibold text-brand-800" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </main>
    )
  }

  return (
    <OrdersProvider shopId={shop.id} shopName={shop.name}>
      <OwnerLayout />
    </OrdersProvider>
  )
}

function OwnerLayout() {
  const { newCount } = useOrders()
  const wakeLock = useWakeLock()
  const [hintDismissed, setHintDismissed] = useState(
    () => window.sessionStorage.getItem('shopin:wake-hint') === 'dismissed',
  )

  function dismissHint() {
    window.sessionStorage.setItem('shopin:wake-hint', 'dismissed')
    setHintDismissed(true)
  }

  return (
    <div className="min-h-dvh pb-20">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-2.5">
          <ShopTitle />
          <OpenSwitch />
        </div>
      </header>

      {(wakeLock === 'unavailable' || wakeLock === 'denied') && !hintDismissed && (
        <div className="mx-auto max-w-2xl px-4 pt-3">
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span aria-hidden>🔔</span>
            <p className="flex-1">
              {wakeLock === 'denied'
                ? 'This browser blocked keeping the screen awake. '
                : 'This phone cannot stay awake by itself. '}
              Keep this screen open and on charge to hear the new-order chime — a locked screen stops it.
            </p>
            <button className="font-semibold underline" onClick={dismissHint}>
              Got it
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-2xl px-4 py-4">
        <Routes>
          <Route index element={<Navigate to="orders" replace />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="items" element={<ItemsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="qr" element={<QrPage />} />
          <Route path="*" element={<Navigate to="orders" replace />} />
        </Routes>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${
                  isActive ? 'text-brand-800' : 'text-stone-500'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <tab.Icon size={22} strokeWidth={isActive ? 2.4 : 1.9} aria-hidden />
                    {tab.to === '/app/orders' && newCount > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[10px] font-bold leading-5 text-white">
                        {newCount}
                      </span>
                    )}
                  </span>
                  {tab.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

function ShopTitle() {
  const { shop } = useShop()
  return (
    <div className="min-w-0">
      <p className="truncate text-base font-semibold text-stone-900">{shop?.name}</p>
      <p className="text-xs text-stone-500">Owner console</p>
    </div>
  )
}
