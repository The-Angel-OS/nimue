'use client'

/**
 * ReadAlong — the Primer reading control. Splits a chapter into segments and,
 * on play, reads them one at a time: highlighting the current segment, scrolling
 * it into view, and auto-advancing (autoplay-next-segment → autoplay-next-chapter).
 * Tap any segment to jump there and read from it. Position is reported up so the
 * caller can persist + resume.
 *
 * Segment-level (not word-level) read-along: native Android TTS doesn't emit word
 * boundaries, but reading segment-by-segment gives the "text tracks as it goes"
 * feel — the Young Lady's Illustrated Primer effect — reliably on-device.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MarkdownView } from '@/components/MarkdownView'
import { nativeStopTTS } from '@/lib/tts'

/** Split chapter markdown into readable segments (paragraphs / verses). */
export function splitSegments(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Strip markdown so TTS speaks words, not syntax ("asterisk asterisk"). */
function toSpeech(seg: string): string {
  return seg
    .replace(/[#>*_`~]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

async function speakOnce(text: string, stopRef: { stopped: boolean }): Promise<void> {
  const { Capacitor } = await import('@capacitor/core')
  if (Capacitor.isNativePlatform()) {
    const { nativeSpeak } = await import('@/lib/tts')
    await nativeSpeak({ text })
    return
  }
  // Web fallback
  return new Promise<void>((resolve) => {
    const synth = window.speechSynthesis
    if (!synth) return resolve()
    const u = new SpeechSynthesisUtterance(text)
    u.onend = () => resolve()
    u.onerror = () => resolve()
    if (stopRef.stopped) return resolve()
    synth.cancel()
    synth.speak(u)
  })
}

export function ReadAlong({
  text,
  startSeg = 0,
  autoPlay = false,
  onSegment,
  onChapterEnd,
}: {
  text: string
  /** Resume from this segment when the chapter (re)mounts. */
  startSeg?: number
  /** Begin playing immediately (continuous autoplay across chapters). */
  autoPlay?: boolean
  /** Fired as the active segment changes — persist this. */
  onSegment?: (segIdx: number, total: number) => void
  /** Fired when the last segment finishes — advance to the next chapter. */
  onChapterEnd?: () => void
}) {
  const segments = React.useMemo(() => splitSegments(text), [text])
  const [active, setActive] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const stopRef = useRef({ stopped: false })
  const containerRef = useRef<HTMLDivElement>(null)
  const segRefs = useRef<(HTMLDivElement | null)[]>([])

  const stop = useCallback(() => {
    stopRef.current.stopped = true
    setPlaying(false)
    void nativeStopTTS()
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
  }, [])

  const scrollTo = useCallback((i: number) => {
    const el = segRefs.current[i]
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const play = useCallback(
    async (from: number) => {
      if (!segments.length) return
      stopRef.current = { stopped: false }
      setPlaying(true)
      for (let i = Math.max(0, from); i < segments.length; i++) {
        if (stopRef.current.stopped) break
        setActive(i)
        onSegment?.(i, segments.length)
        scrollTo(i)
        // eslint-disable-next-line no-await-in-loop
        await speakOnce(toSpeech(segments[i]), stopRef.current)
      }
      if (!stopRef.current.stopped) {
        setActive(-1)
        setPlaying(false)
        onChapterEnd?.() // autoplay next chapter
      }
    },
    [segments, onSegment, onChapterEnd, scrollTo],
  )

  // Continuous autoplay: when a fresh chapter mounts mid-session, start reading.
  useEffect(() => {
    if (autoPlay) {
      const t = setTimeout(() => play(startSeg), 250)
      return () => {
        clearTimeout(t)
        stop()
      }
    }
    return () => stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  return (
    <div ref={containerRef}>
      {/* Play control — STICKY so it stays reachable (and pausable) while you
          scroll through a long chapter. Sits just below the top ribbon. */}
      <div
        style={{
          position: 'sticky',
          top: 'calc(env(safe-area-inset-top) + 2.9rem)',
          zIndex: 6,
          display: 'flex',
          justifyContent: 'center',
          padding: '0.5rem 0 0.7rem',
          background: 'linear-gradient(to bottom, var(--lcars-dark-bg, #0a0a14) 55%, transparent)',
        }}
      >
        <button
          type="button"
          onClick={() => (playing ? stop() : play(active >= 0 ? active : startSeg))}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0.5rem 1.2rem',
            borderRadius: 999,
            border: `1px solid ${playing ? 'var(--lcars-red)' : 'var(--lcars-amber)'}`,
            background: playing ? 'rgba(204,68,68,0.12)' : 'rgba(245,166,35,0.10)',
            color: playing ? 'var(--lcars-red)' : 'var(--lcars-amber)',
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.12em',
            cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {playing ? '⏸ PAUSE' : '▶ READ ALONG'}
        </button>
      </div>

      {/* Segments — tap any to read from there; the active one glows + follows. */}
      {segments.map((seg, i) => {
        const on = i === active
        return (
          <div
            key={i}
            ref={(el) => { segRefs.current[i] = el }}
            onClick={() => (playing && i === active ? stop() : play(i))}
            style={{
              borderRadius: 10,
              padding: '0.15rem 0.7rem',
              margin: '0 -0.7rem',
              cursor: 'pointer',
              background: on ? 'rgba(245,166,35,0.14)' : 'transparent',
              boxShadow: on ? 'inset 3px 0 0 var(--lcars-amber)' : 'none',
              transition: 'background 250ms ease, box-shadow 250ms ease',
            }}
          >
            <MarkdownView body={seg} />
          </div>
        )
      })}
    </div>
  )
}
