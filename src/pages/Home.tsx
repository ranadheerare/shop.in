import { Link } from 'react-router-dom'
import { Card } from '../components/ui'

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 py-10">
      <div className="text-center">
        <div className="text-4xl">🛍️</div>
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
            <span className="text-xl">→</span>
          </Card>
        </Link>
        <Link to="/admin" className="block">
          <Card className="flex items-center justify-between active:bg-stone-100">
            <div>
              <p className="font-semibold text-stone-900">Super admin</p>
              <p className="text-sm text-stone-600">Invite shops, reset PINs</p>
            </div>
            <span className="text-xl">→</span>
          </Card>
        </Link>
      </div>

      <p className="text-center text-xs text-stone-400">
        Customers scan a shop's QR code to order. No app, no login.
      </p>
    </main>
  )
}
