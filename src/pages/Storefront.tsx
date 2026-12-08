import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Alert, Badge, Button, Field, Input, Spinner, Textarea } from '../components/ui'
import { cartCount, cartSubtotal, loadCart, saveCart } from '../lib/cart'
import type { CartLine } from '../lib/cart'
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

export default function Storefront() {
  const { slug = '' } = useParams()
  const [shop, setShop] = useState<ShopPublic | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [view, setView] = useState<View>('menu')
  const [query, setQuery] = useState('')
  const [placed, setPlaced] = useState<{ order: PlacedOrder; customer: Customer } | null>(null)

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
        updateCart(
          cart.map((line) => (line.item_id === item.id ? { ...line, quantity: line.quantity + 1 } : line)),
        )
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

  // Small menus do not need a search box; long ones (a kirana list) do.
  const showSearch = items.length > 10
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

  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>()
    for (const item of filtered) {
      const list = map.get(item.category) ?? []
      list.push(item)
      map.set(item.category, list)
    }
    return [...map.entries()]
  }, [filtered])

  function jumpTo(category: string) {
    document
      .getElementById(`cat-${category.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (loading) return <Spinner label="Loading menu…" />

  if (loadError || !shop) {
    return (
      <main className="mx-auto max-w-md px-5 py-20 text-center">
        <p className="text-4xl">🔍</p>
        <h1 className="mt-3 text-lg font-semibold">{loadError || 'Shop not found'}</h1>
      </main>
    )
  }

  const count = cartCount(cart)
  const subtotal = cartSubtotal(cart)
  const acceptingOrders = shop.is_open && !shop.is_suspended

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
    <div className={`min-h-dvh ${view === 'menu' && count > 0 && acceptingOrders ? 'pb-28' : 'pb-10'}`}>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 py-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-stone-100 text-2xl">
            {shop.logo_url ? <img src={shop.logo_url} alt="" className="h-full w-full object-cover" /> : '🏪'}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold text-stone-900">{shop.name}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              {shop.is_suspended ? (
                <Badge tone="red">Unavailable</Badge>
              ) : shop.is_open ? (
                <Badge tone="green">Open now</Badge>
              ) : (
                <Badge tone="amber">Closed</Badge>
              )}
              {shop.delivery_enabled && <span>Delivery {money(shop.delivery_fee)}</span>}
            </div>
          </div>
        </div>
        {shop.address && (
          <p className="mx-auto max-w-md px-4 pb-3 text-xs text-stone-500">{shop.address}</p>
        )}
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
        <main className="mx-auto max-w-md px-4 py-4">
          {!acceptingOrders && (
            <div className="mb-4">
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

          {showSearch && (
            <div className="mb-3 space-y-2">
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search the menu…"
                aria-label="Search the menu"
              />
              {!needle && (
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {categories.map((category) => (
                    <button
                      key={category}
                      onClick={() => jumpTo(category)}
                      className="shrink-0 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700"
                    >
                      {category}
                    </button>
                  ))}
                </div>
              )}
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

          {grouped.map(([category, list]) => (
            <section
              key={category}
              id={`cat-${category.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`}
              className="mb-5 scroll-mt-4"
            >
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
                {category}
              </h2>
              <div className="space-y-2">
                {list.map((item) => {
                  const inCart = cart.find((line) => line.item_id === item.id)
                  return (
                    <article
                      key={item.id}
                      className="flex gap-3 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm"
                    >
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100 text-3xl">
                        {item.photo_url ? (
                          <img src={item.photo_url} alt={item.name} className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <span>{item.emoji || '🍽️'}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-tight text-stone-900">{item.name}</p>
                        <p className="mt-0.5 text-sm font-medium text-stone-700">{money(item.price)}</p>
                        {item.description && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-stone-500">{item.description}</p>
                        )}
                        <div className="mt-2">
                          {inCart ? (
                            <div className="inline-flex items-center rounded-xl border border-teal-700 bg-teal-50">
                              <button
                                className="h-9 w-9 text-lg font-bold text-teal-800"
                                onClick={() => setQuantity(item.id, inCart.quantity - 1)}
                                aria-label={`Remove one ${item.name}`}
                              >
                                −
                              </button>
                              <span className="w-6 text-center text-sm font-semibold">{inCart.quantity}</span>
                              <button
                                className="h-9 w-9 text-lg font-bold text-teal-800 disabled:opacity-40"
                                onClick={() => setQuantity(item.id, inCart.quantity + 1)}
                                disabled={!acceptingOrders || inCart.quantity >= 20}
                                aria-label={`Add one more ${item.name}`}
                              >
                                +
                              </button>
                            </div>
                          ) : (
                            <Button
                              variant="secondary"
                              className="!min-h-9 px-3 py-1 text-xs"
                              disabled={!acceptingOrders}
                              onClick={() => addItem(item)}
                            >
                              + Add
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </main>
      )}

      {view === 'menu' && count > 0 && acceptingOrders && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-md items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold text-stone-900">
                {count} item{count === 1 ? '' : 's'} · {money(subtotal)}
              </p>
              <p className="text-xs text-stone-500">Pay cash on pickup or delivery</p>
            </div>
            <Button onClick={() => setView('cart')}>View cart →</Button>
          </div>
        </div>
      )}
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
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [fulfillment, setFulfillment] = useState<'pickup' | 'delivery'>(
    shop.delivery_enabled ? 'delivery' : 'pickup',
  )
  const [address, setAddress] = useState('')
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
    onPlaced(data as PlacedOrder, {
      name: name.trim(),
      phone: cleanPhone,
      address: fulfillment === 'delivery' ? address.trim() : null,
      note: note.trim() || null,
    })
  }

  return (
    <main className="mx-auto max-w-md px-4 py-4">
      <button onClick={onBack} className="mb-3 text-sm font-semibold text-teal-800">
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
              <button className="h-8 w-8 text-base font-bold text-stone-700" onClick={() => setQuantity(line.item_id, line.quantity - 1)}>
                −
              </button>
              <span className="w-6 text-center text-sm font-semibold">{line.quantity}</span>
              <button
                className="h-8 w-8 text-base font-bold text-stone-700 disabled:opacity-40"
                onClick={() => setQuantity(line.item_id, line.quantity + 1)}
                disabled={line.quantity >= 20}
              >
                +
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
        <Field label="Your name">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ravi Kumar" required />
        </Field>
        <Field label="Mobile number" hint="The shop may call or WhatsApp you about this order.">
          <Input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            inputMode="tel"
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
                  className={`rounded-xl border px-3 py-3 text-sm font-semibold ${
                    fulfillment === option
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-stone-300 bg-white text-stone-700'
                  }`}
                >
                  {option === 'delivery' ? `🛵 Delivery ${money(shop.delivery_fee)}` : '🏪 Pickup'}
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
          💵 Pay <strong>{money(total)}</strong> by cash{' '}
          {fulfillment === 'delivery' ? 'on delivery' : 'at pickup'}.
        </div>

        {belowMinimum && (
          <Alert tone="amber">Minimum order is {money(shop.min_order)}. Add a little more to continue.</Alert>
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
    <main className="mx-auto max-w-md px-4 py-10">
      <div className="text-center">
        <div className="text-5xl">✅</div>
        <h1 className="mt-3 text-xl font-bold">Order placed</h1>
        <p className="mt-1 text-sm text-stone-600">
          Your order number is <strong className="text-stone-900">#{placed.order_number}</strong>
        </p>
        <p className="mt-1 text-sm font-semibold">{money(placed.total)}</p>
      </div>

      <div className="mt-6 rounded-2xl border border-stone-200 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Send to {placed.shop.name}</p>
        <p className="mt-1 text-sm text-stone-600">
          Send the order on WhatsApp so the shop sees it instantly.
        </p>
        <a
          href={waLink(placed.shop.whatsapp_number, message)}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex min-h-12 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"
        >
          💬 Send on WhatsApp
        </a>
        <a
          href={`tel:${placed.shop.whatsapp_number.replace(/[^0-9+]/g, '')}`}
          className="mt-2 flex min-h-11 items-center justify-center rounded-xl border border-stone-300 text-sm font-semibold text-stone-800"
        >
          📞 Call the shop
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
