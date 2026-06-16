'use client'

import React, { useState } from 'react'
import { absUrl } from '@/lib/payload-client'
import type { LeoImage } from '@/lib/leo'

function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,0.92)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(1rem, env(safe-area-inset-top)) 1rem',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8 }}
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        style={{
          position: 'fixed',
          top: 'max(0.75rem, env(safe-area-inset-top))',
          right: '0.9rem',
          width: 40,
          height: 40,
          borderRadius: '50%',
          border: '1px solid rgba(255,255,255,0.25)',
          background: 'rgba(17,17,34,0.7)',
          color: '#fff',
          fontSize: '1.2rem',
          cursor: 'pointer',
        }}
      >
        ×
      </button>
    </div>
  )
}

function One({ im }: { im: LeoImage }) {
  const [err, setErr] = useState(false)
  const [open, setOpen] = useState(false)
  const src = absUrl(im.url)
  if (err) {
    return (
      <div style={{ fontSize: '0.5rem', color: 'var(--lcars-red)', wordBreak: 'break-all', border: '1px solid rgba(204,68,68,0.4)', borderRadius: 8, padding: 6 }}>
        ⚠ image failed to load:
        <br />
        {src}
      </div>
    )
  }
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={im.alt || 'image'}
        onError={() => setErr(true)}
        onClick={() => setOpen(true)}
        style={{ width: '100%', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', objectFit: 'cover', maxHeight: 260, cursor: 'zoom-in' }}
      />
      {open && <Lightbox src={src} alt={im.alt || 'image'} onClose={() => setOpen(false)} />}
    </>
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
