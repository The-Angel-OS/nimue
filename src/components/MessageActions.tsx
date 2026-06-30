'use client'

/**
 * MessageActions — per-message action row for Nimue chat, mirroring Core's
 * dashboard actions (copy, read-aloud, thumbs up/down). Report stays on the
 * message itself (handled by the chat page) since it needs server wiring.
 *
 * Votes are local-only for now (same as Core, whose /api/feedback is a TODO):
 * the affordance is here so the UX matches; persistence is a later follow-up.
 */
import React, { useState } from 'react'
import { useSpeech } from '@/lib/speech'

const ICON = { width: 15, height: 15, display: 'block' } as const

export function MessageActions({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<'up' | 'down' | null>(null)
  const { speaking, toggle: toggleSpeak } = useSpeech()

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 4, paddingLeft: 4 }}>
      <ActionButton label={copied ? 'Copied' : 'Copy'} active={copied} activeColor="var(--lcars-green)" onClick={copy}>
        {copied ? (
          <svg viewBox="0 0 16 16" fill="currentColor" style={ICON}>
            <path fillRule="evenodd" d="M12.416 3.376a.75.75 0 0 1 .208 1.04l-5 7.5a.75.75 0 0 1-1.154.114l-3-3a.75.75 0 0 1 1.06-1.06l2.353 2.353 4.493-6.74a.75.75 0 0 1 1.04-.207Z" clipRule="evenodd" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" fill="currentColor" style={ICON}>
            <path d="M5.5 3.5A1.5 1.5 0 0 1 7 2h2.879a1.5 1.5 0 0 1 1.06.44l2.122 2.12a1.5 1.5 0 0 1 .439 1.061V9.5A1.5 1.5 0 0 1 12 11V8.621a3 3 0 0 0-.879-2.121L9 4.379A3 3 0 0 0 6.879 3.5H5.5Z" />
            <path d="M4 5a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 4 14h5a1.5 1.5 0 0 0 1.5-1.5V8.621a1.5 1.5 0 0 0-.44-1.06L7.94 5.439A1.5 1.5 0 0 0 6.878 5H4Z" />
          </svg>
        )}
      </ActionButton>

      <ActionButton
        label={speaking ? 'Stop' : 'Read aloud'}
        active={speaking}
        activeColor="var(--lcars-blue)"
        onClick={() => toggleSpeak(text)}
      >
        {speaking ? (
          <svg viewBox="0 0 16 16" fill="currentColor" style={ICON}>
            <path d="M4.5 2a.5.5 0 0 0-.5.5v11a.5.5 0 0 0 .5.5h2a.5.5 0 0 0 .5-.5v-11a.5.5 0 0 0-.5-.5h-2Zm5 0a.5.5 0 0 0-.5.5v11a.5.5 0 0 0 .5.5h2a.5.5 0 0 0 .5-.5v-11a.5.5 0 0 0-.5-.5h-2Z" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" fill="currentColor" style={ICON}>
            <path d="M7.557 2.066A.75.75 0 0 1 8 2.75v10.5a.75.75 0 0 1-1.248.56L3.59 11H2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h1.59l3.162-2.81a.75.75 0 0 1 .805-.124ZM12.95 3.05a.75.75 0 1 0-1.06 1.06 5.5 5.5 0 0 1 0 7.78.75.75 0 1 0 1.06 1.06 7 7 0 0 0 0-9.9Z" />
            <path d="M10.828 5.172a.75.75 0 1 0-1.06 1.06 2.5 2.5 0 0 1 0 3.536.75.75 0 1 0 1.06 1.06 4 4 0 0 0 0-5.656Z" />
          </svg>
        )}
      </ActionButton>

      <ActionButton
        label="Helpful"
        active={vote === 'up'}
        activeColor="var(--lcars-green)"
        onClick={() => setVote((v) => (v === 'up' ? null : 'up'))}
      >
        <svg viewBox="0 0 16 16" fill="currentColor" style={ICON}>
          <path d="M2.09 15a1 1 0 0 0 1-1V8a1 1 0 1 0-2 0v6a1 1 0 0 0 1 1ZM5.765 13H4.09V8.665l2.585-4.525a.5.5 0 0 1 .69-.182l.004.002a1.252 1.252 0 0 1 .476 1.637l-.967 1.903h4.212a1.5 1.5 0 0 1 1.46 1.842l-1.084 4.55A1.5 1.5 0 0 1 10.006 15H5.765v-2Z" />
        </svg>
      </ActionButton>

      <ActionButton
        label="Not helpful"
        active={vote === 'down'}
        activeColor="var(--lcars-red)"
        onClick={() => setVote((v) => (v === 'down' ? null : 'down'))}
      >
        <svg viewBox="0 0 16 16" fill="currentColor" style={ICON}>
          <path d="M13.91 1a1 1 0 0 0-1 1v6a1 1 0 1 0 2 0V2a1 1 0 0 0-1-1ZM10.235 3H11.91v4.335L9.325 11.86a.5.5 0 0 1-.69.182l-.004-.002a1.252 1.252 0 0 1-.476-1.637l.967-1.903H4.91a1.5 1.5 0 0 1-1.46-1.842l1.084-4.55A1.5 1.5 0 0 1 5.994 1h4.24v2Z" />
        </svg>
      </ActionButton>
    </div>
  )
}

function ActionButton({
  label,
  active,
  activeColor,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  activeColor?: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: 8,
        border: 'none',
        background: 'transparent',
        color: active ? activeColor : 'var(--chat-name-muted)',
        opacity: active ? 1 : 0.55,
        cursor: 'pointer',
        transition: 'color 120ms, opacity 120ms',
      }}
    >
      {children}
    </button>
  )
}
