'use client'

/**
 * Lightbox — full-screen image viewer with zoom + pan.
 *
 * The app viewport disables native pinch-zoom (userScalable:false), so this
 * implements its own: two-finger pinch, double-tap to toggle 1×↔2.5×, drag to
 * pan when zoomed, mouse-wheel zoom on desktop. Tapping the backdrop while at
 * 1× (or the × button) closes. Shared by the reader and chat images.
 */

import React, { useCallback, useRef, useState } from 'react'

const MIN = 1
const MAX = 5

/** A thumbnail/inline image that opens the zoomable Lightbox on tap. */
export function ZoomImage({ src, alt, style }: { src: string; alt?: string; style?: React.CSSProperties }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt || ''}
        onClick={() => src && setOpen(true)}
        style={{ cursor: 'zoom-in', ...style }}
      />
      {open && <Lightbox src={src} alt={alt || ''} onClose={() => setOpen(false)} />}
    </>
  )
}

export function Lightbox({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [scale, setScale] = useState(1)
  const [tx, setTx] = useState(0)
  const [ty, setTy] = useState(0)
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchStart = useRef<{ dist: number; scale: number } | null>(null)
  const panStart = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const lastTap = useRef(0)

  const reset = useCallback(() => { setScale(1); setTx(0); setTy(0) }, [])

  const clampScale = (s: number) => Math.min(MAX, Math.max(MIN, s))

  const onPointerDown = (e: React.PointerEvent) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale }
      panStart.current = null
    } else if (pointers.current.size === 1 && scale > 1) {
      panStart.current = { x: e.clientX, y: e.clientY, tx, ty }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      setScale(clampScale((pinchStart.current.scale * dist) / pinchStart.current.dist))
    } else if (pointers.current.size === 1 && panStart.current && scale > 1) {
      setTx(panStart.current.tx + (e.clientX - panStart.current.x))
      setTy(panStart.current.ty + (e.clientY - panStart.current.y))
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinchStart.current = null
    if (pointers.current.size === 0) {
      panStart.current = null
      if (scale < 1.02) reset() // snap back to exact 1×
    }
  }

  // Double-tap toggles zoom (mobile); single tap on backdrop at 1× closes.
  const onClick = (e: React.MouseEvent) => {
    const now = Date.now()
    if (now - lastTap.current < 280) {
      setScale((s) => (s > 1 ? (reset(), 1) : 2.5))
      lastTap.current = 0
      return
    }
    lastTap.current = now
    if (scale <= 1 && e.target === e.currentTarget) onClose()
  }

  const onWheel = (e: React.WheelEvent) => {
    setScale((s) => clampScale(s - e.deltaY * 0.0015))
  }

  return (
    <div
      onClick={onClick}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,0.94)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        touchAction: 'none',
        padding: 'max(1rem, env(safe-area-inset-top)) 1rem',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        style={{
          maxWidth: '100%',
          maxHeight: '100%',
          objectFit: 'contain',
          borderRadius: 8,
          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
          transformOrigin: 'center center',
          transition: pointers.current.size ? 'none' : 'transform 0.15s ease-out',
          cursor: scale > 1 ? 'grab' : 'zoom-in',
          userSelect: 'none',
        }}
      />
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose() }}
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
          zIndex: 1001,
        }}
      >
        ×
      </button>
    </div>
  )
}
