'use client'

/**
 * EscalationWatch — the always-mounted, app-global escalation subscriber.
 *
 * Nimue's chat poll only watches the OPEN channel. Escalations must reach you no
 * matter where you are, so this component (mounted once in the root layout) polls
 * the AI Bus `errors`/`support` feed on its own slow cadence and, on anything new:
 *   1. fires a MAX-importance notification → heads-up banner + wakes a paired watch,
 *   2. records an `alert.posted` event in the loop's log (shows in Activity).
 *
 * A localStorage cursor is seeded to "now" on first run so we never alert the
 * backlog, then advanced to the newest escalation each poll. Renders nothing.
 */
import { useEffect, useRef } from 'react'
import { resolveAiBusSpaceId, loadEscalations, isEscalationWatchAuthed } from '@/lib/escalations'
import { notifyEscalation, ensureNotifPermission } from '@/lib/notify'
import { appendEvent } from '@/lib/events'

const POLL_MS = 25_000 // escalations are rare — a calm cadence, not the 2.5s chat poll
const FIRST_TICK_MS = 4000 // let hydration + auth settle before the first poll
const SINCE_KEY = 'nimue.esc.since'

export default function EscalationWatch() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    let stopped = false

    // Seed the cursor to "now" on first ever run so the existing backlog stays quiet.
    try {
      if (!window.localStorage.getItem(SINCE_KEY)) {
        window.localStorage.setItem(SINCE_KEY, new Date().toISOString())
      }
    } catch {
      /* ignore */
    }

    void ensureNotifPermission()

    const tick = async (): Promise<void> => {
      if (stopped || busy.current) return
      busy.current = true
      try {
        if (isEscalationWatchAuthed()) {
          const spaceId = await resolveAiBusSpaceId()
          if (spaceId) {
            let since: string | undefined
            try {
              since = window.localStorage.getItem(SINCE_KEY) || undefined
            } catch {
              /* ignore */
            }
            const items = await loadEscalations(spaceId, since)
            if (items.length) {
              const newest = items[items.length - 1].createdAt
              try {
                window.localStorage.setItem(SINCE_KEY, newest)
              } catch {
                /* ignore */
              }
              await notifyEscalation(items)
              for (const it of items) {
                // appendEvent records + surfaces it (Activity) WITHOUT waking the
                // brain. Flip to dispatch() to turn on proactive-Leo-on-escalation.
                void appendEvent({
                  type: 'alert.posted',
                  actor: 'core',
                  source: 'core',
                  status: 'synced',
                  payload: {
                    id: it.id,
                    title: it.title,
                    eventType: it.eventType,
                    priority: it.priority,
                    channel: it.channel,
                    createdAt: it.createdAt,
                  },
                }).catch(() => {})
              }
            }
          }
        }
      } catch {
        /* best-effort — never let a poll error stop the loop */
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
