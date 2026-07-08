'use client'

/**
 * GuardianDelta — the home "asteroid" becomes the voice-first Guardian Angel.
 *
 * Tap the delta → speak → it hears you pause → your angel answers out loud →
 * the last message shows under it. The mic IS the UI. Reuses the SAME primitives
 * as /chat (resolveLeoChannel + askLeo + useDictation + useSpeech), so the delta
 * is a thin one-turn loop, not a second chat implementation.
 *
 * States are shown in a glow ring around the sacred-geometry SVG:
 *   idle (amber breath) · listening (green) · thinking (blue) · speaking (amber).
 *
 * Settings (localStorage, config-free defaults):
 *   nimue.deltaGuardianVoice (default on)  — tap = talk to your angel vs. haptic.
 *   nimue.deltaAuto          (default off) — hands-free relisten after each reply.
 *
 * Ordinary talk is ungated (person↔angel). Outward actions (message_contact,
 * etc.) still hit their confirm-gate inside LEO — surfaced here as spoken words.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'
import { useDictation, useSpeech } from '@/lib/speech'
import { resolveLeoChannel, askLeo, loadHistory, type LeoChannel } from '@/lib/leo'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'

interface LastMsg {
  role: 'user' | 'leo'
  text: string
}

const RING: Record<Phase, { color: string; label: string; pulse: boolean }> = {
  idle: { color: 'var(--lcars-amber)', label: 'Tap to talk to your guardian', pulse: false },
  listening: { color: 'var(--lcars-green)', label: 'Listening…', pulse: true },
  thinking: { color: 'var(--lcars-blue)', label: 'Thinking…', pulse: true },
  speaking: { color: 'var(--lcars-amber)', label: 'Speaking…', pulse: true },
}

function readFlag(key: string, dflt: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key)
    return v == null ? dflt : v === '1'
  } catch {
    return dflt
  }
}

export function GuardianDelta() {
  const router = useRouter()
  const [channel, setChannel] = useState<LeoChannel | null>(null)
  const [last, setLast] = useState<LastMsg | null>(null)
  const [thinking, setThinking] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [auto, setAuto] = useState(false)

  const channelRef = useRef<LeoChannel | null>(null)
  channelRef.current = channel
  const autoRef = useRef(false)
  autoRef.current = auto

  const { speaking, toggle: toggleSpeak } = useSpeech()

  // Resolve the Guardian Angel channel + peek its last message on mount.
  useEffect(() => {
    setVoiceEnabled(readFlag('nimue.deltaGuardianVoice', true))
    setAuto(readFlag('nimue.deltaAuto', false))
    let cancelled = false
    resolveLeoChannel()
      .then(async (ch) => {
        if (cancelled || !ch) return
        setChannel(ch)
        try {
          const page = await loadHistory(ch, undefined, 1)
          const m = page.messages[page.messages.length - 1]
          if (m && !cancelled) setLast({ role: m.role, text: m.text })
        } catch {
          /* peek is best-effort */
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // The one-turn loop: heard → ask → speak the reply.
  const onHeard = useCallback(
    (heard: string) => {
      const text = heard.trim()
      const ch = channelRef.current
      if (!text || !ch) return
      setLast({ role: 'user', text })
      setThinking(true)
      setErr(null)
      askLeo(text, { spaceId: ch.spaceId, channelSlug: ch.channelSlug })
        .then((reply) => {
          setThinking(false)
          const replyText = reply.text?.trim()
          if (replyText) {
            setLast({ role: 'leo', text: replyText })
            toggleSpeak(replyText) // → speaking; useSpeech flips `speaking` off on end
          }
        })
        .catch((e) => {
          setThinking(false)
          setErr(e instanceof Error ? e.message : 'Your guardian is unreachable right now.')
        })
    },
    [toggleSpeak],
  )

  const { listening, supported: dictationSupported, toggle: toggleDictation, stop: stopDictation } =
    useDictation(onHeard, { spaceId: channel?.spaceId })

  // Hands-free relisten: when speech ends and AUTO is on, re-open the mic.
  const prevSpeaking = useRef(false)
  useEffect(() => {
    if (prevSpeaking.current && !speaking && autoRef.current && !listening) {
      const t = setTimeout(() => toggleDictation(), 350)
      return () => clearTimeout(t)
    }
    prevSpeaking.current = speaking
  }, [speaking, listening, toggleDictation])

  const phase: Phase = listening ? 'listening' : thinking ? 'thinking' : speaking ? 'speaking' : 'idle'

  async function haptic() {
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
      await Haptics.impact({ style: ImpactStyle.Medium })
    } catch {
      /* web / unavailable */
    }
  }

  function onTapDelta() {
    void haptic()
    if (!voiceEnabled || !dictationSupported) return // haptic-only mode (or no mic)
    // Barge-in: tapping while the angel speaks stops it and starts listening.
    if (speaking) {
      toggleSpeak('') // toggles the current utterance off
      return
    }
    if (listening) {
      stopDictation()
      return
    }
    toggleDictation() // start a turn
  }

  function toggle(key: string, cur: boolean, set: (v: boolean) => void) {
    const next = !cur
    set(next)
    try {
      window.localStorage.setItem(key, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  const ring = RING[phase]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%' }}>
      <button
        type="button"
        onClick={onTapDelta}
        aria-label={voiceEnabled ? 'Talk to your guardian angel' : 'Pulse the delta'}
        style={{
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          width: 'min(42vh, 52vw, 220px)',
          maxWidth: 220,
          borderRadius: '50%',
          WebkitTapHighlightColor: 'transparent',
          boxShadow: `0 0 0 1px ${ring.color}22, 0 0 34px ${ring.color}${phase === 'idle' ? '22' : '55'}`,
          transition: 'box-shadow 300ms ease',
          animation: ring.pulse ? 'lcars-heartbeat 1.6s ease-in-out infinite' : undefined,
        }}
      >
        <StarfleetSacredSVG className="w-full h-auto" />
      </button>

      {/* State label */}
      <div
        style={{
          fontSize: '0.6rem',
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: phase === 'idle' ? 'var(--lcars-text-muted)' : ring.color,
          minHeight: '0.9rem',
        }}
      >
        {voiceEnabled ? ring.label : 'The Bridge'}
      </div>

      {/* Last message from the Guardian Angel channel — tap to dive into the thread. */}
      {last && (
        <button
          type="button"
          onClick={() => {
            const ch = channelRef.current
            if (ch) {
              router.push(
                `/chat?space=${encodeURIComponent(ch.spaceId)}&channel=${encodeURIComponent(ch.channelSlug)}&name=${encodeURIComponent('Guardian Angel')}`,
              )
            }
          }}
          style={{
            maxWidth: 'min(88vw, 460px)',
            padding: '0.5rem 0.85rem',
            borderRadius: 14,
            border: '1px solid rgba(153,204,255,0.14)',
            background: last.role === 'leo' ? 'var(--chat-leo-bg, rgba(68,136,204,0.10))' : 'rgba(255,255,255,0.04)',
            color: 'var(--lcars-text, #e8ecff)',
            fontSize: '0.8rem',
            lineHeight: 1.4,
            textAlign: 'left',
            cursor: 'pointer',
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          <span style={{ color: 'var(--lcars-blue)', fontSize: '0.6rem', letterSpacing: '0.1em' }}>
            {last.role === 'leo' ? 'YOUR ANGEL' : 'YOU'} ·{' '}
          </span>
          {last.text}
        </button>
      )}

      {err && <div style={{ fontSize: '0.66rem', color: 'var(--lcars-red)' }}>{err}</div>}

      {/* Controls: AUTO (hands-free relisten) + voice/haptic toggle. */}
      {dictationSupported && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => toggle('nimue.deltaAuto', auto, setAuto)}
            aria-pressed={auto}
            title={auto ? 'Hands-free: the mic reopens after each reply' : 'One-shot: tap for each turn'}
            style={chip(auto, 'var(--lcars-green)')}
          >
            {auto ? 'AUTO ●' : 'AUTO ○'}
          </button>
          <button
            type="button"
            onClick={() => toggle('nimue.deltaGuardianVoice', voiceEnabled, setVoiceEnabled)}
            aria-pressed={voiceEnabled}
            title={voiceEnabled ? 'Tap the delta to talk to your guardian' : 'Delta is haptic-only'}
            style={chip(voiceEnabled, 'var(--lcars-amber)')}
          >
            {voiceEnabled ? '🎙 VOICE' : '○ VOICE'}
          </button>
        </div>
      )}
    </div>
  )
}

function chip(active: boolean, color: string): React.CSSProperties {
  return {
    padding: '0.25rem 0.6rem',
    height: 26,
    borderRadius: 999,
    border: `1px solid ${active ? color : 'rgba(153,204,255,0.3)'}`,
    background: active ? `${color}22` : 'transparent',
    color: active ? color : 'var(--lcars-text-muted)',
    fontSize: '0.52rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    cursor: 'pointer',
  }
}
