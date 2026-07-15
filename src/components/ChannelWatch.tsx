'use client'

/**
 * ChannelWatch — the app-global new-message subscriber.
 *
 * Nimue's chat poll only notifies for the OPEN channel. This (mounted once in the
 * root layout) polls ALL your readable channels/DMs on a calm cadence and fires a
 * native notification when a message arrives from someone else — no matter which
 * screen you're on. Access control scopes the query to what you can read, so one
 * `/api/messages?createdAt>since` call covers every channel + DM.
 *
 * INTERIM tier: only fires while the app is alive (Android pauses backgrounded JS,
 * nothing when killed) — the always-on tier is FCM, a later backend slice. The
 * cursor advances every poll (so returning to background never dumps a backlog);
 * it only NOTIFIES when the app isn't foregrounded (you'd see foreground messages
 * in-app). Skips your own messages, the AI-Bus/system channels (EscalationWatch
 * covers those), and the channel you're actively viewing.
 */
import { useEffect, useRef } from 'react'
import { apiFetch } from '@/lib/payload-client'
import { getMe } from '@/lib/auth'
import { ensureNotifPermission, notifyChannelMessage } from '@/lib/notify'
import { extractText } from '@/lib/leo'

const POLL_MS = 25_000
const FIRST_TICK_MS = 5000
const SINCE_KEY = 'nimue.chwatch.since'
// System / AI-Bus channels EscalationWatch handles or that shouldn't ping here.
const SKIP_CHANNEL = /^(errors|gotify|system-log|support|email-inbox|media)$/i

export default function ChannelWatch() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    let stopped = false
    try {
      if (!window.localStorage.getItem(SINCE_KEY)) window.localStorage.setItem(SINCE_KEY, new Date().toISOString())
    } catch {
      /* ignore */
    }
    void ensureNotifPermission()

    const tick = async (): Promise<void> => {
      if (stopped || busy.current) return
      busy.current = true
      try {
        const me = await getMe().catch(() => null)
        const meId = me?.id != null ? String(me.id) : ''
        let since: string | undefined
        try {
          since = window.localStorage.getItem(SINCE_KEY) || undefined
        } catch {
          /* ignore */
        }
        const q = `/api/messages?where[createdAt][greater_than]=${encodeURIComponent(since || new Date().toISOString())}&sort=createdAt&limit=40&depth=1`
        const res = await apiFetch(q)
        const data = (await res.json().catch(() => ({}))) as { docs?: Array<Record<string, unknown>> }
        const docs = Array.isArray(data.docs) ? data.docs : []
        if (docs.length) {
          // Advance the cursor EVERY poll (foreground or background) so we never
          // dump the backlog when the app next goes to the background.
          const newest = String(docs[docs.length - 1].createdAt)
          try {
            window.localStorage.setItem(SINCE_KEY, newest)
          } catch {
            /* ignore */
          }

          // Only NOTIFY when the app isn't in the foreground (in-app you see them).
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') return

          let openCh = ''
          try {
            const last = window.localStorage.getItem('nimue.lastChannel') || ''
            openCh = decodeURIComponent((last.match(/[?&]channel=([^&]*)/)?.[1] || '').replace(/\+/g, ' '))
          } catch {
            /* ignore */
          }

          const byChannel = new Map<string, Array<Record<string, unknown>>>()
          for (const d of docs) {
            const author = typeof d.author === 'object' && d.author ? (d.author as { id: unknown }) : null
            const aid = author ? String(author.id) : String(d.author ?? '')
            if (aid && aid === meId) continue // your own send
            const ch = String(d.channel ?? '')
            if (!ch || SKIP_CHANNEL.test(ch) || ch === openCh) continue
            const arr = byChannel.get(ch) || []
            arr.push(d)
            byChannel.set(ch, arr)
          }

          for (const [ch, arr] of byChannel) {
            const latest = arr[arr.length - 1]
            const author = typeof latest.author === 'object' && latest.author ? (latest.author as { name?: string; email?: string }) : null
            const authorName = author?.name || author?.email || (latest.messageType === 'ai_agent' ? 'LEO' : 'Someone')
            const body = extractText(latest.content) || '📷 Photo'
            await notifyChannelMessage(ch, authorName, body, arr.length)
          }
        }
      } catch {
        /* keep polling */
      } finally {
        busy.current = false
        if (!stopped) timer.current = setTimeout(tick, POLL_MS)
      }
    }

    timer.current = setTimeout(tick, FIRST_TICK_MS)
    return () => {
      stopped = true
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  return null
}
