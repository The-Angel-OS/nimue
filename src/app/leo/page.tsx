'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { askLeoStream, resolveLeoChannel, loadHistory, type LeoImage, type LeoChannel, type LeoHistoryMsg } from '@/lib/leo'
import { uploadMedia, pickPhotos } from '@/lib/media'
import { sendChannelMessage } from '@/lib/channels'
import { isAuthed, hydrateToken } from '@/lib/auth'
import { getCurrentEnterprise } from '@/lib/payload-client'
import { MsgImages } from '@/components/MsgImage'
import { logClientError, describeError } from '@/lib/log'

interface ChatMsg {
  id: string
  role: 'user' | 'leo'
  text: string
  images?: LeoImage[]
}

interface Pending {
  blob: Blob
  preview: string
}

/** Friendly label for a LEO tool name in the live tool-use indicator. A few
 *  common ones get human phrasing; the rest fall back to Title Case. */
const TOOL_LABELS: Record<string, string> = {
  payload_find: 'Searching records',
  payload_update: 'Updating record',
  payload_create: 'Creating record',
  payload_delete: 'Removing record',
  send_message: 'Sending message',
  add_gallery_to_page: 'Building gallery',
  set_page_hero: 'Setting hero image',
  generate_theme_aware_image: 'Generating image',
  get_daily_bread: 'Fetching daily bread',
  query_system: 'Reading the system',
  check_node_health: 'Checking nodes',
}
function prettyTool(name: string): string {
  return TOOL_LABELS[name] || name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-amber)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(245,166,35,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-green)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-blue-deep)' }} />
  </div>
)

export default function LeoPage() {
  const [entName, setEntName] = useState('—')
  const [authed, setAuthed] = useState(true)
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  // Live tool-use indicator — the tools LEO invokes this turn, in order, each
  // flipping done when its result streams back. Shows "real thinking" is happening.
  const [tools, setTools] = useState<{ name: string; done: boolean }[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const convRef = useRef<string | undefined>(undefined)
  const channelRef = useRef<LeoChannel | null>(null)
  const oldestRef = useRef<string | undefined>(undefined)
  const loadingMoreRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const toChat = (m: LeoHistoryMsg): ChatMsg => ({
    id: m.id,
    role: m.role,
    text: m.text,
    images: m.images.length ? m.images : undefined,
  })

  const scrollToBottom = (smooth = true) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    })
  }

  useEffect(() => {
    setEntName(getCurrentEnterprise().name)
    hydrateToken().then(async () => {
      const ok = isAuthed()
      setAuthed(ok)
      if (!ok) return
      // Resolve the shared LEO DM channel (same as web) → observable + memory.
      const ch = await resolveLeoChannel().catch(() => null)
      channelRef.current = ch
      if (!ch) return
      try {
        const page = await loadHistory(ch)
        setMsgs(page.messages.map(toChat))
        setHasMore(page.hasMore)
        oldestRef.current = page.oldestCreatedAt
        scrollToBottom(false)
      } catch {
        /* no history yet */
      }
    })
  }, [])

  async function loadOlder() {
    const ch = channelRef.current
    if (!ch || !hasMore || loadingMoreRef.current) return
    loadingMoreRef.current = true
    setLoadingMore(true)
    const el = scrollRef.current
    const prevH = el?.scrollHeight ?? 0
    try {
      const page = await loadHistory(ch, oldestRef.current)
      if (page.messages.length) {
        setMsgs((prev) => [...page.messages.map(toChat), ...prev])
        oldestRef.current = page.oldestCreatedAt
      }
      setHasMore(page.hasMore)
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevH // preserve position after prepend
      })
    } catch {
      /* ignore */
    } finally {
      loadingMoreRef.current = false
      setLoadingMore(false)
    }
  }

  function onScroll() {
    const el = scrollRef.current
    if (el && el.scrollTop < 60) loadOlder()
  }

  async function attach(source: 'camera' | 'photos') {
    setErr(null)
    try {
      const blobs = await pickPhotos(source)
      setPending((p) => [...p, ...blobs.map((b) => ({ blob: b, preview: URL.createObjectURL(b) }))])
    } catch (e) {
      // user cancel is common — only surface (and log) real errors
      const { message, details } = describeError(e)
      if (!/cancel/i.test(message)) {
        setErr(message)
        void logClientError({ source: 'nimue/leo', message: `Attach failed: ${message}`, details, toast: true })
      }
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
    setTools([])

    try {
      // 1. Upload any attached photos → public URLs for LEO vision.
      const images: LeoImage[] = []
      if (shots.length) {
        setStatus(`Uploading ${shots.length} photo${shots.length === 1 ? '' : 's'}…`)
        for (let i = 0; i < shots.length; i++) {
          const up = await uploadMedia(shots[i].blob, `LEO photo ${i + 1}`, `leo-${i + 1}.jpg`)
          images.push({ url: up.url, mediaId: up.mediaId, alt: `photo ${i + 1}` })
        }
      }

      // Echo the user turn (with thumbnails).
      setMsgs((m) => [
        ...m,
        { id: `u${Date.now()}`, role: 'user', text: text || '(photos)', images: images.length ? images : undefined },
      ])
      scrollToBottom()

      setStatus(images.length ? 'LEO is looking…' : null)
      const prompt =
        text || (images.length ? 'Take an inventory of the items in these photos.' : '')

      // Persist OUR message to the DM channel — /api/leo/stream only saves LEO's
      // reply, so without this the user turn vanishes on reload. (Web does the same
      // via /api/chat/send before streaming.)
      const ch = channelRef.current
      if (ch) {
        await sendChannelMessage(
          ch.spaceId,
          ch.channelSlug,
          prompt,
          images.map((im) => ({ media: im.mediaId! })).filter((a) => a.media != null),
        ).catch(() => {
          /* non-fatal: optimistic echo still shows it this session */
        })
      }
      const reply = await askLeoStream(
        prompt,
        {
          conversationId: convRef.current,
          images,
          spaceId: channelRef.current?.spaceId,
          channelSlug: channelRef.current?.channelSlug,
        },
        (ev) => {
          if (ev.type === 'tool_call' && ev.name) {
            const name = ev.name
            const executed = ev.toolStatus === 'executed'
            setTools((prev) => {
              const i = prev.findIndex((t) => t.name === name)
              if (i >= 0) {
                if (!executed) return prev
                const copy = [...prev]
                copy[i] = { name, done: true }
                return copy
              }
              return [...prev, { name, done: executed }]
            })
          }
        },
      )
      convRef.current = reply.conversationId ?? convRef.current
      setMsgs((m) => [...m, { id: `l${Date.now()}`, role: 'leo', text: reply.text || '…', images: reply.images }])
      scrollToBottom()
    } catch (e) {
      // Bubble up: show the user a message AND post to Core's central error log
      // (logError → application-logs + AI Bus + Gotify), so a silent image-submit
      // failure is never invisible to Leo/Scotty again.
      const { message, details } = describeError(e)
      setErr(message)
      void logClientError({
        source: 'nimue/leo',
        message: `LEO submit failed: ${message}`,
        details,
        spaceId: channelRef.current?.spaceId,
        toast: true,
      })
    } finally {
      setBusy(false)
      setStatus(null)
      setTools([])
    }
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  return (
    <main style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', paddingTop: 'calc(2.2rem + env(safe-area-inset-top))' }}>
      {railTop}

      <header style={{ padding: '0 1rem 0.6rem' }}>
        <Link href="/" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ BRIDGE
        </Link>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
          <h1 style={{ fontSize: '1.5rem', letterSpacing: '0.3em', fontWeight: 700, color: 'var(--lcars-amber)', textShadow: '0 0 14px rgba(245,166,35,0.3)' }}>
            LEO
          </h1>
          <span style={{ fontSize: '0.55rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
            Guardian · {entName}
          </span>
        </div>
      </header>

      {!authed ? (
        <div style={{ margin: '1rem', border: '1px solid rgba(153,204,255,0.2)', borderRadius: 12, padding: '1.25rem', fontSize: '0.8rem', color: 'var(--lcars-text-muted)' }}>
          Sign in to talk to LEO.
          <div style={{ marginTop: 12 }}>
            <Link href="/login" style={{ color: 'var(--lcars-blue)', textDecoration: 'none', letterSpacing: '0.12em', fontSize: '0.72rem' }}>› AUTHORIZE</Link>
          </div>
        </div>
      ) : (
        <>
          <div ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflowY: 'auto', padding: '0.5rem 1rem 1rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {loadingMore && (
              <div style={{ textAlign: 'center', fontSize: '0.6rem', letterSpacing: '0.18em', color: 'var(--lcars-text-muted)', padding: '0.3rem' }}>
                ⟳ LOADING EARLIER…
              </div>
            )}
            {!hasMore && msgs.length > 0 && (
              <div style={{ textAlign: 'center', fontSize: '0.55rem', letterSpacing: '0.16em', color: 'var(--lcars-blue-deep)', padding: '0.2rem' }}>
                ◇ START OF CONVERSATION
              </div>
            )}
            {msgs.length === 0 && (
              <p style={{ fontSize: '0.72rem', lineHeight: 1.6, color: 'var(--lcars-text-muted)', marginTop: '1rem' }}>
                LEO is your constitutional guardian for <span style={{ color: 'var(--lcars-amber)' }}>{entName}</span>. Ask anything —
                or tap <span style={{ color: 'var(--lcars-green)' }}>＋</span> to attach photos and say
                <span style={{ color: '#cdd6f4' }}> &ldquo;inventory these items.&rdquo;</span>
              </p>
            )}
            {msgs.map((m) => {
              const isUser = m.role === 'user'
              return (
                <div key={m.id} style={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start' }}>
                  <div
                    style={{
                      maxWidth: '85%',
                      padding: '0.6rem 0.85rem',
                      borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                      background: isUser ? 'var(--chat-user-bg)' : 'var(--chat-leo-bg)',
                      border: isUser ? 'none' : '1px solid var(--chat-leo-border)',
                      color: isUser ? 'var(--chat-user-text)' : 'var(--chat-leo-text)',
                      fontSize: '0.85rem',
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {m.text}
                    {m.images && <MsgImages images={m.images} />}
                  </div>
                </div>
              )
            })}
            {(busy || status) && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0.6rem 0.85rem', borderRadius: '14px 14px 14px 4px', background: 'var(--chat-leo-bg)', border: '1px solid var(--chat-leo-border)', color: 'var(--chat-leo-name)', fontSize: '0.75rem', letterSpacing: '0.1em' }}>
                  <span>{status || (tools.length ? 'LEO is working…' : 'LEO is thinking…')}</span>
                  {/* Live tool-use indicator — real work happening under the covers. */}
                  {tools.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {tools.map((t) => (
                        <span
                          key={t.name}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '0.15rem 0.5rem',
                            borderRadius: 999,
                            fontSize: '0.6rem',
                            letterSpacing: '0.08em',
                            border: `1px solid ${t.done ? 'rgba(34,204,136,0.4)' : 'rgba(245,166,35,0.4)'}`,
                            background: t.done ? 'rgba(34,204,136,0.12)' : 'rgba(245,166,35,0.1)',
                            color: t.done ? 'var(--lcars-green)' : 'var(--lcars-amber)',
                          }}
                        >
                          <span aria-hidden>{t.done ? '✓' : '⟳'}</span>
                          {prettyTool(t.name)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
            {err && <div style={{ fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}
          </div>

          {/* Pending attachments tray */}
          {pending.length > 0 && (
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '0.5rem 0.8rem', borderTop: '1px solid rgba(34,204,136,0.15)' }}>
              {pending.map((p, i) => (
                <div key={i} style={{ position: 'relative', flexShrink: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.preview} alt="" style={{ width: 56, height: 56, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--lcars-green)' }} />
                  <button
                    type="button"
                    onClick={() => setPending((pp) => pp.filter((_, j) => j !== i))}
                    style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', border: 'none', background: 'var(--lcars-red)', color: '#fff', fontSize: 11, lineHeight: '18px', cursor: 'pointer' }}
                    aria-label="Remove"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '0.6rem 0.8rem', paddingBottom: 'max(0.8rem, env(safe-area-inset-bottom))', borderTop: '1px solid rgba(245,166,35,0.12)', background: 'rgba(10,10,20,0.9)' }}>
            <button
              type="button"
              onClick={() => attach('camera')}
              onContextMenu={(e) => { e.preventDefault(); attach('photos') }}
              disabled={busy}
              title="Tap: camera · long-press: gallery"
              style={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', border: '1px solid var(--lcars-green)', background: 'transparent', color: 'var(--lcars-green)', fontSize: '1.3rem', cursor: busy ? 'wait' : 'pointer' }}
              aria-label="Attach photos"
            >
              ＋
            </button>
            <button
              type="button"
              onClick={() => attach('photos')}
              disabled={busy}
              style={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', border: '1px solid rgba(153,204,255,0.4)', background: 'transparent', color: 'var(--lcars-blue)', fontSize: '1.05rem', cursor: busy ? 'wait' : 'pointer' }}
              aria-label="Pick from gallery"
            >
              🖼
            </button>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder={pending.length ? 'Add a note (optional)…' : 'Message LEO…'}
              rows={1}
              inputMode="text"
              autoCapitalize="sentences"
              autoCorrect="on"
              spellCheck
              enterKeyHint="send"
              style={{
                flex: 1,
                padding: '0.6rem 1rem',
                borderRadius: 18,
                resize: 'none',
                maxHeight: 120,
                lineHeight: 1.35,
                border: '1px solid rgba(245,166,35,0.25)',
                background: 'rgba(17,17,34,0.7)',
                color: '#e8ecff',
                fontSize: '0.88rem',
                fontFamily: 'inherit',
                outline: 'none',
                minWidth: 0,
              }}
            />
            <button
              type="button"
              onClick={send}
              disabled={busy || (!input.trim() && pending.length === 0)}
              style={{
                width: 48,
                height: 44,
                flexShrink: 0,
                borderRadius: 999,
                border: 'none',
                background: busy || (!input.trim() && pending.length === 0) ? 'rgba(245,166,35,0.35)' : 'var(--lcars-amber)',
                color: '#0a0a14',
                fontSize: '1.1rem',
                fontWeight: 700,
                cursor: busy ? 'wait' : 'pointer',
              }}
              aria-label="Send"
            >
              ▸
            </button>
          </div>
        </>
      )}
    </main>
  )
}
