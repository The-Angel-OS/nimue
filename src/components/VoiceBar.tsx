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
import { apiFetch } from '@/lib/payload-client'
import {signal} from './Incoming'
import { CallStage } from './CallStage'

type Phase = 'idle' | 'connecting' | 'live'

const ERR_TEXT: Record<VoiceErrorReason, string> = {
  unauthenticated: 'Sign in to join voice',
  forbidden: 'Members only',
  unconfigured: 'Voice unavailable here',
  mic_denied: 'Microphone blocked — allow mic access',
  failed: 'Could not connect — try again',
}

export function VoiceBar({ spaceId, channelSlug, channelName }: { spaceId: string; channelSlug: string; channelName?: string }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [room, setRoom] = useState<Room | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const ring=useRef('')
  const [ringing,setRinging]=useState(false)
  function cancel(){
    if(ring.current)void signal({action:'leave',id:ring.current}).catch(()=>{})
    ring.current=''
  }
  const attempt=useRef(0)
  const roomRef = useRef<Room | null>(null)

  // Always tear the room down on unmount or channel change.
  useEffect(() => {
    return () => {
      cancel()
      attempt.current++
      roomRef.current?.disconnect()
      roomRef.current = null
    }
  }, [spaceId, channelSlug])

  // Post a system message to the channel so the voice session is visible in the
  // transcript (mirrors Core's LiveKit button). Fail-soft — a missed post must
  // never break the call.
  function postVoiceSystem(text: string) {
    void apiFetch('/api/chat/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: { type: 'text', text }, space: spaceId, channel: channelSlug, messageType: 'system' }),
    }).catch(() => {})
  }

  async function join(call=false) {
    setNote(null)
    setRinging(false)
    const ticket=++attempt.current
    setPhase('connecting')
    try {
      const t = await getVoiceToken(spaceId, channelSlug)
      if(ticket!==attempt.current)return
      const joined = await joinVoiceRoom(t)
      if(ticket!==attempt.current){joined.disconnect();return}
      roomRef.current = joined
      let announcedLeave = false
      joined.on(RoomEvent.Disconnected, () => {
        if (ticket===attempt.current && !announcedLeave) {
          cancel()
          announcedLeave = true
          postVoiceSystem('📞 Left the voice channel')
        }
        roomRef.current = null
        setRoom(null)
        setPhase('idle')
      })
      setRoom(joined)
      setPhase('live')
      if(call)void signal({action:'ring',space:String(spaceId),slug:channelSlug}).then(r=>{
        if(roomRef.current===joined)ring.current=r.id
        else void signal({action:'leave',id:r.id}).catch(()=>{})
      }).catch(()=>{if(roomRef.current===joined)setRinging(true)})
      postVoiceSystem('📞 Joined the voice channel')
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

  function leave() {
    cancel()
    roomRef.current?.disconnect()
  }

  if (phase === 'live' && room) {
    return <>{ringing&&<span role="status">Voice connected but invitation failed. Try again in a minute.</span>}<CallStage room={room} channelName={channelName || channelSlug} onLeave={leave} /></>
  }

  return (
    <div style={barStyle}>
      <button
        type="button"
        onClick={()=>join()}
        disabled={phase === 'connecting'}
        style={{ ...pillBtn('var(--lcars-green)'), opacity: phase === 'connecting' ? 0.6 : 1 }}
      >
        {phase === 'connecting' ? 'Connecting…' : '📞 Join voice'}
      </button>
      {/^dm-[0-9]+-[0-9]+$/.test(channelSlug)&&<button type="button" disabled={phase==='connecting'} style={pillBtn('var(--lcars-green)')} onClick={()=>{setRinging(false);void join(true)}}>Ring &amp; join</button>}
      {ringing&&<small>Could not ring this contact.</small>}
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
