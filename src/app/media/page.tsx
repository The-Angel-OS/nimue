'use client'

/**
 * Media Gallery — works for both the portal's full Media library (/media)
 * AND channel-scoped media (/media?space=...&channel=...).
 *
 * Supports:
 *   - Grid View (default): fast thumbnail grid so you can scan all images at once
 *   - Zoomed View: full-bleed swipe / prev-next viewer with neighbor preloading
 *   - PortalRibbon: dedicated Up (‹ GRID / ‹ #channel) + Home (⌂ HOME) + Android Back
 */
import React, { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { listImagesPage, listChannelImages, rotateMediaImage, type MediaImage } from '@/lib/media'
import { PortalRibbon } from '@/components/PortalRibbon'

function MediaViewer() {
  const sp = useSearchParams()
  const spaceId = sp.get('space') || ''
  const channelSlug = sp.get('channel') || ''
  const channelName = sp.get('name') || channelSlug
  const scoped = !!(spaceId && channelSlug)

  const [images, setImages] = useState<MediaImage[] | null>(null)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [totalDocs, setTotalDocs] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hideYtThumbs, setHideYtThumbs] = useState(false)
  const [mode, setMode] = useState<'grid' | 'zoom'>('grid')
  const [i, setI] = useState(0)
  const [rotating, setRotating] = useState(false)
  const [previewDeg, setPreviewDeg] = useState(0)
  const [rotateMsg, setRotateMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const touchX = useRef<number | null>(null)

  useEffect(() => {
    let live = true
    setImages(null)
    setErr(null)
    setPage(1)
    setI(0)
    if (scoped) {
      listChannelImages(spaceId, channelSlug, 100)
        .then((docs) => {
          if (!live) return
          setImages(docs)
          setTotalDocs(docs.length)
          setHasMore(false)
        })
        .catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
    } else {
      listImagesPage(1, 60, hideYtThumbs)
        .then((res) => {
          if (!live) return
          setImages(res.docs)
          setTotalDocs(res.totalDocs)
          setHasMore(res.hasNextPage)
          setPage(res.page)
        })
        .catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
    }
    return () => {
      live = false
    }
  }, [scoped, spaceId, channelSlug, hideYtThumbs])

  async function loadMoreImages() {
    if (scoped || !hasMore || loadingMore) return
    setLoadingMore(true)
    try {
      const next = page + 1
      const res = await listImagesPage(next, 60, hideYtThumbs)
      setImages((prev) => [...(prev ?? []), ...res.docs])
      setPage(next)
      setHasMore(res.hasNextPage)
      setTotalDocs(res.totalDocs)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingMore(false)
    }
  }

  const count = images?.length ?? 0
  const go = (dir: 1 | -1) => {
    setPreviewDeg(0)
    setRotateMsg(null)
    setI((n) => (count ? (n + dir + count) % count : 0))
  }

  async function handleRotateCurrent(degrees: 90 | -90) {
    const target = images?.[i]
    if (!target || rotating) return
    setRotating(true)
    setErr(null)
    setRotateMsg('Rotating in R2…')
    setPreviewDeg((d) => d + degrees)
    try {
      const updated = await rotateMediaImage(target.id, degrees)
      setImages((prev) =>
        prev
          ? prev.map((img) =>
              img.id === target.id
                ? { ...img, url: updated.url, thumbnailURL: updated.url }
                : img,
            )
          : prev,
      )
      setPreviewDeg(0)
      setRotateMsg('Saved upright in R2 ✓')
      setTimeout(() => setRotateMsg(null), 2000)
    } catch (e) {
      setPreviewDeg(0)
      setRotateMsg(null)
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setRotating(false)
    }
  }

  // Preload neighbours when zoomed so swipes feel instant.
  useEffect(() => {
    if (mode !== 'zoom' || !images || !count) return
    for (const d of [1, -1]) {
      const url = images[(i + d + count) % count]?.url
      if (url) {
        const img = new Image()
        img.src = url
      }
    }
  }, [mode, i, images, count])

  useEffect(() => {
    if (mode !== 'zoom') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') setMode('grid')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, count])

  function onTouchStart(e: React.TouchEvent) {
    touchX.current = e.touches[0]?.clientX ?? null
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (touchX.current == null) return
    const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
    touchX.current = null
    if (Math.abs(dx) > 45) go(dx < 0 ? 1 : -1)
  }

  const channelHref = scoped
    ? `/chat?space=${encodeURIComponent(spaceId)}&channel=${encodeURIComponent(channelSlug)}&name=${encodeURIComponent(channelName)}`
    : '/'

  const cur = images?.[i]

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: '#05050b',
        paddingTop: 'calc(4.1rem + env(safe-area-inset-top))',
      }}
    >
      <PortalRibbon
        backHref={mode === 'zoom' ? undefined : channelHref}
        backLabel={mode === 'zoom' ? 'GRID' : scoped ? `#${channelName.slice(0, 12)}` : undefined}
        onBack={mode === 'zoom' ? () => setMode('grid') : undefined}
      />

      {/* Sub-header: context title + Grid/Zoomed switcher */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.45rem 0.9rem 0.55rem',
          gap: 8,
          borderBottom: '1px solid rgba(153,204,255,0.10)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.16em', color: 'var(--lcars-peach)', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {scoped ? `#${channelName} MEDIA` : 'MEDIA GALLERY'}
          </div>
          <div style={{ fontSize: '0.56rem', letterSpacing: '0.14em', color: 'var(--lcars-blue)', marginTop: 2 }}>
            {count
              ? mode === 'zoom'
                ? `${i + 1} / ${count}`
                : `${count}${totalDocs > count ? ` OF ${totalDocs}` : ''} PHOTO${totalDocs === 1 ? '' : 'S'}`
              : 'MEDIA'}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 5, flexShrink: 0, alignItems: 'center' }}>
          {!scoped && (
            <button
              type="button"
              onClick={() => setHideYtThumbs((h) => !h)}
              title="Hide YouTube video thumbnails (yt-*.jpg)"
              style={modeBtn(hideYtThumbs)}
            >
              {hideYtThumbs ? 'NO YT ✓' : 'HIDE YT'}
            </button>
          )}
          {count > 0 && (
            <>
              <button
                type="button"
                onClick={() => setMode('grid')}
                style={modeBtn(mode === 'grid')}
              >
                ⊞ GRID
              </button>
              <button
                type="button"
                onClick={() => setMode('zoom')}
                style={modeBtn(mode === 'zoom')}
              >
                ⤢ ZOOM
              </button>
            </>
          )}
        </div>
      </div>

      {/* States */}
      {err && <p style={{ color: 'var(--lcars-red)', fontSize: '0.78rem', padding: '1rem' }}>{err}</p>}
      {!err && images === null && (
        <p style={{ color: 'var(--lcars-text-muted)', fontSize: '0.72rem', letterSpacing: '0.14em', padding: '1.2rem' }}>
          LOADING MEDIA…
        </p>
      )}
      {!err && images && count === 0 && (
        <p style={{ color: 'var(--lcars-text-muted)', fontSize: '0.76rem', letterSpacing: '0.12em', padding: '1.5rem 1rem', textAlign: 'center' }}>
          No images {scoped ? 'in this channel' : "in this portal's library"} yet.
        </p>
      )}

      {/* GRID VIEW */}
      {!err && images && count > 0 && mode === 'grid' && (
        <div
          style={{
            padding: '0.65rem 0.65rem calc(1.5rem + env(safe-area-inset-bottom))',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
            gap: 6,
          }}
        >
          {images.map((img, idx) => (
            <button
              key={img.id || idx}
              type="button"
              onClick={() => {
                setI(idx)
                setMode('zoom')
              }}
              aria-label={img.alt || img.filename || `Photo ${idx + 1}`}
              style={{
                position: 'relative',
                aspectRatio: '1 / 1',
                padding: 0,
                borderRadius: 10,
                overflow: 'hidden',
                border: idx === i ? '2px solid var(--lcars-amber)' : '1px solid rgba(153,204,255,0.16)',
                background: '#0e0e1c',
                cursor: 'pointer',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={img.alt || img.filename || 'photo'}
                loading="lazy"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              {img.createdAt && (
                <span
                  style={{
                    position: 'absolute',
                    left: 4,
                    bottom: 4,
                    padding: '0.1rem 0.35rem',
                    borderRadius: 6,
                    background: 'rgba(5,5,11,0.72)',
                    color: '#d8e0ff',
                    fontSize: '0.5rem',
                    letterSpacing: '0.06em',
                  }}
                >
                  {new Date(img.createdAt).toLocaleDateString()}
                </span>
              )}
            </button>
          ))}
          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMoreImages()}
              style={{
                gridColumn: '1 / -1',
                marginTop: 8,
                padding: '0.75rem',
                borderRadius: 999,
                border: '1px solid var(--lcars-blue)',
                background: 'rgba(17,17,34,0.8)',
                color: 'var(--lcars-blue)',
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.16em',
                cursor: loadingMore ? 'default' : 'pointer',
              }}
            >
              {loadingMore ? 'LOADING MORE…' : `LOAD MORE (${count} / ${totalDocs})`}
            </button>
          )}
        </div>
      )}

      {/* ZOOMED SWIPE STAGE */}
      {!err && images && count > 0 && mode === 'zoom' && (
        <>
          <div
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            style={{
              position: 'relative',
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              userSelect: 'none',
              padding: '0.5rem',
            }}
          >
            {cur && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${cur.id}-${cur.url}`}
                src={cur.url}
                alt={cur.alt || cur.filename || 'image'}
                style={{
                  maxWidth: '100%',
                  maxHeight: 'calc(100dvh - 13rem)',
                  objectFit: 'contain',
                  transform: previewDeg ? `rotate(${previewDeg}deg)` : undefined,
                  transition: 'transform 180ms ease-out',
                  animation: 'lcars-fade-up 220ms ease-out both',
                }}
              />
            )}

            {count > 1 && (
              <>
                <button type="button" aria-label="Previous" onClick={() => go(-1)} style={{ ...edgeBtn, left: 0 }}>
                  <span style={arrow}>‹</span>
                </button>
                <button type="button" aria-label="Next" onClick={() => go(1)} style={{ ...edgeBtn, right: 0 }}>
                  <span style={arrow}>›</span>
                </button>
              </>
            )}
          </div>

          {cur && (
            <div style={{ padding: '0.5rem 1rem calc(0.8rem + env(safe-area-inset-bottom))', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                <button
                  type="button"
                  disabled={rotating}
                  onClick={() => void handleRotateCurrent(-90)}
                  style={modeBtn(false)}
                >
                  ↺ -90°
                </button>
                <button
                  type="button"
                  disabled={rotating}
                  onClick={() => void handleRotateCurrent(90)}
                  style={modeBtn(true)}
                >
                  {rotating ? '⟳ SAVING…' : '↻ +90° R2'}
                </button>
              </div>
              {rotateMsg && (
                <p style={{ fontSize: '0.6rem', letterSpacing: '0.1em', color: 'var(--lcars-green)' }}>
                  {rotateMsg}
                </p>
              )}
              <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text, #e8e8f0)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '92vw' }}>
                {cur.alt || cur.filename || 'Untitled'}
              </p>
              {cur.createdAt && (
                <p style={{ fontSize: '0.56rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)', marginTop: 1 }}>
                  {new Date(cur.createdAt).toLocaleDateString()}
                </p>
              )}
            </div>
          )}
        </>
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

function modeBtn(active: boolean): React.CSSProperties {
  return {
    padding: '0.28rem 0.65rem',
    borderRadius: 999,
    fontSize: '0.58rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.28)'}`,
    background: active ? 'var(--lcars-amber)' : 'rgba(17,17,34,0.7)',
    color: active ? '#0a0a14' : 'var(--lcars-blue)',
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  }
}

const edgeBtn: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  bottom: 0,
  width: '26%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'transparent',
  border: 'none',
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
}
const arrow: React.CSSProperties = {
  color: 'rgba(255,255,255,0.55)',
  fontSize: '2.4rem',
  lineHeight: 1,
  padding: '0 0.4rem',
  textShadow: '0 0 8px rgba(0,0,0,0.65)',
}
