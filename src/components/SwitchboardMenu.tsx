'use client'

/**
 * SwitchboardMenu — single reusable LCARS menu control driven by the local
 * `switchboard_items` SQLite table (Microsoft Access / ADHB Switchboard pattern).
 *
 * Reused identically on Home (`switchboardId="home"`) and Settings
 * (`switchboardId="settings"`).
 */
import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  DEFAULT_SWITCHBOARD_ITEMS,
  listSwitchboardPane,
  type SwitchboardItem,
} from '@/lib/switchboard'

export function SwitchboardMenu({
  switchboardId,
  topSlot,
  refreshKey = 0,
}: {
  switchboardId: 'home' | 'settings'
  topSlot?: React.ReactNode
  refreshKey?: number
}) {
  // Paint defaults immediately (zero layout shift), then hydrate from SQLite table
  const [items, setItems] = useState<SwitchboardItem[]>(() =>
    DEFAULT_SWITCHBOARD_ITEMS.filter((i) => i.switchboardId === switchboardId && i.visible).sort(
      (a, b) => a.itemNumber - b.itemNumber,
    ),
  )

  useEffect(() => {
    let live = true
    listSwitchboardPane(switchboardId)
      .then((rows) => {
        if (live && rows.length > 0) setItems(rows)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [switchboardId, refreshKey])

  return (
    <nav
      aria-label={`${switchboardId} switchboard`}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: 8,
        width: 'min(94vw, 520px)',
      }}
    >
      {topSlot}
      {items.map((item) => {
        const isFull = item.span === 'full'
        const isSettingsBtn = item.argument === '/settings'
        return (
          <Link
            key={item.id}
            href={item.argument}
            style={{
              gridColumn: isFull ? '1 / -1' : undefined,
              display: 'flex',
              alignItems: 'center',
              justifyContent: isFull ? 'space-between' : 'flex-start',
              gap: 9,
              padding: isFull ? '0.82rem 1.2rem' : '0.72rem 0.95rem',
              borderRadius: isFull ? '0 999px 999px 0' : '12px',
              background: isSettingsBtn ? 'rgba(17,17,34,0.85)' : item.accent,
              border: isSettingsBtn ? '1px solid rgba(153,204,255,0.4)' : 'none',
              color: isSettingsBtn ? 'var(--lcars-blue)' : '#0a0a14',
              fontSize: isFull ? '0.76rem' : '0.66rem',
              fontWeight: 700,
              letterSpacing: isFull ? '0.18em' : '0.12em',
              textDecoration: 'none',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  flexShrink: 0,
                  borderRadius: '50%',
                  background: isSettingsBtn ? 'var(--lcars-blue)' : '#0a0a14',
                }}
              />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.itemText}</span>
            </span>
            {isFull && <span style={{ opacity: 0.75, fontSize: '0.78rem' }}>▸</span>}
          </Link>
        )
      })}
    </nav>
  )
}
