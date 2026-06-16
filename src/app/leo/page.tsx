'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { askLeo } from '@/lib/leo'
import { isAuthed, hydrateToken } from '@/lib/auth'
import { getCurrentEnterprise } from '@/lib/payload-client'

interface ChatMsg {
  id: string
  role: 'user' | 'leo'
  text: string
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
  const [err, setErr] = useState<string | null>(null)
  const convRef = useRef<string | undefined>(undefined)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setEntName(getCurrentEnterprise().name)
    hydrateToken().then(() => setAuthed(isAuthed()))
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [msgs, busy])

  async function send() {
    const text = input.trim()
    if (!text || busy) return
    setErr(null)
    setInput('')
    const userMsg: ChatMsg = { id: `u${msgs.length}`, role: 'user', text }
    setMsgs((m) => [...m, userMsg])
    setBusy(true)
    try {
      const reply = await askLeo(text, convRef.current)
      convRef.current = reply.conversationId ?? convRef.current
      setMsgs((m) => [...m, { id: `l${m.length}`, role: 'leo', text: reply.text || '…' }])
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'LEO error')
    } finally {
      setBusy(false)
    }
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send()
    }
  }

  return (
    <main style={{ height: '100dvh', display: 'flex', flexDirection: 'column', paddingTop: '2.2rem' }}>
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
          <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: '0.5rem 1rem 1rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {msgs.length === 0 && (
              <p style={{ fontSize: '0.72rem', lineHeight: 1.6, color: 'var(--lcars-text-muted)', marginTop: '1rem' }}>
                LEO is your constitutional guardian for <span style={{ color: 'var(--lcars-amber)' }}>{entName}</span>. Ask about
                spaces, bookings, products, or anything happening in this portal.
              </p>
            )}
            {msgs.map((m) => {
              const isUser = m.role === 'user'
              return (
                <div key={m.id} style={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start' }}>
                  <div
                    style={{
                      maxWidth: '82%',
                      padding: '0.6rem 0.85rem',
                      borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                      background: isUser ? 'var(--lcars-blue-deep)' : 'rgba(245,166,35,0.12)',
                      border: isUser ? 'none' : '1px solid rgba(245,166,35,0.25)',
                      color: isUser ? '#0a0a14' : '#f3e6cf',
                      fontSize: '0.85rem',
                      lineHeight: 1.45,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {m.text}
                  </div>
                </div>
              )
            })}
            {busy && (
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <div style={{ padding: '0.6rem 0.85rem', borderRadius: '14px 14px 14px 4px', background: 'rgba(245,166,35,0.08)', border: '1px solid rgba(245,166,35,0.2)', color: 'var(--lcars-amber)', fontSize: '0.75rem', letterSpacing: '0.1em' }}>
                  LEO is thinking…
                </div>
              </div>
            )}
            {err && <div style={{ fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}
          </div>

          <div style={{ display: 'flex', gap: 8, padding: '0.6rem 0.8rem', paddingBottom: 'max(0.8rem, env(safe-area-inset-bottom))', borderTop: '1px solid rgba(245,166,35,0.12)', background: 'rgba(10,10,20,0.9)' }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder="Message LEO…"
              style={{
                flex: 1,
                padding: '0.7rem 1rem',
                borderRadius: 999,
                border: '1px solid rgba(245,166,35,0.25)',
                background: 'rgba(17,17,34,0.7)',
                color: '#e8ecff',
                fontSize: '0.88rem',
                fontFamily: 'inherit',
                outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={send}
              disabled={busy || !input.trim()}
              style={{
                width: 52,
                borderRadius: 999,
                border: 'none',
                background: busy || !input.trim() ? 'rgba(245,166,35,0.35)' : 'var(--lcars-amber)',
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
