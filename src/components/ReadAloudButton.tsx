'use client'

/**
 * ReadAloudButton — device TTS (speechSynthesis) read-aloud for the Works
 * reader, mirroring Core's SoulViewer/BookReader read button. Free and offline
 * (the OS voice). LCARS-styled to sit in the reader's nav chrome.
 *
 * Pass the current page/chapter text. Changing `text` (turning the page) stops
 * any in-flight speech so the audio never outlives the page it belongs to.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { nativeSpeak, nativeStopTTS } from '@/lib/tts'
import { getLang } from '@/lib/lang'

const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"

// On-device the browser speechSynthesis silently no-ops (Android WebView doesn't
// bridge it to the platform TTS) — use the native TextToSpeech plugin there.
// See src/lib/speech.ts for the same rationale.
const TTS_IS_NATIVE = typeof window !== 'undefined' && Capacitor.isNativePlatform()

// Names that reliably map to a feminine voice across Android/desktop WebViews.
const FEMININE = /female|woman|samantha|victoria|zira|karen|moira|tessa|fiona|susan|serena|allison|ava|joanna|salli|kimberly|amy|nicole|google uk english female|google us english/i

/**
 * Pick a feminine voice for the Primer read-aloud, if the platform exposes one.
 * Prefers a name-matched female voice in the UI language, then any female voice,
 * then null (browser default). speechSynthesis voices load async on some
 * platforms, so callers should also listen for voiceschanged.
 */
function pickFeminineVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null
  const lang = (navigator.language || 'en').slice(0, 2)
  const named = voices.filter((v) => FEMININE.test(v.name))
  return (
    named.find((v) => v.lang?.startsWith(lang)) ||
    named[0] ||
    voices.find((v) => v.lang?.startsWith(lang)) ||
    null
  )
}

/** Strip markdown so the voice reads prose, not asterisks and hashes. */
function plain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_>#]/g, '')
    .replace(/\n{2,}/g, '. ')
    .trim()
}

export function ReadAloudButton({ text, label, feminine = false }: { text: string; label?: string; feminine?: boolean }) {
  const [reading, setReading] = useState(false)
  const [supported, setSupported] = useState(true)
  const uttRef = useRef<SpeechSynthesisUtterance | null>(null)
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null)
  // Guards a late-resolving native speak() from clearing a newer turn's state.
  const genRef = useRef(0)

  useEffect(() => {
    // Native always has TTS; web depends on speechSynthesis.
    setSupported(TTS_IS_NATIVE || (typeof window !== 'undefined' && 'speechSynthesis' in window))
    if (!feminine || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    // Voices can load asynchronously — grab now and on the voiceschanged event.
    const load = () => {
      voiceRef.current = pickFeminineVoice()
    }
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load)
  }, [feminine])

  const stop = useCallback(() => {
    genRef.current++
    if (TTS_IS_NATIVE) void nativeStopTTS()
    else if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    setReading(false)
  }, [])

  // Turning the page (text change) or unmounting must silence the voice.
  useEffect(() => stop, [text, stop])

  const toggle = useCallback(() => {
    if (reading) {
      stop()
      return
    }
    const spoken = plain(text)
    if (!spoken) return

    if (TTS_IS_NATIVE) {
      const gen = ++genRef.current
      setReading(true)
      nativeSpeak({ text: spoken, rate: feminine ? 0.9 : 0.95, pitch: feminine ? 1.1 : 1.0 })
        .catch(() => {})
        .finally(() => {
          if (genRef.current === gen) setReading(false)
        })
      return
    }

    if (!('speechSynthesis' in window)) return
    const gen = ++genRef.current
    const utt = new SpeechSynthesisUtterance(spoken)
    utt.rate = feminine ? 0.9 : 0.95 // slightly slower for the Primer cadence
    utt.lang = getLang()
    if (feminine) {
      const v = voiceRef.current || pickFeminineVoice()
      if (v) utt.voice = v
      utt.pitch = 1.05
    }
    utt.onend = () => { if (genRef.current === gen) setReading(false) }
    utt.onerror = () => { if (genRef.current === gen) setReading(false) }
    uttRef.current = utt
    window.speechSynthesis.speak(utt)
    setReading(true)
  }, [reading, text, stop, feminine])

  if (!supported) return null

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={reading ? 'Stop reading' : 'Read aloud'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        padding: '0.4rem 0.9rem',
        borderRadius: 999,
        border: `1px solid ${reading ? 'var(--lcars-amber)' : 'rgba(245,166,35,0.4)'}`,
        background: reading ? 'var(--lcars-amber)' : 'transparent',
        color: reading ? '#0a0a14' : 'var(--lcars-amber)',
        fontFamily: HEAD,
        fontSize: '0.62rem',
        fontWeight: 700,
        letterSpacing: '0.18em',
        cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span aria-hidden style={{ fontSize: '0.8rem', lineHeight: 1 }}>{reading ? '■' : '▶'}</span>
      {reading ? 'STOP' : label || 'READ ALOUD'}
    </button>
  )
}
