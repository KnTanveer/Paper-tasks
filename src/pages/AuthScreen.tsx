import { useState, type FormEvent } from 'react'
import { signInWithEmail, signUpWithEmail } from '../lib/backend'
import type { SessionUser } from '../lib/storage'

interface AuthScreenProps {
  initialError: string | null
  onAuthed: (user: SessionUser) => void
}

type Mode = 'login' | 'signup'

export function AuthScreen({ initialError, onAuthed }: AuthScreenProps) {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(initialError)

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setPassword('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      if (mode === 'signup') {
        const result = await signUpWithEmail(email, password)
        if (result.needsConfirmation) {
          setError('Check your email for a confirmation link, then sign in.')
          setMode('login')
          return
        }
        if (!result.user) {
          setError('Could not create the account. Please try again.')
          return
        }
        onAuthed(result.user)
        return
      }
      const user = await signInWithEmail(email, password)
      onAuthed(user)
    } catch (error) {
      setError(error instanceof Error && error.message ? error.message : 'Could not sign in. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <h1 className="auth-brand">Paper</h1>
        <p className="auth-lede">
          {mode === 'login' ? 'Sign in to sync your tasks and goals.' : 'Create an account with your email and a password.'}
        </p>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <label className="field">
          <span className="field-label">Email</span>
          <input
            className="text-input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="email"
            maxLength={254}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input
            className="text-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={6}
            maxLength={200}
            required
          />
          {mode === 'signup' && <span className="field-hint">Use at least 6 characters.</span>}
        </label>
        <button type="submit" className="btn btn-primary auth-btn" disabled={busy || !email.trim() || password.length < 6}>
          {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
        <button
          type="button"
          className="link-btn auth-switch"
          onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
        >
          {mode === 'login' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
        <p className="auth-tip">
          On iPhone, open this page in Safari, tap Share, then <strong>Add to Home Screen</strong>.
        </p>
      </form>
    </div>
  )
}
