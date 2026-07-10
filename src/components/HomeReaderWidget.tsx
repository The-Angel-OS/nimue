'use client'

/**
 * HomeReaderWidget — a reusable home-screen reader panel.
 *
 * Daily Bread is its first instance, but the widget is content-agnostic: it just
 * renders a titled, LCARS-styled panel over a list of `lines` (each an optional
 * superscript label + a run of text) with a native read-aloud button, an optional
 * deep-link to the full Work, and an optional footer. Any Work — broken down
 * hierarchically (book → chapter → verse, or section → paragraph) — can feed this
 * by mapping its current slice to `lines`; the same shell then serves other
 * sequential home-screen "toasts."
 *
 * Two space disciplines so a long slice never shoves the bridge nav off-screen:
 *   - MINIMIZABLE — collapse to just the header bar; state persists per `id`.
 *   - FIXED SCROLL — the body is capped at `maxBodyHeight` and scrolls inside
 *     itself.
 *
 * TTS rides ReadAloudButton, which uses the native Android engine on-device
 * (see src/lib/tts.ts) — the browser speechSynthesis is silent in the WebView.
 */
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { nativeStopTTS } from '@/lib/tts'

async function speakOnce(text: string): Promise<void> {
  const { Capacitor } = await import('@capacitor/core')
  if (Capacitor.isNativePlatform()) {
    const { nativeSpeak } = await import('@/lib/tts')
    await nativeSpeak({ text })
    return
  }
  return new Promise<void>((resolve) => {
    const synth = window.speechSynthesis
    if (!synth) return resolve()
    const u = new SpeechSynthesisUtterance(text)
    u.onend = () => resolve()
    u.onerror = () => resolve()
    synth.cancel()
    synth.speak(u)
  })
}

/** Listen → Stop (while playing) → Next (after it finishes). */
function ListenControl({
  text,
  onFinished,
  onNext,
  nextLabel = 'Next ▸',
}: {
  text: string
  onFinished?: () => void
  onNext?: () => void
  nextLabel?: string
}) {
  const [phase, setPhase] = useState<'idle' | 'playing' | 'done'>('idle')
  const genRef = useRef(0)

  async function play() {
    const gen = ++genRef.current
    setPhase('playing')
    await speakOnce(text)
    if (genRef.current !== gen) return // stopped / superseded
    setPhase('done')
    onFinished?.()
  }
  function stop() {
    genRef.current++
    void nativeStopTTS()
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
    setPhase('idle')
  }

  const label = phase === 'playing' ? '⏸ STOP' : phase === 'done' ? (onNext ? nextLabel : '↺ LISTEN') : '▶ LISTEN'
  const onClick = phase === 'playing' ? stop : phase === 'done' ? (onNext ? () => { onNext(); setPhase('idle') } : play) : play
  const color = phase === 'playing' ? 'var(--lcars-red)' : 'var(--lcars-amber)'

  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '0 0.6rem',
        height: 26,
        borderRadius: 8,
        border: `1px solid ${color}66`,
        background: `${color}18`,
        color,
        fontSize: '0.56rem',
        fontWeight: 700,
        letterSpacing: '0.1em',
        cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  )
}

export interface ReaderLine {
  /** Stable react key (e.g. "GEN.1:1"). */
  key: string
  /** Superscript marker before the text — verse number, section index, etc. */
  sup?: string | number
  text: string
}

export interface HomeReaderWidgetProps {
  /** Stable id — namespaces the persisted minimized state (nimue.widget.<id>.min). */
  id: string
  /** Eyebrow label, e.g. "✦ DAILY BREAD · GENESIS 1:1–3". */
  eyebrow: string
  lines: ReaderLine[]
  /** Plain text handed to TTS (usually the lines joined). */
  readAloudText: string
  readAloudLabel?: string
  feminine?: boolean
  /** Deep-link to the full Work/chapter; the body becomes tappable when set. */
  href?: string
  /** Small footer line, e.g. progress + "READ THE CHAPTER ▸". */
  footer?: string
  /** Optional header chip (e.g. a streak flame "🔥 7"). Shown even when minimized. */
  badge?: string
  /** Accessible label for the badge, e.g. "7-day streak". */
  badgeTitle?: string
  /** Max body height in px before it scrolls. Default 168. */
  maxBodyHeight?: number
  /** Fired when the read-aloud finishes — record progress / advance the counter. */
  onListened?: () => void
  /** When set, after listening the control becomes "Next" and calls this. */
  onNext?: () => void
  nextLabel?: string
}

export function HomeReaderWidget({
  id,
  eyebrow,
  lines,
  readAloudText,
  href,
  footer,
  badge,
  badgeTitle,
  maxBodyHeight = 168,
  onListened,
  onNext,
  nextLabel,
}: HomeReaderWidgetProps) {
  const [minimized, setMinimized] = useState(false)
  const storeKey = `nimue.widget.${id}.min`

  // Restore the saved collapsed state (client-only; defaults expanded).
  useEffect(() => {
    try {
      setMinimized(window.localStorage.getItem(storeKey) === '1')
    } catch {
      /* ignore */
    }
  }, [storeKey])

  function toggleMin() {
    setMinimized((m) => {
      const next = !m
      try {
        window.localStorage.setItem(storeKey, next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const body = (
    <>
      <p style={{ margin: 0, fontSize: '0.78rem', lineHeight: 1.5, color: 'var(--lcars-text, #e8e8f0)' }}>
        {lines.map((ln) => (
          <span key={ln.key}>
            {ln.sup != null && (
              <sup style={{ color: 'var(--lcars-blue)', fontWeight: 700 }}>{ln.sup}</sup>
            )}{' '}
            {ln.text}{' '}
          </span>
        ))}
      </p>
      {footer && (
        <p style={{ marginTop: 5, marginBottom: 0, fontSize: '0.54rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)' }}>
          {footer}
        </p>
      )}
    </>
  )

  return (
    <div
      style={{
        width: 'min(88vw, 460px)',
        textAlign: 'left',
        border: '1px solid rgba(245,166,35,0.28)',
        borderLeft: '4px solid var(--lcars-amber)',
        borderRadius: '0 14px 14px 0',
        padding: '0.65rem 0.85rem',
        background: 'rgba(245,166,35,0.06)',
        animation: 'lcars-fade-up 600ms ease-out both',
      }}
    >
      {/* Header — eyebrow + controls. Kept OUTSIDE the deep-link so the buttons
          never navigate. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <p style={{ margin: 0, fontSize: '0.56rem', letterSpacing: '0.22em', color: 'var(--lcars-amber)', fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {eyebrow}
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {badge && (
            <span
              title={badgeTitle || badge}
              aria-label={badgeTitle || badge}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 26,
                padding: '0 0.5rem',
                borderRadius: 8,
                border: '1px solid rgba(255,156,0,0.5)',
                background: 'rgba(255,156,0,0.14)',
                color: 'var(--lcars-orange, #ff9c00)',
                fontSize: '0.62rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                whiteSpace: 'nowrap',
              }}
            >
              {badge}
            </span>
          )}
          <ListenControl text={readAloudText} onFinished={onListened} onNext={onNext} nextLabel={nextLabel} />
          <button
            type="button"
            onClick={toggleMin}
            aria-label={minimized ? 'Expand' : 'Minimize'}
            title={minimized ? 'Expand' : 'Minimize'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 26,
              height: 26,
              borderRadius: 8,
              border: '1px solid rgba(245,166,35,0.4)',
              background: 'transparent',
              color: 'var(--lcars-amber)',
              cursor: 'pointer',
              fontSize: '0.7rem',
              lineHeight: 1,
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <span aria-hidden>{minimized ? '▸' : '▾'}</span>
          </button>
        </div>
      </div>

      {/* Body — fixed max-height, scrolls when the slice is long. */}
      {!minimized && (
        <div style={{ maxHeight: maxBodyHeight, overflowY: 'auto', marginTop: 5, WebkitOverflowScrolling: 'touch' }}>
          {href ? (
            <Link href={href} style={{ display: 'block', textDecoration: 'none' }}>
              {body}
            </Link>
          ) : (
            body
          )}
        </div>
      )}
    </div>
  )
}
