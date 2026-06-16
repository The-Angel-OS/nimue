/**
 * leo.ts — talk to LEO with vision (images in) and rich replies (images out).
 *
 * Uses /api/leo/stream because it's the only endpoint that accepts image inputs
 * (multimodal vision) AND emits generated images. On native, CapacitorHttp
 * buffers the SSE response — we don't get token-by-token, but we DO get the full
 * event stream, which we parse for the final text + any images. Good enough for
 * a "thinking… → full reply" UX and unlocks photo inventory.
 */

import { apiFetch, getCurrentEnterprise } from './payload-client'

export interface LeoChannel {
  spaceId: string
  channelSlug: string
}

/**
 * Resolve the user↔LEO DM channel on the active enterprise — the SAME channel
 * the web client uses. Sending LEO messages with this space+channel means Nimue's
 * conversations persist to the "Direct Messages" space and mirror onto the AI Bus,
 * so they're observable in Spaces with no Nimue-specific distinction.
 */
export async function resolveLeoChannel(): Promise<LeoChannel | null> {
  const ent = getCurrentEnterprise()
  const res = await apiFetch('/api/dm/find-or-create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetUserId: 'leo', ...(ent.tenantId != null ? { tenantId: ent.tenantId } : {}) }),
  })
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
}

// Pull markdown / bare image URLs out of LEO's text so they render inline too.
const IMG_RE = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s)]*)?)/gi

function extractImagesFromText(text: string): LeoImage[] {
  const out: LeoImage[] = []
  let m: RegExpExecArray | null
  while ((m = IMG_RE.exec(text)) !== null) {
    const url = m[1] || m[2]
    if (url) out.push({ url })
  }
  return out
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
          for (const im of data.images as LeoImage[]) if (im?.url) images.push(im)
        }
        if (event === 'done' && typeof data.text === 'string') doneText = data.text
      } catch {
        /* non-JSON keep-alive or partial line */
      }
    }
  }

  const text = doneText || deltaText
  return {
    text,
    images: dedupeImages([...images, ...extractImagesFromText(text)]),
    conversationId,
  }
}

export async function askLeo(
  message: string,
  opts?: { conversationId?: string; images?: LeoImage[]; spaceId?: string; channelSlug?: string },
): Promise<LeoReply> {
  const res = await apiFetch('/api/leo/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      ...(opts?.conversationId ? { conversationId: opts.conversationId } : {}),
      ...(opts?.images && opts.images.length ? { images: opts.images } : {}),
      ...(opts?.spaceId ? { spaceId: opts.spaceId } : {}),
      ...(opts?.channelSlug ? { channelSlug: opts.channelSlug } : {}),
    }),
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
