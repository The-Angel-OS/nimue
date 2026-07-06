'use client'

/**
 * lang.ts — the app's chosen language.
 *
 * Today it drives the read-aloud / TTS voice language (native + web). It's the
 * seam for full content translation later, which Core already accounts for via
 * next-intl i18n — Nimue picks the locale here, Core serves translated Works/UI
 * when that lands. Persisted in localStorage so the choice sticks across launches.
 */

export interface Lang {
  code: string // BCP-47, e.g. "es-ES" — also the TTS `lang`
  label: string // native name, e.g. "Español"
}

/** Languages we offer. `code` is handed straight to the TTS engine. */
export const LANGS: Lang[] = [
  { code: 'en-US', label: 'English' },
  { code: 'es-ES', label: 'Español' },
  { code: 'es-MX', label: 'Español (MX)' },
  { code: 'fr-FR', label: 'Français' },
  { code: 'de-DE', label: 'Deutsch' },
  { code: 'pt-BR', label: 'Português (BR)' },
  { code: 'it-IT', label: 'Italiano' },
  { code: 'nl-NL', label: 'Nederlands' },
  { code: 'pl-PL', label: 'Polski' },
  { code: 'ru-RU', label: 'Русский' },
  { code: 'zh-CN', label: '中文' },
  { code: 'ja-JP', label: '日本語' },
  { code: 'ko-KR', label: '한국어' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'ar-SA', label: 'العربية' },
]

const KEY = 'nimue.lang'
const DEFAULT = 'en-US'

/** The chosen BCP-47 language code (defaults to en-US). Safe on the server. */
export function getLang(): string {
  if (typeof window === 'undefined') return DEFAULT
  try {
    return window.localStorage.getItem(KEY) || DEFAULT
  } catch {
    return DEFAULT
  }
}

export function setLang(code: string): void {
  try {
    window.localStorage.setItem(KEY, code)
  } catch {
    /* ignore */
  }
}
