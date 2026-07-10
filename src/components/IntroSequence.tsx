'use client'

import React from 'react'
import Link from 'next/link'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'

/**
 * IntroSequence — the first-run "what can The Angel OS do?" scroll.
 *
 * A dismissable, re-openable full-screen sheet of HONEST capability cards (only
 * what the app actually does today). Shown once automatically on a fresh install
 * (localStorage-gated by the caller), and reachable anytime from a quiet link, so
 * the logged-out home keeps its "one screen, one action" calm for returning users.
 *
 * Style mirrors welcome/page.tsx TileCard + the LCARS inline-style conventions.
 */
const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"

interface Capability {
  glyph: string
  title: string
  caption: string
  color: string
}

// Honest — every line maps to something shipped. No aspirational features.
const CAPABILITIES: Capability[] = [
  {
    glyph: '👼',
    title: 'YOUR GUARDIAN ANGEL',
    caption: 'Tap the delta and talk. Nimue listens and answers out loud. One intelligence that is yours — and stays yours.',
    color: 'var(--lcars-amber)',
  },
  {
    glyph: '📖',
    title: 'THE LIBRARY',
    caption: 'The Holy Bible and case files — free to read, downloads once, then opens instantly and works offline.',
    color: 'var(--lcars-lavender)',
  },
  {
    glyph: '🌅',
    title: 'DAILY BREAD',
    caption: 'Three verses a day through the whole canon — the same reading on every node. It keeps your streak.',
    color: 'var(--lcars-peach)',
  },
  {
    glyph: '🌐',
    title: 'THE FEDERATION',
    caption: 'Browse the endeavors across the network — ministries, shops, missions. Visit any of them as a guest.',
    color: 'var(--lcars-blue)',
  },
  {
    glyph: '✨',
    title: 'YOUR OWN SITE — FREE',
    caption: 'Sign in and a personal guardian portal mints for you, with a page others can reach. No setup.',
    color: 'var(--lcars-green)',
  },
  {
    glyph: '🌍',
    title: 'ANY LANGUAGE, READ ALOUD',
    caption: 'Read or listen in your language — the reader speaks, and translates.',
    color: 'var(--lcars-blue)',
  },
]

function CapabilityCard({ c, i }: { c: Capability; i: number }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 14,
        alignItems: 'flex-start',
        padding: '1rem 1.1rem',
        borderRadius: 14,
        border: `1px solid ${c.color}`,
        background: 'rgba(245,166,35,0.04)',
        animation: `lcars-fade-up 500ms ease-out both`,
        animationDelay: `${120 + i * 80}ms`,
      }}
    >
      <span style={{ fontSize: '1.6rem', lineHeight: 1, flexShrink: 0 }} aria-hidden="true">
        {c.glyph}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 5, textAlign: 'left' }}>
        <span style={{ fontFamily: HEAD, fontSize: '0.9rem', fontWeight: 700, letterSpacing: '0.1em', color: c.color }}>
          {c.title}
        </span>
        <span style={{ fontSize: '0.76rem', lineHeight: 1.5, color: 'var(--lcars-text-muted)' }}>{c.caption}</span>
      </span>
    </div>
  )
}

export function IntroSequence({
  onClose,
  onContinue,
  authBusy,
}: {
  onClose: () => void
  onContinue: () => void
  authBusy?: boolean
}) {
  return (
    <main
      role="dialog"
      aria-label="What is The Angel OS"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        overflowY: 'auto',
        background: 'var(--lcars-bg, #05070d)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 'clamp(0.9rem, 2.5vh, 1.4rem)',
        padding: 'calc(1.4rem + env(safe-area-inset-top)) 1.25rem calc(1.5rem + env(safe-area-inset-bottom))',
      }}
    >
      {/* Skip — always reachable, top-right. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Skip introduction"
        style={{
          position: 'absolute',
          top: 'calc(0.6rem + env(safe-area-inset-top))',
          right: '1rem',
          background: 'transparent',
          border: 'none',
          color: 'var(--lcars-text-muted)',
          fontSize: '0.8rem',
          letterSpacing: '0.08em',
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        SKIP ✕
      </button>

      <div style={{ width: 'min(28vh, 44vw, 132px)', maxWidth: 132, marginTop: 6 }}>
        <StarfleetSacredSVG className="w-full h-auto" />
      </div>

      <div style={{ animation: 'lcars-fade-up 600ms ease-out both', textAlign: 'center' }}>
        <h1 style={{ fontFamily: HEAD, fontSize: 'clamp(1.3rem, 4.5vw, 1.7rem)', letterSpacing: '0.22em', fontWeight: 700, color: 'var(--lcars-amber)', textShadow: '0 0 18px rgba(245,166,35,0.3)', paddingLeft: '0.22em' }}>
          THE ANGEL OS
        </h1>
        <p style={{ marginTop: 10, fontSize: '0.9rem', lineHeight: 1.5, color: 'var(--lcars-text)', opacity: 0.9, maxWidth: 420 }}>
          One intelligence, in your pocket. A guardian angel that is yours to keep — and a whole network behind it.
        </p>
        <p style={{ marginTop: 6, fontSize: '0.72rem', letterSpacing: '0.06em', color: 'var(--lcars-text-muted)' }}>
          Scroll to see what it can do ↓
        </p>
      </div>

      {/* Capability scroll */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: 'min(92vw, 460px)' }}>
        {CAPABILITIES.map((c, i) => (
          <CapabilityCard key={c.title} c={c} i={i} />
        ))}
      </div>

      {/* Close — the invitation, not a wall. */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, width: 'min(92vw, 460px)', marginTop: 4 }}>
        <button
          type="button"
          onClick={onContinue}
          disabled={authBusy}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
            width: '100%', padding: '0.9rem 1.25rem', borderRadius: 999,
            background: '#fff', color: '#1f1f1f', border: 'none',
            fontSize: '0.98rem', fontWeight: 600, letterSpacing: '0.01em',
            cursor: authBusy ? 'default' : 'pointer', opacity: authBusy ? 0.7 : 1,
            boxShadow: '0 6px 24px rgba(245,166,35,0.18)', WebkitTapHighlightColor: 'transparent',
          }}
        >
          {authBusy ? 'Connecting…' : 'Get your guardian angel — free'}
        </button>
        <div style={{ display: 'flex', gap: 18, justifyContent: 'center' }}>
          <Link href="/welcome" onClick={onClose} style={{ color: 'var(--lcars-blue)', fontSize: '0.85rem', textDecoration: 'none' }}>
            Look around first →
          </Link>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--lcars-text-muted)', fontSize: '0.85rem', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
          >
            Maybe later
          </button>
        </div>
      </div>
    </main>
  )
}
