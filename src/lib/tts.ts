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

export async function nativeSpeak(opts: { text: string; rate?: number; pitch?: number; lang?: string }): Promise<void> {
  const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
  const { getLang } = await import('./lang')
  await TextToSpeech.speak({
    text: opts.text,
    lang: opts.lang ?? getLang(),
    rate: opts.rate ?? 1.0,
    pitch: opts.pitch ?? 1.0,
    volume: 1.0,
    category: 'playback',
  })
}

export async function nativeStopTTS(): Promise<void> {
  try {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech')
    await TextToSpeech.stop()
  } catch {
    /* nothing playing / plugin unavailable — nothing to stop */
  }
}
