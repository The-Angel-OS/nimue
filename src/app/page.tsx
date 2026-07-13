'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'
import { GuardianDelta } from '@/components/GuardianDelta'
import { PortalRibbon } from '@/components/PortalRibbon'
import { HomeReaderWidget } from '@/components/HomeReaderWidget'
import { LanguageChooser } from '@/components/LanguageChooser'
import { IntroSequence } from '@/components/IntroSequence'
import { hasAdvancedPermissions } from '@/lib/portals'
import type { DailyBread, DailyBreadProgress } from '@/lib/works'

function stardate(): string {
  const now = new Date()
  const startOfYear = new Date(now.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((now.getTime() - startOfYear.getTime()) / 86400000)
  return `${now.getFullYear()}.${String(dayOfYear).padStart(3, '0')}`
}

const quietLink: React.CSSProperties = {
  color: 'var(--lcars-blue)',
  fontSize: '0.9rem',
  letterSpacing: '0.02em',
  textDecoration: 'none',
  opacity: 0.95,
}
const quietLinkDim: React.CSSProperties = {
  color: 'var(--lcars-text-muted)',
  fontSize: '0.78rem',
  letterSpacing: '0.02em',
  textDecoration: 'none',
}

/** Google "G" mark for the Continue-with-Google button. */
function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

export default function BridgePage() {
  const [platform, setPlatform] = useState('web')
  const [date, setDate] = useState('—')
  const [lastChannel, setLastChannel] = useState<string>('')
  const [version, setVersion] = useState<string>('')
  const [conn, setConn] = useState<{ name: string; host: string } | null>(null)
  const [bread, setBread] = useState<DailyBread | null>(null)
  const [breadProgress, setBreadProgress] = useState<DailyBreadProgress | null>(null)
  // null = still resolving the saved token; false = signed out; true = signed in.
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [authErr, setAuthErr] = useState<string | null>(null)
  // First-run intro: shown once automatically (localStorage-gated), reopenable.
  const [showIntro, setShowIntro] = useState(false)
  // "Find an Enterprise" is a power-user affordance — advanced permissions only.
  const [advanced, setAdvanced] = useState(false)
  const router = useRouter()

  function closeIntro() {
    try {
      window.localStorage.setItem('nimue.intro.seen', '1')
    } catch {
      /* ignore */
    }
    setShowIntro(false)
  }

  // Fresh guest, never introduced → auto-open the intro once. Returning users
  // keep the calm one-action home; they can reopen it from the quiet link.
  useEffect(() => {
    if (authed !== false) return
    try {
      if (window.localStorage.getItem('nimue.intro.seen') !== '1') setShowIntro(true)
    } catch {
      /* ignore */
    }
  }, [authed])

  // Resolve advanced permissions once (gates the Find-an-Enterprise affordance).
  useEffect(() => {
    hasAdvancedPermissions().then(setAdvanced).catch(() => setAdvanced(false))
  }, [authed])

  // Continue with Google — native account chooser flow; lands them at their angel.
  async function continueWithGoogle() {
    setAuthBusy(true)
    setAuthErr(null)
    try {
      const [{ getMe, ensureGuardianAngel }, { startGoogleLogin }] = await Promise.all([
        import('@/lib/auth'),
        import('@/lib/oauth'),
      ])
      await startGoogleLogin()
      await getMe().catch(() => null)
      await ensureGuardianAngel().catch(() => null)
      // Land on the home hub (this page, authed), NOT straight into the Leo DM.
      // The delta button is always one tap away for Leo; login should deposit you
      // HOME — Daily Bread, Resume, My Portals — on your guardian portal. A full
      // load re-runs the mount effects (token hydrate, conn, bread) reliably in
      // the native webview rather than juggling SPA state.
      window.location.assign('/')
    } catch (e) {
      setAuthErr(e instanceof Error ? e.message : 'Sign-in failed')
    } finally {
      setAuthBusy(false)
    }
  }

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
    import('@/lib/auth')
      .then(async ({ hydrateToken }) => setAuthed(Boolean(await hydrateToken())))
      .catch(() => setAuthed(false))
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
    // Daily Bread — today's three verses (offline-cached via payloadFetch) + the
    // reading streak (cache-first, so the flame paints instantly).
    import('@/lib/works')
      .then(async ({ getDailyBread, getDailyBreadProgress }) => {
        const r = await getDailyBread()
        setBread(r.bread)
        const p = await getDailyBreadProgress().catch(() => null)
        if (p) setBreadProgress(p)
      })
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

  // Still resolving the saved token (authed === null): render a calm neutral
  // screen — just the mark — so a signed-out user doesn't see the full authed
  // bridge (GuardianDelta, nav, ACCOUNT) flash for a beat before it collapses to
  // the sign-in screen.
  if (authed === null) {
    return (
      <main
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
        }}
      >
        <div style={{ width: 'min(30vh, 44vw, 150px)', maxWidth: 150, opacity: 0.5, animation: 'lcars-heartbeat 2s ease-in-out infinite' }}>
          <StarfleetSacredSVG className="w-full h-auto" />
        </div>
      </main>
    )
  }

  // ── Logged-out home v2 — one screen, one action. The free/open content and the
  // enterprise switcher stay reachable ("visible but hidden") behind quiet links,
  // so a first-time user sees only: their angel is waiting → Continue with Google.
  if (authed === false) {
    if (showIntro) {
      return <IntroSequence onClose={closeIntro} onContinue={continueWithGoogle} authBusy={authBusy} />
    }
    return (
      <main
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 'clamp(1rem, 3vh, 1.8rem)',
          textAlign: 'center',
          padding: 'calc(1rem + env(safe-area-inset-top)) 1.5rem calc(1.5rem + env(safe-area-inset-bottom))',
        }}
      >
        <button
          type="button"
          onClick={pulse}
          aria-label="The Angel OS"
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', width: 'min(40vh, 60vw, 200px)', maxWidth: 200, WebkitTapHighlightColor: 'transparent' }}
        >
          <StarfleetSacredSVG className="w-full h-auto" />
        </button>

        <div style={{ animation: 'lcars-fade-up 600ms ease-out both' }}>
          <h1 style={{ fontSize: 'clamp(1.5rem, 5vw, 2rem)', letterSpacing: '0.28em', fontWeight: 700, color: 'var(--lcars-amber)', textShadow: '0 0 18px rgba(245,166,35,0.35)', paddingLeft: '0.28em' }}>
            NIMUE
          </h1>
          <p style={{ marginTop: 10, fontSize: '0.95rem', letterSpacing: '0.02em', color: 'var(--lcars-text)', opacity: 0.9 }}>
            Your guardian angel is waiting.
          </p>
        </div>

        {/* Primary — the one action. */}
        <button
          type="button"
          onClick={continueWithGoogle}
          disabled={authBusy}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
            width: 'min(88vw, 380px)', padding: '0.95rem 1.25rem', borderRadius: 999,
            background: '#fff', color: '#1f1f1f', border: 'none',
            fontSize: '1rem', fontWeight: 600, letterSpacing: '0.01em',
            cursor: authBusy ? 'default' : 'pointer', opacity: authBusy ? 0.7 : 1,
            boxShadow: '0 6px 24px rgba(245,166,35,0.18)', WebkitTapHighlightColor: 'transparent',
          }}
        >
          <GoogleGlyph />
          {authBusy ? 'Connecting…' : 'Continue with Google'}
        </button>
        {authErr && (
          <p style={{ color: 'var(--lcars-red)', fontSize: '0.8rem', maxWidth: 340 }}>{authErr}</p>
        )}

        {/* Visible but hidden — quiet escape hatches. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 4 }}>
          <button
            type="button"
            onClick={() => setShowIntro(true)}
            style={{ ...quietLink, background: 'transparent', border: 'none', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
          >
            What can it do? →
          </button>
          <Link href="/welcome" style={quietLink}>Look around first →</Link>
          <div style={{ display: 'flex', gap: 18, justifyContent: 'center' }}>
            <Link href="/login" style={quietLinkDim}>Other sign-in options</Link>
            {advanced && <Link href="/enterprises" style={quietLinkDim}>Find an enterprise</Link>}
          </div>
        </div>
      </main>
    )
  }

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
      {/* Safe-area-aware top chrome: LCARS bars below the tray + current-portal readout. */}
      <PortalRibbon />

      {/* The delta is now the voice-first Guardian Angel: tap → speak → your
          angel answers aloud → last message shows beneath. Falls back to a
          haptic-only pulse when voice is toggled off or the mic is absent. */}
      <GuardianDelta />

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

      {/* Language chooser — sets the read-aloud voice language (translation later). */}
      <LanguageChooser />

      {/* Daily Bread — the first instance of the reusable HomeReaderWidget: the
          3-verses-a-day journey through the canon, with a Primer-style feminine
          native read-aloud, minimizable + fixed-scroll. Renders nothing until
          bread loads, so the bridge is unchanged when offline with a cold cache.
          Any other Work's sequential slice can drive the same widget by mapping
          its units to `lines`. */}
      {bread && bread.verses?.length > 0 && (
        <HomeReaderWidget
          id="daily-bread"
          eyebrow={`✦ DAILY BREAD · ${bread.ref.toUpperCase()}`}
          feminine
          badge={breadProgress && breadProgress.streak > 0 ? `🔥 ${breadProgress.streak}` : undefined}
          badgeTitle={
            breadProgress
              ? `${breadProgress.streak}-day reading streak · longest ${breadProgress.longestStreak} · ${breadProgress.totalDaysRead} days read`
              : undefined
          }
          readAloudText={bread.verses.map((v) => v.t).join(' ')}
          href={`/works/read?soul=${encodeURIComponent(bread.soul)}${bread.page?.ref ? `&ref=${encodeURIComponent(bread.page.ref)}` : bread.page ? `&page=${bread.page.order}` : ''}`}
          footer={`DAY ${bread.dayNumber} · ${bread.progress.percent}% THROUGH THE CANON · READ THE CHAPTER ▸`}
          lines={bread.verses.map((v) => ({ key: `${v.pageOrder}:${v.v}`, sup: v.v, text: v.t }))}
          onListened={() => {
            const soul = bread.soul
            const chapterIdx = bread.page?.order ?? bread.dayNumber
            import('@/lib/workProgress').then(({ setWorkPosition }) =>
              setWorkPosition(soul, { chapterIdx, segIdx: 0, percent: bread.progress.percent / 100 }),
            )
            // Listening through today's bread counts as read → advance the streak.
            import('@/lib/works')
              .then(({ recordDailyBreadRead }) => recordDailyBreadRead(bread.dayNumber))
              .then((p) => p && setBreadProgress(p))
              .catch(() => {})
          }}
          onNext={() => {
            const q = `/works/read?soul=${encodeURIComponent(bread.soul)}${bread.page?.ref ? `&ref=${encodeURIComponent(bread.page.ref)}` : bread.page ? `&page=${bread.page.order}` : ''}`
            router.push(q)
          }}
          nextLabel="CONTINUE ▸"
        />
      )}

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 7, width: 'min(88vw, 460px)' }}>
        {lastChannel && !lastChannel.includes('reserved=1') && (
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
        {/* Single-node consolidation (260711): the enterprise finder is a power-user
            affordance — hidden until federation is live / more enterprises exist. */}
        {advanced && (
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
        )}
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
          href="/media"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '0.7rem 1.2rem',
            borderRadius: '0 999px 999px 0',
            background: 'var(--lcars-peach)',
            color: '#0a0a14',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.18em',
            textDecoration: 'none',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0a0a14' }} />
          MEDIA GALLERY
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
            {authed ? 'ACCOUNT' : 'SIGN IN'}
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
