'use client'

/**
 * tts.ts — lazy native text-to-speech bridge.
 *
 * The @capacitor-community/text-to-speech web implementation touches `window`
 * at module load, so a STATIC import drags it into Next's server prerender
 * graph ("ReferenceError: window is not defined" on /chat). We dynamic-import
 * it here instead — the plugin only evaluates client-side, at call time. On a
 * native platform this drives the real Android TextToSpeech engine (the browser
 * `speechSynthesis` API silently no-ops inside the Capacitor WebView).
 */

// Android's TextToSpeech.speak() SILENTLY drops input longer than
// getMaxSpeechInputLength() (~4000 chars) — no error, no audio. That's why
// document-type Works (Answer 53, the Handbook — whole-chapter blobs handed to
// TTS in one call) were mute while the Bible (spoken verse-by-verse) worked. We
// chunk long text on sentence/paragraph boundaries and speak the pieces in order.
const MAX_TTS_CHARS = 3500

// Monotonic generation — a new speak (or a stop) supersedes any in-flight chunk
// loop, so STOP actually halts mid-passage and a fresh utterance never overlaps.
let speakGen = 0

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
    // A single sentence longer than the limit — hard-split it.
    while (cur.length > maxLen) {
      chunks.push(cur.slice(0, maxLen))
      cur = cur.slice(maxLen)
    }
  }
  if (cur) chunks.push(cur)
  return chunks
}

export async function nativeSpeak(opts: { text: string; rate?: number; pitch?: number; lang?: string }): Promise<void> {
  const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
  const { getLang } = await import('./lang')
  const lang = opts.lang ?? getLang()
  const chunks = chunkForSpeech(opts.text)
  const gen = ++speakGen // this utterance now owns the floor
  for (const chunk of chunks) {
    if (gen !== speakGen) return // superseded by a newer speak, or stopped
    try {
      await TextToSpeech.speak({
        text: chunk,
        lang,
        rate: opts.rate ?? 1.0,
        pitch: opts.pitch ?? 1.0,
        volume: 1.0,
        category: 'playback',
      })
    } catch {
      // stop() rejects the in-flight utterance — treat as end of this passage.
      return
    }
  }
}

export async function nativeStopTTS(): Promise<void> {
  speakGen++ // invalidate any in-flight chunk loop
  try {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    await TextToSpeech.stop()
  } catch {
    /* nothing playing / plugin unavailable — nothing to stop */
  }
}
