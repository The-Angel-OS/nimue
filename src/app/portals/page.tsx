'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { listMyPortals, type MyPortal } from '@/lib/portals'
import { isAuthed } from '@/lib/auth'
import { setCurrentEnterprise, getCurrentEnterprise } from '@/lib/payload-client'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-green)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(34,204,136,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-amber)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-blue-deep)' }} />
  </div>
)

export default function PortalsPage() {
  const router = useRouter()
  const [portals, setPortals] = useState<MyPortal[] | null>(null)
  const [activeUrl, setActiveUrl] = useState('')
  const [authed, setAuthed] = useState(true)

  useEffect(() => {
    setActiveUrl(getCurrentEnterprise().baseUrl)
    if (!isAuthed()) {
      setAuthed(false)
      setPortals([])
      return
    }
    listMyPortals()
      .then(setPortals)
      .catch(() => setPortals([]))
  }, [])

  function switchTo(p: MyPortal) {
    setCurrentEnterprise(p)
    router.push('/spaces')
  }

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}

      <header style={{ marginBottom: '1rem' }}>
        <Link href="/" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ BRIDGE
        </Link>
        <h1 style={{ marginTop: 6, fontSize: '1.55rem', letterSpacing: '0.2em', fontWeight: 700, color: 'var(--lcars-green)', textShadow: '0 0 14px rgba(34,204,136,0.3)' }}>
          MY PORTALS
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {portals == null ? 'Loading memberships…' : `${portals.length} portal${portals.length === 1 ? '' : 's'} · roam without re-login`}
        </p>
      </header>

      {!authed ? (
        <div style={{ border: '1px solid rgba(153,204,255,0.2)', borderRadius: 12, padding: '1.25rem', fontSize: '0.8rem', color: 'var(--lcars-text-muted)' }}>
          Sign in first to see the portals you belong to.
          <div style={{ marginTop: 12 }}>
            <Link href="/login" style={{ color: 'var(--lcars-blue)', textDecoration: 'none', letterSpacing: '0.12em', fontSize: '0.72rem' }}>
              › AUTHORIZE
            </Link>
          </div>
        </div>
      ) : portals == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-green)' }}>⟳ LOADING MEMBERSHIPS…</p>
      ) : portals.length === 0 ? (
        <div style={{ border: '1px solid rgba(34,204,136,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          No portal memberships on this node.
          <div style={{ marginTop: 12 }}>
            <Link href="/enterprises" style={{ color: 'var(--lcars-lavender)', textDecoration: 'none', letterSpacing: '0.12em', fontSize: '0.72rem' }}>
              › FIND AN ENTERPRISE TO JOIN
            </Link>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {portals.map((p) => {
            const active = p.baseUrl === activeUrl
            const accent = p.primaryColor || 'var(--lcars-green)'
            return (
              <button
                key={p.baseUrl}
                type="button"
                onClick={() => switchTo(p)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  textAlign: 'left',
                  borderRadius: 12,
                  padding: 0,
                  background: active ? 'rgba(34,204,136,0.08)' : 'rgba(17,17,34,0.55)',
                  border: `1px solid ${active ? 'var(--lcars-green)' : 'rgba(34,204,136,0.12)'}`,
                  cursor: 'pointer',
                  overflow: 'hidden',
                  color: 'inherit',
                }}
              >
                <div style={{ width: 8, alignSelf: 'stretch', background: accent }} />
                <div style={{ padding: '0.8rem 0.75rem 0.8rem 0', flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#e8ecff' }}>{p.name}</div>
                  <div style={{ marginTop: 2, fontSize: '0.62rem', color: 'var(--lcars-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.baseUrl.replace('https://', '')}
                  </div>
                  {p.role && (
                    <div style={{ marginTop: 3, fontSize: '0.55rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--lcars-amber)' }}>
                      {p.role}
                      {p.status && p.status !== 'active' ? ` · ${p.status}` : ''}
                    </div>
                  )}
                </div>
                {active && <span style={{ paddingRight: 12, fontSize: '0.55rem', letterSpacing: '0.12em', color: 'var(--lcars-green)' }}>ACTIVE</span>}
              </button>
            )
          })}
        </div>
      )}
    </main>
  )
}
