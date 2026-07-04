'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'
import { ReadAloudButton } from '@/components/ReadAloudButton'
import type { DailyBread } from '@/lib/works'

function stardate(): string {
  const now = new Date()
  const startOfYear = new Date(now.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86400000)
  return `${now.getFullYear()}.${String(dayOfYear).padStart(3, '0')}`
}

export default function BridgePage() {
  const [platform, setPlatform] = useState('web')
  const [date, setDate] = useState('—')
  const [lastChannel, setLastChannel] = useState<string>('')
  const [version, setVersion] = useState<string>('')
  const [conn, setConn] = useState<{ name: string; host: string } | null>(null)
  const [bread, setBread] = useState<DailyBread | null>(null)

  useEffect(() => {
    setDate(stardate())
    try {
      setLastChannel(window.localStorage.getItem('nimue.lastChannel') || '')
    } catch {
      /* ignore */
    }
    // Detect whether we're inside the native Capacitor shell.
    import('@capacitor/core')
      .then(({ Capacitor }) => setPlatform(Capacitor.getPlatform()))
      .catch(() => setPlatform('web'))
    // Restore the saved bearer token for the active enterprise (if any).
    import('@/lib/auth').then(({ hydrateToken }) => hydrateToken()).catch(() => {})
    // Version stamp — so we know on sight whether a rev actually landed.
    import('@capacitor/app')
      .then(({ App }) => App.getInfo())
      .then((i) => setVersion(`v${i.version} (${i.build})`))
      .catch(() => setVersion(''))
    // Connection identity — which Endeavor/portal this client is bound to.
    import('@/lib/payload-client')
      .then(({ getCurrentEnterprise }) => {
        const e = getCurrentEnterprise()
        let host = e.baseUrl
        try {
          host = new URL(e.baseUrl).host
        } catch {
          /* keep raw */
        }
        setConn({ name: e.name, host })
      })
      .catch(() => setConn(null))
    // Daily Bread — today's three verses (offline-cached via payloadFetch).
    import('@/lib/works')
      .then(({ getDailyBread }) => getDailyBread())
      .then((r) => setBread(r.bread))
      .catch(() => setBread(null))
  }, [])

  // Tap the delta → haptic buzz. Proves the native bridge is live (no-ops on web).
  async function pulse() {
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
      await Haptics.impact({ style: ImpactStyle.Medium })
    } catch {
      /* web / plugin unavailable — silent */
    }
  }

  const native = platform === 'android' || platform === 'ios'

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'clamp(0.6rem, 1.6vh, 1.2rem)',
        textAlign: 'center',
        padding: 'calc(1rem + env(safe-area-inset-top)) 1.25rem calc(1rem + env(safe-area-inset-bottom))',
      }}
    >
      {/* LCARS top rail */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8 }}>
        <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-amber)' }} />
        <div style={{ flex: 1, height: 14, background: 'rgba(245,166,35,0.10)' }} />
        <div style={{ width: 28, height: 14, background: 'var(--lcars-blue-deep)' }} />
        <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-lavender)' }} />
      </div>

      <button
        type="button"
        onClick={pulse}
        aria-label="Pulse the delta"
        style={{
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          width: 'min(42vh, 52vw, 220px)',
          maxWidth: 220,
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        <StarfleetSacredSVG className="w-full h-auto" />
      </button>

      <div style={{ animation: 'lcars-fade-up 600ms ease-out both' }}>
        <h1
          style={{
            fontSize: 'clamp(1.7rem, 6vw, 2.2rem)',
            letterSpacing: '0.32em',
            fontWeight: 700,
            color: 'var(--lcars-amber)',
            textShadow: '0 0 18px rgba(245,166,35,0.35)',
            paddingLeft: '0.32em',
          }}
        >
          NIMUE
        </h1>
        <p style={{ marginTop: 6, fontSize: '0.72rem', letterSpacing: '0.3em', color: 'var(--lcars-blue)' }}>
          STARFLEET CLIENT · THE ANGEL OS
        </p>
      </div>

      {/* status line */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: '0.62rem',
          letterSpacing: '0.18em',
          color: 'var(--lcars-text-muted)',
          textTransform: 'uppercase',
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: native ? 'var(--lcars-green)' : 'var(--lcars-amber)',
            animation: 'lcars-heartbeat 2s ease-in-out infinite',
          }}
        />
        <span>{native ? `On Device · ${platform}` : 'Web Preview'}</span>
        <span style={{ color: 'var(--lcars-blue-deep)' }}>·</span>
        <span>Stardate {date}</span>
        {version && (
          <>
            <span style={{ color: 'var(--lcars-blue-deep)' }}>·</span>
            <span style={{ color: 'var(--lcars-amber)' }}>{version}</span>
          </>
        )}
      </div>

      {/* Connection identity — which Endeavor/portal this client is bound to. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: '0.6rem',
          letterSpacing: '0.12em',
          color: 'var(--lcars-text-muted)',
        }}
      >
        <span style={{ color: 'var(--lcars-green)' }}>⇄</span>
        {conn ? (
          <span>
            <span style={{ color: 'var(--lcars-blue)', fontWeight: 700 }}>{conn.name}</span>
            <span style={{ color: 'var(--lcars-blue-deep)' }}> · </span>
            {conn.host}
          </span>
        ) : (
          <span>No endeavor connected</span>
        )}
      </div>

      {/* Daily Bread — the first home-panel WIDGET: the 3-verses-a-day journey
          through the canon, with a Primer-style feminine read-aloud. Renders
          nothing until (and unless) bread loads, so the bridge is unchanged
          when offline with a cold cache. */}
      {bread && bread.verses?.length > 0 && (
        <div
          style={{
            width: 'min(88vw, 460px)',
            textAlign: 'left',
            border: '1px solid rgba(245,166,35,0.28)',
            borderLeft: '4px solid var(--lcars-amber)',
            borderRadius: '0 14px 14px 0',
            padding: '0.65rem 0.85rem',
            background: 'rgba(245,166,35,0.06)',
            animation: 'lcars-fade-up 600ms ease-out both',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <p style={{ fontSize: '0.56rem', letterSpacing: '0.22em', color: 'var(--lcars-amber)', fontWeight: 700 }}>
              ✦ DAILY BREAD · {bread.ref.toUpperCase()}
            </p>
            <ReadAloudButton
              text={bread.verses.map((v) => v.t).join(' ')}
              label="LISTEN"
              feminine
            />
          </div>
          <Link
            href={`/works/read?soul=${encodeURIComponent(bread.soul)}${bread.page?.ref ? `&ref=${encodeURIComponent(bread.page.ref)}` : bread.page ? `&page=${bread.page.order}` : ''}`}
            style={{ display: 'block', textDecoration: 'none' }}
          >
            <p style={{ marginTop: 5, fontSize: '0.78rem', lineHeight: 1.5, color: 'var(--lcars-text, #e8e8f0)' }}>
              {bread.verses.map((v) => (
                <span key={`${v.pageOrder}:${v.v}`}>
                  <sup style={{ color: 'var(--lcars-blue)', fontWeight: 700 }}>{v.v}</sup> {v.t}{' '}
                </span>
              ))}
            </p>
            <p style={{ marginTop: 5, fontSize: '0.54rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)' }}>
              DAY {bread.dayNumber} · {bread.progress.percent}% THROUGH THE CANON · READ THE CHAPTER ▸
            </p>
          </Link>
        </div>
      )}

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 'min(88vw, 460px)' }}>
        {lastChannel && (
          <Link
            href={lastChannel}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '0.7rem 1.2rem',
              borderRadius: '0 999px 999px 0',
              background: 'var(--lcars-peach)',
              color: '#0a0a14',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              textDecoration: 'none',
            }}
          >
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
            ▸ RESUME {decodeURIComponent((lastChannel.match(/[?&]name=([^&]*)/)?.[1] || '').replace(/\+/g, ' ')) ? `#${decodeURIComponent((lastChannel.match(/[?&]name=([^&]*)/)?.[1] || '').replace(/\+/g, ' '))}` : 'CHANNEL'}
          </Link>
        )}
        <Link
          href="/leo"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0.7rem 1.2rem',
            borderRadius: '0 999px 999px 0',
            background: 'var(--lcars-amber)',
            color: '#0a0a14',
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textDecoration: 'none',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
          TALK TO LEO
        </Link>
        <Link
          href="/enterprises"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0.7rem 1.2rem',
            borderRadius: '0 999px 999px 0',
            background: 'var(--lcars-lavender)',
            color: '#0a0a14',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textDecoration: 'none',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
          FIND ENTERPRISE
        </Link>
        <Link
          href="/portals"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0.7rem 1.2rem',
            borderRadius: '0 999px 999px 0',
            background: 'var(--lcars-green)',
            color: '#0a0a14',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textDecoration: 'none',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
          MY PORTALS
        </Link>
        <Link
          href="/works"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0.7rem 1.2rem',
            borderRadius: '0 999px 999px 0',
            background: 'var(--lcars-lavender)',
            color: '#0a0a14',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textDecoration: 'none',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
          THE LIBRARY
        </Link>
        <Link
          href="/activity"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0.7rem 1.2rem',
            borderRadius: '0 999px 999px 0',
            background: 'var(--lcars-blue)',
            color: '#0a0a14',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textDecoration: 'none',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
          ACTIVITY LOG
        </Link>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link
            href="/login"
            style={{
              flex: 1,
              textAlign: 'center',
              padding: '0.7rem',
              borderRadius: 999,
              background: 'transparent',
              border: '1px solid var(--lcars-blue)',
              color: 'var(--lcars-blue)',
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              textDecoration: 'none',
            }}
          >
            AUTHORIZE
          </Link>
          <Link
            href="/browse"
            style={{
              flex: 1,
              textAlign: 'center',
              padding: '0.7rem',
              borderRadius: 999,
              background: 'var(--lcars-amber)',
              color: '#0a0a14',
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              textDecoration: 'none',
            }}
          >
            SPACES
          </Link>
        </div>
      </nav>
    </main>
  )
}
