import { useEffect, useState } from 'react'
import { storefrontUrl } from '../lib/config'
import { downloadDataUrl, printPoster, qrDataUrl } from '../lib/qr'
import { Button } from './ui'

export function QrPanel({
  slug,
  shopName,
  phone,
  compact = false,
}: {
  slug: string
  shopName: string
  phone?: string | null
  compact?: boolean
}) {
  const [image, setImage] = useState<string>('')
  const url = storefrontUrl(slug)

  useEffect(() => {
    let alive = true
    qrDataUrl(url, 640).then((data) => alive && setImage(data))
    return () => {
      alive = false
    }
  }, [url])

  const download = () => image && downloadDataUrl(image, `${slug}-qr.png`)
  const print = () => image && printPoster({ shopName, qrDataUrl: image, storefrontUrl: url, phone })

  return (
    <div className={compact ? 'text-center' : 'space-y-3 text-center'}>
      {image ? (
        <img
          src={image}
          alt={`QR code for ${shopName}`}
          className={`mx-auto rounded-xl border border-stone-200 bg-white p-2 ${compact ? 'h-44 w-44' : 'h-64 w-64'}`}
        />
      ) : (
        <div className={`mx-auto animate-pulse rounded-xl bg-stone-100 ${compact ? 'h-44 w-44' : 'h-64 w-64'}`} />
      )}
      <p className="break-all text-xs text-stone-500">{url}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="secondary" onClick={download} disabled={!image}>
          ⬇️ Download
        </Button>
        <Button onClick={print} disabled={!image}>
          🖨️ Print poster
        </Button>
      </div>
    </div>
  )
}
