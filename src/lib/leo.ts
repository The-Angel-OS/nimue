/**
 * leo.ts — talk to LEO with vision (images in) and rich replies (images out).
 *
 * Uses /api/leo/stream because it's the only endpoint that accepts image inputs
 * (multimodal vision) AND emits generated images. On native, CapacitorHttp
 * buffers the SSE response — we don't get token-by-token, but we DO get the full
 * event stream, which we parse for the final text + any images. Good enough for
 * a "thinking… → full reply" UX and unlocks photo inventory.
 */

import { apiFetch, getCurrentEnterprise, absUrl } from './payload-client'
import type { ClientDirective } from './clientDirectives'

/**
 * Translate a LEO nav directive path (Core routes) into a Nimue route. The Bible
 * reader deep link `/learn/holy-bible/510-psalms-32?ref=PSA.32&verse=5` becomes
 * `/works/read?soul=holy-bible&ref=PSA.32&verse=5` (ref is the stable chapter key
 * the reader already honors; verse is carried for a future fine-scroll). Non-reader
 * paths pass through unchanged.
 */
export function leoNavToRoute(path: string): string {
  try {
    const u = new URL(path, 'https://n')
    const m = u.pathname.match(/^\/learn\/([^/]+)/)
    if (m) {
      const sp = new URLSearchParams({ soul: m[1] })
      const ref = u.searchParams.get('ref')
      if (ref) sp.set('ref', ref)
      const verse = u.searchParams.get('verse')
      if (verse) sp.set('verse', verse)
      return `/works/read?${sp.toString()}`
    }
  } catch {
    /* not a parseable URL — pass through */
  }
  return path
}

export interface LeoChannel {
  spaceId: string
  channelSlug: string
}

/**
 * Canonical Private LEO channel (`dm-{userId}-leo`) — anchored to the root
 * Angel OS portal (spacesangels.com) so Brochure Chat Bubble, Dashboard Sidebar,
 * Spaces DM, and Nimue all share the EXACT same live thread.
 */
export async function resolveLeoChannel(): Promise<LeoChannel | null> {
  return resolveCanonicalLeoChannel()
}

/**
 * Unified (v1.2.80): Nimue's Delta face shares the same canonical `dm-{userId}-leo`
 * thread so conversations never split across separate agent channels.
 */
export async function resolveNimueChannel(): Promise<LeoChannel | null> {
  return resolveCanonicalLeoChannel()
}

async function resolveCanonicalLeoChannel(): Promise<LeoChannel | null> {
  const { getAuthToken } = await import('./payload-client')
  const token = getAuthToken()
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `JWT ${token}`

  // Anchor to root spacesangels.com so Private LEO is identical regardless of
  // which community portal the user is currently browsing.
  const res = await fetch('https://www.spacesangels.com/api/dm/find-or-create', {
    method: 'POST',
    headers,
    body: JSON.stringify({ targetUserId: 'leo' }),
  }).catch(() => apiFetch('/api/dm/find-or-create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetUserId: 'leo' }),
  }))

  if (!res.ok) return null
  const data = await res.json().catch(() => null)
  const slug = data?.channel?.slug
  const spaceId = data?.dmSpaceId
  if (!slug || spaceId == null) return null
  return { spaceId: String(spaceId), channelSlug: String(slug) }
}

export interface LeoImage {
  url: string
  alt?: string
  mediaId?: number | string
}

export interface LeoReply {
  text: string
  images: LeoImage[]
  conversationId?: string
  /** The persisted message id (from the `done` event) — lets the streaming client
   *  rename its ephemeral bubble to the server id so the poll reconciles by id. */
  messageId?: string | number
  /** Navigation directive from the `done` event (e.g. open_passage → the reader).
   *  The chat page routes to `path` when present. */
  navigateTo?: { path: string; label?: string }
  /** Pattern 1 client-side directives emitted by server-side LEO tools. */
  clientDirectives?: ClientDirective[]
}

// Pull markdown / bare image URLs out of LEO's text so they render as image CARDS
// (same MsgImage card as the Delta face) instead of raw markdown. The markdown URL
// may be RELATIVE (e.g. `/api/media/file/leo-generated-….jpg` — how Leo hands back
// a generated image), so match `/…` too, not just `http(s)://`; absUrl resolves it
// to the Core host (a relative path would otherwise 404 against the native webview).
const IMG_MD_RE = /!\[[^\]]*\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/gi
const IMG_BARE_RE = /(https?:\/\/[^\s)]+\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s)]*)?)/gi

export function extractImagesFromText(text: string): LeoImage[] {
  const out: LeoImage[] = []
  let m: RegExpExecArray | null
  IMG_MD_RE.lastIndex = 0
  while ((m = IMG_MD_RE.exec(text)) !== null) {
    if (m[1]) out.push({ url: absUrl(m[1]) })
  }
  IMG_BARE_RE.lastIndex = 0
  while ((m = IMG_BARE_RE.exec(text)) !== null) {
    if (m[1]) out.push({ url: absUrl(m[1]) })
  }
  return out
}

/** Remove image markdown from the display text so the image shows ONLY as a card
 *  below the message (not as a broken/duplicate inline `![…](…)`). */
export function stripImageMarkdown(text: string): string {
  return text
    .replace(IMG_MD_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function dedupeImages(imgs: LeoImage[]): LeoImage[] {
  const seen = new Set<string>()
  return imgs.filter((i) => (i.url && !seen.has(i.url) ? (seen.add(i.url), true) : false))
}

// Parse a fully-buffered SSE body into the final reply.
function parseSSE(raw: string): LeoReply {
  let deltaText = ''
  let doneText = ''
  let conversationId: string | undefined
  let navigateTo: { path: string; label?: string } | undefined
  let clientDirectives: ClientDirective[] | undefined
  const images: LeoImage[] = []
  let event = ''

  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      try {
        const data = JSON.parse(line.slice(5).trim()) as Record<string, unknown>
        if (event === 'start' && typeof data.conversationId === 'string') {
          conversationId = data.conversationId
        } else if (event === 'delta' && typeof data.text === 'string') {
          deltaText += data.text
        } else if ((event === 'images' || event === 'done') && Array.isArray(data.images)) {
          for (const im of data.images as LeoImage[]) if (im?.url) images.push({ ...im, url: absUrl(im.url) })
        }
        if (event === 'done') {
          if (typeof data.text === 'string') doneText = data.text
          const nav = data.navigateTo as { path?: unknown; label?: unknown } | undefined
          if (nav && typeof nav.path === 'string') {
            navigateTo = { path: nav.path, label: typeof nav.label === 'string' ? nav.label : undefined }
          }
          if (Array.isArray(data.clientDirectives) && data.clientDirectives.length > 0) {
            clientDirectives = data.clientDirectives as ClientDirective[]
          }
        }
      } catch {
        /* non-JSON keep-alive or partial line */
      }
    }
  }

  const text = doneText || deltaText
  return {
    text: stripImageMarkdown(text),
    images: dedupeImages([...images, ...extractImagesFromText(text)]),
    conversationId,
    navigateTo,
    clientDirectives,
  }
}

// ── Persistent history ───────────────────────────────────────────────────────

export interface LeoHistoryMsg {
  id: string
  role: 'user' | 'leo'
  text: string
  images: LeoImage[]
  createdAt: string
}

export interface HistoryPage {
  messages: LeoHistoryMsg[] // chronological (oldest → newest)
  hasMore: boolean
  oldestCreatedAt?: string
}

export function extractText(content: unknown): string {
  if (!content) return ''
  if (typeof content === 'string') return content
  if (typeof content !== 'object') return String(content)
  const o = content as Record<string, unknown>
  if (typeof o.text === 'string') return o.text
  if (typeof o.content === 'string') return o.content
  if (typeof o.message === 'string') return o.message
  if (Array.isArray(o.blocks) && o.blocks.length) {
    const b = o.blocks[0] as Record<string, unknown>
    if (typeof b.text === 'string') return b.text
  }
  return ''
}

export interface LeoVideo {
  url: string
  alt?: string
  mediaId?: number | string
  mimeType?: string
}

/** Pull VIDEO attachments off a message (mirror of imagesFromAttachments). */
export function videosFromAttachments(atts: unknown): LeoVideo[] {
  if (!Array.isArray(atts)) return []
  const out: LeoVideo[] = []
  for (const att of atts as Array<Record<string, unknown>>) {
    const media = att.media as Record<string, unknown> | null
    if (media && typeof media === 'object') {
      const url = media.url as string | undefined
      const mime = (media.mimeType as string) || ''
      if (url && (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(url))) {
        out.push({ url: absUrl(url), alt: (att.caption as string) || (media.alt as string), mediaId: media.id as number, mimeType: mime })
      }
    }
  }
  return out
}

export function imagesFromAttachments(atts: unknown): LeoImage[] {
  if (!Array.isArray(atts)) return []
  const out: LeoImage[] = []
  for (const att of atts as Array<Record<string, unknown>>) {
    const media = att.media as Record<string, unknown> | null
    if (media && typeof media === 'object') {
      const url = media.url as string | undefined
      const mime = (media.mimeType as string) || ''
      if (url && (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp)/i.test(url))) {
        out.push({ url: absUrl(url), alt: (att.caption as string) || (media.alt as string), mediaId: media.id as number })
      }
    }
  }
  return out
}

/** Load a page of the DM history (newest first from the API, returned oldest→newest). */
export async function loadHistory(
  channel: LeoChannel,
  before?: string,
  limit = 15,
): Promise<HistoryPage> {
  const q =
    `/api/messages?where[space][equals]=${encodeURIComponent(channel.spaceId)}` +
    `&where[channel][equals]=${encodeURIComponent(channel.channelSlug)}` +
    `&sort=-createdAt&limit=${limit}&depth=2` +
    (before ? `&where[createdAt][less_than]=${encodeURIComponent(before)}` : '')
  const res = await apiFetch(q)
  const raw = await res.text()
  let data: any = {}
  try {
    data = JSON.parse(raw)
  } catch {
    /* non-JSON */
  }
  const docs: any[] = data?.docs ?? []
  const messages: LeoHistoryMsg[] = docs
    .map((d) => {
      const text = extractText(d.content)
      const imgs = [...imagesFromAttachments(d.attachments), ...(text ? [] : [])]
      const role: 'user' | 'leo' = d.messageType === 'ai_agent' ? 'leo' : 'user'
      return { id: String(d.id), role, text, images: imgs, createdAt: String(d.createdAt) }
    })
    .filter((m) => m.text || m.images.length)
    .reverse()
  return {
    messages,
    hasMore: typeof data?.totalDocs === 'number' ? data.totalDocs > docs.length : docs.length === limit,
    oldestCreatedAt: docs.length ? String(docs[docs.length - 1].createdAt) : before,
  }
}

export interface LeoAskOpts {
  conversationId?: string
  images?: LeoImage[]
  spaceId?: string
  channelSlug?: string
}

function leoStreamBody(message: string, opts?: LeoAskOpts): string {
  return JSON.stringify({
    message,
    ...(opts?.conversationId ? { conversationId: opts.conversationId } : {}),
    ...(opts?.images && opts.images.length ? { images: opts.images } : {}),
    ...(opts?.spaceId ? { spaceId: opts.spaceId } : {}),
    ...(opts?.channelSlug ? { channelSlug: opts.channelSlug } : {}),
  })
}

export async function askLeo(message: string, opts?: LeoAskOpts): Promise<LeoReply> {
  const res = await apiFetch('/api/leo/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: leoStreamBody(message, opts),
  })
  const raw = await res.text()
  if (!res.ok) {
    let msg = `LEO is unavailable (HTTP ${res.status})`
    try {
      msg = (JSON.parse(raw)?.message as string) || msg
    } catch {
      /* not JSON */
    }
    throw new Error(msg)
  }
  return parseSSE(raw)
}

/** A live event off the LEO SSE stream — the tool_call events drive the chat's
 *  "real thinking is happening" indicator (mirrors Core's tool-use chips). */
export interface LeoStreamEvent {
  type: 'start' | 'delta' | 'tool_call' | 'images' | 'done'
  /** tool_call: the LEO tool name, e.g. "payload_find". */
  name?: string
  /** tool_call: 'calling' | 'executing' | 'executed'. */
  toolStatus?: string
  /** delta: the incremental text chunk. */
  text?: string
  /** start: the server message id — so the client can dedupe the streaming bubble
   *  against the polled/persisted copy (same id) instead of double-rendering. */
  messageId?: string | number
  /** done: a navigation directive (e.g. open_passage → the Work reader). */
  navigateTo?: { path: string; label?: string }
}

/**
 * Streaming variant of askLeo — reads the SSE body incrementally and fires
 * `onEvent` as tool calls / text deltas arrive, so the UI can show LEO working
 * in real time. Falls back to the buffered parse when the environment can't
 * expose a readable stream (older WebView / a buffering proxy).
 */
export async function askLeoStream(
  message: string,
  opts: LeoAskOpts | undefined,
  onEvent: (ev: LeoStreamEvent) => void,
): Promise<LeoReply> {
  const res = await apiFetch('/api/leo/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: leoStreamBody(message, opts),
  })
  if (!res.ok) {
    const raw = await res.text().catch(() => '')
    let msg = `LEO is unavailable (HTTP ${res.status})`
    try {
      msg = (JSON.parse(raw)?.message as string) || msg
    } catch {
      /* not JSON */
    }
    throw new Error(msg)
  }
  if (!res.body || typeof (res.body as ReadableStream).getReader !== 'function') {
    // No streamable body — buffer and parse (tool events won't be live).
    return parseSSE(await res.text())
  }

  const reader = (res.body as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let event = ''
  let deltaText = ''
  let doneText = ''
  let messageId: string | number | undefined
  let conversationId: string | undefined
  let navigateTo: { path: string; label?: string } | undefined
  let clientDirectives: ClientDirective[] | undefined
  const images: LeoImage[] = []

  const handleLine = (rawLine: string) => {
    const line = rawLine.replace(/\r$/, '')
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
      return
    }
    if (!line.startsWith('data:')) return
    let data: Record<string, unknown>
    try {
      data = JSON.parse(line.slice(5).trim()) as Record<string, unknown>
    } catch {
      return // keep-alive / partial
    }
    if (event === 'start') {
      if (typeof data.conversationId === 'string') conversationId = data.conversationId
      const mid = typeof data.messageId === 'string' || typeof data.messageId === 'number' ? data.messageId : undefined
      onEvent({ type: 'start', messageId: mid })
    } else if (event === 'delta' && typeof data.text === 'string') {
      deltaText += data.text
      onEvent({ type: 'delta', text: data.text })
    } else if (event === 'tool_call') {
      onEvent({
        type: 'tool_call',
        name: typeof data.name === 'string' ? data.name : undefined,
        toolStatus: typeof data.status === 'string' ? data.status : undefined,
      })
    } else if ((event === 'images' || event === 'done') && Array.isArray(data.images)) {
      for (const im of data.images as LeoImage[]) if (im?.url) images.push({ ...im, url: absUrl(im.url) })
    }
    if (event === 'done') {
      if (typeof data.text === 'string') doneText = data.text
      if (typeof data.messageId === 'string' || typeof data.messageId === 'number') messageId = data.messageId
      const nav = data.navigateTo as { path?: unknown; label?: unknown } | undefined
      if (nav && typeof nav.path === 'string') {
        navigateTo = { path: nav.path, label: typeof nav.label === 'string' ? nav.label : undefined }
        onEvent({ type: 'done', navigateTo })
      }
      if (Array.isArray(data.clientDirectives) && data.clientDirectives.length > 0) {
        clientDirectives = data.clientDirectives as ClientDirective[]
      }
    }
  }

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      handleLine(buf.slice(0, nl))
      buf = buf.slice(nl + 1)
    }
  }
  if (buf) handleLine(buf)

  // Prefer whichever is fuller. The `done` text is the clean/final version, but if
  // the server persisted LESS than it streamed (a known truncation on some turns),
  // keep the fuller accumulated deltas so the user never loses visible content.
  const text = doneText && doneText.length >= deltaText.length ? doneText : deltaText || doneText
  return {
    text: stripImageMarkdown(text),
    images: dedupeImages([...images, ...extractImagesFromText(text)]),
    conversationId,
    messageId,
    navigateTo,
    clientDirectives,
  }
}
