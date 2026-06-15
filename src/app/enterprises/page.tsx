'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  discoverEnterprises,
  filterEnterprises,
  type DiscoveredEnterprise,
} from '@/lib/federation'
import { setCurrentEnterprise, getCurrentEnterprise } from '@/lib/payload-client'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-lavender)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(204,153,204,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-amber)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-blue-deep)' }} />
  </div>
)

export default function EnterprisesPage() {
  const router = useRouter()
  const [all, setAll] = useState<DiscoveredEnterprise[] | null>(null)
  const [q, setQ] = useState('')
  const [activeUrl, setActiveUrl] = useState('')
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    setActiveUrl(getCurrentEnterprise().baseUrl)
    const ctrl = new AbortController()
    discoverEnterprises(ctrl.signal)
      .then((list) => setAll(list))
      .catch((e) => {
        setErr(e instanceof Error ? e.message : String(e))
        setAll([])
      })
    return () => ctrl.abort()
  }, [])

  const shown = useMemo(() => (all ? filterEnterprises(all, q) : []), [all, q])

  function select(e: DiscoveredEnterprise) {
    setCurrentEnterprise(e)
    router.push('/login')
  }

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}

      <header style={{ marginBottom: '1rem' }}>
        <Link href="/" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ BRIDGE
        </Link>
        <h1
          style={{
            marginTop: 6,
            fontSize: '1.6rem',
            letterSpacing: '0.22em',
            fontWeight: 700,
            color: 'var(--lcars-lavender)',
            textShadow: '0 0 14px rgba(204,153,204,0.3)',
          }}
        >
          FEDERATION
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {all == null ? 'Scanning the federation…' : `${all.length} enterprise${all.length === 1 ? '' : 's'} in range`}
        </p>
      </header>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search enterprises…"
        autoCapitalize="none"
        autoCorrect="off"
        style={{
          width: '100%',
          padding: '0.75rem 1rem',
          marginBottom: '1rem',
          borderRadius: 999,
          border: '1px solid rgba(204,153,204,0.25)',
          background: 'rgba(17,17,34,0.6)',
          color: '#e8ecff',
          fontSize: '0.85rem',
          fontFamily: 'inherit',
          outline: 'none',
        }}
      />

      {all == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-lavender)' }}>⟳ HAILING ENTRY NODES…</p>
      ) : shown.length === 0 ? (
        <div style={{ border: '1px solid rgba(204,153,204,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          {err ? <span style={{ color: 'var(--lcars-red)' }}>{err}</span> : 'No enterprises match.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {shown.map((e) => {
            const active = e.baseUrl === activeUrl
            const accent = e.primaryColor || 'var(--lcars-amber)'
            return (
              <button
                key={e.baseUrl}
                type="button"
                onClick={() => select(e)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  textAlign: 'left',
                  borderRadius: 12,
                  padding: 0,
                  background: active ? 'rgba(245,166,35,0.08)' : 'rgba(17,17,34,0.55)',
                  border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(204,153,204,0.12)'}`,
                  cursor: 'pointer',
                  overflow: 'hidden',
                  color: 'inherit',
                }}
              >
                <div style={{ width: 8, alignSelf: 'stretch', background: accent }} />
                <div style={{ padding: '0.8rem 0.75rem 0.8rem 0', flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#e8ecff' }}>{e.name}</div>
                  <div style={{ marginTop: 2, fontSize: '0.62rem', color: 'var(--lcars-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {e.baseUrl.replace('https://', '')}
                  </div>
                  <div style={{ marginTop: 3, fontSize: '0.55rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--lcars-blue-deep)' }}>
                    via {e.via}
                  </div>
                </div>
                {active && (
                  <span style={{ paddingRight: 12, fontSize: '0.55rem', letterSpacing: '0.12em', color: 'var(--lcars-amber)' }}>ACTIVE</span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </main>
  )
}
