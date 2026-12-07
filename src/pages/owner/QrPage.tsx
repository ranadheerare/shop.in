import { useState } from 'react'
import { QrPanel } from '../../components/QrPanel'
import { Alert, Button } from '../../components/ui'
import { storefrontUrl } from '../../lib/config'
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

      <Button variant="secondary" className="w-full" onClick={copy}>
        {copied ? '✅ Link copied' : '🔗 Copy storefront link'}
      </Button>

      <Alert tone="amber">
        Keep this poster visible. If you rename the shop, the QR code keeps working — the link never changes.
      </Alert>
    </div>
  )
}
