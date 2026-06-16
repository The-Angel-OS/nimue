'use client'

import React, { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { loadChannelHistory, sendChannelMessage, type ChannelMsg } from '@/lib/channels'
import { uploadMedia, pickPhotos } from '@/lib/media'
import { getMe } from '@/lib/auth'
import { type LeoImage } from '@/lib/leo'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-blue-deep)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(68,136,204,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-green)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-amber)' }} />
  </div>
)

function ImageGrid({ images }: { images: LeoImage[] }) {
  if (!images.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: images.length === 1 ? '1fr' : '1fr 1fr', gap: 6, marginTop: 8 }}>
      {images.map((im, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`${im.url}-${i}`} src={im.url} alt={im.alt || 'image'} style={{ width: '100%', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', objectFit: 'cover', maxHeight: 240 }} />
      ))}
    </div>
  )
}

function ChatInner() {
  const sp = useSearchParams()
  const spaceId = sp.get('space') || ''
  const channelSlug = sp.get('channel') || ''
  const channelName = sp.get('name') || channelSlug
  const spaceName = sp.get('space_name') || ''

  const [msgs, setMsgs] = useState<ChannelMsg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [pending, setPending] = useState<Array<{ blob: Blob; preview: string }>>([])
  const [hasMore, setHasMore] = useState(false)
  const meRef = useRef<string | undefined>(undefined)
  const oldestRef = useRef<string | undefined>(undefined)
  const idsRef = useRef<Set<string>>(new Set())
  const loadingMoreRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = (smooth = true) =>
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    })

  function merge(incoming: ChannelMsg[], prepend = false) {
    const fresh = incoming.filter((m) => !idsRef.current.has(m.id))
    if (!fresh.length) return false
    fresh.forEach((m) => idsRef.current.add(m.id))
    setMsgs((prev) => (prepend ? [...fresh, ...prev] : [...prev, ...fresh]))
    return true
  }

  useEffect(() => {
    getMe().then((u) => (meRef.current = u ? String(u.id) : undefined))
    if (!spaceId || !channelSlug) return
    loadChannelHistory(spaceId, channelSlug).then((page) => {
      idsRef.current = new Set(page.messages.map((m) => m.id))
      setMsgs(page.messages)
      setHasMore(page.hasMore)
      oldestRef.current = page.oldestCreatedAt
      scrollToBottom(false)
    }).catch(() => {})

    // Light live poll for new messages.
    const t = setInterval(async () => {
      try {
        const page = await loadChannelHistory(spaceId, channelSlug, undefined, 15)
        const el = scrollRef.current
        const atBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 80 : true
        if (merge(page.messages) && atBottom) scrollToBottom()
      } catch {
        /* ignore poll errors */
      }
    }, 6000)
    return () => clearInterval(t)
  }, [spaceId, channelSlug])

  async function loadOlder() {
    if (!hasMore || loadingMoreRef.current) return
    loadingMoreRef.current = true
    const el = scrollRef.current
    const prevH = el?.scrollHeight ?? 0
    try {
      const page = await loadChannelHistory(spaceId, channelSlug, oldestRef.current)
      merge(page.messages, true)
      oldestRef.current = page.oldestCreatedAt
      setHasMore(page.hasMore)
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevH })
    } catch {
      /* ignore */
    } finally {
      loadingMoreRef.current = false
    }
  }

  function onScroll() {
    const el = scrollRef.current
    if (el && el.scrollTop < 60) loadOlder()
  }

  async function attach(source: 'camera' | 'photos') {
    try {
      const blobs = await pickPhotos(source)
      setPending((p) => [...p, ...blobs.map((b) => ({ blob: b, preview: URL.createObjectURL(b) }))])
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(m)) setErr(m)
    }
  }

  async function send() {
    const text = input.trim()
    if ((!text && pending.length === 0) || busy) return
    setErr(null)
    setInput('')
    const shots = pending
    setPending([])
    setBusy(true)
    try {
      const attachments: Array<{ media: number | string; caption?: string }> = []
      for (let i = 0; i < shots.length; i++) {
        const up = await uploadMedia(shots[i].blob, `${channelName} photo ${i + 1}`, `c-${i + 1}.jpg`)
        attachments.push({ media: up.mediaId })
      }
      await sendChannelMessage(spaceId, channelSlug, text || '(photos)', attachments)
      // Reload latest so our message (and any media) appears canonically.
      const page = await loadChannelHistory(spaceId, channelSlug, undefined, 15)
      merge(page.messages)
      scrollToBottom()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Send failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', paddingTop: 'calc(2.2rem + env(safe-area-inset-top))' }}>
      {railTop}
      <header style={{ padding: '0 1rem 0.5rem' }}>
        <Link href={`/channels?space=${encodeURIComponent(spaceId)}&name=${encodeURIComponent(spaceName)}`} style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ {spaceName.toUpperCase() || 'CHANNELS'}
        </Link>
        <h1 style={{ marginTop: 4, fontSize: '1.25rem', letterSpacing: '0.08em', fontWeight: 700, color: 'var(--lcars-blue)' }}># {channelName}</h1>
      </header>

      <div ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflowY: 'auto', padding: '0.5rem 1rem 1rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!hasMore && msgs.length > 0 && (
          <div style={{ textAlign: 'center', fontSize: '0.55rem', letterSpacing: '0.16em', color: 'var(--lcars-blue-deep)' }}>◇ START OF CHANNEL</div>
        )}
        {msgs.length === 0 && (
          <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)', marginTop: '1rem' }}>No messages yet — say hello.</p>
        )}
        {msgs.map((m) => {
          const isMe = m.authorId && meRef.current && m.authorId === meRef.current
          const accent = m.isAgent ? 'rgba(245,166,35,0.12)' : isMe ? 'var(--lcars-blue-deep)' : 'rgba(255,255,255,0.06)'
          return (
            <div key={m.id} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start' }}>
              <div style={{ maxWidth: '85%' }}>
                {!isMe && (
                  <div style={{ fontSize: '0.55rem', letterSpacing: '0.1em', color: m.isAgent ? 'var(--lcars-amber)' : 'var(--lcars-text-muted)', marginBottom: 2, paddingLeft: 6 }}>
                    {m.authorName}
                  </div>
                )}
                <div style={{ padding: '0.55rem 0.8rem', borderRadius: isMe ? '14px 14px 4px 14px' : '14px 14px 14px 4px', background: accent, border: m.isAgent ? '1px solid rgba(245,166,35,0.25)' : 'none', color: isMe ? '#0a0a14' : m.isAgent ? '#f3e6cf' : '#e8ecff', fontSize: '0.85rem', lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  {m.text}
                  {m.images.length > 0 && <ImageGrid images={m.images} />}
                </div>
              </div>
            </div>
          )
        })}
        {err && <div style={{ fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}
      </div>

      {pending.length > 0 && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '0.5rem 0.8rem', borderTop: '1px solid rgba(34,204,136,0.15)' }}>
          {pending.map((p, i) => (
            <div key={i} style={{ position: 'relative', flexShrink: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.preview} alt="" style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--lcars-green)' }} />
              <button type="button" onClick={() => setPending((pp) => pp.filter((_, j) => j !== i))} style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', border: 'none', background: 'var(--lcars-red)', color: '#fff', fontSize: 11, cursor: 'pointer' }}>×</button>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '0.6rem 0.8rem', paddingBottom: 'max(0.8rem, env(safe-area-inset-bottom))', borderTop: '1px solid rgba(153,204,255,0.12)', background: 'rgba(10,10,20,0.9)' }}>
        <button type="button" onClick={() => attach('camera')} onContextMenu={(e) => { e.preventDefault(); attach('photos') }} disabled={busy} title="Tap: camera · long-press: gallery" style={{ width: 42, height: 42, flexShrink: 0, borderRadius: '50%', border: '1px solid var(--lcars-green)', background: 'transparent', color: 'var(--lcars-green)', fontSize: '1.25rem', cursor: busy ? 'wait' : 'pointer' }} aria-label="Attach">＋</button>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} placeholder={`Message #${channelName}…`} style={{ flex: 1, minWidth: 0, padding: '0.7rem 1rem', borderRadius: 999, border: '1px solid rgba(153,204,255,0.25)', background: 'rgba(17,17,34,0.7)', color: '#e8ecff', fontSize: '0.88rem', fontFamily: 'inherit', outline: 'none' }} />
        <button type="button" onClick={send} disabled={busy || (!input.trim() && pending.length === 0)} style={{ width: 48, height: 42, flexShrink: 0, borderRadius: 999, border: 'none', background: busy || (!input.trim() && pending.length === 0) ? 'rgba(153,204,255,0.35)' : 'var(--lcars-blue)', color: '#0a0a14', fontSize: '1.1rem', fontWeight: 700, cursor: busy ? 'wait' : 'pointer' }} aria-label="Send">▸</button>
      </div>
    </main>
  )
}

export default function ChatPage() {
  return (
    <Suspense fallback={<main style={{ padding: '3rem 1rem', color: 'var(--lcars-blue)' }}>⟳ LOADING…</main>}>
      <ChatInner />
    </Suspense>
  )
}
