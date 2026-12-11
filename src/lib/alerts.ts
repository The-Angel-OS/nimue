'use client'

/**
 * alerts.ts — Native Gotify-free instant owner alerts for Nimue.
 *
 * Polls GET /api/alerts-ops/feed?since=<iso> on the active Angel OS portal and
 * dispatches native Android notifications via @capacitor/local-notifications
 * (zero Gotify server, zero Firebase dependency).
 */
import { Capacitor } from '@capacitor/core'
import { payloadFetch } from './payload-client'

export interface OwnerAlert {
  id: string
  kind: 'owner-alert' | 'visitor-chat' | 'leo-handoff' | 'system-error'
  priority: 'normal' | 'high' | 'critical'
  title: string
  message: string
  source: string
  deepLink: string
  createdAt: string
}

const ENABLED_KEY = 'nimue.alerts.enabled'
const SINCE_KEY = 'nimue.alerts.lastSinceIso'
const SEEN_KEY = 'nimue.alerts.seenIds'

let _channelReady = false
let _listenerBound = false

export function isAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return true
  const raw = window.localStorage.getItem(ENABLED_KEY)
  return raw === null ? true : raw === '1'
}

export function setAlertsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0')
}

function loadSeenIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY)
    const arr = raw ? (JSON.parse(raw) as string[]) : []
    return new Set(Array.isArray(arr) ? arr.slice(-150) : [])
  } catch {
    return new Set()
  }
}

function saveSeenIds(seen: Set<string>): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seen).slice(-150)))
  } catch {
    /* ignore */
  }
}

async function ensureNativeNotifications(onTapRoute?: (route: string) => void): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions()
      if (req.display !== 'granted') return false
    }
    if (!_channelReady) {
      await LocalNotifications.createChannel({
        id: 'nimue-alerts',
        name: 'Angel OS Owner Alerts',
        description: 'Instant LEO handoffs, live visitor pings, and critical portal errors',
        importance: 4,
        visibility: 1,
        vibration: true,
      }).catch(() => {})
      _channelReady = true
    }
    if (!_listenerBound && onTapRoute) {
      _listenerBound = true
      void LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
        const deepLink = action?.notification?.extra?.deepLink
        if (typeof deepLink === 'string' && deepLink.startsWith('/')) {
          onTapRoute(deepLink)
        }
      })
    }
    return true
  } catch {
    return false
  }
}

/**
 * Poll for new owner alerts since the last cursor. On first run, seeds the
 * cursor to now so historical errors don't flood the user's notification shade.
 */
export async function pollOwnerAlerts(onTapRoute?: (route: string) => void): Promise<OwnerAlert[]> {
  if (typeof window === 'undefined' || !isAlertsEnabled()) return []
  const lastSince = window.localStorage.getItem(SINCE_KEY)
  if (!lastSince) {
    window.localStorage.setItem(SINCE_KEY, new Date().toISOString())
    return []
  }

  const r = await payloadFetch<{ ok: boolean; serverTime?: string; alerts?: OwnerAlert[] }>(
    `/api/alerts-ops/feed?since=${encodeURIComponent(lastSince)}&limit=10`,
    { cacheMode: 'network-first', timeoutMs: 8000 },
  )
  const data = r.data
  if (!data?.ok) return []

  if (data.serverTime) {
    window.localStorage.setItem(SINCE_KEY, data.serverTime)
  }

  const seen = loadSeenIds()
  const fresh = (data.alerts || []).filter((a) => !seen.has(a.id))
  if (fresh.length === 0) return []

  for (const a of fresh) seen.add(a.id)
  saveSeenIds(seen)

  if (await ensureNativeNotifications(onTapRoute)) {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      await LocalNotifications.schedule({
        notifications: fresh.slice(0, 4).map((a, idx) => ({
          id: Math.abs((Date.now() + idx) % 2_000_000_000),
          title:
            a.priority === 'critical'
              ? `🚨 ${a.title}`
              : a.kind === 'visitor-chat' || a.kind === 'leo-handoff'
                ? `👼 ${a.title}`
                : `🔔 ${a.title}`,
          body: a.message,
          channelId: 'nimue-alerts',
          extra: { deepLink: a.deepLink || '/' },
        })),
      })
    } catch {
      /* non-fatal */
    }
  }

  return fresh
}

export async function sendTestOwnerAlert(): Promise<{ ok: boolean; error?: string }> {
  const r = await payloadFetch<{ ok: boolean; error?: string }>('/api/alerts-ops/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Nimue Instant Alerts Active',
      message: 'Gotify-free native alerts are online on your Guardian Angel bridge!',
      priority: 'high',
      deepLink: '/',
    }),
  })
  return { ok: Boolean(r.data?.ok), error: r.data?.error || r.error }
}
