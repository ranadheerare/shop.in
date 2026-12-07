import { useCallback, useEffect, useState } from 'react'
import { Alert, Button, Input, Spinner } from '../../components/ui'
import { useSession } from '../../lib/auth'
import { callFn, errorMessage } from '../../lib/functions'
import { supabase } from '../../lib/supabase'
import type { AdminShop } from '../../lib/types'
import AdminLogin from './AdminLogin'
import InviteShopModal from './InviteShopModal'
import ShopCard from './ShopCard'

export default function AdminPortal() {
  const { session, loading } = useSession()

  if (loading) return <Spinner label="Checking your session…" />
  if (!session) return <AdminLogin />
  return <AdminDashboard email={session.user.email ?? ''} />
}

function AdminDashboard({ email }: { email: string }) {
  const [shops, setShops] = useState<AdminShop[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [notAdmin, setNotAdmin] = useState(false)

  const load = useCallback(async (term: string) => {
    setError('')
    try {
      const data = await callFn<{ shops: AdminShop[] }>('admin', { action: 'list_shops', search: term })
      setShops(data.shops)
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code === 'not_admin') setNotAdmin(true)
      else setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search, load])

  if (notAdmin) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="text-3xl">🚫</p>
        <h1 className="mt-2 text-lg font-semibold">This account is not a super admin</h1>
        <p className="mt-1 text-sm text-stone-600">
          Sign in with the admin email and password created by <code>scripts/create-admin.mjs</code>.
        </p>
        <Button
          className="mt-6 w-full"
          onClick={() => {
            void supabase.auth.signOut()
          }}
        >
          Sign out
        </Button>
      </main>
    )
  }

  return (
    <div className="min-h-dvh bg-stone-50 pb-10">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-base font-semibold">Super admin</p>
            <p className="truncate text-xs text-stone-500">{email}</p>
          </div>
          <button
            className="text-sm font-semibold text-stone-600"
            onClick={() => {
              void supabase.auth.signOut()
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        <div className="flex gap-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search shops or usernames"
            className="flex-1"
          />
          <Button onClick={() => setInviteOpen(true)}>+ Invite shop</Button>
        </div>

        {error && <Alert>{error}</Alert>}

        {loading ? (
          <Spinner label="Loading shops…" />
        ) : shops.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
            <p className="text-3xl">🏪</p>
            <p className="mt-2 font-medium">No shops yet</p>
            <p className="mt-1 text-sm text-stone-600">
              Invite your first shop with a username, PIN and WhatsApp number.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {shops.map((shop) => (
              <ShopCard key={shop.id} shop={shop} onChanged={() => void load(search.trim())} />
            ))}
          </div>
        )}
      </main>

      <InviteShopModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        onInvited={() => {
          setInviteOpen(false)
          void load(search.trim())
        }}
      />
    </div>
  )
}
