import { useState } from 'react'
import { QrPanel } from '../../components/QrPanel'
import { Alert, Badge, Button, Field, Input, Modal, Textarea } from '../../components/ui'
import { storefrontUrl } from '../../lib/config'
import { callFn, errorMessage } from '../../lib/functions'
import type { AdminShop } from '../../lib/types'

export default function ShopCard({ shop, onChanged }: { shop: AdminShop; onChanged: () => void }) {
  const [qrOpen, setQrOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggleSuspended() {
    const next = !shop.is_suspended
    if (!window.confirm(next ? `Suspend ${shop.name}? Its storefront will stop taking orders.` : `Reactivate ${shop.name}?`)) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await callFn('admin', { action: 'update_shop', shop_id: shop.id, suspended: next })
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-stone-900">{shop.name}</p>
          <p className="truncate text-xs text-stone-500">@{shop.username} · {shop.whatsapp_number}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {shop.is_suspended && <Badge tone="red">Suspended</Badge>}
          {shop.is_open ? <Badge tone="green">Open</Badge> : <Badge tone="amber">Closed</Badge>}
        </div>
      </div>

      <a
        href={storefrontUrl(shop.slug)}
        target="_blank"
        rel="noreferrer"
        className="mt-1 block break-all text-xs text-teal-800 underline"
      >
        {storefrontUrl(shop.slug)}
      </a>

      {error && <div className="mt-2"><Alert>{error}</Alert></div>}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" className="!min-h-9 px-3 py-1 text-xs" onClick={() => setQrOpen(true)}>
          QR
        </Button>
        <Button variant="secondary" className="!min-h-9 px-3 py-1 text-xs" onClick={() => setEditOpen(true)}>
          Edit
        </Button>
        <Button variant="secondary" className="!min-h-9 px-3 py-1 text-xs" onClick={() => setPinOpen(true)}>
          Reset PIN
        </Button>
        <Button
          variant={shop.is_suspended ? 'primary' : 'danger'}
          className="!min-h-9 px-3 py-1 text-xs"
          disabled={busy}
          onClick={() => void toggleSuspended()}
        >
          {shop.is_suspended ? 'Reactivate' : 'Suspend'}
        </Button>
      </div>

      <Modal open={qrOpen} title={`QR code — ${shop.name}`} onClose={() => setQrOpen(false)}>
        <QrPanel slug={shop.slug} shopName={shop.name} phone={shop.whatsapp_number} />
      </Modal>

      {editOpen && (
        <EditShopModal
          shop={shop}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false)
            onChanged()
          }}
        />
      )}

      {pinOpen && (
        <ResetPinModal
          shop={shop}
          onClose={() => setPinOpen(false)}
          onSaved={() => {
            setPinOpen(false)
            onChanged()
          }}
        />
      )}
    </article>
  )
}

function EditShopModal({ shop, onClose, onSaved }: { shop: AdminShop; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(shop.name)
  const [username, setUsername] = useState(shop.username)
  const [whatsapp, setWhatsapp] = useState(shop.whatsapp_number)
  const [address, setAddress] = useState(shop.address ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await callFn('admin', {
        action: 'update_shop',
        shop_id: shop.id,
        name: name.trim(),
        username: username.trim().toLowerCase(),
        whatsapp_number: whatsapp.replace(/[^0-9+]/g, ''),
        address: address.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title="Edit shop" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Shop name">
          <Input value={name} onChange={(event) => setName(event.target.value)} required />
        </Field>
        <Field label="Username" hint="Changing this also changes the owner's login username.">
          <Input
            value={username}
            onChange={(event) => setUsername(event.target.value.toLowerCase())}
            autoCapitalize="none"
            required
          />
        </Field>
        <Field label="Owner WhatsApp number">
          <Input value={whatsapp} onChange={(event) => setWhatsapp(event.target.value)} inputMode="tel" required />
        </Field>
        <Field label="Address">
          <Textarea value={address} onChange={(event) => setAddress(event.target.value)} rows={2} />
        </Field>
        <p className="text-xs text-stone-500">The storefront link and QR code do not change when you rename a shop.</p>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function ResetPinModal({ shop, onClose, onSaved }: { shop: AdminShop; onClose: () => void; onSaved: () => void }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (!/^\d{6}$/.test(pin)) {
      setError('The PIN must be exactly 6 digits.')
      return
    }
    setBusy(true)
    try {
      await callFn('admin', { action: 'reset_pin', shop_id: shop.id, pin })
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title={`Reset PIN — ${shop.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-stone-600">
          Sets a new PIN for <strong>@{shop.username}</strong> and clears any lockout. Share it on WhatsApp and ask them to
          change it after logging in.
        </p>
        <Field label="New 6-digit PIN">
          <Input
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            placeholder="••••••"
            required
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={busy}>
            {busy ? 'Resetting…' : 'Reset PIN'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
