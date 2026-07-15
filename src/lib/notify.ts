/**
 * notify.ts — local Android notifications for new messages (interim tier).
 *
 * Fires a native notification from the decaying chat poll when a new message
 * arrives from someone else WHILE the app is backgrounded (document.hidden) —
 * so it reaches the lock screen and mirrors to a paired watch. Zero backend:
 * no FCM/Firebase. ⚠️ Only fires while the app is alive (Android pauses JS
 * timers when backgrounded for long, nothing when killed) — the always-on
 * tier is FCM, a later slice.
 */

import type { ChannelMsg } from './channels'

let _perm: boolean | null = null
let _idSeq = 1
let _escChannelReady = false

const ESC_CHANNEL_ID = 'angel-escalations'

async function ln() {
  try {
    return (await import('@capacitor/local-notifications')).LocalNotifications
  } catch {
    return null
  }
}

/** Ask once (Android 13+ POST_NOTIFICATIONS). Cached for the session. */
export async function ensureNotifPermission(): Promise<boolean> {
  if (_perm !== null) return _perm
  const LN = await ln()
  if (!LN) {
    _perm = false
    return false
  }
  try {
    let p = await LN.checkPermissions()
    if (p.display !== 'granted') p = await LN.requestPermissions()
    _perm = p.display === 'granted'
  } catch {
    _perm = false
  }
  return _perm
}

/**
 * Notify about new messages from others. No-op when the app is foregrounded
 * (you can see them) or the list is empty. Collapses to one notification per
 * poll, grouped per channel so a burst doesn't spam.
 */
export async function notifyMessages(msgs: ChannelMsg[], channelName: string): Promise<void> {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') return
  if (!msgs.length) return
  const ok = await ensureNotifPermission()
  if (!ok) return
  const LN = await ln()
  if (!LN) return

  const latest = msgs[msgs.length - 1]
  const body = latest.text?.trim() || (latest.images.length ? '📷 Photo' : 'New message')
  const title = msgs.length > 1 ? `#${channelName} · ${msgs.length} new` : `${latest.authorName} · #${channelName}`

  try {
    await LN.schedule({
      notifications: [
        {
          id: (_idSeq = (_idSeq % 2147483646) + 1),
          title,
          body,
          group: `nimue-ch-${channelName}`,
        },
      ],
    })
  } catch {
    /* best-effort */
  }
}

/**
 * Notify about a new message in a channel you're NOT currently viewing (fired by
 * the app-global ChannelWatch). One notification per channel per poll, grouped so
 * a burst collapses. Backgrounded-only (checked by the caller).
 */
export async function notifyChannelMessage(
  channelName: string,
  authorName: string,
  body: string,
  count: number,
): Promise<void> {
  const ok = await ensureNotifPermission()
  if (!ok) return
  const LN = await ln()
  if (!LN) return
  const title = count > 1 ? `#${channelName} · ${count} new` : `${authorName} · #${channelName}`
  try {
    await LN.schedule({
      notifications: [
        { id: (_idSeq = (_idSeq % 2147483646) + 1), title, body: body.slice(0, 180), group: `nimue-ch-${channelName}` },
      ],
    })
  } catch {
    /* best-effort */
  }
}

/**
 * A MAX-importance Android notification channel so escalations produce a heads-up
 * banner + sound + vibration — which Android mirrors to a paired Wear watch,
 * waking it. Created once per session; no-op if it already exists.
 */
async function ensureEscalationChannel(LN: NonNullable<Awaited<ReturnType<typeof ln>>>): Promise<void> {
  if (_escChannelReady) return
  try {
    await LN.createChannel?.({
      id: ESC_CHANNEL_ID,
      name: 'Angel OS Escalations',
      description: 'Urgent escalations — outages, flags, and alerts routed from the AI Bus.',
      importance: 5, // IMPORTANCE_HIGH → heads-up + wakes a paired watch
      visibility: 1, // VISIBILITY_PUBLIC — show on the lock screen
      vibration: true,
      lights: true,
    })
  } catch {
    /* channel API unavailable — schedule() still fires a default notification */
  }
  _escChannelReady = true
}

/**
 * Fire a high-priority escalation alert. Unlike notifyMessages, this fires even
 * when foregrounded — an escalation is urgent by definition. Collapses a burst
 * into one heads-up notification on the dedicated MAX-importance channel.
 */
export async function notifyEscalation(
  items: Array<{ title: string; body: string; priority?: number }>,
): Promise<void> {
  if (!items.length) return
  const ok = await ensureNotifPermission()
  if (!ok) return
  const LN = await ln()
  if (!LN) return
  await ensureEscalationChannel(LN)

  const latest = items[items.length - 1]
  const title = items.length > 1 ? `⚠️ ${items.length} escalations` : latest.title || '⚠️ Escalation'
  const body = (latest.body || 'New escalation').slice(0, 200)

  try {
    await LN.schedule({
      notifications: [
        {
          id: (_idSeq = (_idSeq % 2147483646) + 1),
          title,
          body,
          channelId: ESC_CHANNEL_ID,
          group: 'nimue-escalations',
        },
      ],
    })
  } catch {
    /* best-effort */
  }
}
