/**
 * media.ts — upload photos to the active enterprise and pick them natively.
 *
 * Powers LEO photo-inventory. Native FormData multipart (works now that we use
 * standard WebView fetch). We send `tenant` explicitly — Nimue uses bearer tokens,
 * so there's no payload-tenant cookie for the backend to auto-assign from. When
 * the active enterprise was picked from the static registry (no tenantId), we
 * resolve the tenant from the host so uploads still get "Assigned Tenant".
 */

import { apiFetch, payloadFetch, getCurrentEnterprise, absUrl, tenantScopeClause } from './payload-client'
import { imagesFromAttachments } from './leo'

export interface UploadedMedia {
  mediaId: number | string
  url: string
}

export interface MediaImage {
  id: string
  url: string
  thumbnailURL?: string
  alt?: string
  filename?: string
  createdAt?: string
}

/**
 * Recent images from the endeavor's Media collection (uploads + AI-generated),
 * newest first — tenant-scoped server-side by Core's access control. Feeds the
 * swipeable media viewer; the same source will drive Nimue Wear's image cycling.
 */
export interface MediaPageResult {
  docs: MediaImage[]
  hasNextPage: boolean
  totalDocs: number
  page: number
}

/**
 * Paginated images from the active portal's Media collection.
 * Supports skipping YouTube video thumbnails (`yt-*.jpg`) so real photos stay front and center.
 */
export async function listImagesPage(
  page = 1,
  limit = 60,
  hideYoutubeThumbs = false,
): Promise<MediaPageResult> {
  const ytClause = hideYoutubeThumbs ? '&where[filename][not_like]=yt-' : ''
  const res = await apiFetch(
    `/api/media?where[mimeType][like]=image/${ytClause}&sort=-createdAt&page=${page}&limit=${limit}&depth=0${tenantScopeClause()}`,
  )
  const data = (await res.json().catch(() => ({}))) as {
    docs?: Array<Record<string, unknown>>
    hasNextPage?: boolean
    totalDocs?: number
    page?: number
  }
  const docs = (data?.docs ?? [])
    .map((d): MediaImage => ({
      id: String(d.id),
      url: absUrl(String(d.url || '')),
      thumbnailURL: d.thumbnailURL ? absUrl(String(d.thumbnailURL)) : undefined,
      alt: (d.alt as string) || undefined,
      filename: (d.filename as string) || undefined,
      createdAt: (d.createdAt as string) || undefined,
    }))
    .filter((m) => m.url)

  return {
    docs,
    hasNextPage: Boolean(data?.hasNextPage),
    totalDocs: Number(data?.totalDocs ?? docs.length),
    page: Number(data?.page ?? page),
  }
}

export async function listImages(limit = 60): Promise<MediaImage[]> {
  const r = await listImagesPage(1, limit, false)
  return r.docs
}

/**
 * Permanently rotate a Media image in Cloudflare R2 (90 / 180 / 270 / -90 deg).
 * Returns the cache-busted URL + updated dimensions.
 */
export async function rotateMediaImage(
  mediaId: string | number,
  degrees: 90 | 180 | 270 | -90 = 90,
): Promise<{ url: string; width?: number; height?: number }> {
  const res = await apiFetch('/api/media-ops/rotate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaId, degrees }),
  })
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean
    url?: string
    width?: number
    height?: number
    error?: string
  }
  if (!res.ok || !data?.ok || !data.url) {
    throw new Error(data?.error || `Rotate failed (HTTP ${res.status})`)
  }
  return { url: absUrl(data.url), width: data.width, height: data.height }
}

/**
 * Images posted to a specific CHANNEL — flattened from message attachments in
 * that space+channel, newest first. This is the channel-scoped media view (and
 * what Nimue Wear will cycle through). Deduped by url.
 */
export async function listChannelImages(
  spaceId: string,
  channelSlug: string,
  maxImages = 60,
): Promise<MediaImage[]> {
  // `maxImages` caps the RESULT (images), independent of how sparsely they're
  // spread across messages. We scan a BOUNDED window of recent messages so a
  // channel with thousands of them never blows out the query, collect images
  // newest-first, and stop at the cap. Both the reuse picker and the media viewer
  // call this — same cap, same cost, no runaway.
  const MSG_SCAN = 200
  const q =
    `/api/messages?where[space][equals]=${encodeURIComponent(spaceId)}` +
    `&where[channel][equals]=${encodeURIComponent(channelSlug)}` +
    `&sort=-createdAt&limit=${MSG_SCAN}&depth=2`
  const res = await apiFetch(q)
  const data = (await res.json().catch(() => ({}))) as { docs?: Array<Record<string, unknown>> }
  const out: MediaImage[] = []
  const seen = new Set<string>()
  for (const d of data?.docs ?? []) {
    for (const img of imagesFromAttachments(d.attachments)) {
      if (!img.url || seen.has(img.url)) continue
      seen.add(img.url)
      out.push({
        id: img.mediaId != null ? String(img.mediaId) : img.url,
        url: img.url,
        alt: img.alt,
        createdAt: (d.createdAt as string) || undefined,
      })
      if (out.length >= maxImages) return out // capped — newest `maxImages`
    }
  }
  return out
}

// Cache resolved tenant ids per host so we don't re-query each upload.
const tenantIdCache = new Map<string, string | number>()

async function resolveTenantId(): Promise<string | number | undefined> {
  const ent = getCurrentEnterprise()
  if (ent.tenantId != null) return ent.tenantId
  let host = ent.baseUrl
  try {
    host = new URL(ent.baseUrl).host
  } catch {
    /* keep */
  }
  if (tenantIdCache.has(host)) return tenantIdCache.get(host)
  const slug = host.split('.')[0]
  for (const q of [`where[domain][equals]=${host}`, `where[slug][equals]=${slug}`]) {
    try {
      const r = await payloadFetch<{ docs: any[] }>(`/api/tenants?${q}&limit=1&depth=0`)
      const id = (r.data as any)?.docs?.[0]?.id
      if (id != null) {
        tenantIdCache.set(host, id)
        return id
      }
    } catch {
      /* try next */
    }
  }
  return undefined
}

/**
 * Downscale an image so it never blows the vision model's per-image limit (an 8K
 * video still is 20-40MB and Gemini rejects it → "I couldn't read that image").
 * Caps the longest edge to ~2048px and re-encodes JPEG. Fail-soft: if decode/
 * canvas is unavailable, or the image is already small, returns the original.
 */
export async function downscaleImage(blob: Blob, maxEdge = 2048, quality = 0.85): Promise<Blob> {
  if (!blob.type.startsWith('image/') || typeof createImageBitmap !== 'function') return blob
  try {
    const bitmap = await createImageBitmap(blob)
    const longest = Math.max(bitmap.width, bitmap.height)
    // Already small AND not a heavy file → leave it alone (don't recompress).
    if (longest <= maxEdge && blob.size <= 1_500_000) {
      bitmap.close?.()
      return blob
    }
    const scale = Math.min(1, maxEdge / longest)
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close?.()
      return blob
    }
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close?.()
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality))
    return out && out.size > 0 ? out : blob
  } catch {
    return blob
  }
}

/** POST a single blob to /api/media (native multipart FormData). Returns id + URL. */
export async function uploadMedia(blob: Blob, alt: string, filename = 'photo.jpg'): Promise<UploadedMedia> {
  if (blob.size === 0) {
    throw new Error('Photo could not be read (empty). Try the camera, or re-pick from the gallery.')
  }
  // Shrink before upload — faster upload, cheaper storage, and (the point) small
  // enough for the vision model to actually read.
  const toSend = await downscaleImage(blob)
  const tenantId = await resolveTenantId().catch(() => undefined)
  const altText = alt && alt.trim() ? alt : 'photo'

  const form = new FormData()
  form.append('file', toSend, filename)
  // Send fields BOTH ways: individual fields AND Payload's canonical `_payload`
  // JSON (Payload 3's upload handler reads document fields from _payload).
  form.append('alt', altText)
  if (tenantId != null) form.append('tenant', String(tenantId))
  form.append('_payload', JSON.stringify({ alt: altText, ...(tenantId != null ? { tenant: tenantId } : {}) }))

  // No Content-Type header: the browser sets multipart/form-data + boundary.
  const res = await apiFetch('/api/media', { method: 'POST', body: form })
  const raw = await res.text()
  let parsed: any = {}
  try {
    parsed = JSON.parse(raw)
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const detail = parsed?.errors?.[0]?.message || parsed?.message || raw.slice(0, 140)
    throw new Error(`Upload ${res.status} [tenant=${tenantId ?? 'UNRESOLVED'} size=${blob.size}]: ${detail || 'no detail'}`)
  }
  const doc = parsed?.doc ?? parsed
  const mediaId = doc?.id
  const url: string | undefined = doc?.url
  if (!mediaId || !url) throw new Error('Upload returned no id/url')
  return { mediaId, url: absUrl(url) }
}

/** Max clip size — clips upload DIRECT to R2 (presigned PUT), bypassing Vercel's
 *  ~4.5 MB function wall, so this is the R2/Core ceiling, not the old 4.3 MB. */
export const MAX_CLIP_BYTES = 200 * 1024 * 1024 // 200 MB (Core caps at 300)

/**
 * Direct-to-R2 upload for large media (video clips): mint a presigned PUT →
 * PUT the bytes straight to R2 (no Vercel function in the path) → register the
 * media doc. Returns the media id + public (r2.dev) url. See Core
 * media-ops/r2-upload-url + media-ops/r2-register.
 */
export async function uploadMediaDirect(blob: Blob, alt: string, filename: string): Promise<UploadedMedia> {
  if (blob.size === 0) throw new Error('That clip could not be read (empty).')
  const mimeType = blob.type || 'application/octet-stream'
  const tenantId = await resolveTenantId().catch(() => undefined)

  // 1. Mint a presigned PUT URL + the object key.
  const mintRes = await apiFetch('/api/media-ops/r2-upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, mimeType, filesize: blob.size }),
  })
  const mint = (await mintRes.json().catch(() => ({}))) as { url?: string; key?: string; error?: string }
  if (!mintRes.ok || !mint.url || !mint.key) {
    throw new Error(mint.error || `Couldn't start the upload (HTTP ${mintRes.status})`)
  }

  // 2. PUT the bytes STRAIGHT to R2 (the presigned URL is the auth — no bearer).
  const putRes = await fetch(mint.url, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: blob })
  if (!putRes.ok) throw new Error(`Upload to storage failed (HTTP ${putRes.status})`)

  // 3. Register the media doc referencing the uploaded key.
  const regRes = await apiFetch('/api/media-ops/r2-register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: mint.key,
      mimeType,
      filesize: blob.size,
      alt: alt && alt.trim() ? alt : filename,
      ...(tenantId != null ? { tenant: tenantId } : {}),
    }),
  })
  const reg = (await regRes.json().catch(() => ({}))) as { doc?: { id: number | string; url?: string }; error?: string }
  if (!regRes.ok || !reg.doc?.id) throw new Error(reg.error || `Couldn't register the clip (HTTP ${regRes.status})`)
  return { mediaId: reg.doc.id, url: absUrl(reg.doc.url || '') }
}

/**
 * Record or pick a SHORT video clip. Capacitor Camera does photos only, so we use
 * a native file input with `capture` — on Android that opens the camera in video
 * mode (or the gallery). Returns the chosen File (a Blob) or null if cancelled.
 */
export async function pickVideo(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'video/*'
    input.setAttribute('capture', 'environment') // prefer the rear camera in video mode
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    let done = false
    const finish = (f: File | null) => {
      if (done) return
      done = true
      try {
        document.body.removeChild(input)
      } catch {
        /* already gone */
      }
      resolve(f)
    }
    input.onchange = () => finish(input.files?.[0] ?? null)
    // Safety: if the picker is dismissed with no change event, resolve null later.
    setTimeout(() => finish(null), 120_000)
    document.body.appendChild(input)
    input.click()
  })
}

/**
 * Pick or capture photos natively. source 'camera' captures one; 'photos'
 * multi-selects from the gallery.
 */
export async function pickPhotos(source: 'camera' | 'photos', limit = 8): Promise<Blob[]> {
  const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera')

  async function toBlob(webPath?: string): Promise<Blob | null> {
    if (!webPath) return null
    const r = await fetch(webPath)
    return await r.blob()
  }

  if (source === 'camera') {
    const photo = await Camera.getPhoto({
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      quality: 80,
      correctOrientation: true,
    })
    const b = await toBlob(photo.webPath)
    return b ? [b] : []
  }

  const result = await Camera.pickImages({ quality: 80, limit })
  const blobs: Blob[] = []
  for (const photo of result.photos) {
    const b = await toBlob(photo.webPath)
    if (b) blobs.push(b)
  }
  return blobs
}
