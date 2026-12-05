'use client'

import React from 'react'
import Link from 'next/link'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'

/**
 * IntroSequence — the first-run "what is The Angel OS?" sequence.
 *
 * The first thing a stranger sees. A quiet sanctuary: the sacred delta breathing,
 * one true promise, then an honest scroll of what the app actually does — closing
 * with an invitation, never a wall. Shown once on a fresh install (localStorage-
 * gated by the caller), reopenable from a quiet link, so the logged-out home keeps
 * its "one screen, one action" calm for everyone who returns.
 *
 * Styling: LCARS inline-style + globals.css vars/keyframes (mirrors welcome page).
 */
const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"
const BRIGHT = '#e8ecff'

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
    title: 'Your guardian angel',
    caption: 'Tap the delta and talk. She listens, and answers out loud. One intelligence that is yours — and stays yours.',
    color: 'var(--lcars-amber)',
  },
  {
    glyph: '📖',
    title: 'The Library',
    caption: 'The Holy Bible and case files — free to read, downloaded once, then instant and fully offline.',
    color: 'var(--lcars-lavender)',
  },
  {
    glyph: '🌅',
    title: 'Daily Bread',
    caption: 'Three verses a day through the whole canon — the same reading on every node. It keeps your streak.',
    color: 'var(--lcars-peach)',
  },
  {
    glyph: '📺',
    title: 'Posts & Videos',
    caption: 'Watch portal YouTube videos, read articles, and scan timestamped transcripts — all in one clean feed.',
    color: 'var(--lcars-blue)',
  },
  {
    glyph: '✨',
    title: 'Your own site — free',
    caption: 'Sign in and a personal guardian portal mints for you, with a page others can reach. No setup, ever.',
    color: 'var(--lcars-green)',
  },
  {
    glyph: '🌍',
    title: 'Any language, read aloud',
    caption: 'Read or listen in your own language — the reader speaks, and translates as it goes.',
    color: 'var(--lcars-blue)',
  },
]

function CapabilityCard({ c, i }: { c: Capability; i: number }) {
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        gap: 14,
        alignItems: 'flex-start',
        padding: '0.95rem 1.05rem 0.95rem 1.15rem',
        borderRadius: 14,
        background: 'rgba(255,255,255,0.035)',
        border: '1px solid rgba(255,255,255,0.06)',
        overflow: 'hidden',
        animation: 'lcars-fade-up 560ms cubic-bezier(0.16,1,0.3,1) both',
        animationDelay: `${180 + i * 90}ms`,
      }}
    >
      {/* left accent bar in the card's color */}
      <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, background: c.color, opacity: 0.9 }} />
      <span
        aria-hidden="true"
        style={{
          fontSize: '1.35rem',
          lineHeight: 1,
          flexShrink: 0,
          width: 40,
          height: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 10,
          background: 'rgba(255,255,255,0.05)',
        }}
      >
        {c.glyph}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'left', minWidth: 0 }}>
        <span style={{ fontFamily: HEAD, fontSize: '0.86rem', fontWeight: 700, letterSpacing: '0.06em', color: c.color }}>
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
        // Sanctuary: deep night with two soft glows drifting behind the content.
        background:
          'radial-gradient(120% 80% at 50% -10%, rgba(245,166,35,0.16), transparent 55%),' +
          'radial-gradient(90% 70% at 85% 20%, rgba(204,153,204,0.12), transparent 60%),' +
          'var(--lcars-dark-bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 'clamp(0.9rem, 2.4vh, 1.35rem)',
        padding: 'calc(1.6rem + env(safe-area-inset-top)) 1.25rem calc(1.6rem + env(safe-area-inset-bottom))',
      }}
    >
      {/* Skip — always reachable, never a trap. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Skip introduction"
        style={{
          position: 'absolute',
          top: 'calc(0.7rem + env(safe-area-inset-top))',
          right: '1rem',
          background: 'transparent',
          border: 'none',
          color: 'var(--lcars-text-muted)',
          fontSize: '0.78rem',
          letterSpacing: '0.1em',
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        SKIP ✕
      </button>

      {/* The delta, breathing, haloed. */}
      <div style={{ position: 'relative', display: 'grid', placeItems: 'center', marginTop: 4 }}>
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: 190,
            height: 190,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(245,166,35,0.28), transparent 70%)',
            color: 'var(--lcars-amber)',
            animation: 'lcars-glow-pulse 4.5s ease-in-out infinite',
          }}
        />
        <div style={{ width: 'min(26vh, 42vw, 124px)', maxWidth: 124, animation: 'lcars-heartbeat 5s ease-in-out infinite' }}>
          <StarfleetSacredSVG className="w-full h-auto" />
        </div>
      </div>

      <div style={{ animation: 'lcars-fade-up 700ms cubic-bezier(0.16,1,0.3,1) both', textAlign: 'center', maxWidth: 440 }}>
        <h1 style={{ fontFamily: HEAD, fontSize: 'clamp(1.35rem, 4.6vw, 1.75rem)', letterSpacing: '0.24em', fontWeight: 700, color: 'var(--lcars-amber)', textShadow: '0 0 22px rgba(245,166,35,0.35)', paddingLeft: '0.24em' }}>
          THE ANGEL OS
        </h1>
        <p style={{ marginTop: 12, fontSize: '1rem', lineHeight: 1.5, color: BRIGHT, fontWeight: 500 }}>
          A guardian angel that keeps working for you — even when you can&rsquo;t.
        </p>
        <p style={{ marginTop: 8, fontSize: '0.82rem', lineHeight: 1.5, color: 'var(--lcars-text-muted)' }}>
          One intelligence, in your pocket. Yours to keep, with a whole network behind it.
        </p>
        <p style={{ marginTop: 14, fontSize: '0.68rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)', opacity: 0.8 }}>
          ↓ &nbsp;WHAT IT CAN DO
        </p>
      </div>

      {/* Capability scroll */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 11, width: 'min(92vw, 440px)' }}>
        {CAPABILITIES.map((c, i) => (
          <CapabilityCard key={c.title} c={c} i={i} />
        ))}
      </div>

      {/* The invitation. */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 15, width: 'min(92vw, 440px)', marginTop: 6 }}>
        <button
          type="button"
          onClick={onContinue}
          disabled={authBusy}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
            width: '100%', padding: '0.95rem 1.25rem', borderRadius: 999,
            background: '#fff', color: '#1f1f1f', border: 'none',
            fontSize: '0.98rem', fontWeight: 600, letterSpacing: '0.01em',
            cursor: authBusy ? 'default' : 'pointer', opacity: authBusy ? 0.7 : 1,
            boxShadow: '0 8px 30px rgba(245,166,35,0.22)', WebkitTapHighlightColor: 'transparent',
          }}
        >
          {authBusy ? 'Connecting…' : 'Get your guardian angel — free'}
        </button>
        <div style={{ display: 'flex', gap: 20, justifyContent: 'center' }}>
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
