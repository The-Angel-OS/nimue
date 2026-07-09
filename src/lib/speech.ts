'use client'

/**
 * speech.ts — voice helpers for Nimue chat.
 *
 *   - useSpeech():    text-to-speech "read aloud" toggle (Web Speech Synthesis).
 *   - useDictation(): speech-to-text for the "speak to record" mic.
 *
 * DICTATION ENGINE (260705): on a native platform we use the NATIVE Android
 * SpeechRecognizer via @capacitor-community/speech-recognition — reliable inside the
 * Capacitor WebView, where the browser Web Speech API frequently fails with
 * service-not-allowed/network (WebView doesn't bridge to Google's recognizer like
 * Chrome does). On the web (dev) we fall back to the Web Speech API. Same interface
 * either way, so the chat composer's auto-submit / auto-read is unchanged. This is the
 * foundation for a voice-first Nimue Wear variant, where the mic IS the UI.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import { nativeSpeak, nativeStopTTS } from './tts'
import { getLang } from './lang'
import { logClientError } from './log'

// ── Text-to-speech ──────────────────────────────────────────────────────────

/**
 * Read-aloud toggle. Start/stoppable: press to speak the message, press again
 * (or press another message's button) to stop.
 *
 * TTS ENGINE (260705): on a native platform we use the NATIVE Android
 * TextToSpeech via @capacitor-community/text-to-speech — the browser
 * `speechSynthesis` API is present in the Capacitor WebView but silently
 * no-ops on-device (Android System WebView doesn't bridge it to the platform
 * TTS engine — the exact mirror of the STT WebView gap documented below). On
 * the web (dev) we keep the Web Speech Synthesis path. Same `{ speaking,
 * toggle }` interface either way, so callers are unchanged.
 */
const TTS_IS_NATIVE = typeof window !== 'undefined' && Capacitor.isNativePlatform()

export function useSpeech() {
  const [speaking, setSpeaking] = useState(false)
  // Bumped on every start/stop so a resolving speak() from an older turn can't
  // clear the state of a newer one (start A → start B → A resolves late).
  const genRef = useRef(0)
  const uttRef = useRef<SpeechSynthesisUtterance | null>(null)

  const stopWeb = useCallback(() => {
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
  }, [])

  const toggle = useCallback(
    (text: string) => {
      if (speaking) {
        genRef.current++
        if (TTS_IS_NATIVE) void nativeStopTTS()
        else stopWeb()
        setSpeaking(false)
        return
      }

      const gen = ++genRef.current
      setSpeaking(true)

      if (TTS_IS_NATIVE) {
        // speak() resolves when the utterance finishes (or is stopped); QUEUE_FLUSH
        // semantics mean starting a new one interrupts any in-flight speech.
        nativeSpeak({ text, rate: 1.0, pitch: 1.0 })
          .catch((err) => {
            void logClientError({
              source: 'nimue/tts',
              message: `Native read-aloud failed: ${err instanceof Error ? err.message : String(err)}`,
              details: err instanceof Error ? err.stack || err.message : String(err),
              toast: true,
            })
          })
          .finally(() => {
            if (genRef.current === gen) setSpeaking(false)
          })
        return
      }

      // Web fallback (dev / browser)
      const synth = window.speechSynthesis
      if (!synth) {
        setSpeaking(false)
        return
      }
      synth.cancel()
      const utt = new SpeechSynthesisUtterance(text)
      utt.rate = 1.0
      utt.pitch = 1.0
      utt.lang = getLang()
      const voices = synth.getVoices()
      const preferred = voices.find(
        (v) =>
          v.lang.startsWith('en') &&
          (v.name.includes('Natural') || v.name.includes('Samantha') || v.name.includes('Google')),
      )
      if (preferred) utt.voice = preferred
      utt.onend = () => {
        if (genRef.current === gen) setSpeaking(false)
      }
      utt.onerror = () => {
        if (genRef.current === gen) setSpeaking(false)
      }
      uttRef.current = utt
      synth.speak(utt)
    },
    [speaking, stopWeb],
  )

  useEffect(() => {
    return () => {
      genRef.current++
      if (TTS_IS_NATIVE) void nativeStopTTS()
      else if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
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
 * Dictation hook. `onText` receives the recognized transcript (final result, on
 * end-of-speech). `listening` drives the mic button's active state; `supported`
 * lets the caller hide the button where recognition isn't available.
 */
export function useDictation(onText: (text: string) => void, opts?: { spaceId?: string | number }) {
  const [listening, setListening] = useState(false)
  const listeningRef = useRef(false)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const isNative = useRef(Capacitor.isNativePlatform()).current
  // Native platforms always show the mic (we verify availability at start-time);
  // on the web the button hides when the Web Speech API is absent.
  const supported = useRef(isNative || getRecognitionCtor() != null).current
  const onTextRef = useRef(onText)
  onTextRef.current = onText
  const spaceId = opts?.spaceId

  const setListen = useCallback((v: boolean) => {
    listeningRef.current = v
    setListening(v)
  }, [])

  const stop = useCallback(() => {
    if (isNative) void SpeechRecognition.stop().catch(() => {})
    else recRef.current?.stop()
  }, [isNative])

  // ── Native path: Android SpeechRecognizer (reliable in the WebView) ──────────
  const startNative = useCallback(async () => {
    try {
      const avail = await SpeechRecognition.available().catch(() => ({ available: false }))
      if (!avail?.available) {
        void logClientError({
          source: 'nimue/dictation',
          message: 'Native speech recognition unavailable',
          details: 'SpeechRecognition.available() returned false on this device.',
          spaceId,
          toast: true,
        })
        return
      }
      let perm = await SpeechRecognition.checkPermissions().catch(() => null as { speechRecognition?: string } | null)
      if (perm?.speechRecognition !== 'granted') {
        perm = await SpeechRecognition.requestPermissions().catch(() => null as { speechRecognition?: string } | null)
      }
      if (perm?.speechRecognition !== 'granted') {
        void logClientError({
          source: 'nimue/dictation',
          message: 'Microphone permission not granted',
          details: `SpeechRecognition permission = "${perm?.speechRecognition ?? 'unknown'}". Grant mic access in Android settings.`,
          spaceId,
          toast: true,
        })
        return
      }
      setListen(true)
      // partialResults:false → start() resolves with the FINAL transcript once the
      // recognizer detects end-of-speech. Exactly the auto-submit trigger we want.
      const res = (await SpeechRecognition.start({
        language: 'en-US',
        maxResults: 1,
        partialResults: false,
        popup: false,
      })) as { matches?: string[] } | undefined
      setListen(false)
      const transcript = (res?.matches?.[0] || '').trim()
      if (transcript) onTextRef.current(transcript)
    } catch (err) {
      setListen(false)
      const msg = err instanceof Error ? err.message : String(err)
      // "No match" / "didn't understand" / user-cancelled are NORMAL outcomes of
      // an always-listening loop (silence, or tapping Delta mid-listen) — not
      // failures. They were escalating as ⛔ to the errors channel + Gotify on
      // every quiet moment; keep them local-console only. Real recognizer
      // faults (service down, permissions) still escalate with a toast.
      const benign = /no match|didn.?t understand|aborted|cancel/i.test(msg)
      if (benign) {
        console.debug('[dictation] benign end:', msg)
        return
      }
      void logClientError({
        source: 'nimue/dictation',
        message: `Native dictation failed: ${msg}`,
        details: err instanceof Error ? err.stack || msg : msg,
        spaceId,
        toast: true,
      })
    }
  }, [setListen, spaceId])

  // ── Web path: Web Speech API (dev / browser fallback) ────────────────────────
  const startWeb = useCallback(() => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) {
      void logClientError({
        source: 'nimue/dictation',
        message: 'Speech recognition unavailable on this device',
        details: 'window.SpeechRecognition / webkitSpeechRecognition is undefined.',
        spaceId,
      })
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
    rec.onend = () => setListen(false)
    rec.onerror = (e: any) => {
      setListen(false)
      const reason = e?.error || e?.message || 'unknown'
      const benign = reason === 'no-speech' || reason === 'aborted'
      void logClientError({
        source: 'nimue/dictation',
        message: `Dictation failed: ${reason}`,
        details: `SpeechRecognition onerror reason="${reason}". gotResult=${gotResult}.`,
        spaceId,
        toast: !benign,
      })
    }
    recRef.current = rec
    try {
      rec.start()
      setListen(true)
    } catch (err) {
      setListen(false)
      void logClientError({
        source: 'nimue/dictation',
        message: 'Dictation could not start',
        details: err instanceof Error ? err.stack || err.message : String(err),
        spaceId,
      })
    }
  }, [setListen, spaceId])

  const start = useCallback(() => {
    if (listeningRef.current) {
      stop()
      return
    }
    if (isNative) void startNative()
    else startWeb()
  }, [isNative, startNative, startWeb, stop])

  useEffect(() => {
    return () => {
      if (isNative) void SpeechRecognition.stop().catch(() => {})
      else recRef.current?.abort()
    }
  }, [isNative])

  return { listening, supported, toggle: start, stop }
}
