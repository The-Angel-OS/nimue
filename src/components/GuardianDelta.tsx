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
import { resolveNimueChannel, askLeo, loadHistory, type LeoChannel } from '@/lib/leo'
import { sendChannelMessage } from '@/lib/channels'

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking'

interface LastMsg {
  role: 'user' | 'leo'
  text: string
}

const RING: Record<Phase, { color: string; label: string; pulse: boolean }> = {
  idle: { color: 'var(--lcars-amber)', label: 'Tap to talk to Nimue', pulse: false },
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
    resolveNimueChannel()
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

  // The one-turn loop: persist the utterance → trigger LEO → speak the reply.
  //
  // Mirrors /chat's proven path (post the user message, THEN /api/leo/stream) so
  // LEO actually replies. The reply is read from the CHANNEL (poll), not the SSE
  // body: on native the buffered stream can resolve with empty text even though
  // leo-stream persisted the reply (or a visible error) to the channel. Polling
  // the channel is the source of truth, so the delta is never silently stuck.
  const onHeard = useCallback(
    async (heard: string) => {
      const text = heard.trim()
      const ch = channelRef.current
      if (!text || !ch) return
      setLast({ role: 'user', text })
      setThinking(true)
      setErr(null)

      // Marker so we only accept a LEO message NEWER than this turn.
      const since = new Date().toISOString()

      // 1) Persist the utterance to the guardian channel (shows in the thread).
      try {
        await sendChannelMessage(ch.spaceId, ch.channelSlug, text)
      } catch {
        /* non-fatal — still trigger LEO below */
      }

      // 2) Trigger LEO. Take the streamed text if we get it (fast path); ignore
      //    its errors — the poll below is the reliable source.
      const fast = askLeo(text, { spaceId: ch.spaceId, channelSlug: ch.channelSlug })
        .then((r) => r.text?.trim() || '')
        .catch(() => '')

      const fastText = await fast
      let replyText = fastText

      // 3) Fallback: if the stream came back empty, poll the channel for LEO's
      //    newest reply (leo-stream persists it — real answer or a visible error).
      if (!replyText) {
        for (let i = 0; i < 6 && !replyText; i++) {
          await new Promise((r) => setTimeout(r, 1500))
          try {
            const page = await loadHistory(ch, undefined, 4)
            const leoMsg = [...page.messages]
              .reverse()
              .find((m) => m.role === 'leo' && m.createdAt > since && m.text.trim())
            if (leoMsg) replyText = leoMsg.text.trim()
          } catch {
            /* keep polling */
          }
        }
      }

      setThinking(false)
      if (replyText) {
        setLast({ role: 'leo', text: replyText })
        toggleSpeak(replyText) // → speaking; useSpeech flips `speaking` off on end
      } else {
        setErr('Your guardian didn’t answer that time — tap the last message to open the thread and try again.')
      }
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

      {/* Presence — you're connected to your Guardian Angel. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.55rem', letterSpacing: '0.16em', color: channel ? 'var(--lcars-green)' : 'var(--lcars-text-muted)' }}>
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: channel ? 'var(--lcars-green)' : 'var(--lcars-text-muted)',
            animation: channel ? 'lcars-heartbeat 2s ease-in-out infinite' : undefined,
          }}
        />
        {channel ? 'NIMUE · CONNECTED' : 'WAKING NIMUE…'}
      </div>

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
              // reserved=1 — the guardian thread is reached via the delta face, so it
              // must never claim the RESUME slot (same contract as the /leo redirect).
              router.push(
                `/chat?space=${encodeURIComponent(ch.spaceId)}&channel=${encodeURIComponent(ch.channelSlug)}&name=${encodeURIComponent('Nimue')}&space_name=${encodeURIComponent('Direct Messages')}&reserved=1`,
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
