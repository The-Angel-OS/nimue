/**
 * media.ts — upload photos to the active enterprise and pick them natively.
 *
 * Powers LEO photo-inventory: capture/pick images → POST /api/media → get public
 * URLs → hand to LEO vision. Same upload contract as angel-client inventory.
 */

import { apiFetch } from './payload-client'

export interface UploadedMedia {
  mediaId: number | string
  url: string
}

/** POST a single blob to /api/media (multipart). Returns the media id + URL. */
export async function uploadMedia(blob: Blob, alt: string, filename = 'photo.jpg'): Promise<UploadedMedia> {
  const form = new FormData()
  form.append('file', blob, filename)
  form.append('alt', alt) // Angel OS Media requires alt text
  const res = await apiFetch('/api/media', { method: 'POST', body: form })
  const raw = await res.text()
  let body: any = {}
  try {
    body = JSON.parse(raw)
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const detail = body?.errors?.[0]?.message || body?.message || raw.slice(0, 140)
    throw new Error(`Upload failed (${res.status}): ${detail || 'no detail'}`)
  }
  const doc = body?.doc ?? body
  const mediaId = doc?.id
  const url: string | undefined = doc?.url
  if (!mediaId || !url) throw new Error('Upload returned no id/url')
  return { mediaId, url }
}

/**
 * Pick or capture photos natively. Returns blobs ready to upload.
 * source 'camera' captures one; 'photos' multi-selects from the gallery.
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

  // Gallery multi-select
  const result = await Camera.pickImages({ quality: 80, limit })
  const blobs: Blob[] = []
  for (const photo of result.photos) {
    const b = await toBlob(photo.webPath)
    if (b) blobs.push(b)
  }
  return blobs
}
