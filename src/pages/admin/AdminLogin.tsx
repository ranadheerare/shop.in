import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Field, Input } from '../../components/ui'
import { callFn, errorMessage } from '../../lib/functions'
import { supabase } from '../../lib/supabase'

export default function AdminLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (signInError) throw new Error('invalid_credentials')

      // Verify the account really is a super admin before showing anything.
      try {
        await callFn('admin', { action: 'list_shops' })
      } catch (err) {
        await supabase.auth.signOut()
        throw err
      }
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
      return
    }
    setBusy(false)
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Link to="/" className="mb-6 text-sm text-teal-800">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold">Super admin</h1>
      <p className="mt-1 text-sm text-stone-600">Email and password, not a PIN.</p>

      <form onSubmit={submit} className="mt-6 space-y-4">
        <Field label="Email">
          <Input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
            required
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </main>
  )
}
