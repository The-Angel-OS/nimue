'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { listSpaces, getCurrentEnterprise } from '@/lib/payload-client'
import { listChannels, type Channel } from '@/lib/channels'
import {PortalStore} from '@/components/StoryShop'
import { PortalRibbon } from '@/components/PortalRibbon'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-amber)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(245,166,35,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-blue-deep)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-green)' }} />
  </div>
)

interface Space {
  id: string
  name: string
  slug?: string
}

const LAST_SPACE_KEY = 'nimue.lastSpace'

export default function BrowsePage() {
  const router = useRouter()
  const [entName, setEntName] = useState('—')
  const [spaces, setSpaces] = useState<Space[] | null>(null)
  const [activeSpace, setActiveSpace] = useState<Space | null>(null)
  const [channels, setChannels] = useState<Channel[] | null>(null)
  const [picker, setPicker] = useState(false)
  const lastChanRef = useRef<string>('')

  useEffect(() => {
    setEntName(getCurrentEnterprise().name)
    try {
      lastChanRef.current = window.localStorage.getItem('nimue.lastChannel') || ''
    } catch {
      /* ignore */
    }
    listSpaces().then((r) => {
      const docs: any[] = (r.data as any)?.docs ?? []
      const mapped: Space[] = docs.map((s) => ({ id: String(s.id), name: s.name ?? s.title ?? s.slug, slug: s.slug }))
      setSpaces(mapped)
      // Restore last space, else first.
      let initial = mapped[0] ?? null
      try {
        const lastId = window.localStorage.getItem(LAST_SPACE_KEY)
        const found = mapped.find((s) => s.id === lastId)
        if (found) initial = found
      } catch {
        /* ignore */
      }
      setActiveSpace(initial)
    })
  }, [])

  useEffect(() => {
    if (!activeSpace) return
    setChannels(null)
    try {
      window.localStorage.setItem(LAST_SPACE_KEY, activeSpace.id)
    } catch {
      /* ignore */
    }
    listChannels(activeSpace.id).then(setChannels).catch(() => setChannels([]))
  }, [activeSpace])

  function openChannel(c: Channel) {
    if (!activeSpace) return
    try {
      window.localStorage.setItem(
        'nimue.lastChannel',
        `/chat?space=${encodeURIComponent(activeSpace.id)}&channel=${encodeURIComponent(c.slug)}&name=${encodeURIComponent(c.name)}&space_name=${encodeURIComponent(activeSpace.name)}`,
      )
    } catch {
      /* ignore */
    }
    router.push(
      `/chat?space=${encodeURIComponent(activeSpace.id)}&channel=${encodeURIComponent(c.slug)}&name=${encodeURIComponent(c.name)}&space_name=${encodeURIComponent(activeSpace.name)}`,
    )
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1rem 2rem' }}>
      <PortalRibbon backHref="/" />
      <header style={{ marginBottom: '0.75rem' }}>
        <p style={{ fontSize: '0.55rem', letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {entName}
        </p>
      </header>
      <PortalStore/>

      {/* Space selector (Discord-style server dropdown) */}
      <button
        type="button"
        onClick={() => setPicker((p) => !p)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.8rem 1rem',
          borderRadius: 12,
          border: '1px solid rgba(245,166,35,0.3)',
          background: 'rgba(245,166,35,0.08)',
          color: 'var(--lcars-amber)',
          cursor: 'pointer',
        }}
      >
        <span style={{ fontSize: '1.05rem', fontWeight: 700, letterSpacing: '0.04em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {activeSpace ? `▾ ${activeSpace.name}` : spaces == null ? 'Loading…' : 'Select a space'}
        </span>
        <span style={{ fontSize: '0.55rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)' }}>
          {spaces ? `${spaces.length} SPACES` : ''}
        </span>
      </button>

      {picker && spaces && (
        <div style={{ marginTop: 6, display: 'grid', gap: 4, border: '1px solid rgba(245,166,35,0.15)', borderRadius: 12, padding: 6, background: 'rgba(17,17,34,0.8)' }}>
          {spaces.map((s) => {
            const active = activeSpace?.id === s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveSpace(s)
                  setPicker(false)
                }}
                style={{
                  textAlign: 'left',
                  padding: '0.6rem 0.8rem',
                  borderRadius: 8,
                  border: 'none',
                  background: active ? 'rgba(245,166,35,0.15)' : 'transparent',
                  color: active ? 'var(--lcars-amber)' : '#e8ecff',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                {active ? '◉ ' : '○ '}
                {s.name}
              </button>
            )
          })}
        </div>
      )}

      {/* Channels in the active space */}
      <div style={{ marginTop: '1.1rem' }}>
        <p style={{ fontSize: '0.55rem', letterSpacing: '0.22em', color: 'var(--lcars-blue-deep)', marginBottom: 8 }}>CHANNELS</p>
        {channels == null ? (
          <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ LOADING…</p>
        ) : channels.length === 0 ? (
          <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>No channels here.</p>
        ) : (
          <div style={{ display: 'grid', gap: 4 }}>
            {channels.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openChannel(c)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  textAlign: 'left',
                  padding: '0.65rem 0.85rem',
                  borderRadius: 10,
                  border: '1px solid rgba(153,204,255,0.12)',
                  background: 'rgba(17,17,34,0.55)',
                  color: '#e8ecff',
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                }}
              >
                <span style={{ color: 'var(--lcars-blue-deep)' }}>#</span>
                {c.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Direct messages */}
      <div style={{ marginTop: '1.25rem' }}>
        <p style={{ fontSize: '0.55rem', letterSpacing: '0.22em', color: 'var(--lcars-amber)', marginBottom: 8 }}>DIRECT MESSAGES</p>
        <Link
          href="/leo"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0.65rem 0.85rem',
            borderRadius: 10,
            border: '1px solid rgba(245,166,35,0.2)',
            background: 'rgba(245,166,35,0.06)',
            color: 'var(--lcars-amber)',
            fontSize: '0.9rem',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          🛰 LEO · Guardian
        </Link>
      </div>
    </main>
  )
}
