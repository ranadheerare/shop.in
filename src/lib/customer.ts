export type CustomerDetails = { name: string; phone: string; address: string }

const KEY = 'shopin.customer'
const EMPTY: CustomerDetails = { name: '', phone: '', address: '' }

/** localStorage throws in private mode / when storage is full. Never let that break checkout. */
function storage(): Storage | null {
  try {
    const probe = '__shopin_probe__'
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return window.localStorage
  } catch {
    return null
  }
}

export function loadCustomer(): CustomerDetails {
  const store = storage()
  if (!store) return EMPTY
  try {
    const raw = store.getItem(KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<CustomerDetails>
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
    }
  } catch {
    return EMPTY
  }
}

export function saveCustomer(details: CustomerDetails): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(KEY, JSON.stringify(details))
  } catch {
    /* storage full: the order still goes through */
  }
}

export function clearCustomer(): void {
  const store = storage()
  if (!store) return
  try {
    store.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
