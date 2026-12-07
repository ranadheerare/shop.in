import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config'
import { supabase } from './supabase'

/** Any error code the Edge Functions / Postgres can return, in human words. */
const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Wrong username or PIN.',
  invalid_input: 'Please check the details and try again.',
  invalid_pin: 'The PIN must be exactly 6 digits.',
  invalid_username: 'Username must be 3-30 characters: lowercase letters, numbers, dot or dash.',
  invalid_username_or_pin: 'Enter a username and a 6-digit PIN.',
  username_taken: 'That username is already in use.',
  shop_not_found: 'Shop not found.',
  shop_suspended: 'This shop is suspended. Please contact the administrator.',
  not_admin: 'You are not signed in as the super admin.',
  not_owner: 'Please sign in again.',
  pin_unchanged: 'Choose a different PIN.',
  wrong_current_pin: 'Current PIN is wrong.',
  locked: 'Too many wrong attempts. Try again in 15 minutes.',
  rate_limited: 'Too many orders from this connection. Please wait a few minutes.',
  rate_limited_shop: 'This shop is receiving too many orders. Please try again shortly.',
  shop_closed: 'This shop is closed right now.',
  delivery_unavailable: 'This shop does not offer delivery.',
  address_required: 'Please add a delivery address.',
  item_unavailable: 'One of the items is no longer available.',
  item_not_found: 'One of the items is no longer on the menu.',
  invalid_items: 'Your cart looks empty or invalid.',
  invalid_quantity: 'Invalid quantity.',
  invalid_name: 'Please enter your name.',
  invalid_phone: 'Please enter a valid mobile number.',
  coupon_invalid: 'That code is not valid.',
  default: 'Something went wrong. Please try again.',
}

export class AppError extends Error {
  code: string
  constructor(code: string, message?: string) {
    super(message ?? MESSAGES[code] ?? code ?? MESSAGES.default)
    this.code = code
  }
}

/** Turns any thrown value into a message that is safe to show a shopkeeper. */
export function errorMessage(error: unknown): string {
  if (error instanceof AppError) return error.message
  if (error && typeof error === 'object' && 'message' in error) {
    const raw = String((error as { message: unknown }).message)
    if (raw.startsWith('min_order_not_met')) {
      const amount = raw.split(':')[1]
      return `Minimum order is ₹${amount}. Please add a little more.`
    }
    const code = raw.replace(/^.*?:\s*/, '').split(' ')[0]
    return MESSAGES[code] ?? MESSAGES[raw] ?? raw
  }
  return MESSAGES.default
}

/**
 * Calls one of our Edge Functions with the current session (or the anon key for
 * public calls). Non-2xx responses become AppError, so callers only need one catch.
 */
export async function callFn<T>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token ?? SUPABASE_ANON_KEY

  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>

  if (!response.ok) {
    const code = String(payload.error ?? 'default')
    const retry = payload.retry_after_seconds
    if (code === 'locked' && typeof retry === 'number') {
      throw new AppError(code, `Too many wrong attempts. Try again in ${Math.ceil(retry / 60)} minutes.`)
    }
    throw new AppError(code, typeof payload.message === 'string' ? payload.message : undefined)
  }

  return payload as T
}
