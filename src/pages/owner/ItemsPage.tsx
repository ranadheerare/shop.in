import { Camera, ImagePlus } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, EmptyState, Field, Input, Modal, Select, Textarea } from '../../components/ui'
import { errorMessage } from '../../lib/functions'
import { uploadShopPhoto } from '../../lib/image'
import { supabase } from '../../lib/supabase'
import type { Item } from '../../lib/types'
import { useToast } from '../../lib/toast'
import { money } from '../../lib/whatsapp'
import { useShop } from '../../owner/ShopContext'

type Draft = {
  id?: string
  name: string
  emoji: string
  price: string
  category: string
  description: string
  photo_url: string | null
  is_available: boolean
}

const EMPTY_DRAFT: Draft = {
  name: '',
  emoji: '',
  price: '',
  category: 'General',
  description: '',
  photo_url: null,
  is_available: true,
}

export default function ItemsPage() {
  const { shop } = useShop()
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [query, setQuery] = useState('')
  const [soldOutOnly, setSoldOutOnly] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    if (!shop) return
    const { data, error: loadError } = await supabase
      .from('shop_items')
      .select('*')
      .eq('shop_id', shop.id)
      .order('category')
      .order('name')
    if (loadError) setError(loadError.message)
    setItems((data as Item[]) ?? [])
    setLoading(false)
  }, [shop])

  useEffect(() => {
    void load()
  }, [load])

  const categories = useMemo(
    () => Array.from(new Set(items.map((item) => item.category))).sort(),
    [items],
  )

  const soldOutCount = items.filter((item) => !item.is_available).length
  const showFilters = items.length > 8
  const needle = query.trim().toLowerCase()

  const visibleItems = useMemo(
    () =>
      items.filter((item) => {
        if (soldOutOnly && item.is_available) return false
        if (!needle) return true
        return (
          item.name.toLowerCase().includes(needle) ||
          item.category.toLowerCase().includes(needle) ||
          (item.description ?? '').toLowerCase().includes(needle)
        )
      }),
    [items, needle, soldOutOnly],
  )

  const visibleCategories = useMemo(
    () => Array.from(new Set(visibleItems.map((item) => item.category))).sort(),
    [visibleItems],
  )

  async function toggleAvailability(item: Item) {
    setItems((current) =>
      current.map((entry) => (entry.id === item.id ? { ...entry, is_available: !entry.is_available } : entry)),
    )
    const { error: updateError } = await supabase
      .from('shop_items')
      .update({ is_available: !item.is_available })
      .eq('id', item.id)
    if (updateError) {
      setError(updateError.message)
      void load()
    }
  }

  if (loading) return <ItemsSkeleton />

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Menu items</h1>
          <p className="text-sm text-stone-600">
            {items.length} item{items.length === 1 ? '' : 's'}
            {items.filter((item) => !item.is_available).length > 0 &&
              ` · ${items.filter((item) => !item.is_available).length} sold out`}
          </p>
        </div>
        <Button onClick={() => setDraft({ ...EMPTY_DRAFT, category: categories[0] ?? 'General' })}>
          + Add item
        </Button>
      </div>

      {showFilters && (
        <div className="space-y-2">
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search your items…"
            aria-label="Search your items"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSoldOutOnly((value) => !value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                soldOutOnly
                  ? 'border-teal-700 bg-teal-700 text-white'
                  : 'border-stone-300 bg-white text-stone-700'
              }`}
            >
              Sold out only{soldOutCount > 0 ? ` (${soldOutCount})` : ''}
            </button>
            {(query || soldOutOnly) && (
              <button
                className="text-xs font-semibold text-stone-500 underline"
                onClick={() => {
                  setQuery('')
                  setSoldOutOnly(false)
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {error && <Alert>{error}</Alert>}

      {items.length > 0 && visibleItems.length === 0 && (
        <EmptyState emoji="🔍" title="No items match">
          Nothing here for “{query}”{soldOutOnly ? ' in sold out items' : ''}. Clear the filters to see the whole menu.
        </EmptyState>
      )}

      {items.length === 0 ? (
        <EmptyState emoji="🍽️" title="No items yet">
          Add your first dish or product. Customers see these on your QR storefront.
        </EmptyState>
      ) : (
        visibleCategories.map((category) => (
          <section key={category} className="space-y-2">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-stone-500">{category}</h2>
            {visibleItems
              .filter((item) => item.category === category)
              .map((item) => (
                <article
                  key={item.id}
                  className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                >
                  <div
                    className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100 text-2xl ${
                      item.is_available ? '' : 'opacity-40'
                    }`}
                  >
                    {item.photo_url ? (
                      <img src={item.photo_url} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <span>{item.emoji || '🍽️'}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`truncate font-semibold ${item.is_available ? 'text-stone-900' : 'text-stone-500'}`}>
                          {item.name}
                        </p>
                        <p className="text-sm text-stone-600">{money(item.price)}</p>
                      </div>
                      <AvailabilitySwitch
                        available={item.is_available}
                        onToggle={() => void toggleAvailability(item)}
                        name={item.name}
                      />
                    </div>
                    {item.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-stone-500">{item.description}</p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        className="inline-flex min-h-9 items-center rounded-lg border border-stone-300 px-3 text-xs font-semibold text-stone-700 active:bg-stone-100"
                        onClick={() => setDraft(toDraft(item))}
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                </article>
              ))}
          </section>
        ))
      )}

      {draft && shop && (
        <ItemForm
          key={draft.id ?? 'new'}
          shopId={shop.id}
          draft={draft}
          categories={categories}
          onClose={() => setDraft(null)}
          onSaved={(message) => {
            setDraft(null)
            setError('')
            toast.show(message)
            void load()
          }}
        />
      )}
    </div>
  )
}

function ItemsSkeleton() {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="h-5 w-28 animate-pulse rounded bg-stone-200" />
        <div className="h-11 w-28 animate-pulse rounded-xl bg-stone-200" />
      </div>
      <div className="h-11 w-full animate-pulse rounded-xl bg-stone-100" />
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3">
          <div className="h-16 w-16 animate-pulse rounded-xl bg-stone-100" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-32 animate-pulse rounded bg-stone-200" />
            <div className="h-3 w-14 animate-pulse rounded bg-stone-100" />
          </div>
          <div className="h-11 w-14 animate-pulse rounded-xl bg-stone-100" />
        </div>
      ))}
    </div>
  )
}

/** One tap marks an item sold out (hidden from the storefront) and back. */
function AvailabilitySwitch({
  available,
  onToggle,
  name,
}: {
  available: boolean
  onToggle: () => void
  name: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={available}
      aria-label={`${name}: ${available ? 'in stock, tap to mark sold out' : 'sold out, tap to mark in stock'}`}
      onClick={onToggle}
      className="flex w-14 shrink-0 flex-col items-center gap-0.5 rounded-xl py-0.5"
    >
      <span
        className={`relative h-6 w-11 rounded-full transition-colors ${
          available ? 'bg-teal-600' : 'bg-stone-300'
        }`}
      >
        <span
          className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            available ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </span>
      <span
        className={`text-[10px] font-semibold leading-tight ${
          available ? 'text-teal-800' : 'text-stone-500'
        }`}
      >
        {available ? 'In stock' : 'Sold out'}
      </span>
    </button>
  )
}

function toDraft(item: Item): Draft {
  return {
    id: item.id,
    name: item.name,
    emoji: item.emoji ?? '',
    price: String(item.price),
    category: item.category,
    description: item.description ?? '',
    photo_url: item.photo_url,
    is_available: item.is_available,
  }
}

function ItemForm({
  shopId,
  draft,
  categories,
  onClose,
  onSaved,
}: {
  shopId: string
  draft: Draft
  categories: string[]
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [form, setForm] = useState<Draft>(draft)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const cameraInput = useRef<HTMLInputElement>(null)
  const galleryInput = useRef<HTMLInputElement>(null)

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handlePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const url = await uploadShopPhoto(shopId, file)
      update('photo_url', url)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    const price = Number(form.price)
    if (!form.name.trim()) return setError('Give the item a name.')
    if (!Number.isFinite(price) || price < 0) return setError('Enter a valid price.')

    setBusy(true)
    const payload = {
      shop_id: shopId,
      name: form.name.trim(),
      emoji: form.emoji.trim() || null,
      price,
      category: form.category.trim() || 'General',
      description: form.description.trim() || null,
      photo_url: form.photo_url,
      is_available: form.is_available,
    }

    const { error: saveError } = form.id
      ? await supabase.from('shop_items').update(payload).eq('id', form.id)
      : await supabase.from('shop_items').insert(payload)

    setBusy(false)
    if (saveError) {
      setError(saveError.message)
      return
    }
    onSaved(form.id ? 'Item saved' : 'Item added')
  }

  async function deleteItem() {
    if (!form.id) return
    if (!window.confirm(`Delete "${form.name}"? This cannot be undone.`)) return
    setDeleting(true)
    setError('')
    const { error: deleteError } = await supabase.from('shop_items').delete().eq('id', form.id)
    setDeleting(false)
    if (deleteError) {
      setError(deleteError.message)
      return
    }
    onSaved('Item deleted')
  }

  return (
    <Modal open title={form.id ? 'Edit item' : 'Add item'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100 text-2xl">
            {form.photo_url ? (
              <img src={form.photo_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span>{form.emoji || '🍽️'}</span>
            )}
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => cameraInput.current?.click()} disabled={uploading}>
                <Camera size={16} aria-hidden /> Camera
              </Button>
              <Button type="button" variant="secondary" onClick={() => galleryInput.current?.click()} disabled={uploading}>
                <ImagePlus size={16} aria-hidden /> Gallery
              </Button>
              {form.photo_url && (
                <Button type="button" variant="ghost" onClick={() => update('photo_url', null)}>
                  Remove
                </Button>
              )}
            </div>
            <p className="text-xs text-stone-500">
              {uploading ? 'Compressing and uploading…' : 'Photos are resized to 800px and compressed before upload.'}
            </p>
          </div>
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handlePhoto}
          />
          <input ref={galleryInput} type="file" accept="image/*" className="hidden" onChange={handlePhoto} />
        </div>

        <Field label="Name">
          <Input
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Masala dosa"
            required
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (₹)">
            <Input
              value={form.price}
              onChange={(event) => update('price', event.target.value)}
              inputMode="decimal"
              placeholder="60"
              required
            />
          </Field>
          <Field label="Emoji" hint="Shown when there is no photo">
            <Input
              value={form.emoji}
              onChange={(event) => update('emoji', event.target.value.slice(0, 8))}
              placeholder="🥞"
            />
          </Field>
        </div>

        <Field label="Category">
          <Input
            value={form.category}
            onChange={(event) => update('category', event.target.value)}
            list="item-categories"
            placeholder="Breakfast"
          />
          <datalist id="item-categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
        </Field>

        <Field label="Short description">
          <Textarea
            value={form.description}
            onChange={(event) => update('description', event.target.value.slice(0, 200))}
            rows={2}
            placeholder="Crisp dosa with potato filling and chutney"
          />
        </Field>

        <Select
          value={form.is_available ? 'yes' : 'no'}
          onChange={(event) => update('is_available', event.target.value === 'yes')}
        >
          <option value="yes">Available on the storefront</option>
          <option value="no">Hide from storefront</option>
        </Select>

        {error && <Alert>{error}</Alert>}

        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1" disabled={busy || uploading || deleting}>
            {busy ? 'Saving…' : 'Save item'}
          </Button>
        </div>

        {form.id && (
          <button
            type="button"
            onClick={() => void deleteItem()}
            disabled={deleting}
            className="min-h-11 w-full rounded-xl text-sm font-semibold text-red-700 disabled:opacity-50"
          >
            {deleting ? 'Deleting…' : 'Delete this item'}
          </button>
        )}
      </form>
    </Modal>
  )
}
