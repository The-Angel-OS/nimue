/**
 * media.ts — upload photos to the active enterprise and pick them natively.
 *
 * Powers LEO photo-inventory. We build the multipart body BY HAND (one binary
 * payload) rather than relying on FormData, because CapacitorHttp drops the text
 * parts of a FormData on native (the file survives, but `alt` / `tenant` vanish →
 * "fields invalid"). We also send `tenant` explicitly — Nimue uses bearer tokens,
 * so there's no payload-tenant cookie for the backend to auto-assign from.
 */

import { apiFetch, getCurrentEnterprise } from './payload-client'

export interface UploadedMedia {
  mediaId: number | string
  url: string
}

interface Part {
  name: string
  value: string | Uint8Array
  filename?: string
  contentType?: string
}

function buildMultipart(parts: Part[]): { body: Blob; contentType: string } {
  const boundary = `----nimue${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`
  const enc = new TextEncoder()
  const chunks: Array<Uint8Array> = []
  for (const p of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${p.name}"`
    if (p.filename) head += `; filename="${p.filename}"`
    head += '\r\n'
    if (p.contentType) head += `Content-Type: ${p.contentType}\r\n`
    head += '\r\n'
    chunks.push(enc.encode(head))
    chunks.push(typeof p.value === 'string' ? enc.encode(p.value) : p.value)
    chunks.push(enc.encode('\r\n'))
  }
  chunks.push(enc.encode(`--${boundary}--\r\n`))
  return { body: new Blob(chunks as BlobPart[]), contentType: `multipart/form-data; boundary=${boundary}` }
}

/** POST a single blob to /api/media (manual multipart). Returns media id + URL. */
export async function uploadMedia(blob: Blob, alt: string, filename = 'photo.jpg'): Promise<UploadedMedia> {
  const fileBytes = new Uint8Array(await blob.arrayBuffer())
  if (fileBytes.length === 0) {
    throw new Error('Photo could not be read (empty). Try the camera, or re-pick from the gallery.')
  }
  const tenantId = getCurrentEnterprise().tenantId

  const { body, contentType } = buildMultipart([
    { name: 'file', filename, contentType: blob.type || 'image/jpeg', value: fileBytes },
    { name: 'alt', value: alt },
    ...(tenantId != null ? [{ name: 'tenant', value: String(tenantId) } as Part] : []),
  ])

  const res = await apiFetch('/api/media', {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  })
  const raw = await res.text()
  let parsed: any = {}
  try {
    parsed = JSON.parse(raw)
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const detail = parsed?.errors?.[0]?.message || parsed?.message || raw.slice(0, 160)
    throw new Error(`Upload failed (${res.status}): ${detail || 'no detail'}`)
  }
  const doc = parsed?.doc ?? parsed
  const mediaId = doc?.id
  const url: string | undefined = doc?.url
  if (!mediaId || !url) throw new Error('Upload returned no id/url')
  return { mediaId, url }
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
