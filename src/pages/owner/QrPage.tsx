import { Copy, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { QrPanel } from '../../components/QrPanel'
import { Alert, Button } from '../../components/ui'
import { storefrontUrl } from '../../lib/config'
import { shareMenuLink } from '../../lib/whatsapp'
import { useShop } from '../../owner/ShopContext'

export default function QrPage() {
  const { shop } = useShop()
  const [copied, setCopied] = useState(false)
  if (!shop) return null

  async function copy() {
    try {
      await navigator.clipboard.writeText(storefrontUrl(shop!.slug))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Your QR code</h1>
        <p className="text-sm text-stone-600">
          Print the poster and put it on your counter. Customers scan it to see the menu and order.
        </p>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-4">
        <QrPanel slug={shop.slug} shopName={shop.name} phone={shop.whatsapp_number} />
      </div>

      <a
        href={shareMenuLink(shop)}
        target="_blank"
        rel="noreferrer"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-base font-semibold text-white"
      >
        <MessageCircle size={18} aria-hidden /> Share menu on WhatsApp
      </a>

      <Button variant="secondary" className="w-full" onClick={copy}>
        {copied ? (
          'Link copied'
        ) : (
          <>
            <Copy size={16} aria-hidden /> Copy storefront link
          </>
        )}
      </Button>

      <p className="px-1 text-center text-xs text-stone-500">
        Send it to your customer WhatsApp groups — they can order without installing anything.
      </p>

      <p className="px-1 text-center text-xs text-stone-500">
        Tip: use your browser menu → <span className="font-semibold">Add to Home Screen</span> to open your shop like an app.
      </p>

      <Alert tone="amber">
        Keep this poster visible. If you rename the shop, the QR code keeps working — the link never changes.
      </Alert>
    </div>
  )
}
