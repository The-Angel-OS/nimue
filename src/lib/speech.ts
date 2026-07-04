'use client'

/**
 * speech.ts — browser Web Speech helpers for Nimue chat.
 *
 * Two capabilities, both built on the standard Web Speech API (available in the
 * Android System WebView that Capacitor runs on):
 *   - useSpeech(): text-to-speech "read aloud" toggle (mirrors Core's useSpeech).
 *   - useDictation(): speech-to-text for the input's "speak to record" mic.
 *
 * Both degrade gracefully: when the API is missing, `supported` is false and the
 * UI can hide the affordance. Android's keyboard already offers dictation, but a
 * first-class in-app mic matches the standard assistant UX (Anthropic-style).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { logClientError } from './log'

// ── Text-to-speech ──────────────────────────────────────────────────────────

export function useSpeech() {
  const [speaking, setSpeaking] = useState(false)
  const uttRef = useRef<SpeechSynthesisUtterance | null>(null)

  const toggle = useCallback(
    (text: string) => {
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined
      if (!synth) return

      if (speaking) {
        synth.cancel()
        setSpeaking(false)
        return
      }

      synth.cancel()
      const utt = new SpeechSynthesisUtterance(text)
      utt.rate = 1.0
      utt.pitch = 1.0
      const voices = synth.getVoices()
      const preferred = voices.find(
        (v) =>
          v.lang.startsWith('en') &&
          (v.name.includes('Natural') || v.name.includes('Samantha') || v.name.includes('Google')),
      )
      if (preferred) utt.voice = preferred
      utt.onend = () => setSpeaking(false)
      utt.onerror = () => setSpeaking(false)
      uttRef.current = utt
      synth.speak(utt)
      setSpeaking(true)
    },
    [speaking],
  )

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
    }
  }, [])

  return { speaking, toggle }
}

// ── Speech-to-text (dictation) ────────────────────────────────────────────────

type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: any) => void) | null
  onend: (() => void) | null
  onerror: ((e: any) => void) | null
}

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null
  const w = window as any
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

/**
 * Dictation hook. `onText` receives the recognized transcript (final result).
 * `listening` drives the mic button's active state; `supported` lets the caller
 * hide the button where recognition isn't available.
 *
 * ⚠️ Android System WebView gotcha: `webkitSpeechRecognition` EXISTS on the
 * window (so `supported` is true and the button shows), but `start()` commonly
 * fails or `onerror` fires immediately with `not-allowed` / `service-not-allowed`
 * / `network` because the WebView doesn't bridge to Google's recognizer the way
 * Chrome does. Previously every failure was swallowed (`catch {}` + a no-op
 * `onerror`), so the button "did nothing with no indication." All failure paths
 * now flow through `logClientError` (the unified error stack) → visible toast +
 * Core's AI Bus, so the failure is observable and the self-improvement loop sees it.
 */
export function useDictation(onText: (text: string) => void, opts?: { spaceId?: string | number }) {
  const [listening, setListening] = useState(false)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const supported = useRef(getRecognitionCtor() != null).current
  // Keep the latest callback without re-creating the recognizer.
  const onTextRef = useRef(onText)
  onTextRef.current = onText
  const spaceId = opts?.spaceId

  const stop = useCallback(() => {
    recRef.current?.stop()
  }, [])

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) {
      void logClientError({
        source: 'nimue/dictation',
        message: 'Speech recognition unavailable on this device',
        details: 'window.SpeechRecognition / webkitSpeechRecognition is undefined (Android System WebView typically lacks it).',
        spaceId,
      })
      return
    }
    if (listening) {
      stop()
      return
    }
    const rec = new Ctor()
    rec.lang = 'en-US'
    rec.continuous = false
    rec.interimResults = false
    let gotResult = false
    rec.onresult = (e: any) => {
      const transcript = Array.from(e.results as ArrayLike<any>)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ')
        .trim()
      if (transcript) {
        gotResult = true
        onTextRef.current(transcript)
      }
    }
    rec.onend = () => setListening(false)
    rec.onerror = (e: any) => {
      setListening(false)
      // Surface the REAL reason (not-allowed, service-not-allowed, network,
      // no-speech, aborted) instead of silently dropping it.
      const reason = e?.error || e?.message || 'unknown'
      // 'no-speech'/'aborted' are benign user outcomes; everything else is a
      // genuine failure worth escalating (esp. the WebView 'service-not-allowed').
      const benign = reason === 'no-speech' || reason === 'aborted'
      void logClientError({
        source: 'nimue/dictation',
        message: `Dictation failed: ${reason}`,
        details: `SpeechRecognition onerror reason="${reason}". gotResult=${gotResult}. Android WebView often returns service-not-allowed/network for in-app dictation.`,
        spaceId,
        toast: !benign,
      })
    }
    recRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch (err) {
      setListening(false)
      void logClientError({
        source: 'nimue/dictation',
        message: 'Dictation could not start',
        details: err instanceof Error ? (err.stack || err.message) : String(err),
        spaceId,
      })
    }
  }, [listening, stop, spaceId])

  useEffect(() => {
    return () => {
      recRef.current?.abort()
    }
  }, [])

  return { listening, supported, toggle: start, stop }
}
