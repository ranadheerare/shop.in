import { useState } from 'react'
import { OpenSwitch } from '../../components/OpenSwitch'
import { Alert, Button, Field, Input, Modal, Textarea, Toggle } from '../../components/ui'
import { storefrontUrl } from '../../lib/config'
import { callFn, errorMessage } from '../../lib/functions'
import { uploadShopPhoto } from '../../lib/image'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import { useShop } from '../../owner/ShopContext'

export default function SettingsPage() {
  const { shop, refresh } = useShop()
  const [form, setForm] = useState(() => ({
    name: shop?.name ?? '',
    whatsapp_number: shop?.whatsapp_number ?? '',
    address: shop?.address ?? '',
    logo_url: shop?.logo_url ?? '',
    delivery_enabled: shop?.delivery_enabled ?? false,
    delivery_fee: String(shop?.delivery_fee ?? 0),
    min_order: String(shop?.min_order ?? 0),
  }))
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pinOpen, setPinOpen] = useState(false)
  const toast = useToast()

  if (!shop) return null

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!shop) return

    const number = form.whatsapp_number.replace(/[^0-9+]/g, '')
    if (!/^\+[1-9][0-9]{7,14}$/.test(number)) {
      setError('WhatsApp number needs a country code, e.g. +919876543210.')
      return
    }
    const deliveryFee = Number(form.delivery_fee || 0)
    const minOrder = Number(form.min_order || 0)
    if (deliveryFee < 0 || minOrder < 0) {
      setError('Delivery fee and minimum order cannot be negative.')
      return
    }

    setSaving(true)
    const { error: saveError } = await supabase
      .from('shops')
      .update({
        name: form.name.trim(),
        whatsapp_number: number,
        address: form.address.trim() || null,
        logo_url: form.logo_url || null,
        delivery_enabled: form.delivery_enabled,
        delivery_fee: deliveryFee,
        min_order: minOrder,
      })
      .eq('id', shop.id)
    setSaving(false)

    if (saveError) {
      setError(saveError.message)
      return
    }
    await refresh()
    setNotice('Settings saved.')
    toast.show('Settings saved')
  }

  async function uploadLogo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !shop) return
    setUploading(true)
    setError('')
    try {
      set('logo_url', await uploadShopPhoto(shop.id, file))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold">Shop settings</h1>
        <p className="text-sm text-stone-600">These details appear on your storefront.</p>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Storefront link</p>
        <a
          href={storefrontUrl(shop.slug)}
          target="_blank"
          rel="noreferrer"
          className="mt-1 block break-all text-sm font-medium text-teal-800 underline"
        >
          {storefrontUrl(shop.slug)}
        </a>
        <p className="mt-1 text-xs text-stone-500">This link and the QR code stay the same if you rename the shop.</p>
      </div>

      <form onSubmit={save} className="space-y-4">
        <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100 text-xl">
            {form.logo_url ? <img src={form.logo_url} alt="" className="h-full w-full object-cover" /> : '🏪'}
          </div>
          <div className="space-y-1">
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-stone-300 px-3 text-sm font-semibold text-stone-800">
              {uploading ? 'Uploading…' : 'Change logo'}
              <input type="file" accept="image/*" className="hidden" onChange={uploadLogo} disabled={uploading} />
            </label>
            {form.logo_url && (
              <button type="button" className="ml-2 text-xs font-semibold text-red-700" onClick={() => set('logo_url', '')}>
                Remove
              </button>
            )}
          </div>
        </div>

        <Field label="Shop name">
          <Input value={form.name} onChange={(event) => set('name', event.target.value)} required />
        </Field>

        <Field label="WhatsApp number" hint="Orders and calls come to this number. Include the country code.">
          <Input
            value={form.whatsapp_number}
            onChange={(event) => set('whatsapp_number', event.target.value)}
            inputMode="tel"
            placeholder="+919876543210"
            required
          />
        </Field>

        <Field label="Address">
          <Textarea
            value={form.address}
            onChange={(event) => set('address', event.target.value)}
            rows={2}
            placeholder="Shop 4, Main Road, Kukatpally, Hyderabad"
          />
        </Field>

        <OpenSwitch variant="panel" />
        <Toggle
          label="Home delivery"
          checked={form.delivery_enabled}
          onChange={(next) => set('delivery_enabled', next)}
        />

        {form.delivery_enabled && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Delivery fee (₹)">
              <Input
                value={form.delivery_fee}
                onChange={(event) => set('delivery_fee', event.target.value)}
                inputMode="decimal"
              />
            </Field>
            <Field label="Minimum order (₹)">
              <Input
                value={form.min_order}
                onChange={(event) => set('min_order', event.target.value)}
                inputMode="decimal"
              />
            </Field>
          </div>
        )}

        {error && <Alert>{error}</Alert>}
        {notice && <Alert tone="green">{notice}</Alert>}

        <Button type="submit" className="w-full" disabled={saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </Button>
      </form>

      <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-4">
        <p className="text-sm font-semibold text-stone-900">Login PIN</p>
        <p className="text-xs text-stone-600">Change it whenever you like. You will need the current PIN.</p>
        <Button variant="secondary" className="w-full" onClick={() => setPinOpen(true)}>
          Change PIN
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => {
            void supabase.auth.signOut()
          }}
        >
          Sign out
        </Button>
      </div>

      {pinOpen && <ChangePinModal onClose={() => setPinOpen(false)} />}
    </div>
  )
}

function ChangePinModal({ onClose }: { onClose: () => void }) {
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin)) return setError('PINs must be 6 digits.')
    if (newPin !== confirmPin) return setError('The new PINs do not match.')
    if (newPin === currentPin) return setError('Choose a different PIN.')

    setBusy(true)
    try {
      await callFn('owner-change-pin', { current_pin: currentPin, new_pin: newPin })
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title="Change PIN" onClose={onClose}>
      {done ? (
        <div className="space-y-4">
          <Alert tone="green">PIN changed. Use the new PIN next time you log in.</Alert>
          <Button className="w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Current PIN">
            <Input
              value={currentPin}
              onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              type="password"
              required
            />
          </Field>
          <Field label="New PIN">
            <Input
              value={newPin}
              onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              type="password"
              required
            />
          </Field>
          <Field label="Confirm new PIN">
            <Input
              value={confirmPin}
              onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              type="password"
              required
            />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Saving…' : 'Change PIN'}
          </Button>
        </form>
      )}
    </Modal>
  )
}
