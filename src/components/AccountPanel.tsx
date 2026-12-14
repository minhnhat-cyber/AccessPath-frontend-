import { NEEDS_PROFILES } from '../data/campuses'
import type { NeedsGroupId } from '../types/accesspath'
import { useState } from 'react'
import type { FormEvent } from 'react'

export type Account = { id: string; name: string; role: 'user' | 'admin'; accessibilityGroup?: NeedsGroupId }

function ProfileField({ group }: { group?: NeedsGroupId }) {
  return <label className="small">Your confirmation profile
    <select className="form-select form-select-sm" required name="accessibilityGroup" defaultValue={group ?? ''}>
      <option disabled value="">Choose your profile</option>
      {NEEDS_PROFILES.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
    </select>
    <span className="gm-muted">Used for community confirmations. You can plan routes for other profiles. Changes are limited to once every 7 days.</span>
  </label>
}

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
        method: account ? fields ? 'PATCH' : 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: fields ? JSON.stringify(account ? Object.fromEntries(fields) : { action: register ? 'register' : 'login', ...Object.fromEntries(fields) }) : undefined,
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
    {account ? <><div className="d-flex align-items-center justify-content-between">
      <span>{account.name}{account.role === 'admin' ? ' (Admin)' : ''}</span>
      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void submit()}>Sign out</button>
    </div>
    <p className="small my-2" role="status">Confirming as {NEEDS_PROFILES.find(p => p.id === account.accessibilityGroup)?.label ?? 'Choose below'}</p>
    <form className="d-grid gap-2" onSubmit={submit} key={account.id}>
      <ProfileField group={account.accessibilityGroup} />
      <button disabled={busy} className="btn btn-sm btn-outline-primary">Save confirmation profile</button>
    </form></> : <form className="d-grid gap-2" onSubmit={submit}>
      {register && <ProfileField />}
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
