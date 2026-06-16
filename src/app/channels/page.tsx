'use client'

import React, { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { listChannels, type Channel } from '@/lib/channels'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-blue-deep)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(68,136,204,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-amber)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-green)' }} />
  </div>
)

function ChannelsInner() {
  const sp = useSearchParams()
  const spaceId = sp.get('space') || ''
  const spaceName = sp.get('name') || 'Space'
  const [channels, setChannels] = useState<Channel[] | null>(null)

  useEffect(() => {
    if (!spaceId) {
      setChannels([])
      return
    }
    listChannels(spaceId).then(setChannels).catch(() => setChannels([]))
  }, [spaceId])

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}
      <header style={{ marginBottom: '1rem' }}>
        <Link href="/spaces" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ SPACES
        </Link>
        <h1 style={{ marginTop: 6, fontSize: '1.5rem', letterSpacing: '0.16em', fontWeight: 700, color: 'var(--lcars-blue)', textShadow: '0 0 14px rgba(153,204,255,0.3)' }}>
          {spaceName}
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {channels == null ? 'Loading channels…' : `${channels.length} channel${channels.length === 1 ? '' : 's'}`}
        </p>
      </header>

      {channels == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ LOADING…</p>
      ) : channels.length === 0 ? (
        <div style={{ border: '1px solid rgba(153,204,255,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          No channels here yet.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {channels.map((c) => (
            <Link
              key={c.id}
              href={`/chat?space=${encodeURIComponent(spaceId)}&channel=${encodeURIComponent(c.slug)}&name=${encodeURIComponent(c.name)}&space_name=${encodeURIComponent(spaceName)}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                borderRadius: 12,
                background: 'rgba(17,17,34,0.55)',
                border: '1px solid rgba(153,204,255,0.12)',
                overflow: 'hidden',
                textDecoration: 'none',
                color: 'inherit',
              }}
            >
              <div style={{ width: 8, alignSelf: 'stretch', background: 'var(--lcars-blue)' }} />
              <div style={{ padding: '0.85rem 0.75rem 0.85rem 0', flex: 1 }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#e8ecff' }}># {c.name}</div>
                <div style={{ marginTop: 2, fontSize: '0.58rem', letterSpacing: '0.1em', color: 'var(--lcars-blue-deep)' }}>/{c.slug}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  )
}

export default function ChannelsPage() {
  return (
    <Suspense fallback={<main style={{ padding: '3rem 1rem', color: 'var(--lcars-blue)' }}>⟳ LOADING…</main>}>
      <ChannelsInner />
    </Suspense>
  )
}
