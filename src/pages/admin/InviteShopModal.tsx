import { useState } from 'react'
import { QrPanel } from '../../components/QrPanel'
import { Alert, Button, Field, Input, Modal, Textarea } from '../../components/ui'
import { callFn, errorMessage } from '../../lib/functions'
import type { AdminShop } from '../../lib/types'
import { inviteMessage, waLink } from '../../lib/whatsapp'

type InviteResult = {
  shopName: string
  username: string
  pin: string
  slug: string
  whatsapp: string
}

export default function InviteShopModal({
  open,
  onClose,
  onInvited,
}: {
  open: boolean
  onClose: () => void
  onInvited: () => void
}) {
  const [shopName, setShopName] = useState('')
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [whatsapp, setWhatsapp] = useState('+91')
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<InviteResult | null>(null)

  function reset() {
    setShopName('')
    setUsername('')
    setPin('')
    setWhatsapp('+91')
    setAddress('')
    setError('')
    setResult(null)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    const cleanUsername = username.trim().toLowerCase()
    if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
      setError('Username: 3-30 lowercase letters, numbers, dot or dash.')
      return
    }
    if (!/^\d{6}$/.test(pin)) {
      setError('PIN must be exactly 6 digits.')
      return
    }
    const number = normaliseNumber(whatsapp)
    if (!/^\+[1-9][0-9]{7,14}$/.test(number)) {
      setError('WhatsApp number needs a country code, e.g. +919876543210.')
      return
    }

    setBusy(true)
    try {
      const data = await callFn<{ shop: AdminShop }>('admin', {
        action: 'invite_shop',
        shop_name: shopName.trim(),
        username: cleanUsername,
        pin,
        whatsapp_number: number,
        address: address.trim() || null,
      })
      setResult({ shopName: data.shop.name, username: data.shop.username, pin, slug: data.shop.slug, whatsapp: number })
      onInvited()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      title={result ? 'Shop created' : 'Invite a shop'}
      onClose={() => {
        reset()
        onClose()
      }}
    >
      {result ? (
        <div className="space-y-4">
          <Alert tone="green">
            {result.shopName} is live. Storefront link and QR are ready.
          </Alert>

          <QrPanel slug={result.slug} shopName={result.shopName} phone={result.whatsapp} />

          <div className="rounded-xl bg-stone-100 p-3 text-sm">
            <p>
              Username: <strong>{result.username}</strong>
            </p>
            <p>
              PIN: <strong>{result.pin}</strong>
            </p>
          </div>

          <a
            href={waLink(
              result.whatsapp,
              inviteMessage({
                shopName: result.shopName,
                username: result.username,
                pin: result.pin,
                slug: result.slug,
              }),
            )}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"
          >
            💬 Send invite on WhatsApp
          </a>

          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              reset()
              onClose()
            }}
          >
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Shop name">
            <Input value={shopName} onChange={(event) => setShopName(event.target.value)} placeholder="Ramesh Tiffin Centre" required />
          </Field>
          <Field label="Owner username" hint="Lowercase, unique. The owner logs in with this.">
            <Input
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
              autoCapitalize="none"
              placeholder="ramesh-tiffin"
              required
            />
          </Field>
          <Field label="6-digit PIN">
            <Input
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              placeholder="••••••"
              required
            />
          </Field>
          <Field label="Owner WhatsApp number" hint="Country code required. +91 by default.">
            <Input value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} inputMode="tel" required />
          </Field>
          <Field label="Address (optional)">
            <Textarea value={address} onChange={(event) => setAddress(event.target.value)} rows={2} />
          </Field>

          {error && <Alert>{error}</Alert>}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => {
                reset()
                onClose()
              }}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={busy}>
              {busy ? 'Creating…' : 'Create shop'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function normaliseNumber(value: string): string {
  const cleaned = value.replace(/[^0-9+]/g, '')
  if (cleaned.startsWith('+')) return cleaned
  if (cleaned.length === 10) return `+91${cleaned}`
  if (cleaned.length === 11 && cleaned.startsWith('0')) return `+91${cleaned.slice(1)}`
  return `+${cleaned.replace(/^\+/, '')}`
}
