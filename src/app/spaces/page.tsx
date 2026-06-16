'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { listSpaces, getCurrentEnterprise, type PayloadResult } from '@/lib/payload-client'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-amber)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(245,166,35,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-blue-deep)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-lavender)' }} />
  </div>
)

export default function SpacesPage() {
  const [result, setResult] = useState<PayloadResult<any> | null>(null)
  const [entName, setEntName] = useState('—')

  useEffect(() => {
    setEntName(getCurrentEnterprise().name)
    listSpaces().then(setResult)
  }, [])

  const docs: any[] = (result?.data as any)?.docs ?? []
  const loading = !result

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}

      <header style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link
            href="/"
            style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}
          >
            ‹ BRIDGE
          </Link>
          <Link
            href="/portals"
            style={{ fontSize: '0.6rem', letterSpacing: '0.18em', color: 'var(--lcars-green)', textDecoration: 'none' }}
          >
            ⇄ SWITCH PORTAL
          </Link>
        </div>
        <h1
          style={{
            marginTop: 6,
            fontSize: '1.8rem',
            letterSpacing: '0.28em',
            fontWeight: 700,
            color: 'var(--lcars-amber)',
            textShadow: '0 0 14px rgba(245,166,35,0.3)',
          }}
        >
          SPACES
        </h1>
        <p
          style={{
            marginTop: 4,
            fontSize: '0.6rem',
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: 'var(--lcars-text-muted)',
          }}
        >
          {entName}
          {result && (
            <>
              {' · '}
              <span style={{ color: result.source === 'live' ? 'var(--lcars-green)' : 'var(--lcars-peach)' }}>
                {result.source}
              </span>
              {' · '}
              {docs.length} space{docs.length === 1 ? '' : 's'}
              {result.responseMs ? ` · ${result.responseMs}ms` : ''}
            </>
          )}
        </p>
      </header>

      {loading ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>
          ⟳ HAILING {entName.toUpperCase()}…
        </p>
      ) : docs.length === 0 ? (
        <div
          style={{
            border: '1px solid rgba(245,166,35,0.15)',
            borderRadius: 12,
            padding: '1.25rem',
            fontSize: '0.78rem',
            color: 'var(--lcars-text-muted)',
          }}
        >
          No spaces returned.
          {result?.error && (
            <span style={{ color: 'var(--lcars-red)' }}> ({result.error})</span>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {docs.map((s) => {
            const name = s.name ?? s.title ?? s.slug
            return (
              <Link
                key={s.id}
                href={`/channels?space=${encodeURIComponent(String(s.id))}&name=${encodeURIComponent(String(name))}`}
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  gap: 12,
                  borderRadius: 12,
                  background: 'rgba(17,17,34,0.55)',
                  border: '1px solid rgba(245,166,35,0.10)',
                  overflow: 'hidden',
                  textDecoration: 'none',
                  color: 'inherit',
                }}
              >
                <div style={{ width: 8, background: 'var(--lcars-amber)', flexShrink: 0 }} />
                <div style={{ padding: '0.85rem 0.5rem 0.85rem 0', flex: 1 }}>
                  <h2 style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--lcars-amber)' }}>{name}</h2>
                  {s.description && (
                    <p style={{ marginTop: 4, fontSize: '0.72rem', lineHeight: 1.4, color: '#aab4d4' }}>
                      {typeof s.description === 'string' ? s.description : ''}
                    </p>
                  )}
                  <p style={{ marginTop: 6, fontSize: '0.58rem', letterSpacing: '0.12em', color: 'var(--lcars-blue-deep)' }}>
                    {s.slug ? `/${s.slug}` : ''} · view channels ›
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </main>
  )
}
