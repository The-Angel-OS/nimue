/**
 * channels.ts — browse + chat any channel in a space (the full Spaces communicator).
 *
 * Generalizes the LEO DM chat to any channel: list channels, load history
 * (multi-author), post messages via /api/chat/send. Same endpoints the web uses,
 * so Nimue and the dashboard share channels with no distinction.
 */

import { apiFetch, payloadFetch } from './payload-client'
import { extractText, imagesFromAttachments, type LeoImage } from './leo'

export interface Channel {
  id: string
  slug: string
  name: string
  type?: string
}

export interface ChannelMsg {
  id: string
  text: string
  images: LeoImage[]
  authorId?: string
  authorName: string
  isAgent: boolean
  createdAt: string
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
  return docs.map((d: any) => ({ id: String(d.id), slug: String(d.slug), name: d.name || d.slug, type: d.type }))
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
      return {
        id: String(d.id),
        text: extractText(d.content),
        images: imagesFromAttachments(d.attachments),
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
