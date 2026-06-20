'use client'

/**
 * VoiceBar — one-tap voice for a channel, on top of Core's LiveKit token endpoint.
 *
 * Idle: a "Join voice" button. Connected: a live pill with peer count, a mic
 * mute toggle, and Leave. Fail-soft — a node without LiveKit shows a calm
 * "Voice unavailable here" rather than an error, keeping faith with config-free
 * for the 99% (voice is infra with a cost; absence is allowed, not broken).
 *
 * @see src/lib/livekit.ts
 */
import React, { useEffect, useRef, useState } from 'react'
import { getVoiceToken, joinVoiceRoom, RoomEvent, VoiceError, type Room, type VoiceErrorReason } from '@/lib/livekit'
import { logClientError, describeError } from '@/lib/log'

type Phase = 'idle' | 'connecting' | 'live'

const ERR_TEXT: Record<VoiceErrorReason, string> = {
  unauthenticated: 'Sign in to join voice',
  forbidden: 'Members only',
  unconfigured: 'Voice unavailable here',
  mic_denied: 'Microphone blocked — allow mic access',
  failed: 'Could not connect — try again',
}

export function VoiceBar({ spaceId, channelSlug }: { spaceId: string; channelSlug: string }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [peers, setPeers] = useState(0)
  const [muted, setMuted] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const roomRef = useRef<Room | null>(null)

  // Always tear the room down on unmount or channel change.
  useEffect(() => {
    return () => {
      roomRef.current?.disconnect()
      roomRef.current = null
    }
  }, [spaceId, channelSlug])

  async function join() {
    setNote(null)
    setPhase('connecting')
    try {
      const t = await getVoiceToken(spaceId, channelSlug)
      const room = await joinVoiceRoom(t)
      roomRef.current = room
      const sync = () => setPeers(room.remoteParticipants.size)
      room
        .on(RoomEvent.ParticipantConnected, sync)
        .on(RoomEvent.ParticipantDisconnected, sync)
        .on(RoomEvent.Disconnected, () => {
          roomRef.current = null
          setPhase('idle')
          setPeers(0)
          setMuted(false)
        })
      sync()
      setPhase('live')
    } catch (e) {
      setPhase('idle')
      const reason: VoiceErrorReason = e instanceof VoiceError ? e.reason : 'failed'
      const stage = e instanceof VoiceError ? e.stage : 'connect'
      setNote(ERR_TEXT[reason])
      // Bubble the WHOLE error up to Core's central log for review — not just the
      // friendly text. This is the common logging path: user sees a hint, the log
      // gets the stack + stage + reason so the failure can actually be analyzed.
      const { message, details } = describeError(e)
      void logClientError({
        source: 'nimue/voice',
        message: `Voice join failed [${reason}@${stage}]: ${message}`,
        details,
        spaceId,
      })
    }
  }

  async function toggleMute() {
    const room = roomRef.current
    if (!room) return
    const next = !muted
    await room.localParticipant.setMicrophoneEnabled(!next)
    setMuted(next)
  }

  function leave() {
    roomRef.current?.disconnect()
  }

  if (phase === 'live') {
    return (
      <div style={barStyle}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--lcars-green)', fontWeight: 700 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--lcars-green)', animation: 'lcars-heartbeat 2s ease-in-out infinite' }} />
          In voice · {peers + 1}
        </span>
        <button type="button" onClick={toggleMute} style={pillBtn(muted ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.4)')}>
          {muted ? '🔇 Unmute' : '🎙 Mute'}
        </button>
        <button type="button" onClick={leave} style={pillBtn('var(--lcars-red)')}>Leave</button>
      </div>
    )
  }

  return (
    <div style={barStyle}>
      <button
        type="button"
        onClick={join}
        disabled={phase === 'connecting'}
        style={{ ...pillBtn('var(--lcars-green)'), opacity: phase === 'connecting' ? 0.6 : 1 }}
      >
        {phase === 'connecting' ? 'Connecting…' : '📞 Join voice'}
      </button>
      {note && <span style={{ fontSize: '0.66rem', color: 'var(--lcars-text-muted)' }}>{note}</span>}
    </div>
  )
}

const barStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '0.35rem 1rem',
  borderTop: '1px solid rgba(153,204,255,0.10)',
  background: 'rgba(10,10,20,0.9)',
}

function pillBtn(color: string): React.CSSProperties {
  return {
    padding: '0.3rem 0.8rem',
    borderRadius: 999,
    border: `1px solid ${color}`,
    background: 'transparent',
    color,
    fontSize: '0.72rem',
    fontWeight: 700,
    letterSpacing: '0.04em',
    cursor: 'pointer',
  }
}
