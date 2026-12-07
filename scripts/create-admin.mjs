#!/usr/bin/env node
// One-time local script: creates (or updates) the super admin account.
//
//   SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-admin.mjs you@example.com 'a-long-strong-password'
//
// SUPABASE_URL defaults to the project URL below; you can also put both values in
// .env.local (git-ignored). The service-role key must never be committed or shipped
// to the browser — this script runs on your laptop, not in the app.
import { readFileSync, existsSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const DEFAULT_URL = 'https://mdcvdtusvczycyyqpmyp.supabase.co'

function loadEnvFile(path = '.env.local') {
  if (!existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (!match) continue
    const [, key, raw] = match
    if (process.env[key]) continue
    process.env[key] = raw.replace(/^["']|["']$/g, '')
  }
}

loadEnvFile()

const [, , emailArg, passwordArg] = process.argv
const email = (emailArg ?? '').trim().toLowerCase()
const password = passwordArg ?? ''

if (!email || !password) {
  console.error('Usage: node scripts/create-admin.mjs <email> <strong-password>')
  process.exit(1)
}
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('That does not look like an email address.')
  process.exit(1)
}
if (password.length < 12) {
  console.error('Use a password of at least 12 characters for the super admin.')
  process.exit(1)
}

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? DEFAULT_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY

if (!key) {
  console.error(
    'Missing SUPABASE_SERVICE_ROLE_KEY.\n' +
      'Supabase dashboard → Project Settings → API → service_role secret.\n' +
      'Keep it local: put it in .env.local (git-ignored) or pass it inline.',
  )
  process.exit(1)
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const { data: list, error: listError } = await admin.auth.admin.listUsers()
if (listError) {
  console.error('Could not list users:', listError.message)
  process.exit(1)
}

const existing = list.users.find((user) => (user.email ?? '').toLowerCase() === email)

const user = existing
  ? (await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true })).data.user
  : (await admin.auth.admin.createUser({ email, password, email_confirm: true })).data.user

if (!user) {
  console.error('Could not create the admin user.')
  process.exit(1)
}

const { error: grantError } = await admin.from('super_admins').upsert({ user_id: user.id })
if (grantError) {
  console.error('Could not grant super admin:', grantError.message)
  process.exit(1)
}

console.log(`✅ Super admin ready: ${email}`)
console.log('   Sign in at /#/admin with this email and password.')
