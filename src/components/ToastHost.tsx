'use client'

/**
 * ToastHost — transient feedback for the Event Loop. Mounted once in the root
 * layout. Subscribes to the event log and pops a short-lived LCARS toast when an
 * event appears or changes status (syncing → synced/failed). The durable record
 * lives in the Activity Log; this is just the "it happened" flash.
 */
import React, { useEffect, useRef, useState } from 'react'
import { subscribe, readEvents, type AppEvent } from '@/lib/events'

interface Toast {
  id: string
  text: string
  tone: 'busy' | 'ok' | 'bad'
}

const TONE: Record<Toast['tone'], string> = {
  busy: 'var(--lcars-amber)',
  ok: 'var(--lcars-blue)',
  bad: 'var(--lcars-red)',
}

function describe(e: AppEvent): Toast | null {
  const p = (e.payload ?? {}) as { count?: number }
  const n = typeof p.count === 'number' ? p.count : undefined
  if (e.type === 'photo.posted') {
    if (e.status === 'syncing') return { id: e.id, text: `Posting ${n ?? ''} photo${n === 1 ? '' : 's'}…`, tone: 'busy' }
    if (e.status === 'synced') return { id: e.id, text: `${n ?? ''} photo${n === 1 ? '' : 's'} posted`, tone: 'ok' }
    if (e.status === 'failed') return { id: e.id, text: 'Post failed — saved to retry', tone: 'bad' }
  }
  // Any logged error surfaces as a red toast so failures are readily visible.
  if (e.type === 'error.logged') {
    const msg = (e.payload as { message?: string })?.message || 'Something went wrong'
    return { id: e.id, text: msg.length > 140 ? `${msg.slice(0, 140)}…` : msg, tone: 'bad' }
  }
  return null
}

export default function ToastHost() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const seen = useRef<Map<string, AppEvent['status']>>(new Map())

  useEffect(() => {
    let live = true
    const sync = async () => {
      const events = await readEvents(20)
      if (!live) return
      for (const e of events) {
        if (seen.current.get(e.id) === e.status) continue
        seen.current.set(e.id, e.status)
        const t = describe(e)
        if (t) push(t)
      }
    }
    // Prime `seen` without toasting the backlog, then listen live.
    readEvents(20).then((events) => {
      events.forEach((e) => seen.current.set(e.id, e.status))
    })
    const unsub = subscribe(() => void sync())
    return () => {
      live = false
      unsub()
    }
  }, [])

  function push(t: Toast) {
    setToasts((cur) => [...cur.filter((x) => x.id !== t.id), t])
    setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== t.id)), 3200)
  }

  if (toasts.length === 0) return null
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(66px + env(safe-area-inset-bottom))', zIndex: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '0 12px', pointerEvents: 'none' }}>
      {toasts.map((t) => (
        <div
          key={t.id}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, maxWidth: 420, width: '100%',
            padding: '0.6rem 0.85rem', borderRadius: 12, background: 'rgba(10,10,22,0.94)',
            border: `1px solid ${TONE[t.tone]}`, color: '#e8ecff', fontSize: '0.82rem',
            boxShadow: '0 6px 20px rgba(0,0,0,0.45)',
          }}
        >
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: TONE[t.tone], flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>{t.text}</span>
        </div>
      ))}
    </div>
  )
}
