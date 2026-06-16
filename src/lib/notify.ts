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
