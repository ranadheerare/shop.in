// admin
// Every admin action lives in this Edge Function and starts by proving the caller is
// listed in public.super_admins. Actions: list_shops, invite_shop, update_shop, reset_pin.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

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

const ownerEmail = (username: string) => `${username}@owners.shopin.app`

/** Returns a service-role client only when the caller is a super admin. */
async function requireAdmin(request: Request): Promise<SupabaseClient | null> {
  const authHeader = request.headers.get('Authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return null

  const userClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await userClient.auth.getUser()
  if (error || !data.user) return null

  const admin = service()
  const { data: row } = await admin
    .from('super_admins')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle()

  return row ? admin : null
}

function normaliseNumber(value: unknown): string {
  const cleaned = String(value ?? '').replace(/[^0-9+]/g, '')
  if (cleaned.startsWith('+')) return cleaned
  if (cleaned.length === 10) return `+91${cleaned}`
  if (cleaned.length === 11 && cleaned.startsWith('0')) return `+91${cleaned.slice(1)}`
  return `+${cleaned}`
}

const isNumber = (value: string) => /^\+[1-9][0-9]{7,14}$/.test(value)
const isUsername = (value: string) => /^[a-z0-9._-]{3,30}$/.test(value)
const isPin = (value: string) => /^\d{6}$/.test(value)

function slugBase(name: string): string {
  const ascii = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return ascii || 'shop'
}

function randomSuffix(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')
}

async function uniqueSlug(admin: SupabaseClient, name: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = `${slugBase(name)}-${randomSuffix()}`
    const { data } = await admin.from('shops').select('id').eq('slug', candidate).maybeSingle()
    if (!data) return candidate
  }
  throw new Error('slug_failed')
}

type ShopRow = {
  id: string
  owner_user_id: string
  name: string
  slug: string
  whatsapp_number: string
  address: string | null
  logo_url: string | null
  is_open: boolean
  delivery_enabled: boolean
  delivery_fee: number
  min_order: number
  is_suspended: boolean
  created_at: string
}

async function withUsername(admin: SupabaseClient, shop: ShopRow) {
  const { data: account } = await admin
    .from('owner_accounts')
    .select('username')
    .eq('user_id', shop.owner_user_id)
    .maybeSingle()
  return { ...shop, username: account?.username ?? '' }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const admin = await requireAdmin(request)
  if (!admin) return json({ error: 'not_admin' }, 403)

  const secret = env('PIN_HMAC_SECRET')
  if (!secret) return json({ error: 'server_misconfigured' }, 500)

  let payload: Record<string, unknown>
  try {
    payload = await request.json()
  } catch {
    return json({ error: 'invalid_input' }, 400)
  }

  const action = String(payload.action ?? '')

  // ------------------------------------------------------------ list_shops
  if (action === 'list_shops') {
    const { data: shops, error } = await admin
      .from('shops')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) return json({ error: 'query_failed', message: error.message }, 400)

    const { data: accounts } = await admin.from('owner_accounts').select('user_id, username')
    const usernames = new Map((accounts ?? []).map((row) => [row.user_id as string, row.username as string]))
    const term = String(payload.search ?? '').trim().toLowerCase()

    const rows = (shops as ShopRow[])
      .map((shop) => ({ ...shop, username: usernames.get(shop.owner_user_id) ?? '' }))
      .filter((shop) =>
        term
          ? shop.name.toLowerCase().includes(term) ||
            shop.username.includes(term) ||
            shop.whatsapp_number.includes(term)
          : true,
      )

    return json({ shops: rows })
  }

  // ----------------------------------------------------------- invite_shop
  if (action === 'invite_shop') {
    const name = String(payload.shop_name ?? '').trim()
    const username = String(payload.username ?? '').trim().toLowerCase()
    const pin = String(payload.pin ?? '').trim()
    const whatsapp = normaliseNumber(payload.whatsapp_number)
    const address = String(payload.address ?? '').trim() || null

    if (name.length < 1 || name.length > 80) return json({ error: 'invalid_input' }, 400)
    if (!isUsername(username)) return json({ error: 'invalid_username' }, 400)
    if (!isPin(pin)) return json({ error: 'invalid_pin' }, 400)
    if (!isNumber(whatsapp)) return json({ error: 'invalid_input' }, 400)

    const { data: existing } = await admin
      .from('owner_accounts')
      .select('user_id')
      .eq('username', username)
      .maybeSingle()
    if (existing) return json({ error: 'username_taken' }, 409)

    const permanentId = crypto.randomUUID()
    const password = await derivePassword(secret, permanentId, pin)
    const email = ownerEmail(username)

    // Step 1: auth user
    const { data: created, error: authError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })
    if (authError || !created.user) {
      return json({ error: 'username_taken', message: authError?.message }, 409)
    }

    // Step 2: login mapping
    const { error: accountError } = await admin.from('owner_accounts').insert({
      user_id: created.user.id,
      auth_email: email,
      username,
      permanent_id: permanentId,
    })
    if (accountError) {
      await admin.auth.admin.deleteUser(created.user.id)
      return json({ error: 'invite_failed', message: accountError.message }, 400)
    }

    // Step 3: shop
    const slug = await uniqueSlug(admin, name)
    const { data: shop, error: shopError } = await admin
      .from('shops')
      .insert({ owner_user_id: created.user.id, name, slug, whatsapp_number: whatsapp, address })
      .select('*')
      .single()

    if (shopError || !shop) {
      // Leave nothing half-created.
      await admin.from('owner_accounts').delete().eq('user_id', created.user.id)
      await admin.auth.admin.deleteUser(created.user.id)
      return json({ error: 'invite_failed', message: shopError?.message }, 400)
    }

    return json({ shop: await withUsername(admin, shop as ShopRow) })
  }

  // ----------------------------------------------------------- update_shop
  if (action === 'update_shop') {
    const shopId = String(payload.shop_id ?? '')
    const { data: shopRow } = await admin.from('shops').select('*').eq('id', shopId).maybeSingle()
    if (!shopRow) return json({ error: 'shop_not_found' }, 404)

    const shop = shopRow as ShopRow
    const { data: account } = await admin
      .from('owner_accounts')
      .select('user_id, username, auth_email')
      .eq('user_id', shop.owner_user_id)
      .maybeSingle()
    if (!account) return json({ error: 'shop_not_found' }, 404)

    const patch: Record<string, unknown> = {}

    if ('name' in payload) {
      const name = String(payload.name ?? '').trim()
      if (name.length < 1 || name.length > 80) return json({ error: 'invalid_input' }, 400)
      patch.name = name
    }

    if ('whatsapp_number' in payload) {
      const number = normaliseNumber(payload.whatsapp_number)
      if (!isNumber(number)) return json({ error: 'invalid_input' }, 400)
      patch.whatsapp_number = number
    }

    if ('address' in payload) {
      const address = String(payload.address ?? '').trim()
      patch.address = address ? address.slice(0, 300) : null
    }

    if ('suspended' in payload) {
      patch.is_suspended = Boolean(payload.suspended)
    }

    let usernameChanged = false
    let previousEmail = account.auth_email as string

    if ('username' in payload) {
      const nextUsername = String(payload.username ?? '').trim().toLowerCase()
      if (!isUsername(nextUsername)) return json({ error: 'invalid_username' }, 400)

      if (nextUsername !== account.username) {
        const { data: clash } = await admin
          .from('owner_accounts')
          .select('user_id')
          .eq('username', nextUsername)
          .maybeSingle()
        if (clash) return json({ error: 'username_taken' }, 409)

        const nextEmail = ownerEmail(nextUsername)
        const { error: authError } = await admin.auth.admin.updateUserById(account.user_id, {
          email: nextEmail,
          email_confirm: true,
        })
        if (authError) return json({ error: 'username_taken', message: authError.message }, 409)

        const { error: accountError } = await admin
          .from('owner_accounts')
          .update({ username: nextUsername, auth_email: nextEmail })
          .eq('user_id', account.user_id)
        if (accountError) {
          await admin.auth.admin.updateUserById(account.user_id, { email: previousEmail, email_confirm: true })
          return json({ error: 'update_failed', message: accountError.message }, 400)
        }

        usernameChanged = true
        previousEmail = nextEmail
      }
    }

    const { data: updated, error: updateError } = await admin
      .from('shops')
      .update(patch)
      .eq('id', shop.id)
      .select('*')
      .single()

    if (updateError || !updated) {
      if (usernameChanged) {
        // Put the login back the way it was.
        await admin
          .from('owner_accounts')
          .update({ username: account.username, auth_email: account.auth_email })
          .eq('user_id', account.user_id)
        await admin.auth.admin.updateUserById(account.user_id, { email: account.auth_email, email_confirm: true })
      }
      return json({ error: 'update_failed', message: updateError?.message }, 400)
    }

    return json({ shop: await withUsername(admin, updated as ShopRow) })
  }

  // ------------------------------------------------------------- reset_pin
  if (action === 'reset_pin') {
    const shopId = String(payload.shop_id ?? '')
    const pin = String(payload.pin ?? '').trim()
    if (!isPin(pin)) return json({ error: 'invalid_pin' }, 400)

    const { data: shop } = await admin.from('shops').select('owner_user_id').eq('id', shopId).maybeSingle()
    if (!shop) return json({ error: 'shop_not_found' }, 404)

    const { data: account } = await admin
      .from('owner_accounts')
      .select('user_id, permanent_id')
      .eq('user_id', shop.owner_user_id)
      .maybeSingle()
    if (!account) return json({ error: 'shop_not_found' }, 404)

    const password = await derivePassword(secret, account.permanent_id, pin)
    const { error } = await admin.auth.admin.updateUserById(account.user_id, { password })
    if (error) return json({ error: 'update_failed', message: error.message }, 400)

    await admin.from('owner_accounts').update({ failed_attempts: 0, locked_until: null }).eq('user_id', account.user_id)
    return json({ ok: true })
  }

  return json({ error: 'unknown_action' }, 400)
})
