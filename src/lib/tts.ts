'use client'

/**
 * tts.ts — lazy native text-to-speech bridge with on-device voice picker,
 * speed control, and a runaway circuit-breaker for older Android devices (e.g. Galaxy A20).
 */

const MAX_TTS_CHARS = 3500
const VOICE_INDEX_KEY = 'nimue.ttsVoiceIdx'
const VOICE_NAME_KEY = 'nimue.ttsVoiceName'
const RATE_KEY = 'nimue.ttsRate'

let speakGen = 0

export interface NativeVoiceOption {
  index: number
  name: string
  lang: string
  localService?: boolean
}

export interface SpeakResult {
  ok: boolean
  elapsedMs: number
  stopped?: boolean
  error?: string
}

export function getSavedVoiceIndex(): number | null {
  try {
    const raw = window.localStorage.getItem(VOICE_INDEX_KEY)
    if (raw == null || raw === '') return null
    const n = Number(raw)
    return Number.isInteger(n) && n >= 0 ? n : null
  } catch {
    return null
  }
}

export function getSavedVoiceName(): string {
  try {
    return window.localStorage.getItem(VOICE_NAME_KEY) || 'Device Default'
  } catch {
    return 'Device Default'
  }
}

export function setSavedVoice(index: number | null, name = 'Device Default'): void {
  try {
    if (index == null) {
      window.localStorage.removeItem(VOICE_INDEX_KEY)
      window.localStorage.setItem(VOICE_NAME_KEY, 'Device Default')
    } else {
      window.localStorage.setItem(VOICE_INDEX_KEY, String(index))
      window.localStorage.setItem(VOICE_NAME_KEY, name)
    }
  } catch {
    /* ignore */
  }
}

export function getSavedSpeechRate(): number {
  try {
    const n = Number(window.localStorage.getItem(RATE_KEY))
    if (Number.isFinite(n) && n >= 0.6 && n <= 1.8) return n
  } catch {
    /* ignore */
  }
  return 1.0
}

export function setSavedSpeechRate(rate: number): number {
  const clamped = Math.max(0.6, Math.min(1.8, Math.round(rate * 100) / 100))
  try {
    window.localStorage.setItem(RATE_KEY, String(clamped))
  } catch {
    /* ignore */
  }
  return clamped
}

/** Query the real TTS voices installed on this Android/iOS device (offline-safe). */
export async function listNativeVoices(): Promise<NativeVoiceOption[]> {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) {
      const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
      const res = await TextToSpeech.getSupportedVoices()
      const voices = Array.isArray(res?.voices) ? res.voices : []
      return voices.map((v, idx) => ({
        index: idx,
        name: v.name || v.voiceURI || `Voice ${idx + 1}`,
        lang: v.lang || 'en-US',
        localService: v.localService,
      }))
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const voices = window.speechSynthesis.getVoices() || []
      return voices.map((v, idx) => ({
        index: idx,
        name: v.name || `Voice ${idx + 1}`,
        lang: v.lang || 'en-US',
        localService: v.localService,
      }))
    }
  } catch {
    /* non-fatal */
  }
  return []
}

export function chunkForSpeech(text: string, maxLen = MAX_TTS_CHARS): string[] {
  const clean = text.trim()
  if (clean.length <= maxLen) return clean ? [clean] : []
  const parts = clean.split(/(?<=[.!?])\s+|\n+/)
  const chunks: string[] = []
  let cur = ''
  for (const raw of parts) {
    const part = raw.trim()
    if (!part) continue
    if (cur && cur.length + 1 + part.length > maxLen) {
      chunks.push(cur)
      cur = ''
    }
    cur = cur ? `${cur} ${part}` : part
    while (cur.length > maxLen) {
      chunks.push(cur.slice(0, maxLen))
      cur = cur.slice(maxLen)
    }
  }
  if (cur) chunks.push(cur)
  return chunks
}

export async function nativeSpeak(opts: {
  text: string
  rate?: number
  pitch?: number
  lang?: string
  voice?: number | null
}): Promise<SpeakResult> {
  const startedAt = Date.now()
  const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
  const { getLang } = await import('./lang')
  const lang = opts.lang ?? getLang()
  const rate = opts.rate ?? getSavedSpeechRate()
  const voice = opts.voice !== undefined ? opts.voice : getSavedVoiceIndex()
  const chunks = chunkForSpeech(opts.text)
  if (!chunks.length) return { ok: true, elapsedMs: 0 }

  const gen = ++speakGen
  for (const chunk of chunks) {
    if (gen !== speakGen) return { ok: true, stopped: true, elapsedMs: Date.now() - startedAt }
    try {
      await TextToSpeech.speak({
        text: chunk,
        lang,
        rate,
        pitch: opts.pitch ?? 1.0,
        volume: 1.0,
        ...(voice != null ? { voice } : {}),
      })
    } catch (firstErr) {
      if (gen !== speakGen) {
        return { ok: true, stopped: true, elapsedMs: Date.now() - startedAt }
      }
      // Fallback for older Samsung/Android 11 TTS engines that reject custom voice/locale:
      try {
        await TextToSpeech.speak({
          text: chunk,
          lang: 'en-US',
          rate,
          pitch: 1.0,
          volume: 1.0,
        })
      } catch (fallbackErr) {
        if (gen !== speakGen) {
          return { ok: true, stopped: true, elapsedMs: Date.now() - startedAt }
        }
        const msg =
          fallbackErr instanceof Error
            ? fallbackErr.message
            : firstErr instanceof Error
              ? firstErr.message
              : String(fallbackErr)
        return { ok: false, elapsedMs: Date.now() - startedAt, error: msg || 'TTS failed' }
      }
    }
  }
  return { ok: true, elapsedMs: Date.now() - startedAt }
}

export async function nativeStopTTS(): Promise<void> {
  speakGen++
  try {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    await TextToSpeech.stop()
  } catch {
    /* nothing playing */
  }
}
