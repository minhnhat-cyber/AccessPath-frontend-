import { useState } from 'react'
import type { FormEvent } from 'react'

export type Account = { id: string; name: string; role: 'user' | 'admin' }

export function AccountPanel({ account, onChange }: { account: Account | null; onChange: (account: Account | null) => void }) {
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    const fields = event ? new FormData(event.currentTarget) : undefined
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/account', {
        method: account ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: fields ? JSON.stringify({ action: register ? 'register' : 'login', ...Object.fromEntries(fields) }) : undefined,
      })
      const result = await response.json() as { account?: Account | null; error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Account service unavailable.')
      onChange(result.account ?? null)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Account service unavailable.')
    } finally {
      setBusy(false)
    }
  }

  return <section aria-label="Account">
    {account ? <div className="d-flex align-items-center justify-content-between">
      <span>{account.name}{account.role === 'admin' ? ' (Admin)' : ''}</span>
      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void submit()}>Sign out</button>
    </div> : <form className="d-grid gap-2" onSubmit={submit}>
      {register && <label>Name<input autoComplete="nickname" name="name" className="form-control form-control-sm" maxLength={80} required /></label>}
      <label>Email<input autoComplete="email" name="email" type="email" className="form-control form-control-sm" required /></label>
      <label>Password<input autoComplete={register ? 'new-password' : 'current-password'} name="password" type="password"
        className="form-control form-control-sm" minLength={12} maxLength={128} required /></label>
      <div className="d-flex gap-2">
        <button className="btn btn-sm btn-primary" disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
        <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => setRegister(!register)}>
          {register ? 'Use existing account' : 'Register'}
        </button>
      </div>
    </form>}
    {error && <p className="small text-danger mb-0 mt-1" role="alert">{error}</p>}
  </section>
}
