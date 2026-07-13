'use client'

/**
 * PortalRibbon — safe-area-aware top chrome: the LCARS accent bars sit BELOW the
 * Android system tray (env(safe-area-inset-top)), and a thin ribbon under them
 * shows the portal you're currently attached to + a tap-to-switch affordance.
 *
 * Discord parallel: this is the "which server am I in" header. It's the always-on
 * readout for the current portal (and, once favorites land, your home portal),
 * and the fix for the LCARS bars being obscured by the status tray.
 */
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getFavoritePortal } from '@/lib/portals'
import { setCurrentEnterprise } from '@/lib/payload-client'

export function PortalRibbon({ backHref }: { backHref?: string }) {
  const router = useRouter()
  const [name, setName] = useState<string>('')
  const [host, setHost] = useState<string>('')

  // Home button: switch to your chosen home portal (if one is set), then land on
  // HOME — the Card Stage / Primer surface (`/`), NOT the portal's raw spaces
  // list. "A link back to Nimue is always Home" (Ken 260713); the ⌂ was wrongly
  // dropping you at the same portal's /spaces.
  function goHome() {
    const fav = getFavoritePortal()
    if (fav) setCurrentEnterprise(fav)
    router.push('/')
  }

  useEffect(() => {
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
  }, [])

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 30,
        paddingTop: 'env(safe-area-inset-top)', // clear the status tray
        background: 'linear-gradient(to bottom, rgba(10,10,20,0.96), rgba(10,10,20,0.82))',
        backdropFilter: 'blur(6px)',
      }}
    >
      {/* LCARS accent bars — now BELOW the tray, not fighting it */}
      <div style={{ display: 'flex', gap: 4, padding: '0 8px' }}>
        <div style={{ width: 64, height: 12, borderRadius: '0 0 0 12px', background: 'var(--lcars-amber)' }} />
        <div style={{ flex: 1, height: 12, background: 'rgba(245,166,35,0.10)' }} />
        <div style={{ width: 28, height: 12, background: 'var(--lcars-blue-deep)' }} />
        <div style={{ width: 44, height: 12, borderRadius: '0 0 12px 0', background: 'var(--lcars-lavender)' }} />
      </div>

      {/* Portal readout ribbon — tap to switch portals */}
      <button
        type="button"
        onClick={() => router.push('/portals')}
        aria-label={`Attached to ${name} — tap to switch portal`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          width: '100%',
          padding: '0.3rem 0.9rem 0.4rem',
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        {backHref && (
          <span
            onClick={(e) => {
              e.stopPropagation()
              router.push(backHref)
            }}
            style={{ color: 'var(--lcars-blue)', fontSize: '0.7rem', letterSpacing: '0.1em', paddingRight: 2 }}
          >
            ‹
          </span>
        )}
        {/* Home — jump to your home portal (Discord-style). */}
        <span
          onClick={(e) => {
            e.stopPropagation()
            goHome()
          }}
          title="Go to your home portal"
          style={{ color: 'var(--lcars-amber)', fontSize: '0.85rem', paddingRight: 2 }}
        >
          ⌂
        </span>
        <span style={{ color: 'var(--lcars-green)', fontSize: '0.7rem' }}>⇄</span>
        <span
          style={{
            flex: 1,
            textAlign: 'left',
            fontSize: '0.62rem',
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: 'var(--lcars-blue)',
            fontWeight: 700,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {name || '…'}
          {host && (
            <span style={{ color: 'var(--lcars-text-muted)', fontWeight: 400, letterSpacing: '0.06em', textTransform: 'none' }}>
              {'  ·  '}
              {host}
            </span>
          )}
        </span>
        <span style={{ fontSize: '0.55rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)' }}>SWITCH ▾</span>
      </button>
    </div>
  )
}
