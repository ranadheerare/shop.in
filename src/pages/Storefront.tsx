import { CheckCircle2, MapPin, MessageCircle, Minus, Phone, Plus, Search, ShoppingBag, Store, Truck, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Alert, Button, Field, Input, Textarea } from '../components/ui'
import { cartCount, cartSubtotal, loadCart, saveCart } from '../lib/cart'
import type { CartLine } from '../lib/cart'
import { clearCustomer, loadCustomer, saveCustomer } from '../lib/customer'
import { errorMessage } from '../lib/functions'
import { supabase } from '../lib/supabase'
import type { Item, PlacedOrder, Shop } from '../lib/types'
import { money, orderMessage, waLink } from '../lib/whatsapp'

type ShopPublic = Pick<
  Shop,
  | 'id'
  | 'name'
  | 'slug'
  | 'logo_url'
  | 'is_open'
  | 'is_suspended'
  | 'delivery_enabled'
  | 'delivery_fee'
  | 'min_order'
  | 'whatsapp_number'
  | 'address'
>

type View = 'menu' | 'cart' | 'done'
type Customer = { name: string; phone: string; address: string | null; note: string | null }

const TILES = ['bg-tile-1', 'bg-tile-2', 'bg-tile-3', 'bg-tile-4', 'bg-tile-5']

function tileClass(seed: string): string {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TILES[hash % TILES.length]
}

const sectionId = (category: string) => `cat-${category.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`

export default function Storefront() {
  const { slug = '' } = useParams()
  const [shop, setShop] = useState<ShopPublic | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [view, setView] = useState<View>('menu')
  const [placed, setPlaced] = useState<{ order: PlacedOrder; customer: Customer } | null>(null)
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('')

  useEffect(() => {
    let alive = true
    async function load() {
      setLoading(true)
      const { data: shopData, error } = await supabase
        .from('shops')
        .select('id,name,slug,logo_url,is_open,is_suspended,delivery_enabled,delivery_fee,min_order,whatsapp_number,address')
        .eq('slug', slug.toLowerCase())
        .maybeSingle()

      if (!alive) return
      if (error || !shopData) {
        setLoadError('Shop not found. Please check the link or the QR code.')
        setLoading(false)
        return
      }

      const publicShop = shopData as ShopPublic
      setShop(publicShop)
      setCart(loadCart(publicShop.slug))

      const { data: itemRows } = await supabase
        .from('shop_items')
        .select('id,shop_id,name,emoji,price,category,description,photo_url,is_available')
        .eq('shop_id', publicShop.id)
        .eq('is_available', true)
        .order('category')
        .order('name')

      if (!alive) return
      setItems((itemRows as Item[]) ?? [])
      setLoading(false)
    }
    void load()
    return () => {
      alive = false
    }
  }, [slug])

  const updateCart = useCallback(
    (next: CartLine[]) => {
      setCart(next)
      if (shop) saveCart(shop.slug, next)
    },
    [shop],
  )

  const addItem = useCallback(
    (item: Item) => {
      const existing = cart.find((line) => line.item_id === item.id)
      if (existing) {
        updateCart(cart.map((line) => (line.item_id === item.id ? { ...line, quantity: line.quantity + 1 } : line)))
      } else {
        updateCart([
          ...cart,
          { item_id: item.id, name: item.name, emoji: item.emoji, price: item.price, quantity: 1 },
        ])
      }
    },
    [cart, updateCart],
  )

  function setQuantity(itemId: string, quantity: number) {
    if (quantity < 1) {
      updateCart(cart.filter((line) => line.item_id !== itemId))
      return
    }
    updateCart(cart.map((line) => (line.item_id === itemId ? { ...line, quantity } : line)))
  }

  const needle = query.trim().toLowerCase()

  const filtered = useMemo(() => {
    if (!needle) return items
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle) ||
        (item.description ?? '').toLowerCase().includes(needle),
    )
  }, [items, needle])

  const categories = useMemo(() => [...new Set(items.map((item) => item.category))], [items])
  // Highlight the first tab immediately, before the scroll spy reports in.
  const shownCategory = activeCategory || categories[0] || ''

  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>()
    for (const item of filtered) {
      const list = map.get(item.category) ?? []
      list.push(item)
      map.set(item.category, list)
    }
    return [...map.entries()]
  }, [filtered])

  // Opening the checkout or the confirmation starts at the top of the page.
  useEffect(() => {
    if (view === 'cart' || placed) window.scrollTo({ top: 0 })
  }, [view, placed])

  // Highlight the category currently under the sticky toolbar while scrolling.
  useEffect(() => {
    if (grouped.length === 0) return
    const sections = grouped
      .map(([category]) => document.getElementById(sectionId(category)))
      .filter((element): element is HTMLElement => Boolean(element))
    if (sections.length === 0) return

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        const first = visible[0]?.target as HTMLElement | undefined
        if (first?.dataset.category) setActiveCategory(first.dataset.category)
      },
      { rootMargin: '-150px 0px -55% 0px', threshold: 0 },
    )
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [grouped])

  function jumpTo(category: string) {
    setActiveCategory(category)
    document.getElementById(sectionId(category))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (loading) {
    return <MenuSkeleton />
  }

  if (loadError || !shop) {
    return (
      <main className="mx-auto max-w-md sm:max-w-2xl px-5 py-20 text-center">
        <p className="text-4xl">🔍</p>
        <h1 className="mt-3 text-lg font-semibold">{loadError || 'Shop not found'}</h1>
      </main>
    )
  }

  const count = cartCount(cart)
  const subtotal = cartSubtotal(cart)
  const acceptingOrders = shop.is_open && !shop.is_suspended
  const belowMinimum = shop.min_order > 0 && subtotal < shop.min_order
  const shortfall = Math.max(0, shop.min_order - subtotal)

  if (placed) {
    return (
      <Confirmation
        placed={placed.order}
        customer={placed.customer}
        onDone={() => {
          updateCart([])
          setPlaced(null)
          setView('menu')
        }}
      />
    )
  }

  return (
    <div className={view === 'menu' && count > 0 && acceptingOrders ? 'min-h-dvh pb-32' : 'min-h-dvh pb-10'}>
      <header className="bg-gradient-to-br from-brand-700 via-brand-800 to-brand-900 text-white">
        <div className="mx-auto max-w-md sm:max-w-2xl px-4 pb-4 pt-4">
          <div className="flex items-start gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/15 text-2xl ring-1 ring-white/25">
              {shop.logo_url ? (
                <img src={shop.logo_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <Store size={26} aria-hidden />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold leading-tight">{shop.name}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/85">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2 py-0.5 font-semibold text-white">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      shop.is_suspended ? 'bg-red-300' : shop.is_open ? 'bg-emerald-300' : 'bg-amber-300'
                    }`}
                    aria-hidden
                  />
                  {shop.is_suspended ? 'Unavailable' : shop.is_open ? 'Open now' : 'Closed'}
                </span>
                {shop.delivery_enabled && (
                  <span className="inline-flex items-center gap-1">
                    <Truck size={13} aria-hidden /> Delivery {money(shop.delivery_fee)}
                  </span>
                )}
                {shop.min_order > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <ShoppingBag size={13} aria-hidden /> Min {money(shop.min_order)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {shop.address && (
            <p className="mt-3 flex items-start gap-1.5 text-xs text-white/75">
              <MapPin size={13} className="mt-0.5 shrink-0" aria-hidden />
              <span>{shop.address}</span>
            </p>
          )}

          <a
            href={waLink(shop.whatsapp_number, `Hi ${shop.name},`)}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white/15 text-sm font-semibold ring-1 ring-white/25 active:bg-white/25"
          >
            <MessageCircle size={16} aria-hidden /> Message shop on WhatsApp
          </a>
        </div>
      </header>

      {view === 'cart' ? (
        <CheckoutView
          shop={shop}
          cart={cart}
          setQuantity={setQuantity}
          onBack={() => setView('menu')}
          onPlaced={(order, customer) => {
            setPlaced({ order, customer })
            setView('done')
          }}
        />
      ) : (
        <>
          <div className="sticky top-0 z-20 border-b border-stone-200 bg-stone-50/95 backdrop-blur">
            <div className="mx-auto max-w-md sm:max-w-2xl space-y-2 px-4 py-2.5">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search the menu…"
                  aria-label="Search the menu"
                  className="h-11 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-10 text-base text-stone-900 placeholder-stone-400 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
                />
                {query && (
                  <button
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-stone-400"
                  >
                    <X size={16} aria-hidden />
                  </button>
                )}
              </div>

              {categories.length > 0 && (
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
                  {categories.map((category) => {
                    const active = !needle && shownCategory === category
                    return (
                      <button
                        key={category}
                        onClick={() => {
                          if (needle) setQuery('')
                          jumpTo(category)
                        }}
                        className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-xs font-semibold transition ${
                          active
                            ? 'bg-brand-700 text-white'
                            : 'border border-stone-300 bg-white text-stone-700 active:bg-stone-100'
                        }`}
                      >
                        {category}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <main className="mx-auto max-w-md sm:max-w-2xl px-4 py-3">
            {!acceptingOrders && (
              <div className="mb-3">
                <Alert tone="amber">
                  {shop.is_suspended
                    ? 'This shop is temporarily unavailable. You can browse the menu but ordering is off.'
                    : 'This shop is closed right now. You can browse the menu but ordering is off.'}
                </Alert>
              </div>
            )}

            {items.length === 0 && (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
                <p className="text-3xl">🍽️</p>
                <p className="mt-2 font-medium">The menu is being updated</p>
                <p className="mt-1 text-sm text-stone-600">Please check back in a little while.</p>
              </div>
            )}

            {needle && filtered.length === 0 && (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
                <p className="text-2xl">🔍</p>
                <p className="mt-2 font-medium">Nothing matches “{query.trim()}”</p>
                <p className="mt-1 text-sm text-stone-600">Try a shorter word, or browse the full menu.</p>
                <Button variant="secondary" className="mt-4" onClick={() => setQuery('')}>
                  Show everything
                </Button>
              </div>
            )}

            {grouped.map(([category, list]) => {
              const photoGrid = list.every((item) => item.photo_url)
              return (
                <section
                  key={category}
                  id={sectionId(category)}
                  data-category={category}
                  className="mb-5 scroll-mt-28"
                >
                  <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
                    {category}
                  </h2>

                  {photoGrid ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {list.map((item) => {
                        const line = cart.find((entry) => entry.item_id === item.id)
                        return (
                          <article
                            key={item.id}
                            className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm"
                          >
                            <div className="aspect-square bg-stone-100">
                              <img
                                src={item.photo_url ?? ''}
                                alt={item.name}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            </div>
                            <div className="p-2.5">
                              <p className="truncate text-sm font-semibold text-stone-900">{item.name}</p>
                              <p className="text-sm font-semibold text-brand-800">{money(item.price)}</p>
                              <div className="mt-2">
                                <AddControl
                                  item={item}
                                  line={line}
                                  onAdd={() => addItem(item)}
                                  onChange={(quantity) => setQuantity(item.id, quantity)}
                                  disabled={!acceptingOrders}
                                  block
                                />
                              </div>
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {list.map((item) => {
                        const line = cart.find((entry) => entry.item_id === item.id)
                        return (
                          <article
                            key={item.id}
                            className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-2.5 shadow-sm"
                          >
                            <div
                              className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl ${
                                item.photo_url ? 'bg-stone-100' : tileClass(item.name)
                              }`}
                            >
                              {item.photo_url ? (
                                <img
                                  src={item.photo_url}
                                  alt={item.name}
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <span className="text-2xl" aria-hidden>
                                  {item.emoji || '🍽️'}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold leading-tight text-stone-900">
                                {item.name}
                              </p>
                              <p className="text-sm font-semibold text-brand-800">{money(item.price)}</p>
                              {item.description && (
                                <p className="truncate text-xs text-stone-500">{item.description}</p>
                              )}
                            </div>
                            <div className="shrink-0">
                              <AddControl
                                item={item}
                                line={line}
                                onAdd={() => addItem(item)}
                                onChange={(quantity) => setQuantity(item.id, quantity)}
                                disabled={!acceptingOrders}
                              />
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </main>
        </>
      )}

      {view === 'menu' && count > 0 && acceptingOrders && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
          <div className="mx-auto flex max-w-md sm:max-w-2xl items-center justify-between gap-3">
            <div className="min-w-0">
              {belowMinimum ? (
                <>
                  <p className="text-sm font-semibold text-amber-900">Add {money(shortfall)} more to order</p>
                  <p className="text-xs text-stone-500">
                    Minimum {money(shop.min_order)} · {count} in cart
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-stone-900">
                    {count} item{count === 1 ? '' : 's'} · {money(subtotal)}
                  </p>
                  <p className="text-xs text-stone-500">Pay cash on pickup or delivery</p>
                </>
              )}
            </div>
            <Button onClick={() => setView('cart')}>View cart</Button>
          </div>
        </div>
      )}
    </div>
  )
}

function AddControl({
  item,
  line,
  onAdd,
  onChange,
  disabled,
  block = false,
}: {
  item: Item
  line: CartLine | undefined
  onAdd: () => void
  onChange: (quantity: number) => void
  disabled: boolean
  block?: boolean
}) {
  if (!line) {
    return (
      <button
        onClick={onAdd}
        disabled={disabled}
        aria-label={`Add ${item.name}`}
        className={`inline-flex h-11 items-center justify-center rounded-xl border border-brand-700 bg-white px-4 text-sm font-semibold text-brand-800 transition active:bg-brand-50 disabled:opacity-50 ${
          block ? 'w-full' : ''
        }`}
      >
        Add
      </button>
    )
  }

  return (
    <div
      className={`inline-flex h-11 items-center justify-between rounded-xl border border-brand-700 bg-brand-50 ${
        block ? 'w-full' : ''
      }`}
    >
      <button
        onClick={() => onChange(line.quantity - 1)}
        aria-label={`Remove one ${item.name}`}
        className="flex h-11 w-11 items-center justify-center text-brand-800"
      >
        <Minus size={16} aria-hidden />
      </button>
      <span className="min-w-6 text-center text-sm font-semibold text-brand-900">{line.quantity}</span>
      <button
        onClick={() => onChange(line.quantity + 1)}
        disabled={disabled || line.quantity >= 20}
        aria-label={`Add one more ${item.name}`}
        className="flex h-11 w-11 items-center justify-center text-brand-800 disabled:opacity-40"
      >
        <Plus size={16} aria-hidden />
      </button>
    </div>
  )
}

function MenuSkeleton() {
  return (
    <div className="min-h-dvh">
      <div className="bg-gradient-to-br from-brand-700 to-brand-900 px-4 pb-5 pt-4">
        <div className="mx-auto flex max-w-md sm:max-w-2xl items-start gap-3">
          <div className="h-14 w-14 shrink-0 animate-pulse rounded-2xl bg-white/20" />
          <div className="flex-1 space-y-2 pt-1">
            <div className="h-5 w-40 animate-pulse rounded bg-white/25" />
            <div className="h-3 w-24 animate-pulse rounded bg-white/20" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-md sm:max-w-2xl space-y-2 px-4 py-4">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-2.5">
            <div className="h-14 w-14 animate-pulse rounded-xl bg-stone-100" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-32 animate-pulse rounded bg-stone-200" />
              <div className="h-3 w-16 animate-pulse rounded bg-stone-100" />
            </div>
            <div className="h-11 w-16 animate-pulse rounded-xl bg-stone-100" />
          </div>
        ))}
      </div>
    </div>
  )
}

function CheckoutView({
  shop,
  cart,
  setQuantity,
  onBack,
  onPlaced,
}: {
  shop: ShopPublic
  cart: CartLine[]
  setQuantity: (itemId: string, quantity: number) => void
  onBack: () => void
  onPlaced: (order: PlacedOrder, customer: Customer) => void
}) {
  const saved = loadCustomer()
  const [name, setName] = useState(saved.name)
  const [phone, setPhone] = useState(saved.phone)
  const [fulfillment, setFulfillment] = useState<'pickup' | 'delivery'>(
    shop.delivery_enabled ? 'delivery' : 'pickup',
  )
  const [address, setAddress] = useState(saved.address)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const subtotal = cartSubtotal(cart)
  const deliveryFee = fulfillment === 'delivery' ? shop.delivery_fee : 0
  const total = subtotal + deliveryFee
  const belowMinimum = shop.min_order > 0 && subtotal < shop.min_order

  async function placeOrder(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    const cleanPhone = phone.replace(/[^0-9]/g, '')
    if (!name.trim()) return setError('Please enter your name.')
    if (cleanPhone.length < 10) return setError('Please enter a 10-digit mobile number.')
    if (fulfillment === 'delivery' && address.trim().length < 5) {
      return setError('Please enter your address for delivery.')
    }
    if (belowMinimum) {
      return setError(`Minimum order is ${money(shop.min_order)}. Please add a little more.`)
    }
    if (cart.length === 0) return setError('Your cart is empty.')

    setBusy(true)
    const { data, error: rpcError } = await supabase.rpc('create_order', {
      p_shop_slug: shop.slug,
      p_customer_name: name.trim(),
      p_customer_phone: cleanPhone,
      p_fulfillment: fulfillment,
      p_address: fulfillment === 'delivery' ? address.trim() : null,
      p_note: note.trim() || null,
      p_items: cart.map((line) => ({ item_id: line.item_id, quantity: line.quantity })),
    })
    setBusy(false)

    if (rpcError) {
      setError(errorMessage(rpcError))
      return
    }

    // Remember them for next time; storage failures are swallowed inside.
    saveCustomer({ name: name.trim(), phone: cleanPhone, address: address.trim() })

    onPlaced(data as PlacedOrder, {
      name: name.trim(),
      phone: cleanPhone,
      address: fulfillment === 'delivery' ? address.trim() : null,
      note: note.trim() || null,
    })
  }

  return (
    <main className="mx-auto max-w-md sm:max-w-2xl px-4 py-4">
      <button onClick={onBack} className="mb-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand-800">
        ← Back to menu
      </button>

      <h2 className="text-lg font-semibold">Your order</h2>
      <div className="mt-2 space-y-2 rounded-2xl border border-stone-200 bg-white p-3">
        {cart.length === 0 && <p className="text-sm text-stone-500">Your cart is empty.</p>}
        {cart.map((line) => (
          <div key={line.item_id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm">
              {line.emoji ? `${line.emoji} ` : ''}
              {line.name}
            </span>
            <div className="inline-flex items-center rounded-lg border border-stone-300">
              <button
                className="flex h-11 w-11 items-center justify-center text-stone-700"
                onClick={() => setQuantity(line.item_id, line.quantity - 1)}
                aria-label={`Remove one ${line.name}`}
              >
                <Minus size={16} aria-hidden />
              </button>
              <span className="w-6 text-center text-sm font-semibold">{line.quantity}</span>
              <button
                className="flex h-11 w-11 items-center justify-center text-stone-700 disabled:opacity-40"
                onClick={() => setQuantity(line.item_id, line.quantity + 1)}
                disabled={line.quantity >= 20}
                aria-label={`Add one more ${line.name}`}
              >
                <Plus size={16} aria-hidden />
              </button>
            </div>
            <span className="w-16 text-right text-sm font-medium">{money(line.price * line.quantity)}</span>
          </div>
        ))}
        <div className="flex justify-between border-t border-dashed border-stone-200 pt-2 text-sm">
          <span className="text-stone-600">Subtotal</span>
          <span className="font-medium">{money(subtotal)}</span>
        </div>
        {fulfillment === 'delivery' && (
          <div className="flex justify-between text-sm">
            <span className="text-stone-600">Delivery</span>
            <span className="font-medium">{money(deliveryFee)}</span>
          </div>
        )}
        <div className="flex justify-between text-base font-semibold">
          <span>Total</span>
          <span>{money(total)}</span>
        </div>
      </div>

      <form onSubmit={placeOrder} className="mt-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Your details</p>
          <button
            type="button"
            className="text-xs font-semibold text-stone-500 underline"
            onClick={() => {
              clearCustomer()
              setName('')
              setPhone('')
              setAddress('')
            }}
          >
            Clear my details
          </button>
        </div>

        <Field label="Your name">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            placeholder="Ravi Kumar"
            required
          />
        </Field>
        <Field label="Mobile number" hint="The shop may call or WhatsApp you about this order.">
          <Input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            inputMode="tel"
            autoComplete="tel"
            placeholder="98765 43210"
            required
          />
        </Field>

        {shop.delivery_enabled ? (
          <div>
            <p className="mb-1 text-sm font-medium text-stone-700">How do you want it?</p>
            <div className="grid grid-cols-2 gap-2">
              {(['delivery', 'pickup'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setFulfillment(option)}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold ${
                    fulfillment === option
                      ? 'border-brand-700 bg-brand-50 text-brand-900'
                      : 'border-stone-300 bg-white text-stone-700'
                  }`}
                >
                  {option === 'delivery' ? (
                    <>
                      <Truck size={16} aria-hidden /> Delivery {money(shop.delivery_fee)}
                    </>
                  ) : (
                    <>
                      <Store size={16} aria-hidden /> Pickup
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Alert tone="amber">Pickup only — this shop does not deliver.</Alert>
        )}

        {fulfillment === 'delivery' && (
          <Field label="Delivery address">
            <Textarea
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              rows={2}
              autoComplete="street-address"
              placeholder="Flat 3B, Sai Residency, Kukatpally"
              required
            />
          </Field>
        )}

        <Field label="Note for the shop (optional)">
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value.slice(0, 300))}
            rows={2}
            placeholder="Less spicy, extra chutney"
          />
        </Field>

        <div className="rounded-xl bg-stone-100 px-3 py-3 text-sm text-stone-700">
          💵 Pay <strong>{money(total)}</strong> by cash {fulfillment === 'delivery' ? 'on delivery' : 'at pickup'}.
        </div>

        {belowMinimum && (
          <Alert tone="amber">
            Minimum order is {money(shop.min_order)}. Add {money(shop.min_order - subtotal)} more to continue.
          </Alert>
        )}

        {error && <Alert>{error}</Alert>}

        <Button type="submit" className="w-full" disabled={busy || cart.length === 0 || belowMinimum}>
          {busy ? 'Placing order…' : `Place order · ${money(total)}`}
        </Button>
      </form>
    </main>
  )
}

function Confirmation({
  placed,
  customer,
  onDone,
}: {
  placed: PlacedOrder
  customer: Customer
  onDone: () => void
}) {
  const message = orderMessage(placed, customer)

  return (
    <main className="mx-auto max-w-md sm:max-w-2xl px-4 py-10">
      <div className="text-center">
        <CheckCircle2 size={52} className="mx-auto text-emerald-600" aria-hidden />
        <h1 className="mt-3 text-xl font-bold">Order placed</h1>
        <p className="mt-1 text-sm text-stone-600">
          Your order number is <strong className="text-stone-900">#{placed.order_number}</strong>
        </p>
        <p className="mt-1 text-sm font-semibold">{money(placed.total)}</p>
      </div>

      <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
          Send to {placed.shop.name}
        </p>
        <p className="mt-1 text-sm text-stone-600">
          Send the order on WhatsApp so the shop sees it instantly.
        </p>
        <a
          href={waLink(placed.shop.whatsapp_number, message)}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"
        >
          <MessageCircle size={16} aria-hidden /> Send on WhatsApp
        </a>
        <a
          href={`tel:${placed.shop.whatsapp_number.replace(/[^0-9+]/g, '')}`}
          className="mt-2 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 text-sm font-semibold text-stone-800"
        >
          <Phone size={16} aria-hidden /> Call the shop
        </a>
      </div>

      <div className="mt-4 rounded-2xl bg-stone-100 p-4 text-sm text-stone-700">
        <p className="font-semibold">Order summary</p>
        {placed.items.map((item) => (
          <div key={item.item_id} className="mt-1 flex justify-between">
            <span>
              {item.emoji ? `${item.emoji} ` : ''}
              {item.name} ×{item.quantity}
            </span>
            <span>{money(item.unit_price * item.quantity)}</span>
          </div>
        ))}
        <div className="mt-1 flex justify-between border-t border-stone-300 pt-1 font-semibold">
          <span>{placed.fulfillment === 'delivery' ? 'Delivery total' : 'Pickup total'}</span>
          <span>{money(placed.total)}</span>
        </div>
      </div>

      <Button variant="secondary" className="mt-4 w-full" onClick={onDone}>
        Order something else
      </Button>
    </main>
  )
}
