import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Alert, Button, Field, Input } from '../components/ui'
import { useSession } from '../lib/auth'
import { callFn, errorMessage } from '../lib/functions'
import { supabase } from '../lib/supabase'

type LoginResponse = { access_token: string; refresh_token: string }

export default function OwnerLogin() {
  const { session, loading } = useSession()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!loading && session) return <Navigate to="/app/orders" replace />

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    if (!/^[a-z0-9._-]{3,30}$/.test(username.trim().toLowerCase())) {
      setError('Enter the username your shop was registered with.')
      return
    }
    if (!/^\d{6}$/.test(pin)) {
      setError('The PIN must be exactly 6 digits.')
      return
    }

    setBusy(true)
    try {
      const result = await callFn<LoginResponse>('owner-login', {
        username: username.trim().toLowerCase(),
        pin,
      })
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: result.access_token,
        refresh_token: result.refresh_token,
      })
      if (sessionError) throw sessionError
      navigate('/app/orders', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setPin('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Link to="/" className="mb-6 text-sm text-teal-800">
        ← Back
      </Link>

      <h1 className="text-2xl font-bold text-stone-900">Shop owner login</h1>
      <p className="mt-1 text-sm text-stone-600">
        Use the username and PIN sent to you on WhatsApp.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="Username">
          <Input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            placeholder="e.g. ramesh-store"
            required
          />
        </Field>

        <Field label="6-digit PIN">
          <div className="relative">
            <Input
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete="current-password"
              placeholder="••••••"
              className="pr-12 tracking-[0.4em]"
              required
            />
            <button
              type="button"
              onClick={() => setShowPin((value) => !value)}
              aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              aria-pressed={showPin}
              className="absolute right-0 top-0 flex h-full w-11 items-center justify-center text-stone-500 active:text-stone-800"
            >
              {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </Field>

        {error && <Alert>{error}</Alert>}

        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-6 text-sm text-stone-500">
        Forgot your PIN? Ask the administrator to reset it for you.
      </p>
    </main>
  )
}
