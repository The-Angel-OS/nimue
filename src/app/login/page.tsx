'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { login, getMe, hydrateToken, ensureGuardianAngel, logout, requestOtp, verifyOtp, type AuthUser } from '@/lib/auth'
import { startGoogleLogin } from '@/lib/oauth'
import { getCurrentEnterprise } from '@/lib/payload-client'
import { PortalRibbon } from '@/components/PortalRibbon'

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

const errStyle: React.CSSProperties = { fontSize: '0.72rem', color: 'var(--lcars-red)' }
const linkBtnStyle: React.CSSProperties = {
  flex: 1,
  padding: '0.55rem',
  borderRadius: 999,
  border: 'none',
  background: 'transparent',
  color: 'var(--lcars-blue)',
  fontSize: '0.62rem',
  letterSpacing: '0.06em',
  fontFamily: 'inherit',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
}
function primaryBtnStyle(disabled: boolean): React.CSSProperties {
  return {
    padding: '0.85rem',
    borderRadius: '0 999px 999px 0',
    border: 'none',
    background: disabled ? 'rgba(245,166,35,0.4)' : 'var(--lcars-amber)',
    color: '#0a0a14',
    fontWeight: 700,
    fontSize: '0.74rem',
    letterSpacing: '0.2em',
    cursor: disabled ? 'wait' : 'pointer',
  }
}

export default function LoginPage() {
  const router = useRouter()
  const [entName, setEntName] = useState('—')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // Auth mode: 'otp' (passwordless, the default) or 'password'. OTP has two stages.
  const [mode, setMode] = useState<'otp' | 'password'>('otp')
  const [otpStage, setOtpStage] = useState<'email' | 'code'>('email')
  const [code, setCode] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [devHint, setDevHint] = useState<string | null>(null)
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

  // ── Passwordless OTP ──────────────────────────────────────────────────────
  async function onRequestCode(e?: React.FormEvent) {
    e?.preventDefault()
    setBusy(true)
    setErr(null)
    setDevHint(null)
    try {
      const r = await requestOtp(email.trim())
      if (!r.ok) throw new Error(r.error || "Couldn't send a code")
      setSentTo(email.trim())
      setOtpStage('code')
      if (r.devCode) setDevHint(`Dev: your code is ${r.devCode}`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't send a code")
    } finally {
      setBusy(false)
    }
  }

  async function onVerifyCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const user = await verifyOtp(sentTo, code.trim())
      setMe(user)
      await ensureGuardianAngel().catch(() => null)
      router.push(next)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  async function onGoogle() {
    setBusy(true)
    setErr(null)
    try {
      await startGoogleLogin(true)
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

  const orDivider = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0.25rem 0' }}>
      <div style={{ flex: 1, height: 1, background: 'rgba(153,204,255,0.15)' }} />
      <span style={{ fontSize: '0.55rem', letterSpacing: '0.2em', color: 'var(--lcars-text-muted)' }}>OR</span>
      <div style={{ flex: 1, height: 1, background: 'rgba(153,204,255,0.15)' }} />
    </div>
  )

  const googleButton = (
    <button
      type="button"
      onClick={onGoogle}
      disabled={busy}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '0.8rem', borderRadius: 999, border: '1px solid rgba(153,204,255,0.3)', background: 'rgba(17,17,34,0.6)', color: '#e8ecff', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.12em', cursor: busy ? 'wait' : 'pointer' }}
    >
      <span style={{ fontSize: '0.95rem' }} aria-hidden>G</span>
      CHOOSE GOOGLE ACCOUNT
    </button>
  )

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1.1rem 2rem', display: 'flex', flexDirection: 'column' }}>
      <PortalRibbon backHref="/" />

      <header style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.6rem', letterSpacing: '0.22em', fontWeight: 700, color: 'var(--lcars-blue)', textShadow: '0 0 14px rgba(153,204,255,0.3)' }}>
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
          <Link href="/start" style={{ textAlign: 'center', padding: '0.78rem', borderRadius: '0 999px 999px 0', background: 'var(--lcars-green)', color: '#0a0a14', fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.18em', textDecoration: 'none' }}>
            + START YOUR OWN PORTAL (FREE)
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

          <a
            href="https://spacesangels.com/dashboard/support"
            target="_blank"
            rel="noreferrer"
            style={{ marginTop: 6, textAlign: 'center', padding: '0.55rem', borderRadius: 999, fontSize: '0.6rem', letterSpacing: '0.12em', color: '#ff9e9e', border: '1px solid rgba(255,120,120,0.28)', textDecoration: 'none' }}
          >
            REQUEST ACCOUNT DELETION
          </a>
        </div>
      ) : mode === 'otp' ? (
        otpStage === 'email' ? (
          <form onSubmit={onRequestCode} style={{ display: 'grid', gap: 12 }}>
            <p style={{ fontSize: '0.68rem', color: 'var(--lcars-text-muted)', letterSpacing: '0.04em' }}>
              Enter your email and we&rsquo;ll send you a one-time code — no password needed.
            </p>
            <input style={inputStyle} type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            {err && <div style={errStyle}>{err}</div>}
            <button type="submit" disabled={busy} style={primaryBtnStyle(busy)}>
              {busy ? 'SENDING…' : 'EMAIL ME A CODE ▸'}
            </button>
            {orDivider}
            {googleButton}
            <button type="button" onClick={() => { setMode('password'); setErr(null) }} style={{ ...linkBtnStyle, color: 'var(--lcars-text-muted)' }}>
              Use a password instead
            </button>
          </form>
        ) : (
          <form onSubmit={onVerifyCode} style={{ display: 'grid', gap: 12 }}>
            <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>
              Code sent to <span style={{ color: 'var(--lcars-amber)' }}>{sentTo}</span>. Check your email.
            </p>
            <input
              style={{ ...inputStyle, letterSpacing: '0.4em', textAlign: 'center', fontSize: '1.3rem' }}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              autoFocus
            />
            {devHint && <div style={{ fontSize: '0.68rem', color: 'var(--lcars-green)' }}>{devHint}</div>}
            {err && <div style={errStyle}>{err}</div>}
            <button type="submit" disabled={busy || code.length < 6} style={primaryBtnStyle(busy || code.length < 6)}>
              {busy ? 'VERIFYING…' : 'VERIFY & SIGN IN ▸'}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => { setOtpStage('email'); setCode(''); setErr(null); setDevHint(null) }} style={linkBtnStyle}>
                ‹ Change email
              </button>
              <button type="button" onClick={() => onRequestCode()} disabled={busy} style={linkBtnStyle}>
                Resend code
              </button>
            </div>
          </form>
        )
      ) : (
        <form onSubmit={onSubmit} style={{ display: 'grid', gap: 12 }}>
          <input style={inputStyle} type="email" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input style={inputStyle} type="password" placeholder="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {err && <div style={errStyle}>{err}</div>}
          <button type="submit" disabled={busy} style={primaryBtnStyle(busy)}>
            {busy ? 'AUTHORIZING…' : 'AUTHORIZE'}
          </button>
          {orDivider}
          {googleButton}
          <button type="button" onClick={() => { setMode('otp'); setOtpStage('email'); setErr(null) }} style={{ ...linkBtnStyle, color: 'var(--lcars-text-muted)' }}>
            Use a one-time code instead
          </button>
        </form>
      )}
      <footer style={{ marginTop: 'auto', paddingTop: 28, display: 'flex', justifyContent: 'center', gap: 18, fontSize: '0.66rem', letterSpacing: '0.08em' }}>
        <a href="https://spacesangels.com/privacy-policy" target="_blank" rel="noreferrer" style={{ color: 'var(--lcars-text-muted)', textDecoration: 'underline' }}>
          Privacy Policy
        </a>
        <a href="https://spacesangels.com/dashboard/support" target="_blank" rel="noreferrer" style={{ color: 'var(--lcars-text-muted)', textDecoration: 'underline' }}>
          Support
        </a>
      </footer>
    </main>
  )
}
