'use client'

/**
 * Media viewer — swipeable gallery of the endeavor's images (Core-viewer parity).
 *
 * Loads the active enterprise's Media collection and shows one image full-bleed;
 * swipe left/right (or tap the edges / arrow keys) to page prev/next. Adjacent
 * images are preloaded so paging is instant. This is the foundation the Wear
 * variant will reuse to cycle a channel's media.
 */
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { listImages, listChannelImages, type MediaImage } from '@/lib/media'

function MediaViewer() {
  const sp = useSearchParams()
  const spaceId = sp.get('space') || ''
  const channelSlug = sp.get('channel') || ''
  const channelName = sp.get('name') || channelSlug
  const scoped = !!(spaceId && channelSlug)

  const [images, setImages] = useState<MediaImage[] | null>(null)
  const [i, setI] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const touchX = useRef<number | null>(null)

  useEffect(() => {
    const load = scoped ? listChannelImages(spaceId, channelSlug, 60) : listImages(80)
    load
      .then(setImages)
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)))
  }, [scoped, spaceId, channelSlug])

  const count = images?.length ?? 0
  const go = (dir: 1 | -1) => setI((n) => (count ? (n + dir + count) % count : 0))

  // Preload the neighbours so a swipe shows instantly.
  useEffect(() => {
    if (!images || !count) return
    for (const d of [1, -1]) {
      const url = images[(i + d + count) % count]?.url
      if (url) {
        const img = new Image()
        img.src = url
      }
    }
  }, [i, images, count])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count])

  function onTouchStart(e: React.TouchEvent) {
    touchX.current = e.touches[0]?.clientX ?? null
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchX.current == null) return
    const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
    touchX.current = null
    if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1) // swipe left → next
  }

  const cur = images?.[i]

  return (
    <main style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', background: '#05050b' }}>
      {/* Top bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 'calc(0.5rem + env(safe-area-inset-top)) 0.9rem 0.5rem',
          gap: 8,
        }}
      >
        <Link
          href={scoped ? `/chat?space=${encodeURIComponent(spaceId)}&channel=${encodeURIComponent(channelSlug)}&name=${encodeURIComponent(channelName)}` : '/'}
          style={{ color: 'var(--lcars-amber)', fontSize: '0.7rem', letterSpacing: '0.16em', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '55%' }}
        >
          ← {scoped ? `#${channelName}` : 'BRIDGE'}
        </Link>
        <span style={{ fontSize: '0.62rem', letterSpacing: '0.18em', color: 'var(--lcars-blue)' }}>
          {count ? `${i + 1} / ${count}` : 'MEDIA'}
        </span>
      </div>

      {/* Stage */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', userSelect: 'none' }}
      >
        {err && <p style={{ color: 'var(--lcars-red)', fontSize: '0.72rem', padding: '1rem' }}>{err}</p>}
        {!err && images === null && (
          <p style={{ color: 'var(--lcars-text-muted)', fontSize: '0.72rem', letterSpacing: '0.14em' }}>LOADING MEDIA…</p>
        )}
        {!err && images && count === 0 && (
          <p style={{ color: 'var(--lcars-text-muted)', fontSize: '0.72rem', letterSpacing: '0.14em', padding: '1rem', textAlign: 'center' }}>
            No images {scoped ? 'in this channel' : "in this endeavor's library"} yet.
          </p>
        )}
        {cur && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={cur.id}
            src={cur.url}
            alt={cur.alt || cur.filename || 'image'}
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', animation: 'lcars-fade-up 240ms ease-out both' }}
          />
        )}

        {/* Tap zones + arrows (also work with a mouse in dev) */}
        {count > 1 && (
          <>
            <button type="button" aria-label="Previous" onClick={() => go(-1)}
              style={{ ...edgeBtn, left: 0 }}>
              <span style={arrow}>‹</span>
            </button>
            <button type="button" aria-label="Next" onClick={() => go(1)}
              style={{ ...edgeBtn, right: 0 }}>
              <span style={arrow}>›</span>
            </button>
          </>
        )}
      </div>

      {/* Caption */}
      {cur && (
        <div style={{ padding: '0.5rem 1rem calc(0.7rem + env(safe-area-inset-bottom))', textAlign: 'center' }}>
          <p style={{ fontSize: '0.66rem', color: 'var(--lcars-text, #e8e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {cur.alt || cur.filename || 'Untitled'}
          </p>
          {cur.createdAt && (
            <p style={{ fontSize: '0.54rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)', marginTop: 2 }}>
              {new Date(cur.createdAt).toLocaleDateString()}
            </p>
          )}
        </div>
      )}
    </main>
  )
}

export default function MediaViewerPage() {
  return (
    <Suspense fallback={<main style={{ minHeight: '100dvh', background: '#05050b' }} />}>
      <MediaViewer />
    </Suspense>
  )
}

const edgeBtn: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  width: '28%',
  display: 'flex',
  alignItems: 'center',
  background: 'transparent',
  border: 'none',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
}
const arrow: React.CSSProperties = {
  color: 'rgba(255,255,255,0.5)',
  fontSize: '2.4rem',
  lineHeight: 1,
  padding: '0 0.4rem',
  textShadow: '0 0 8px rgba(0,0,0,0.6)',
}
