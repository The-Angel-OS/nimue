'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { readEvents, subscribe, type AppEvent } from '@/lib/events'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-blue-deep)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(153,204,255,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-amber)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-lavender)' }} />
  </div>
)

const STATUS_COLOR: Record<string, string> = {
  local: 'var(--lcars-text-muted)',
  syncing: 'var(--lcars-amber)',
  synced: 'var(--lcars-blue)',
  failed: 'var(--lcars-red)',
}

export default function ActivityPage() {
  const [events, setEvents] = useState<AppEvent[] | null>(null)

  useEffect(() => {
    let live = true
    const refresh = () => readEvents(200).then((e) => live && setEvents(e))
    refresh()
    const unsub = subscribe(refresh) // live push from the event loop
    return () => {
      live = false
      unsub()
    }
  }, [])

  const inFlight = events?.filter((e) => e.status === 'syncing').length ?? 0

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}

      <header style={{ marginBottom: '1rem' }}>
        <Link href="/" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ BRIDGE
        </Link>
        <h1 style={{ marginTop: 6, fontSize: '1.6rem', letterSpacing: '0.2em', fontWeight: 700, color: 'var(--lcars-blue)', textShadow: '0 0 14px rgba(153,204,255,0.3)' }}>
          ACTIVITY LOG
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {events == null
            ? 'Reading the stream…'
            : `${events.length} event${events.length === 1 ? '' : 's'} on this node${inFlight ? ` · ${inFlight} in flight` : ''}`}
        </p>
      </header>

      {events == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ READING PERCEPTION STREAM…</p>
      ) : events.length === 0 ? (
        <div style={{ border: '1px solid rgba(153,204,255,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          No events yet. Post a photo in a channel — it lands here.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 6 }}>
          {events.map((e) => {
            const accent = STATUS_COLOR[e.status ?? 'local'] || 'var(--lcars-text-muted)'
            const p = (e.payload ?? {}) as Record<string, unknown>
            const summary = summarize(e.type, p)
            return (
              <div key={e.id} style={{ display: 'flex', alignItems: 'stretch', borderRadius: 10, overflow: 'hidden', background: 'rgba(17,17,34,0.55)', border: '1px solid rgba(153,204,255,0.12)' }}>
                <div style={{ width: 7, background: accent }} />
                <div style={{ flex: 1, minWidth: 0, padding: '0.6rem 0.7rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#e8ecff' }}>{e.type}</span>
                    <span style={{ fontSize: '0.55rem', letterSpacing: '0.08em', color: accent, alignSelf: 'center' }}>{(e.status ?? 'local').toUpperCase()}</span>
                  </div>
                  {summary && <div style={{ marginTop: 2, fontSize: '0.66rem', color: 'var(--lcars-text-muted)' }}>{summary}</div>}
                  <div style={{ marginTop: 2, fontSize: '0.55rem', color: '#55607a' }}>{new Date(e.ts).toLocaleString()} · {e.source}</div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </main>
  )
}

function summarize(type: string, p: Record<string, unknown>): string {
  if (type === 'photo.posted') {
    const count = typeof p.count === 'number' ? p.count : '?'
    const where = typeof p.channelSlug === 'string' ? ` → #${p.channelSlug}` : ''
    return `${count} photo${count === 1 ? '' : 's'}${where}`
  }
  const keys = Object.keys(p)
  return keys.length ? keys.map((k) => `${k}=${String(p[k])}`).slice(0, 3).join(' · ') : ''
}
