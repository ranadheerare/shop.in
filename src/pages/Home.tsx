import { ArrowRight, Store } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '../components/ui'

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 py-10">
      <div className="text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-700 text-white">
          <Store size={28} aria-hidden />
        </div>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-stone-900">Shop.in</h1>
        <p className="mt-1 text-sm text-stone-600">
          QR menus and WhatsApp orders for small shops.
        </p>
      </div>

      <div className="space-y-3">
        <Link to="/login" className="block">
          <Card className="flex items-center justify-between active:bg-stone-100">
            <div>
              <p className="font-semibold text-stone-900">Shop owner login</p>
              <p className="text-sm text-stone-600">Username and 6-digit PIN</p>
            </div>
            <ArrowRight size={18} className="text-stone-400" aria-hidden />
          </Card>
        </Link>
      </div>

      <p className="text-center text-xs text-stone-400">
        Customers scan a shop's QR code to order. No app, no login.
      </p>
    </main>
  )
}
