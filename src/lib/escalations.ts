/**
 * escalations.ts — the escalation-alert feed for Nimue.
 *
 * Core now records every escalation as a durable `system` message in the AI Bus
 * (channels `errors` / `support`, metadata.kind = 'escalation' — see Core's
 * escalationToAiBus.ts). Nimue watches that feed GLOBALLY (independent of whichever
 * channel is open) so an escalation reaches you — and your watch — the moment it
 * lands. This module resolves the AI Bus space + pulls new escalations since a
 * cursor; EscalationWatch.tsx drives the poll and fires the notification.
 */

import { apiFetch, getAuthToken } from './payload-client'
import { extractText } from './leo'

const AI_BUS_SLUG = 'ai-bus'

// undefined = not yet resolved · null = resolved-but-none · string = space id
let _spaceIdCache: string | null | undefined = undefined

export interface Escalation {
  id: string
  title: string
  body: string
  eventType: string
  priority: number
  channel: string
  createdAt: string
}

/** True when a bearer token exists — no point polling a signed-out client. */
export function isEscalationWatchAuthed(): boolean {
  return !!getAuthToken()
}

/** Resolve (and cache) the AI Bus space id for the active enterprise. */
export async function resolveAiBusSpaceId(): Promise<string | null> {
  if (_spaceIdCache !== undefined) return _spaceIdCache
  try {
    const res = await apiFetch(`/api/spaces?where[slug][equals]=${AI_BUS_SLUG}&limit=1&depth=0`)
    const data = (await res.json().catch(() => ({}))) as { docs?: Array<{ id: unknown }> }
    const id = data?.docs?.[0]?.id
    _spaceIdCache = id != null ? String(id) : null
  } catch {
    _spaceIdCache = null
  }
  return _spaceIdCache
}

/** Drop the cached space id — call when the active enterprise changes. */
export function resetAiBusCache(): void {
  _spaceIdCache = undefined
}

/**
 * Load escalations in the AI Bus newer than `sinceIso` (oldest → newest). Filters
 * client-side on metadata.kind (Payload can't reliably query into a JSON field).
 */
export async function loadEscalations(spaceId: string, sinceIso?: string, limit = 20): Promise<Escalation[]> {
  const q =
    `/api/messages?where[space][equals]=${encodeURIComponent(spaceId)}` +
    `&where[channel][in]=errors,support` +
    `&where[messageType][equals]=system` +
    `&sort=-createdAt&limit=${limit}&depth=0` +
    (sinceIso ? `&where[createdAt][greater_than]=${encodeURIComponent(sinceIso)}` : '')

  const res = await apiFetch(q)
  const data = (await res.json().catch(() => ({}))) as { docs?: Array<Record<string, unknown>> }
  const docs = data?.docs ?? []

  return docs
    .filter((d) => (d.metadata as { kind?: string } | undefined)?.kind === 'escalation')
    .map((d): Escalation => {
      const meta = (d.metadata as Record<string, unknown>) || {}
      const text = (extractText(d.content) || '').trim()
      const clean = text.replace(/[*_#`]/g, '')
      const firstLine = clean.split('\n').find((l) => l.trim())?.trim() || 'Escalation'
      return {
        id: String(d.id),
        title: firstLine.slice(0, 80),
        body: clean.replace(/\n{2,}/g, ' — ').replace(/\s+/g, ' ').trim(),
        eventType: String(meta.eventType || 'event'),
        priority: Number(meta.priority ?? 5),
        channel: String(d.channel || 'errors'),
        createdAt: String(d.createdAt),
      }
    })
    .reverse()
}
