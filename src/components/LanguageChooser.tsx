'use client'

/**
 * LanguageChooser — a compact globe + dropdown to pick the app language.
 * Today it sets the read-aloud / TTS voice language; it's the same choice full
 * content translation will read later. Persists via lib/lang.
 */
import { useEffect, useState } from 'react'
import { LANGS, getLang, setLang } from '@/lib/lang'

export function LanguageChooser() {
  const [code, setCode] = useState('en-US')

  useEffect(() => {
    setCode(getLang())
  }, [])

  function onChange(next: string) {
    setCode(next)
    setLang(next)
  }

  return (
    <label
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.6rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)' }}
      title="Read-aloud language"
    >
      <span aria-hidden style={{ fontSize: '0.85rem', lineHeight: 1 }}>🌐</span>
      <select
        value={code}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Read-aloud language"
        style={{
          appearance: 'none',
          background: 'transparent',
          border: '1px solid rgba(150,170,210,0.3)',
          borderRadius: 999,
          color: 'var(--lcars-blue, #7fb0ff)',
          padding: '2px 10px',
          fontSize: '0.62rem',
          letterSpacing: '0.08em',
          cursor: 'pointer',
        }}
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code} style={{ color: '#0a0a14' }}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  )
}
