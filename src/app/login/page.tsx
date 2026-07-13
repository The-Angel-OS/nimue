'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { login, getMe, hydrateToken, ensureGuardianAngel, logout, type AuthUser } from '@/lib/auth'
import { startGoogleLogin } from '@/lib/oauth'
import { getCurrentEnterprise } from '@/lib/payload-client'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-blue-deep)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(68,136,204,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-amber)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-green)' }} />
  </div>
)

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.8rem 1rem',
  borderRadius: 10,
  border: '1px solid rgba(153,204,255,0.25)',
  background: 'rgba(17,17,34,0.6)',
  color: '#e8ecff',
  fontSize: '0.9rem',
  fontFamily: 'inherit',
  outline: 'none',
}

export default function LoginPage() {
  const router = useRouter()
  const [entName, setEntName] = useState('—')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [acct, setAcct] = useState<'' | 'switch' | 'logout'>('')
  const [err, setErr] = useState<string | null>(null)
  const [me, setMe] = useState<AuthUser | null>(null)
  // Where to land after a successful sign-in. A gated deep-link (e.g. /leo)
  // sends users here as /login?next=/leo and expects to round-trip back.
  const [next, setNext] = useState<string>('/portals')

  useEffect(() => {
    setEntName(getCurrentEnterprise().name)
    try {
      const n = new URLSearchParams(window.location.search).get('next')
      // Only honour SAME-APP paths (never an external URL) — open-redirect guard.
      if (n && n.startsWith('/')) setNext(n)
    } catch {
      /* ignore */
    }
    // If a token is already stored for this enterprise, show signed-in state.
    hydrateToken().then(async (tok) => {
      if (tok) setMe(await getMe().catch(() => null))
    })
  }, [])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const user = await login(email.trim(), password)
      setMe(user)
      // Magnetic anchor: ensure their home guardian angel exists before they land.
      await ensureGuardianAngel().catch(() => null)
      router.push(next)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  async function onGoogle() {
    setBusy(true)
    setErr(null)
    try {
      await startGoogleLogin()
      setMe(await getMe().catch(() => null))
      // Magnetic anchor: ensure their home guardian angel exists before they land.
      await ensureGuardianAngel().catch(() => null)
      router.push(next)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Google sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  // ── Account management — /login is the single account surface. Switch swaps
  //    identity (sign out → Google with the chooser forced); Log out clears the
  //    token and returns to the signed-out form right here.
  async function onSwitchAccount() {
    setAcct('switch')
    setErr(null)
    try {
      await logout()
    } catch {
      /* token cleared locally regardless */
    }
    try {
      await startGoogleLogin(true)
      setMe(await getMe().catch(() => null))
      await ensureGuardianAngel().catch(() => null)
      router.push(next)
    } catch (e) {
      setMe(null)
      setErr(e instanceof Error ? e.message : 'Switch failed')
    } finally {
      setAcct('')
    }
  }

  async function onLogout() {
    setAcct('logout')
    try {
      await logout()
    } catch {
      /* best-effort — token is cleared locally regardless */
    }
    setMe(null)
    setAcct('')
  }

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1.1rem 2rem', display: 'flex', flexDirection: 'column' }}>
      {railTop}

      <header style={{ marginBottom: '1.5rem' }}>
        <Link href="/enterprises" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ FEDERATION
        </Link>
        <h1 style={{ marginTop: 6, fontSize: '1.6rem', letterSpacing: '0.22em', fontWeight: 700, color: 'var(--lcars-blue)', textShadow: '0 0 14px rgba(153,204,255,0.3)' }}>
          AUTHORIZE
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.62rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          Signing in to <span style={{ color: 'var(--lcars-amber)' }}>{entName}</span>
        </p>
      </header>

      {me ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ border: '1px solid rgba(34,204,136,0.3)', borderRadius: 12, padding: '1rem', fontSize: '0.8rem' }}>
            <div style={{ color: 'var(--lcars-green)', letterSpacing: '0.12em', fontSize: '0.6rem', textTransform: 'uppercase' }}>Authorized</div>
            <div style={{ marginTop: 6, color: '#e8ecff' }}>{me.email ?? me.id}</div>
            {Array.isArray(me.roles) && (
              <div style={{ marginTop: 2, fontSize: '0.62rem', color: 'var(--lcars-text-muted)' }}>{me.roles.join(' · ')}</div>
            )}
          </div>
          {err && <div style={{ fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}
          <Link href="/portals" style={{ textAlign: 'center', padding: '0.8rem', borderRadius: '0 999px 999px 0', background: 'var(--lcars-amber)', color: '#0a0a14', fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.2em', textDecoration: 'none' }}>
            ENTER ▸ MY PORTALS
          </Link>

          {/* Account controls — /login is the single account surface. */}
          <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
            <button
              type="button"
              onClick={onSwitchAccount}
              disabled={acct !== ''}
              style={{ flex: 1, padding: '0.7rem', borderRadius: 999, fontSize: '0.62rem', letterSpacing: '0.12em', fontWeight: 700, cursor: acct ? 'wait' : 'pointer', color: 'var(--lcars-blue)', background: 'transparent', border: '1px solid rgba(153,204,255,0.4)', WebkitTapHighlightColor: 'transparent' }}
            >
              {acct === 'switch' ? '⟳ SWITCHING…' : '⇄ SWITCH ACCOUNT'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              disabled={acct !== ''}
              style={{ flex: 1, padding: '0.7rem', borderRadius: 999, fontSize: '0.62rem', letterSpacing: '0.12em', fontWeight: 700, cursor: acct ? 'wait' : 'pointer', color: 'var(--lcars-text-muted)', background: 'transparent', border: '1px solid rgba(153,204,255,0.2)', WebkitTapHighlightColor: 'transparent' }}
            >
              {acct === 'logout' ? '⟳ …' : '⏻ LOG OUT'}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} style={{ display: 'grid', gap: 12 }}>
          <input style={inputStyle} type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input style={inputStyle} type="password" placeholder="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {err && <div style={{ fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}
          <button
            type="submit"
            disabled={busy}
            style={{
              padding: '0.85rem',
              borderRadius: '0 999px 999px 0',
              border: 'none',
              background: busy ? 'rgba(245,166,35,0.4)' : 'var(--lcars-amber)',
              color: '#0a0a14',
              fontWeight: 700,
              fontSize: '0.74rem',
              letterSpacing: '0.2em',
              cursor: busy ? 'wait' : 'pointer',
            }}
          >
            {busy ? 'AUTHORIZING…' : 'AUTHORIZE'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0.25rem 0' }}>
            <div style={{ flex: 1, height: 1, background: 'rgba(153,204,255,0.15)' }} />
            <span style={{ fontSize: '0.55rem', letterSpacing: '0.2em', color: 'var(--lcars-text-muted)' }}>OR</span>
            <div style={{ flex: 1, height: 1, background: 'rgba(153,204,255,0.15)' }} />
          </div>

          <button
            type="button"
            onClick={onGoogle}
            disabled={busy}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: '0.8rem',
              borderRadius: 999,
              border: '1px solid rgba(153,204,255,0.3)',
              background: 'rgba(17,17,34,0.6)',
              color: '#e8ecff',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.12em',
              cursor: busy ? 'wait' : 'pointer',
            }}
          >
            <span style={{ fontSize: '0.95rem' }} aria-hidden>G</span>
            CONTINUE WITH GOOGLE
          </button>
        </form>
      )}
    </main>
  )
}
