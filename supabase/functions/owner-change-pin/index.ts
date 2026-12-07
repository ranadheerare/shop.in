// owner-change-pin
// Requires a valid owner session. Verifies the current PIN by deriving the auth
// password, then writes the new derived password through the admin API.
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

const derivePassword = (secret: string, permanentId: string, pin: string) =>
  hmacHex(secret, `${permanentId}:${pin}`)

const LOCK_MINUTES = 15
const MAX_ATTEMPTS = 5

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const secret = env('PIN_HMAC_SECRET')
  if (!secret) return json({ error: 'server_misconfigured' }, 500)

  // The gateway already verifies the JWT; we still resolve the user to be sure.
  const authHeader = request.headers.get('Authorization') ?? ''
  const userClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return json({ error: 'not_owner' }, 401)

  let payload: Record<string, unknown>
  try {
    payload = await request.json()
  } catch {
    return json({ error: 'invalid_input' }, 400)
  }

  const currentPin = String(payload.current_pin ?? '').trim()
  const newPin = String(payload.new_pin ?? '').trim()
  if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin)) return json({ error: 'invalid_pin' }, 400)
  if (currentPin === newPin) return json({ error: 'pin_unchanged' }, 400)

  const admin = service()
  const { data: account } = await admin
    .from('owner_accounts')
    .select('user_id, auth_email, permanent_id, failed_attempts, locked_until')
    .eq('user_id', userData.user.id)
    .maybeSingle()

  if (!account) return json({ error: 'not_owner' }, 403)

  const lockedUntil = account.locked_until ? new Date(account.locked_until) : null
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    return json(
      { error: 'locked', retry_after_seconds: Math.ceil((lockedUntil.getTime() - Date.now()) / 1000) },
      423,
    )
  }

  // Verify the current PIN by signing in with the derived password.
  const verify = await fetch(`${env('SUPABASE_URL')}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: env('SUPABASE_ANON_KEY') },
    body: JSON.stringify({ email: account.auth_email, password: await derivePassword(secret, account.permanent_id, currentPin) }),
  })

  if (!verify.ok) {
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
    return json({ error: 'wrong_current_pin', attempts_left: MAX_ATTEMPTS - attempts }, 401)
  }

  const newPassword = await derivePassword(secret, account.permanent_id, newPin)
  const { error: updateError } = await admin.auth.admin.updateUserById(account.user_id, {
    password: newPassword,
  })
  if (updateError) return json({ error: 'change_failed', message: updateError.message }, 400)

  await admin.from('owner_accounts').update({ failed_attempts: 0, locked_until: null }).eq('user_id', account.user_id)

  return json({ ok: true })
})
