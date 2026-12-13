'use client'

/**
 * Settings & ADHB Switchboard Manager (/settings)
 *
 * Top section: reuses `<SwitchboardMenu switchboardId="settings" />` backed by
 * the local SQLite `switchboard_items` table (`Snap & Sync`, `Create Portal`,
 * `Activity Log`, `Account`).
 *
 * Bottom section: live Microsoft Access / ADHB Switchboard Editor so you can
 * move items between Home / Settings / Hidden, reorder with ↑ / ↓, toggle
 * 100% Full vs Half width, or pin custom shortcuts.
 */
import React, { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { PortalRibbon } from '@/components/PortalRibbon'
import { SwitchboardMenu } from '@/components/SwitchboardMenu'
import {
  listAllSwitchboardItems,
  resetSwitchboardDefaults,
  saveAllSwitchboardItems,
  type SwitchboardItem,
  type SwitchboardPane,
} from '@/lib/switchboard'
import { isAlertsEnabled, pollOwnerAlerts, sendTestOwnerAlert, setAlertsEnabled } from '@/lib/alerts'

export default function SettingsPage() {
  const [items, setItems] = useState<SwitchboardItem[]>([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [showEditor, setShowEditor] = useState(false)
  const [newLabel, setNewLabel] = useState('')
  const [newRoute, setNewRoute] = useState('/chat?channel=screenshots')
  const [newPane, setNewPane] = useState<'home' | 'settings'>('home')
  const [notice, setNotice] = useState<string | null>(null)
  const [alertsOn, setAlertsOn] = useState(true)
  const [testingAlert, setTestingAlert] = useState(false)

  useEffect(() => {
    setAlertsOn(isAlertsEnabled())
  }, [])

  function handleToggleAlerts() {
    const next = !alertsOn
    setAlertsEnabled(next)
    setAlertsOn(next)
    setNotice(next ? 'Instant Owner Alerts enabled ✓' : 'Instant Owner Alerts paused')
    setTimeout(() => setNotice(null), 2200)
  }

  async function handleTestAlert() {
    setTestingAlert(true)
    try {
      const res = await sendTestOwnerAlert()
      if (res.ok) {
        await pollOwnerAlerts()
        setNotice('Test alert dispatched to Nimue ✓')
      } else {
        const rawErr = res.error || ''
        setNotice(
          rawErr.includes('404')
            ? 'Alerts endpoint awaiting Core deploy (HTTP 404) — will activate automatically once Core updates.'
            : rawErr || 'Could not dispatch test alert (portal owner standing required)',
        )
      }
    } finally {
      setTestingAlert(false)
      setTimeout(() => setNotice(null), 3000)
    }
  }

  const load = useCallback(async () => {
    const all = await listAllSwitchboardItems()
    setItems(all)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function commit(next: SwitchboardItem[], msg?: string) {
    // Re-number sequentially per pane so SQLite order stays clean
    const byPane: Record<SwitchboardPane, number> = { home: 0, settings: 0, hidden: 0 }
    const normalized = next.map((r) => {
      byPane[r.switchboardId] = (byPane[r.switchboardId] || 0) + 1
      return {
        ...r,
        itemNumber: byPane[r.switchboardId],
        visible: r.switchboardId !== 'hidden',
      }
    })
    setItems(normalized)
    await saveAllSwitchboardItems(normalized)
    setRefreshKey((k) => k + 1)
    if (msg) {
      setNotice(msg)
      setTimeout(() => setNotice(null), 2200)
    }
  }

  function moveInPane(id: string, dir: -1 | 1) {
    const target = items.find((i) => i.id === id)
    if (!target) return
    const paneRows = items
      .filter((i) => i.switchboardId === target.switchboardId)
      .sort((a, b) => a.itemNumber - b.itemNumber)
    const idx = paneRows.findIndex((i) => i.id === id)
    const swapIdx = idx + dir
    if (idx < 0 || swapIdx < 0 || swapIdx >= paneRows.length) return
    const copy = [...paneRows]
    const tmp = copy[idx]!
    copy[idx] = copy[swapIdx]!
    copy[swapIdx] = tmp
    const reorderedPane = copy.map((r, i) => ({ ...r, itemNumber: i + 1 }))
    const others = items.filter((i) => i.switchboardId !== target.switchboardId)
    void commit([...others, ...reorderedPane])
  }

  function changePane(id: string, pane: SwitchboardPane) {
    const next = items.map((i) =>
      i.id === id ? { ...i, switchboardId: pane, visible: pane !== 'hidden', itemNumber: 99 } : i,
    )
    void commit(next, `Moved to ${pane.toUpperCase()}`)
  }

  function toggleSpan(id: string) {
    const next = items.map((i) =>
      i.id === id ? { ...i, span: i.span === 'full' ? ('half' as const) : ('full' as const) } : i,
    )
    void commit(next)
  }

  function addCustomShortcut(e: React.FormEvent) {
    e.preventDefault()
    const label = newLabel.trim()
    const route = newRoute.trim()
    if (!label || !route) return
    const added: SwitchboardItem = {
      id: `custom-${Date.now()}`,
      switchboardId: newPane,
      itemNumber: 99,
      itemText: label.toUpperCase(),
      command: 1,
      argument: route.startsWith('/') ? route : `/${route}`,
      accent: 'var(--lcars-amber)',
      span: 'half',
      visible: true,
    }
    setNewLabel('')
    void commit([...items, added], `Added "${added.itemText}" to ${newPane.toUpperCase()}`)
  }

  async function handleReset() {
    const fresh = await resetSwitchboardDefaults()
    setItems(fresh)
    setRefreshKey((k) => k + 1)
    setNotice('Switchboard table reset to defaults ✓')
    setTimeout(() => setNotice(null), 2200)
  }

  return (
    <main
      style={{
        minHeight: '100dvh',
        padding: 'calc(4.6rem + env(safe-area-inset-top)) 1rem calc(2rem + env(safe-area-inset-bottom))',
        maxWidth: 560,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 14,
      }}
    >
      <PortalRibbon backHref="/" backLabel="HOME" />

      <div style={{ width: 'min(94vw, 520px)' }}>
        <h1 style={{ fontSize: '1.05rem', fontWeight: 700, letterSpacing: '0.2em', color: 'var(--lcars-amber)' }}>
          SETTINGS &amp; TOOLS
        </h1>
        <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)', marginTop: 4 }}>
          Camera sync, portal creation, activity log, account, and your SQLite Switchboard menu table.
        </p>
      </div>

      {/* Reusable SwitchboardMenu — exact same control as Home, querying switchboard_id='settings' */}
      <SwitchboardMenu switchboardId="settings" refreshKey={refreshKey} />

      {/* Plan & Entitlements Card — clear Free Forever vs Creator/Pro/Studio upgrade path */}
      <section
        style={{
          width: 'min(94vw, 520px)',
          padding: '0.85rem 0.9rem',
          borderRadius: 14,
          border: '1px solid rgba(34,204,136,0.34)',
          background: 'rgba(14,22,30,0.85)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div>
          <div style={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.16em', color: 'var(--lcars-green)' }}>
            ★ PLANS &amp; ENTITLEMENTS
          </div>
          <div style={{ fontSize: '0.64rem', color: 'var(--lcars-text-muted)', marginTop: 2 }}>
            Free Forever core tools · Creator ($10), Pro ($29) &amp; Studio ($79) upgrades.
          </div>
        </div>
        <Link
          href="/plans"
          style={{
            padding: '0.42rem 0.8rem',
            borderRadius: 999,
            background: 'var(--lcars-amber)',
            color: '#0a0a14',
            fontSize: '0.6rem',
            fontWeight: 800,
            letterSpacing: '0.12em',
            textDecoration: 'none',
            flexShrink: 0,
          }}
        >
          VIEW PLANS →
        </Link>
      </section>

      {/* Native Gotify-Free Owner Alerts Card */}
      <section
        style={{
          width: 'min(94vw, 520px)',
          padding: '0.85rem 0.9rem',
          borderRadius: 14,
          border: '1px solid rgba(245,166,35,0.32)',
          background: 'rgba(14,16,32,0.85)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.16em', color: 'var(--lcars-amber)' }}>
              🔔 INSTANT OWNER ALERTS (GOTIFY-FREE)
            </div>
            <div style={{ fontSize: '0.64rem', color: 'var(--lcars-text-muted)', marginTop: 2 }}>
              Native phone alerts for LEO visitor handoffs &amp; critical portal errors — zero third parties.
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleAlerts}
            style={{
              padding: '0.35rem 0.7rem',
              borderRadius: 999,
              border: `1px solid ${alertsOn ? 'var(--lcars-green)' : 'rgba(255,255,255,0.22)'}`,
              background: alertsOn ? 'rgba(34,204,136,0.18)' : 'transparent',
              color: alertsOn ? 'var(--lcars-green)' : 'var(--lcars-text-muted)',
              fontSize: '0.58rem',
              fontWeight: 700,
              letterSpacing: '0.1em',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {alertsOn ? '● ON' : '○ OFF'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={testingAlert || !alertsOn}
            onClick={() => void handleTestAlert()}
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: 999,
              border: '1px solid rgba(153,204,255,0.35)',
              background: 'rgba(153,204,255,0.1)',
              color: 'var(--lcars-blue)',
              fontSize: '0.6rem',
              fontWeight: 700,
              letterSpacing: '0.12em',
              cursor: testingAlert || !alertsOn ? 'not-allowed' : 'pointer',
              opacity: testingAlert || !alertsOn ? 0.55 : 1,
            }}
          >
            {testingAlert ? 'DISPATCHING…' : 'TEST NATIVE ALERT'}
          </button>
        </div>
      </section>

      {/* ADHB Switchboard Manager Drawer */}
      <section
        style={{
          width: 'min(94vw, 520px)',
          marginTop: 6,
          padding: '0.9rem',
          borderRadius: 14,
          border: '1px solid rgba(153,204,255,0.24)',
          background: 'rgba(14,16,32,0.85)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.16em', color: 'var(--lcars-blue)' }}>
              🎛 SWITCHBOARD MANAGER (SQLITE)
            </div>
            <div style={{ fontSize: '0.64rem', color: 'var(--lcars-text-muted)', marginTop: 2 }}>
              Customize which buttons live on Home vs Settings, order &amp; width.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowEditor((v) => !v)}
            style={chipBtn(showEditor)}
          >
            {showEditor ? 'HIDE EDITOR' : 'EDIT MENU'}
          </button>
        </div>

        {notice && (
          <div style={{ fontSize: '0.7rem', color: 'var(--lcars-green)' }}>{notice}</div>
        )}

        {showEditor && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: '0.55rem 0.7rem',
                    borderRadius: 10,
                    border: '1px solid rgba(153,204,255,0.18)',
                    background: 'rgba(10,12,24,0.8)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#eef2ff' }}>
                      {item.itemText}
                    </span>
                    <span style={{ fontSize: '0.58rem', color: 'var(--lcars-text-muted)' }}>
                      {item.argument}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                    {(['home', 'settings', 'hidden'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => changePane(item.id, p)}
                        style={chipBtn(item.switchboardId === p)}
                      >
                        {p.toUpperCase()}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => toggleSpan(item.id)}
                      style={chipBtn(item.span === 'full')}
                    >
                      {item.span === 'full' ? '100% FULL' : 'HALF'}
                    </button>
                    <button type="button" onClick={() => moveInPane(item.id, -1)} style={chipBtn(false)}>
                      ↑
                    </button>
                    <button type="button" onClick={() => moveInPane(item.id, 1)} style={chipBtn(false)}>
                      ↓
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Custom Shortcut */}
            <form
              onSubmit={addCustomShortcut}
              style={{
                paddingTop: 8,
                borderTop: '1px solid rgba(153,204,255,0.16)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.14em', color: 'var(--lcars-amber)' }}>
                + ADD CUSTOM SHORTCUT TO TABLE
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Label (e.g. SCREENSHOTS)"
                  style={inp}
                />
                <input
                  type="text"
                  value={newRoute}
                  onChange={(e) => setNewRoute(e.target.value)}
                  placeholder="/posts or /browse"
                  style={inp}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => setNewPane('home')} style={chipBtn(newPane === 'home')}>
                    ON HOME
                  </button>
                  <button type="button" onClick={() => setNewPane('settings')} style={chipBtn(newPane === 'settings')}>
                    IN SETTINGS
                  </button>
                </div>
                <button
                  type="submit"
                  style={{
                    padding: '0.4rem 0.85rem',
                    borderRadius: 999,
                    border: 'none',
                    background: 'var(--lcars-amber)',
                    color: '#0a0a14',
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    cursor: 'pointer',
                  }}
                >
                  + ADD ROW
                </button>
              </div>
            </form>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => void handleReset()} style={chipBtn(false)}>
                ↻ RESET DEFAULTS
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}

function chipBtn(active: boolean): React.CSSProperties {
  return {
    padding: '0.28rem 0.58rem',
    borderRadius: 999,
    border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.28)'}`,
    background: active ? 'var(--lcars-amber)' : 'transparent',
    color: active ? '#0a0a14' : 'var(--lcars-blue)',
    fontSize: '0.56rem',
    fontWeight: 700,
    letterSpacing: '0.08em',
    cursor: 'pointer',
  }
}

const inp: React.CSSProperties = {
  width: '100%',
  padding: '0.48rem 0.65rem',
  borderRadius: 8,
  border: '1px solid rgba(153,204,255,0.28)',
  background: 'rgba(8,10,20,0.9)',
  color: '#eef2ff',
  fontSize: '0.76rem',
}
