import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useShop } from '../owner/ShopContext'

/**
 * Shop open/closed. Saves the moment it is tapped and reverts if the write
 * fails. Used in the console top bar and in Settings, so the two can never
 * disagree or overwrite each other with a stale value.
 */
export function OpenSwitch({ variant = 'bar' }: { variant?: 'bar' | 'panel' }) {
  const { shop, refresh } = useShop()
  const [pending, setPending] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  if (!shop) return null
  const open = pending ?? shop.is_open

  async function toggle() {
    if (!shop || saving) return
    const next = !open
    setPending(next)
    setSaving(true)
    setError('')

    const { error: saveError } = await supabase.from('shops').update({ is_open: next }).eq('id', shop.id)
    if (saveError) {
      setPending(null)
      setError('Could not save. Check your connection.')
    } else {
      await refresh()
      setPending(null)
    }
    setSaving(false)
  }

  const track = (
    <span
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${open ? 'bg-brand-600' : 'bg-stone-300'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
          open ? 'left-[22px]' : 'left-0.5'
        }`}
      />
    </span>
  )

  if (variant === 'panel') {
    return (
      <div>
        <button
          type="button"
          role="switch"
          aria-checked={open}
          onClick={toggle}
          disabled={saving}
          className="flex w-full items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white px-4 py-3 text-left disabled:opacity-60"
        >
          <span>
            <span className="block text-sm font-medium text-stone-800">Shop is open</span>
            <span className="block text-xs text-stone-500">
              {open ? 'Customers can order right now' : 'Browsing only, ordering is off'}
            </span>
          </span>
          {track}
        </button>
        {error && <p className="mt-1 px-1 text-xs text-red-700">{error}</p>}
      </div>
    )
  }

  return (
    <div className="text-right">
      <button
        type="button"
        role="switch"
        aria-checked={open}
        aria-label={open ? 'Shop is open, tap to close' : 'Shop is closed, tap to open'}
        onClick={toggle}
        disabled={saving}
        className="flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-2.5 disabled:opacity-60"
      >
        {track}
        <span className={`text-xs font-semibold ${open ? 'text-brand-800' : 'text-stone-600'}`}>
          {saving ? 'Saving…' : open ? 'Open' : 'Closed'}
        </span>
      </button>
      {error && <p className="mt-1 max-w-40 text-[11px] leading-tight text-red-700">{error}</p>}
    </div>
  )
}
