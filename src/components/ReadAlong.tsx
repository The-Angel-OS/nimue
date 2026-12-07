'use client'

/**
 * ReadAlong — segment-by-segment audio reader with:
 *   - Runaway circuit-breaker (halts immediately if an older Android TTS engine
 *     fails or returns instantaneously instead of racing down the chapter)
 *   - On-device Voice Picker + Speed selector (0.8x / 1.0x / 1.2x / 1.4x)
 *   - Sticky control bar positioned cleanly below PortalRibbon + Bible Reference Bar
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MarkdownView } from '@/components/MarkdownView'
import {
  getSavedSpeechRate,
  getSavedVoiceIndex,
  getSavedVoiceName,
  listNativeVoices,
  nativeStopTTS,
  setSavedSpeechRate,
  setSavedVoice,
  type NativeVoiceOption,
  type SpeakResult,
} from '@/lib/tts'

export function splitSegments(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function toSpeech(seg: string): string {
  return seg
    .replace(/[#>*_`~]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

const RATES = [0.8, 1.0, 1.2, 1.4]

async function speakOnce(
  text: string,
  stopRef: { stopped: boolean },
  rate: number,
  voiceIdx: number | null,
): Promise<SpeakResult> {
  const startedAt = Date.now()
  if (!text.trim()) return { ok: true, elapsedMs: 0 }

  const { Capacitor } = await import('@capacitor/core')
  if (Capacitor.isNativePlatform()) {
    const { nativeSpeak } = await import('@/lib/tts')
    return nativeSpeak({ text, rate, voice: voiceIdx })
  }

  return new Promise<SpeakResult>((resolve) => {
    const synth = window.speechSynthesis
    if (!synth) return resolve({ ok: false, elapsedMs: 0, error: 'Speech synthesis unavailable' })
    const u = new SpeechSynthesisUtterance(text)
    u.rate = rate
    if (voiceIdx != null) {
      const vs = synth.getVoices()
      if (vs[voiceIdx]) u.voice = vs[voiceIdx]
    }
    u.onend = () => resolve({ ok: true, elapsedMs: Date.now() - startedAt })
    u.onerror = () => resolve({ ok: false, elapsedMs: Date.now() - startedAt, error: 'Browser TTS error' })
    if (stopRef.stopped) return resolve({ ok: true, stopped: true, elapsedMs: 0 })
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
  startSeg?: number
  autoPlay?: boolean
  onSegment?: (segIdx: number, total: number) => void
  onChapterEnd?: () => void
}) {
  const segments = React.useMemo(() => splitSegments(text), [text])
  const [active, setActive] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1.0)
  const [voiceIdx, setVoiceIdx] = useState<number | null>(null)
  const [voiceName, setVoiceName] = useState('Default')
  const [voices, setVoices] = useState<NativeVoiceOption[]>([])
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [ttsNotice, setTtsNotice] = useState<string | null>(null)

  const stopRef = useRef({ stopped: false })
  const containerRef = useRef<HTMLDivElement>(null)
  const segRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    setRate(getSavedSpeechRate())
    setVoiceIdx(getSavedVoiceIndex())
    setVoiceName(getSavedVoiceName())
  }, [])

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

  const openVoicePicker = async () => {
    if (!voiceOpen && voices.length === 0) {
      const list = await listNativeVoices()
      // Prioritize English/local voices at the top while keeping all device voices accessible
      const sorted = [...list].sort((a, b) => {
        const aEn = a.lang.toLowerCase().startsWith('en') ? 0 : 1
        const bEn = b.lang.toLowerCase().startsWith('en') ? 0 : 1
        if (aEn !== bEn) return aEn - bEn
        return a.name.localeCompare(b.name)
      })
      setVoices(sorted)
    }
    setVoiceOpen((o) => !o)
  }

  const cycleRate = () => {
    const curIdx = RATES.findIndex((r) => Math.abs(r - rate) < 0.05)
    const nextRate = RATES[(curIdx + 1) % RATES.length]
    setRate(setSavedSpeechRate(nextRate))
  }

  const play = useCallback(
    async (from: number) => {
      if (!segments.length) return
      setTtsNotice(null)
      stopRef.current = { stopped: false }
      setPlaying(true)

      let fastFails = 0
      for (let i = Math.max(0, from); i < segments.length; i++) {
        if (stopRef.current.stopped) break
        setActive(i)
        onSegment?.(i, segments.length)
        scrollTo(i)

        const spoken = toSpeech(segments[i])
        if (!spoken) continue

        // eslint-disable-next-line no-await-in-loop
        const res = await speakOnce(spoken, stopRef.current, rate, voiceIdx)
        if (stopRef.current.stopped || res.stopped) break

        // Runaway circuit-breaker: if TTS threw OR completed a real sentence in <150ms,
        // stop immediately instead of racing down the entire chapter!
        if (!res.ok || (spoken.length > 14 && res.elapsedMs < 150)) {
          fastFails++
          if (!res.ok || fastFails >= 2) {
            stopRef.current.stopped = true
            setPlaying(false)
            setTtsNotice(
              res.error
                ? `Read-aloud paused (${res.error}). Tap Voice to pick another on-device voice or check Android Text-to-Speech settings.`
                : 'Read-aloud paused — your device TTS engine skipped speech. Tap Voice to select an installed voice.',
            )
            return
          }
        } else {
          fastFails = 0
        }
      }

      if (!stopRef.current.stopped) {
        setActive(-1)
        setPlaying(false)
        onChapterEnd?.()
      }
    },
    [segments, onSegment, onChapterEnd, scrollTo, rate, voiceIdx],
  )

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
      {/* Sticky Read-Aloud Bar — sits cleanly BELOW PortalRibbon + Bible Reference Bar */}
      <div
        style={{
          position: 'sticky',
          top: 'calc(env(safe-area-inset-top) + 7.2rem)',
          zIndex: 12,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          padding: '0.4rem 0 0.6rem',
          background: 'linear-gradient(to bottom, var(--lcars-dark-bg, #0a0a14) 70%, transparent)',
        }}
      >
        <button
          type="button"
          onClick={() => (playing ? stop() : play(active >= 0 ? active : startSeg))}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0.44rem 1.05rem',
            borderRadius: 999,
            border: `1px solid ${playing ? 'var(--lcars-red)' : 'var(--lcars-amber)'}`,
            background: playing ? 'rgba(204,68,68,0.22)' : 'rgba(245,166,35,0.14)',
            color: playing ? '#ff9999' : 'var(--lcars-amber)',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.12em',
            cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {playing ? '⏹ STOP' : '▶ READ ALONG'}
        </button>

        <button
          type="button"
          onClick={cycleRate}
          title="Reading speed"
          style={auxBtn(false)}
        >
          {rate.toFixed(1)}×
        </button>

        <button
          type="button"
          onClick={() => void openVoicePicker()}
          title={`Voice: ${voiceName}`}
          style={auxBtn(voiceOpen)}
        >
          🎙 {voiceName.length > 14 ? `${voiceName.slice(0, 13)}…` : voiceName}
        </button>
      </div>

      {/* Inline Voice Picker drawer */}
      {voiceOpen && (
        <div
          style={{
            marginBottom: 12,
            padding: '0.7rem',
            borderRadius: 12,
            border: '1px solid rgba(153,204,255,0.28)',
            background: 'rgba(14,14,28,0.94)',
            maxHeight: 240,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.14em', color: 'var(--lcars-blue)' }}>
              ON-DEVICE VOICES ({voices.length})
            </span>
            <button
              type="button"
              onClick={() => setVoiceOpen(false)}
              style={{ background: 'transparent', border: 'none', color: 'var(--lcars-text-muted)', fontSize: '0.72rem', cursor: 'pointer' }}
            >
              ✕
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setSavedVoice(null, 'Default')
              setVoiceIdx(null)
              setVoiceName('Default')
              setVoiceOpen(false)
            }}
            style={voiceRowBtn(voiceIdx == null)}
          >
            <span>Device Default</span>
            <span style={{ fontSize: '0.56rem', opacity: 0.7 }}>AUTO</span>
          </button>
          {voices.map((v) => (
            <button
              key={v.index}
              type="button"
              onClick={() => {
                setSavedVoice(v.index, v.name)
                setVoiceIdx(v.index)
                setVoiceName(v.name)
                setVoiceOpen(false)
              }}
              style={voiceRowBtn(voiceIdx === v.index)}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</span>
              <span style={{ fontSize: '0.56rem', opacity: 0.75, flexShrink: 0 }}>{v.lang}</span>
            </button>
          ))}
        </div>
      )}

      {ttsNotice && (
        <div
          style={{
            marginBottom: 12,
            padding: '0.6rem 0.8rem',
            borderRadius: 10,
            border: '1px solid rgba(245,166,35,0.4)',
            background: 'rgba(245,166,35,0.1)',
            color: '#ffdca8',
            fontSize: '0.74rem',
            lineHeight: 1.45,
          }}
        >
          {ttsNotice}
        </div>
      )}

      {/* Segments */}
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

function auxBtn(active: boolean): React.CSSProperties {
  return {
    padding: '0.4rem 0.7rem',
    borderRadius: 999,
    border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.28)'}`,
    background: active ? 'rgba(245,166,35,0.16)' : 'rgba(17,17,34,0.82)',
    color: active ? 'var(--lcars-amber)' : 'var(--lcars-blue)',
    fontSize: '0.62rem',
    fontWeight: 700,
    letterSpacing: '0.06em',
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  }
}

function voiceRowBtn(active: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: '0.48rem 0.65rem',
    borderRadius: 8,
    border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.16)'}`,
    background: active ? 'rgba(245,166,35,0.16)' : 'rgba(255,255,255,0.03)',
    color: active ? 'var(--lcars-amber)' : '#e8ecff',
    fontSize: '0.72rem',
    textAlign: 'left',
    cursor: 'pointer',
  }
}
