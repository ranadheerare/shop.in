export type CartLine = {
  item_id: string
  name: string
  emoji: string | null
  price: number
  quantity: number
}

const key = (slug: string) => `shopin.cart.${slug}`

export function loadCart(slug: string): CartLine[] {
  try {
    const raw = localStorage.getItem(key(slug))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (line): line is CartLine =>
        !!line && typeof line.item_id === 'string' && typeof line.quantity === 'number',
    )
  } catch {
    return []
  }
}

export function saveCart(slug: string, lines: CartLine[]): void {
  try {
    localStorage.setItem(key(slug), JSON.stringify(lines))
  } catch {
    /* private mode: cart just will not survive a refresh */
  }
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0)
}

export function cartSubtotal(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0)
}
