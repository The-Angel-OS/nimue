'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { listMyPortals, getFavoritePortal, setFavoritePortal, dioceseOf, hasAdvancedPermissions, type MyPortal } from '@/lib/portals'
import { isAuthed, logout } from '@/lib/auth'
import { startGoogleLogin } from '@/lib/oauth'
import { setCurrentEnterprise, getCurrentEnterprise } from '@/lib/payload-client'
import { PortalRibbon } from '@/components/PortalRibbon'

export default function PortalsPage() {
  const router = useRouter()
  const [portals, setPortals] = useState<MyPortal[] | null>(null)
  const [activeUrl, setActiveUrl] = useState('')
  const [favUrl, setFavUrl] = useState<string>('')
  const [authed, setAuthed] = useState(true)
  // "Find an Enterprise" is a power-user affordance — shown only with advanced perms.
  const [advanced, setAdvanced] = useState(false)

  useEffect(() => {
    setActiveUrl(getCurrentEnterprise().baseUrl)
    setFavUrl(getFavoritePortal()?.baseUrl || '')
    if (!isAuthed()) {
      setAuthed(false)
      setPortals([])
      return
    }
    listMyPortals().then(setPortals).catch(() => setPortals([]))
    hasAdvancedPermissions().then(setAdvanced).catch(() => setAdvanced(false))
  }, [])

  function switchTo(p: MyPortal) {
    setCurrentEnterprise(p)
    router.push('/spaces')
  }

  const [busy, setBusy] = useState<'' | 'logout' | 'switch'>('')

  // Sign out: clear the Payload token, then send them to the login screen.
  async function handleLogout() {
    setBusy('logout')
    try {
      await logout()
    } catch {
      /* best-effort — token is cleared locally regardless */
    }
    router.push('/login')
  }

  // Switch account: sign out, then start Google with the account chooser forced
  // (?switch=1) so a different identity can be picked. Reload to re-hydrate as them.
  async function handleSwitchAccount() {
    setBusy('switch')
    try {
      await logout()
    } catch {
      /* ignore */
    }
    try {
      await startGoogleLogin(true)
      window.location.href = '/portals'
    } catch {
      setBusy('')
      router.push('/login')
    }
  }

  function renderCard(p: MyPortal) {
    const active = p.baseUrl === activeUrl
    const isFav = p.baseUrl === favUrl
    const accent = p.primaryColor || (p.isGuardianAngel ? 'var(--lcars-amber)' : 'var(--lcars-green)')
    const diocese = dioceseOf(p.baseUrl)
    return (
      <div
        key={p.baseUrl}
        style={{
          display: 'flex',
          alignItems: 'stretch',
          borderRadius: 12,
          background: active ? 'rgba(34,204,136,0.08)' : 'rgba(17,17,34,0.55)',
          border: `1px solid ${isFav ? 'var(--lcars-amber)' : active ? 'var(--lcars-green)' : 'rgba(34,204,136,0.12)'}`,
          overflow: 'hidden',
        }}
      >
        <div style={{ width: 8, background: accent }} />
        <button
          type="button"
          onClick={() => switchTo(p)}
          style={{ flex: 1, minWidth: 0, textAlign: 'left', padding: '0.8rem 0.5rem 0.8rem 0.75rem', background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {p.isGuardianAngel && <span title="Your guardian angel" style={{ fontSize: '0.85rem' }}>👼</span>}
            <span style={{ fontSize: '0.92rem', fontWeight: 600, color: '#e8ecff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
          </div>
          <div style={{ marginTop: 2, fontSize: '0.62rem', color: 'var(--lcars-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {p.baseUrl.replace('https://', '')}
          </div>
          <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.5rem', letterSpacing: '0.1em', fontWeight: 700, color: diocese.color, border: `1px solid ${diocese.color}55`, borderRadius: 4, padding: '1px 5px' }}>
              {diocese.label}
            </span>
            {p.role && (
              <span style={{ fontSize: '0.5rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--lcars-amber)' }}>
                {p.role}{p.status && p.status !== 'active' ? ` · ${p.status}` : ''}
              </span>
            )}
            {isFav && <span style={{ fontSize: '0.5rem', letterSpacing: '0.1em', fontWeight: 700, color: 'var(--lcars-amber)' }}>HOME</span>}
            {active && !isFav && <span style={{ fontSize: '0.5rem', letterSpacing: '0.1em', fontWeight: 700, color: 'var(--lcars-green)' }}>ACTIVE</span>}
          </div>
        </button>
        {/* Home/favorite star toggle */}
        <button
          type="button"
          onClick={(e) => toggleFavorite(e, p)}
          aria-label={isFav ? 'Unset as home portal' : 'Set as home portal'}
          title={isFav ? 'Home portal' : 'Set as home'}
          style={{ padding: '0 0.9rem', background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '1.1rem', color: isFav ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.35)' }}
        >
          {isFav ? '★' : '☆'}
        </button>
      </div>
    )
  }

  function toggleFavorite(e: React.MouseEvent, p: MyPortal) {
    e.stopPropagation()
    const next = favUrl === p.baseUrl ? '' : p.baseUrl
    setFavoritePortal(next ? p : null)
    setFavUrl(next)
  }

  // Sort: home (favorite) → guardian angels → active → rest, alpha within each.
  const sorted = React.useMemo(() => {
    if (!portals) return portals
    const rank = (p: MyPortal) => {
      if (p.baseUrl === favUrl) return 0
      if (p.isGuardianAngel) return 1
      if (p.baseUrl === activeUrl) return 2
      return 3
    }
    return [...portals].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  }, [portals, favUrl, activeUrl])

  // Filter: 'all' | 'fav' (home) | an Enterprise/diocese label. Chips let you
  // narrow a growing list to one Enterprise or just your home portal.
  const [filter, setFilter] = useState<string>('all')

  // Distinct Enterprises (dioceses) present, ordered by where the home/active
  // portal lives, then alphabetically — so the Enterprise you're in leads.
  const dioceses = React.useMemo(() => {
    if (!sorted) return [] as { label: string; color: string }[]
    const seen = new Map<string, string>()
    for (const p of sorted) {
      const d = dioceseOf(p.baseUrl)
      if (!seen.has(d.label)) seen.set(d.label, d.color)
    }
    return [...seen.entries()].map(([label, color]) => ({ label, color }))
  }, [sorted])

  // Apply the active filter, then group into "Your guardian angel" (personal) vs
  // "Endeavors" (businesses) — the primary distinction. The per-card badge still
  // shows which Enterprise/diocese each portal lives on.
  const groups = React.useMemo(() => {
    if (!sorted) return [] as { label: string; color: string; portals: MyPortal[] }[]
    const visible = sorted.filter((p) => {
      if (filter === 'all') return true
      if (filter === 'fav') return p.baseUrl === favUrl
      return dioceseOf(p.baseUrl).label === filter
    })
    const guardians = visible.filter((p) => p.isGuardianAngel)
    const endeavors = visible.filter((p) => !p.isGuardianAngel)
    const out: { label: string; color: string; portals: MyPortal[] }[] = []
    if (guardians.length)
      out.push({
        label: guardians.length === 1 ? 'YOUR GUARDIAN ANGEL' : 'GUARDIAN ANGELS',
        color: 'var(--lcars-amber)',
        portals: guardians,
      })
    if (endeavors.length)
      out.push({ label: 'ENDEAVORS', color: 'var(--lcars-green)', portals: endeavors })
    return out
  }, [sorted, filter, favUrl])

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(3.4rem + env(safe-area-inset-top)) 1rem 2rem' }}>
      <PortalRibbon backHref="/" />

      <header style={{ marginBottom: '1rem' }}>
        <h1 style={{ fontSize: '1.55rem', letterSpacing: '0.2em', fontWeight: 700, color: 'var(--lcars-green)', textShadow: '0 0 14px rgba(34,204,136,0.3)' }}>
          MY PORTALS
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {portals == null ? 'Loading memberships…' : `${portals.length} portal${portals.length === 1 ? '' : 's'} · ⭐ = home · roam without re-login`}
        </p>
        {authed && (
          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={handleSwitchAccount}
              disabled={busy !== ''}
              style={{ padding: '0.35rem 0.8rem', borderRadius: 999, fontSize: '0.6rem', letterSpacing: '0.12em', fontWeight: 700, cursor: 'pointer', color: 'var(--lcars-blue)', background: 'transparent', border: '1px solid rgba(153,204,255,0.4)', WebkitTapHighlightColor: 'transparent' }}
            >
              {busy === 'switch' ? '⟳ SWITCHING…' : '⇄ SWITCH ACCOUNT'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={busy !== ''}
              style={{ padding: '0.35rem 0.8rem', borderRadius: 999, fontSize: '0.6rem', letterSpacing: '0.12em', fontWeight: 700, cursor: 'pointer', color: 'var(--lcars-text-muted)', background: 'transparent', border: '1px solid rgba(153,204,255,0.2)', WebkitTapHighlightColor: 'transparent' }}
            >
              {busy === 'logout' ? '⟳ …' : '⏻ LOG OUT'}
            </button>
          </div>
        )}
      </header>

      {!authed ? (
        <div style={{ border: '1px solid rgba(153,204,255,0.2)', borderRadius: 12, padding: '1.25rem', fontSize: '0.8rem', color: 'var(--lcars-text-muted)' }}>
          Sign in first to see the portals you belong to.
          <div style={{ marginTop: 12 }}>
            <Link href="/login" style={{ color: 'var(--lcars-blue)', textDecoration: 'none', letterSpacing: '0.12em', fontSize: '0.72rem' }}>› AUTHORIZE</Link>
          </div>
        </div>
      ) : portals == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-green)' }}>⟳ LOADING MEMBERSHIPS…</p>
      ) : portals.length === 0 ? (
        <div style={{ border: '1px solid rgba(34,204,136,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          No portal memberships on this node.
          {advanced && (
            <div style={{ marginTop: 12 }}>
              <Link href="/enterprises" style={{ color: 'var(--lcars-lavender)', textDecoration: 'none', letterSpacing: '0.12em', fontSize: '0.72rem' }}>› FIND AN ENTERPRISE TO JOIN</Link>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter chips — narrow to one Enterprise or just your home portal.
              Shown only when there's something to narrow (>1 Enterprise or a home set). */}
          {(dioceses.length > 1 || favUrl) && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              <FilterChip label="ALL" active={filter === 'all'} color="var(--lcars-green)" onClick={() => setFilter('all')} />
              {favUrl && <FilterChip label="★ HOME" active={filter === 'fav'} color="var(--lcars-amber)" onClick={() => setFilter('fav')} />}
              {dioceses.length > 1 &&
                dioceses.map((d) => (
                  <FilterChip key={d.label} label={d.label} active={filter === d.label} color={d.color} onClick={() => setFilter(d.label)} />
                ))}
            </div>
          )}

          {groups.length === 0 ? (
            <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>No portals match this filter.</p>
          ) : (
            groups.map((g) => (
              <section key={g.label} style={{ marginBottom: 16 }}>
                {/* Enterprise section header — "unified portals by Enterprise" */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 2px 8px' }}>
                  <span style={{ fontSize: '0.6rem', letterSpacing: '0.18em', fontWeight: 700, color: g.color }}>{g.label}</span>
                  <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${g.color}44, transparent)` }} />
                  <span style={{ fontSize: '0.55rem', letterSpacing: '0.1em', color: 'var(--lcars-text-muted)' }}>{g.portals.length}</span>
                </div>
                <div style={{ display: 'grid', gap: 8 }}>{g.portals.map(renderCard)}</div>
              </section>
            ))
          )}
        </>
      )}
    </main>
  )
}

/** A pill that filters the portal list by Enterprise or favorites. */
function FilterChip({ label, active, color, onClick }: { label: string; active: boolean; color: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '0.3rem 0.7rem',
        borderRadius: 999,
        fontSize: '0.6rem',
        letterSpacing: '0.12em',
        fontWeight: 700,
        cursor: 'pointer',
        color: active ? '#08111f' : color,
        background: active ? color : 'transparent',
        border: `1px solid ${active ? color : `${color}55`}`,
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      {label}
    </button>
  )
}
