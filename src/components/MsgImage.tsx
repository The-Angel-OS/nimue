'use client'

import React, { useState } from 'react'
import { absUrl } from '@/lib/payload-client'
import type { LeoImage } from '@/lib/leo'

function One({ im }: { im: LeoImage }) {
  const [err, setErr] = useState(false)
  const src = absUrl(im.url)
  if (err) {
    // Diagnostic: a load failure shows the exact URL we tried (vs. nothing at all,
    // which would mean the image was never extracted from the message).
    return (
      <div style={{ fontSize: '0.5rem', color: 'var(--lcars-red)', wordBreak: 'break-all', border: '1px solid rgba(204,68,68,0.4)', borderRadius: 8, padding: 6 }}>
        ⚠ image failed to load:
        <br />
        {src}
      </div>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={im.alt || 'image'}
      onError={() => setErr(true)}
      style={{ width: '100%', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', objectFit: 'cover', maxHeight: 260 }}
    />
  )
}

export function MsgImages({ images }: { images: LeoImage[] }) {
  if (!images.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: images.length === 1 ? '1fr' : '1fr 1fr', gap: 6, marginTop: 8 }}>
      {images.map((im, i) => (
        <One key={`${im.url}-${i}`} im={im} />
      ))}
    </div>
  )
}
