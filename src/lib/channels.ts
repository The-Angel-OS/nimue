/**
 * channels.ts — browse + chat any channel in a space (the full Spaces communicator).
 *
 * Generalizes the LEO DM chat to any channel: list channels, load history
 * (multi-author), post messages via /api/chat/send. Same endpoints the web uses,
 * so Nimue and the dashboard share channels with no distinction.
 */

import { apiFetch, payloadFetch, getCurrentEnterprise, listSpaces } from './payload-client'
import { extractText, imagesFromAttachments, extractImagesFromText, stripImageMarkdown, type LeoImage } from './leo'

export interface Channel {
  id: string
  slug: string
  name: string
  type?: string
  /** The space this channel lives in — lets the switcher hop across spaces (a DM
   *  lives in the DM space, a general channel in the community space, etc.). */
  spaceId?: string
}

export interface ChannelMsg {
  id: string
  text: string
  images: LeoImage[]
  authorId?: string
  authorName: string
  isAgent: boolean
  createdAt: string
  /** Live tool-call status while LEO is streaming (e.g. "running check_solvency").
   *  Ephemeral — cleared when the reply finishes. */
  activeTool?: string
  /** Tap-to-navigate affordance from a LEO nav directive (e.g. open_passage → the
   *  reader). Surfaced as a chip so it never interrupts read-aloud; navigates on tap. */
  navAction?: { path: string; label?: string }
}

export interface ChannelHistory {
  messages: ChannelMsg[] // oldest → newest
  hasMore: boolean
  oldestCreatedAt?: string
}

/** Non-DM channels in a space. */
export async function listChannels(spaceId: string): Promise<Channel[]> {
  const r = await payloadFetch<{ docs: any[] }>(
    `/api/channels?where[space][equals]=${encodeURIComponent(spaceId)}&where[type][not_equals]=dm&sort=name&limit=50`,
    { cacheMode: 'cache-first' },
  )
  const docs = (r.data as any)?.docs ?? []
  return docs.map((d: any) => ({ id: String(d.id), slug: String(d.slug), name: d.name || d.slug, type: d.type, spaceId: String(spaceId) }))
}

/**
 * DM channels in a space — LEO and any person-to-person DMs. The in-space switcher
 * lists these alongside the regular channels so you can jump to a DM without backing
 * out to Portals. (Previously only LEO was reachable; this surfaces every DM.)
 */
export async function listDirectMessages(spaceId: string): Promise<Channel[]> {
  const r = await payloadFetch<{ docs: any[] }>(
    `/api/channels?where[space][equals]=${encodeURIComponent(spaceId)}&where[type][equals]=dm&sort=name&limit=50`,
    { cacheMode: 'cache-first' },
  )
  const docs = (r.data as any)?.docs ?? []
  return docs.map((d: any) => ({ id: String(d.id), slug: String(d.slug), name: d.name || d.slug, type: d.type, spaceId: String(spaceId) }))
}

/**
 * Portal-wide channels + DMs — aggregate every space the signed-in member belongs
 * to (the enterprise's spaces), so the quick-switcher shows the FULL picture no
 * matter which channel you're currently sitting in. This is the interim of "fold
 * DM into the AI Bus": the Leo/Nimue guardian DM lives in the DM space, so from a
 * community channel you couldn't see it (and from the DM space you couldn't see
 * the community channels). Aggregating dissolves that wall — channels first, then
 * DMs, across all spaces. Each channel carries its spaceId so switching hops the
 * space too. De-duped by (spaceId, slug).
 */
export async function listPortalChannelsAndDms(): Promise<{ channels: Channel[]; dms: Channel[] }> {
  let spaceIds: string[] = []
  try {
    const r = await listSpaces()
    spaceIds = ((r.data as any)?.docs ?? []).map((s: any) => String(s.id))
  } catch {
    /* offline / denied — caller falls back to the current space */
  }
  if (!spaceIds.length) return { channels: [], dms: [] }

  const results = await Promise.all(
    spaceIds.map(async (sid) => {
      const [chs, dms] = await Promise.all([
        listChannels(sid).catch(() => [] as Channel[]),
        listDirectMessages(sid).catch(() => [] as Channel[]),
      ])
      return { chs, dms }
    }),
  )

  const dedupe = (arr: Channel[]) => {
    const seen = new Set<string>()
    return arr.filter((c) => {
      const key = `${c.spaceId}:${c.slug}`
      return seen.has(key) ? false : (seen.add(key), true)
    })
  }
  return {
    channels: dedupe(results.flatMap((r) => r.chs)),
    dms: dedupe(results.flatMap((r) => r.dms)),
  }
}

export async function loadChannelHistory(
  spaceId: string,
  channelSlug: string,
  before?: string,
  limit = 25,
): Promise<ChannelHistory> {
  const q =
    `/api/messages?where[space][equals]=${encodeURIComponent(spaceId)}` +
    `&where[channel][equals]=${encodeURIComponent(channelSlug)}` +
    `&sort=-createdAt&limit=${limit}&depth=2` +
    (before ? `&where[createdAt][less_than]=${encodeURIComponent(before)}` : '')
  let data: any = {}
  if (before) {
    // Paging into history — one-shot, no cache (old pages don't change).
    const res = await apiFetch(q)
    const raw = await res.text()
    try {
      data = JSON.parse(raw)
    } catch {
      /* non-JSON */
    }
  } else {
    // Initial page → cache-first: reopening a channel paints the last thread
    // instantly from cache; the poll loop then folds in anything newer.
    const r = await payloadFetch<any>(q, { cacheMode: 'cache-first' })
    data = r.data ?? {}
  }
  const docs: any[] = data?.docs ?? []
  const messages: ChannelMsg[] = docs
    .map((d) => {
      const author = d.author && typeof d.author === 'object' ? d.author : null
      // A persisted message may carry an image as a markdown link in its text
      // (e.g. Leo's generated images) rather than a media attachment. Pull those
      // into image CARDS and strip the markdown, so a reloaded thread renders the
      // same way the live reply did (image below the text, no broken ![…](…)).
      const rawText = extractText(d.content)
      const textImages = extractImagesFromText(rawText)
      const seenUrls = new Set<string>()
      const images = [...imagesFromAttachments(d.attachments), ...textImages].filter((im) =>
        im.url && !seenUrls.has(im.url) ? (seenUrls.add(im.url), true) : false,
      )
      return {
        id: String(d.id),
        text: textImages.length ? stripImageMarkdown(rawText) : rawText,
        images,
        authorId: author ? String(author.id) : undefined,
        authorName: author ? String(author.name || author.email || 'Unknown') : d.messageType === 'ai_agent' ? 'LEO' : 'Unknown',
        isAgent: d.messageType === 'ai_agent',
        createdAt: String(d.createdAt),
      }
    })
    .filter((m) => m.text || m.images.length)
    .reverse()
  return {
    messages,
    hasMore: typeof data?.totalDocs === 'number' ? data.totalDocs > docs.length : docs.length === limit,
    oldestCreatedAt: docs.length ? String(docs[docs.length - 1].createdAt) : before,
  }
}

/** Post a message to a channel. attachments: media ids to attach. */
export async function sendChannelMessage(
  spaceId: string,
  channelSlug: string,
  text: string,
  attachments?: Array<{ media: number | string; caption?: string }>,
): Promise<void> {
  const spaceNum = Number(spaceId)
  const res = await apiFetch('/api/chat/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content: { type: 'text', text: text.trim() },
      space: Number.isNaN(spaceNum) ? spaceId : spaceNum,
      channel: channelSlug,
      messageType: 'user',
      ...(attachments && attachments.length ? { attachments } : {}),
    }),
  })
  if (!res.ok) {
    const raw = await res.text()
    let msg = `Send failed (HTTP ${res.status})`
    try {
      msg = JSON.parse(raw)?.errors?.[0]?.message || JSON.parse(raw)?.message || msg
    } catch {
      /* non-JSON */
    }
    throw new Error(msg)
  }
}

const slugify = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)

/**
 * Create a channel in a space. Any signed-in member can (Channels.access.create =
 * Boolean(user)); tenant is passed explicitly so it lands on the active portal.
 */
export async function createChannel(
  spaceId: string,
  name: string,
  type = 'general',
): Promise<{ ok: boolean; channel?: Channel; error?: string }> {
  const slug = slugify(name)
  if (!slug) return { ok: false, error: 'Give the channel a name.' }
  const { tenantId } = getCurrentEnterprise()
  const res = await apiFetch('/api/channels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: name.trim(),
      slug,
      space: Number(spaceId),
      type,
      ...(tenantId != null ? { tenant: tenantId } : {}),
    }),
  })
  const raw = await res.text()
  let data: any = {}
  try {
    data = JSON.parse(raw)
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    return { ok: false, error: data?.errors?.[0]?.message || data?.message || `HTTP ${res.status}` }
  }
  const d = data?.doc ?? data
  return { ok: true, channel: { id: String(d.id), slug: String(d.slug), name: d.name || d.slug, type: d.type } }
}

/**
 * Create a share-able invite to a space (Life360-style). Returns the invite URL —
 * the caller shares it however. Backed by POST /api/space-ops/invite; a tenant_admin
 * or space_admin of the space may invite. `email` is optional (emails the link too).
 */
export async function createSpaceInvite(
  spaceId: string,
  email?: string,
): Promise<{ ok: boolean; inviteUrl?: string; error?: string }> {
  const res = await apiFetch('/api/space-ops/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ spaceId: Number(spaceId), ...(email ? { email } : {}) }),
  })
  const raw = await res.text()
  let data: any = {}
  try {
    data = JSON.parse(raw)
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    return { ok: false, error: data?.error || data?.errors?.[0]?.message || `HTTP ${res.status}` }
  }
  const inviteUrl: string | undefined = data?.inviteUrl || data?.invitation?.inviteUrl
  return { ok: true, inviteUrl }
}
