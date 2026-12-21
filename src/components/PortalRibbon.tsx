'use client'

/**
 * PortalRibbon — safe-area-aware top chrome with distinct UP, HOME, and
 * Portal Switcher buttons, plus native Android hardware Back button handling.
 */
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchOnlineUsers, pingPresence } from '@/lib/presence'

export interface PortalRibbonProps {
  /** Parent route in the navigational hierarchy (e.g. "/spaces", "/works", "/posts"). */
  backHref?: string
  /** Short uppercase label for the Up button (defaults to "UP"). */
  backLabel?: string
  /** Optional custom Up handler (e.g. closing zoomed media back to grid). */
  onBack?: () => void
  /** Hide the Home button when already at root (rare). */
  hideHome?: boolean
}

export function PortalRibbon({ backHref, backLabel, onBack, hideHome }: PortalRibbonProps) {
  const router = useRouter()
  const [name, setName] = useState<string>('')
  const [host, setHost] = useState<string>('')
  const [onlineCount, setOnlineCount] = useState<number>(0)

  useEffect(() => {
    let live = true
    const beat = () => {
      void pingPresence(typeof window !== 'undefined' ? window.location.pathname : '/nimue')
      void fetchOnlineUsers(90).then((r) => {
        if (live) setOnlineCount(r.count)
      })
      // Background opt-in Camera & Screenshots Auto-Sync (throttled to every 45s;
      // coalesced by syncInFlight mutex inside cameraSync.ts so duplicates never happen)
      try {
        const lastAttempt = Number(window.sessionStorage.getItem('nimue.cameraSync.lastTick') || 0)
        if (Date.now() - lastAttempt > 45_000) {
          window.sessionStorage.setItem('nimue.cameraSync.lastTick', String(Date.now()))
          void import('@/lib/cameraSync').then(({ getCameraSyncConfig, syncCameraFolderNow }) => {
            const c = getCameraSyncConfig()
            if (c.enabled) {
              void syncCameraFolderNow({ maxBatch: 6 }).catch(() => {})
            }
          })
        }
      } catch {
        /* ignore */
      }
      // Native Gotify-free Owner Alerts poller (throttled to every 25s)
      try {
        const lastAlertTick = Number(window.sessionStorage.getItem('nimue.alerts.lastTick') || 0)
        if (Date.now() - lastAlertTick > 25_000) {
          window.sessionStorage.setItem('nimue.alerts.lastTick', String(Date.now()))
          void import('@/lib/alerts').then(({ pollOwnerAlerts }) => {
            void pollOwnerAlerts((route) => router.push(route)).catch(() => {})
          })
        }
      } catch {
        /* ignore */
      }
    }
    beat()
    const timer = setInterval(beat, 35_000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [])

  const showUp = Boolean(onBack || (backHref && backHref !== '/'))

  function goUp() {
    if (onBack) {
      onBack()
      return
    }
    if (backHref) {
      router.push(backHref)
      return
    }
    router.push('/')
  }

  function goHome() {
    router.push('/')
  }

  const hue = [...host].reduce((n,c)=>(n*31+c.charCodeAt(0))%360,0)
  useEffect(() => {
    function refresh() {
    import('@/lib/payload-client')
      .then(({ getCurrentEnterprise }) => {
        const e = getCurrentEnterprise()
        setName(e.name || 'Angel OS')
        try {
          setHost(new URL(e.baseUrl).host)
        } catch {
          setHost(e.baseUrl || '')
        }
      })
      .catch(() => {})
    }
    refresh()
    window.addEventListener('nimue:portal', refresh)
    return ()=>window.removeEventListener('nimue:portal', refresh)
  }, [])

  // Wire native Android hardware / gesture Back button to step Up cleanly
  // instead of exiting the app from sub-screens.
  useEffect(() => {
    let removeListener: (() => void) | undefined
    import('@capacitor/app')
      .then(({ App }) =>
        App.addListener('backButton', () => {
          if (onBack) {
            onBack()
          } else if (backHref) {
            router.push(backHref)
          } else {
            router.push('/')
          }
        }),
      )
      .then((handle) => {
        removeListener = () => {
          void handle.remove()
        }
      })
      .catch(() => {
        /* running on web — ignore */
      })
    return () => {
      removeListener?.()
    }
  }, [backHref, onBack, router])

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 30,
        paddingTop: 'env(safe-area-inset-top)',
        background: 'linear-gradient(to bottom, rgba(10,10,20,0.97), rgba(10,10,20,0.88))',
        backdropFilter: 'blur(8px)',
        borderBottom: '2px solid hsl('+hue+' 78% 72%)',
      }}
    >
      {/* LCARS accent bars — below Android status tray */}
      <div style={{ display: 'flex', gap: 4, padding: '0 8px' }}>
        <div style={{ width: 64, height: 10, borderRadius: '0 0 0 10px', background: 'var(--lcars-amber)' }} />
        <div style={{ flex: 1, height: 10, background: 'hsl('+hue+' 65% 55% / 0.45)' }} />
        <div style={{ width: 28, height: 10, background: 'var(--lcars-blue-deep)' }} />
        <div style={{ width: 44, height: 10, borderRadius: '0 0 10px 0', background: 'var(--lcars-lavender)' }} />
      </div>

      {/* 3-zone nav bar: [‹ UP] [⌂ HOME] | [⇄ Portal ▾] */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0.28rem 0.65rem 0.36rem',
        }}
      >
        {showUp && (
          <button
            type="button"
            onClick={goUp}
            aria-label={backLabel ? `Up to ${backLabel}` : 'Go up'}
            style={navPill('var(--lcars-blue)', 'rgba(153,204,255,0.28)')}
          >
            <span aria-hidden="true">‹</span>
            <span>{backLabel || 'UP'}</span>
          </button>
        )}

        {!hideHome && (
          <button
            type="button"
            onClick={goHome}
            aria-label="Go to Home"
            style={navPill('var(--lcars-amber)', 'rgba(245,166,35,0.34)')}
          >
            <span aria-hidden="true" style={{ fontSize: '0.82rem', lineHeight: 1 }}>⌂</span>
            <span>HOME</span>
          </button>
        )}

        {onlineCount > 0 && (
          <button
            type="button"
            onClick={() => router.push('/circle')}
            title={`${onlineCount} online now`}
            aria-label={`${onlineCount} online now — view Circle`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '0.26rem 0.5rem',
              minHeight: 30,
              borderRadius: 999,
              border: '1px solid rgba(34,204,136,0.35)',
              background: 'rgba(34,204,136,0.12)',
              color: 'var(--lcars-green)',
              fontSize: '0.56rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              cursor: 'pointer',
              flexShrink: 0,
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--lcars-green)' }} />
            <span>{onlineCount}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => router.push('/portals')}
          aria-label={`Attached to ${name} — tap to switch portal`}
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 6,
            padding: '0.28rem 0.5rem',
            borderRadius: 999,
            border: '2px solid hsl('+hue+' 78% 67%)',
            background: 'hsl('+hue+' 58% 16%)',
            cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <span style={{ color: 'var(--lcars-green)', fontSize: '0.68rem', flexShrink: 0 }}>⇄</span>
          <span
            style={{
              fontSize: '0.58rem',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--lcars-blue)',
              fontWeight: 700,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            <span aria-live="polite">{name || '…'}</span>
            {host && !showUp && (
              <span style={{ color: 'var(--lcars-text-muted)', fontWeight: 400, letterSpacing: '0.04em', textTransform: 'none' }}>
                {' · '}
                {host}
              </span>
            )}
          </span>
          <span style={{ fontSize: '0.55rem', color: 'var(--lcars-text-muted)', flexShrink: 0 }}>▾</span>
        </button>
      </div>
    </div>
  )
}

function navPill(color: string, borderColor: string): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: '0.3rem 0.6rem',
    minHeight: 30,
    borderRadius: 999,
    border: `1px solid ${borderColor}`,
    background: 'rgba(17,17,34,0.72)',
    color,
    fontSize: '0.58rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    cursor: 'pointer',
    flexShrink: 0,
    WebkitTapHighlightColor: 'transparent',
  }
}
