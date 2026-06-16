'use client'

/**
 * /works — the Library. Audible-like grid of Works (case files + books) served
 * by the active enterprise. Tap a Work → /works/read?soul=<id>.
 */

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { listWorks, type WorkSummary } from '@/lib/works'
import { getCurrentEnterprise, absUrl } from '@/lib/payload-client'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-lavender)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(204,153,204,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-blue-deep)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-amber)' }} />
  </div>
)

const dotColor: Record<string, string> = {
  red: 'var(--lcars-red)',
  green: 'var(--lcars-green)',
  orange: 'var(--lcars-orange)',
  purple: 'var(--lcars-purple)',
}

export default function WorksPage() {
  const [works, setWorks] = useState<WorkSummary[] | null>(null)
  const [source, setSource] = useState<string>('')
  const [error, setError] = useState<string | undefined>()
  const [entName, setEntName] = useState('—')

  useEffect(() => {
    setEntName(getCurrentEnterprise().name)
    listWorks().then((r) => {
      setWorks(r.works)
      setSource(r.source)
      setError(r.error)
    })
  }, [])

  const loading = works === null

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}

      <header style={{ marginBottom: '1.25rem' }}>
        <Link href="/" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ BRIDGE
        </Link>
        <h1
          style={{
            marginTop: 6,
            fontSize: '1.8rem',
            letterSpacing: '0.28em',
            fontWeight: 700,
            color: 'var(--lcars-lavender)',
            textShadow: '0 0 14px rgba(204,153,204,0.3)',
          }}
        >
          THE LIBRARY
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {entName}
          {works && (
            <>
              {' · '}
              <span style={{ color: source === 'live' ? 'var(--lcars-green)' : 'var(--lcars-peach)' }}>{source}</span>
              {' · '}
              {works.length} work{works.length === 1 ? '' : 's'}
            </>
          )}
        </p>
      </header>

      {loading ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ OPENING THE LIBRARY…</p>
      ) : works.length === 0 ? (
        <div style={{ border: '1px solid rgba(204,153,204,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          No works in this node&apos;s Library yet.
          {error && <span style={{ color: 'var(--lcars-red)' }}> ({error})</span>}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {works.map((w) => (
            <Link
              key={w.id}
              href={`/works/read?soul=${encodeURIComponent(w.id)}`}
              style={{
                display: 'flex',
                gap: 12,
                borderRadius: 12,
                background: 'rgba(17,17,34,0.55)',
                border: '1px solid rgba(204,153,204,0.12)',
                overflow: 'hidden',
                textDecoration: 'none',
                color: 'inherit',
              }}
            >
              {/* cover or spine */}
              {w.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={absUrl(w.cover)}
                  alt=""
                  style={{ width: 72, minHeight: 96, objectFit: 'cover', flexShrink: 0, background: '#0a0a14' }}
                />
              ) : (
                <div style={{ width: 8, background: 'var(--lcars-lavender)', flexShrink: 0 }} />
              )}
              <div style={{ padding: '0.85rem 0.7rem 0.85rem 0', flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      fontSize: '0.5rem',
                      letterSpacing: '0.14em',
                      textTransform: 'uppercase',
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: w.type === 'book' ? 'rgba(245,166,35,0.16)' : 'rgba(153,204,255,0.14)',
                      color: w.type === 'book' ? 'var(--lcars-amber)' : 'var(--lcars-blue)',
                    }}
                  >
                    {w.type === 'book' ? `BOOK · ${w.unitCount}p` : `CASE FILE · ${w.unitCount}`}
                  </span>
                  {w.status && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.5rem', letterSpacing: '0.1em', color: 'var(--lcars-text-muted)' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor[w.statusColor] || 'var(--lcars-green)' }} />
                    </span>
                  )}
                </div>
                <h2 style={{ marginTop: 5, fontSize: '0.98rem', fontWeight: 700, color: 'var(--lcars-amber)' }}>{w.title}</h2>
                {w.subtitle && <p style={{ marginTop: 2, fontSize: '0.7rem', color: 'var(--lcars-lavender)' }}>{w.subtitle}</p>}
                <p
                  style={{
                    marginTop: 5,
                    fontSize: '0.72rem',
                    lineHeight: 1.45,
                    color: '#aab4d4',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {w.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  )
}
