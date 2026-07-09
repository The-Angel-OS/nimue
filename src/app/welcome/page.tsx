'use client'

/**
 * /welcome — the ANONYMOUS bridge. "Look around first" lands here.
 *
 * A guest hasn't signed in yet, but the platform already has real things to
 * give them — the Library (public Works API, offline-cached), the Daily Bread,
 * and the federation directory. This panel surfaces exactly those, plus the
 * one conversion CTA: get your guardian angel (Google sign-in). Everything a
 * guest taps here WORKS without auth — no dead ends, no empty spaces list.
 *
 * Monetization ladder rung 0: interact anonymously → see the value → mint the
 * angel. Auth-only surfaces (LEO chat, Spaces) show as locked with an honest
 * "sign in unlocks this" instead of failing.
 */

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { getDailyBread, type DailyBread } from '@/lib/works'
import { isAuthed } from '@/lib/auth'
import { PortalRibbon } from '@/components/PortalRibbon'

const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"

interface Tile {
  href: string
  title: string
  caption: string
  color: string
  locked?: boolean
}

function TileCard({ t }: { t: Tile }) {
  return (
    <Link
      href={t.href}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '1rem 1.1rem',
        borderRadius: 14,
        border: `1px solid ${t.locked ? 'rgba(136,146,176,0.25)' : t.color}`,
        background: t.locked ? 'rgba(136,146,176,0.05)' : 'rgba(245,166,35,0.05)',
        textDecoration: 'none',
        opacity: t.locked ? 0.75 : 1,
      }}
    >
      <span style={{ fontFamily: HEAD, fontSize: '0.95rem', fontWeight: 700, letterSpacing: '0.1em', color: t.locked ? 'var(--lcars-text-muted)' : t.color }}>
        {t.title}
        {t.locked && <span style={{ marginLeft: 8, fontSize: '0.6rem', letterSpacing: '0.14em' }}>🔒</span>}
      </span>
      <span style={{ fontSize: '0.72rem', lineHeight: 1.45, color: 'var(--lcars-text-muted)' }}>{t.caption}</span>
    </Link>
  )
}

export default function WelcomePage() {
  const [bread, setBread] = useState<DailyBread | null>(null)
  const [authed, setAuthed] = useState(false)

  useEffect(() => {
    setAuthed(isAuthed())
    getDailyBread().then((r) => setBread(r.bread)).catch(() => {})
  }, [])

  const openTiles: Tile[] = [
    {
      href: '/works',
      title: 'THE LIBRARY',
      caption: 'Books and case files — free to read, downloads once, works offline. The Holy Bible opens instantly.',
      color: 'var(--lcars-lavender)',
    },
    ...(bread
      ? [{
          href: bread.page?.ref
            ? `/works/read?soul=${encodeURIComponent(bread.soul)}&ref=${encodeURIComponent(bread.page.ref)}`
            : '/works/read?soul=holy-bible',
          title: 'DAILY BREAD',
          caption: `${bread.ref} — today's reading, same verses on every node.`,
          color: 'var(--lcars-amber)',
        }]
      : []),
    {
      href: '/enterprises',
      title: 'THE FEDERATION',
      caption: 'Browse the endeavors on this network — ministries, shops, missions. Visit any of them as a guest.',
      color: 'var(--lcars-blue)',
    },
  ]

  const lockedTiles: Tile[] = authed
    ? []
    : [
        {
          href: '/',
          title: 'TALK TO YOUR ANGEL',
          caption: 'Sign in and a personal guardian angel is minted for you — free, instantly. Your own portal, chat, and book-me link.',
          color: 'var(--lcars-amber)',
          locked: true,
        },
        {
          href: '/',
          title: 'SPACES',
          caption: 'Community channels unlock when you sign in.',
          color: 'var(--lcars-blue)',
          locked: true,
        },
      ]

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(3.4rem + env(safe-area-inset-top)) 1rem 2.5rem' }}>
      <PortalRibbon backHref="/" />

      <header style={{ margin: '0.4rem 0 1.2rem' }}>
        <h1 style={{ fontFamily: HEAD, fontSize: '1.5rem', letterSpacing: '0.24em', fontWeight: 700, color: 'var(--lcars-amber)', textShadow: '0 0 14px rgba(245,166,35,0.3)' }}>
          WELCOME ABOARD
        </h1>
        <p style={{ marginTop: 6, fontSize: '0.8rem', lineHeight: 1.5, color: 'var(--lcars-text)' }}>
          You&apos;re browsing as a guest — these are open to everyone, right now.
        </p>
      </header>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {openTiles.map((t) => <TileCard key={t.title} t={t} />)}
      </section>

      {lockedTiles.length > 0 && (
        <>
          <p style={{ margin: '1.4rem 0 0.6rem', fontSize: '0.56rem', letterSpacing: '0.18em', color: 'var(--lcars-text-muted)' }}>
            SIGN IN UNLOCKS
          </p>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {lockedTiles.map((t) => <TileCard key={t.title} t={t} />)}
          </section>

          <Link
            href="/"
            style={{
              display: 'block',
              marginTop: '1.6rem',
              padding: '0.95rem 1.25rem',
              borderRadius: 999,
              background: 'var(--lcars-amber)',
              color: '#0a0a14',
              fontFamily: HEAD,
              fontSize: '0.9rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textAlign: 'center',
              textDecoration: 'none',
            }}
          >
            GET YOUR GUARDIAN ANGEL — FREE
          </Link>
        </>
      )}
    </main>
  )
}
