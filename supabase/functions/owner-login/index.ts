// owner-login
// Owner sign-in without exposing a PIN to Supabase Auth directly.
// The auth password is HMAC(PIN_HMAC_SECRET, `${permanent_id}:${pin}`), so calling
// the Auth API with a PIN alone cannot work. Five wrong PINs lock the username for 15 minutes.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const env = (key: string) => Deno.env.get(key) ?? ''

const service = () =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function derivePassword(secret: string, permanentId: string, pin: string): Promise<string> {
  return hmacHex(secret, `${permanentId}:${pin}`)
}

const LOCK_MINUTES = 15
const MAX_ATTEMPTS = 5

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  let payload: Record<string, unknown>
  try {
    payload = await request.json()
  } catch {
    return json({ error: 'invalid_input' }, 400)
  }

  const username = String(payload.username ?? '').trim().toLowerCase()
  const pin = String(payload.pin ?? '').trim()

  if (!/^[a-z0-9._-]{3,30}$/.test(username) || !/^\d{6}$/.test(pin)) {
    return json({ error: 'invalid_username_or_pin' }, 400)
  }

  const secret = env('PIN_HMAC_SECRET')
  if (!secret) return json({ error: 'server_misconfigured' }, 500)

  const admin = service()

  const { data: account } = await admin
    .from('owner_accounts')
    .select('user_id, auth_email, permanent_id, failed_attempts, locked_until')
    .eq('username', username)
    .maybeSingle()

  // Unknown username: burn the same hashing work and answer exactly like a wrong PIN.
  if (!account) {
    await derivePassword(secret, crypto.randomUUID(), pin)
    return json({ error: 'invalid_credentials' }, 401)
  }

  const lockedUntil = account.locked_until ? new Date(account.locked_until) : null
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    return json(
      { error: 'locked', retry_after_seconds: Math.ceil((lockedUntil.getTime() - Date.now()) / 1000) },
      423,
    )
  }

  const password = await derivePassword(secret, account.permanent_id, pin)

  const tokenResponse = await fetch(`${env('SUPABASE_URL')}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: env('SUPABASE_ANON_KEY') },
    body: JSON.stringify({ email: account.auth_email, password }),
  })

  if (!tokenResponse.ok) {
    const attempts = (account.failed_attempts ?? 0) + 1

    if (attempts >= MAX_ATTEMPTS) {
      await admin
        .from('owner_accounts')
        .update({
          failed_attempts: 0,
          locked_until: new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString(),
        })
        .eq('user_id', account.user_id)
      return json({ error: 'locked', retry_after_seconds: LOCK_MINUTES * 60 }, 423)
    }

    await admin.from('owner_accounts').update({ failed_attempts: attempts }).eq('user_id', account.user_id)
    return json({ error: 'invalid_credentials', attempts_left: MAX_ATTEMPTS - attempts }, 401)
  }

  await admin
    .from('owner_accounts')
    .update({ failed_attempts: 0, locked_until: null })
    .eq('user_id', account.user_id)

  const { data: shop } = await admin
    .from('shops')
    .select('id, name, is_suspended')
    .eq('owner_user_id', account.user_id)
    .maybeSingle()

  if (shop?.is_suspended) {
    // No session for a suspended shop: the owner cannot manage it.
    return json({ error: 'shop_suspended' }, 403)
  }

  const tokens = (await tokenResponse.json()) as { access_token: string; refresh_token: string }
  return json({ access_token: tokens.access_token, refresh_token: tokens.refresh_token })
})
