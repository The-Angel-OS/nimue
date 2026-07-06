'use client'

/**
 * CallStage — the in-call surface for a LiveKit voice/video room (Phase 1).
 *
 * Renders a participant grid with live audio-level rings (so you can SEE who's
 * talking and confirm your own mic is hot), camera video tiles, and a control
 * bar: mic toggle, camera toggle, camera flip, fullscreen, and leave. Audio
 * playback is handled by mounting each remote audio track into a hidden <audio>.
 *
 * Screen-share and in-call chat are Phase 2 (the token already grants both).
 *
 * Styling is Nimue's LCARS inline-style idiom. Built directly on livekit-client
 * (no @livekit/components-react) to keep the look and the offline bundle lean.
 */
import React, { useEffect, useRef, useState } from 'react'
import {
  RoomEvent,
  Track,
  setCameraEnabled,
  switchCamera,
  participantViews,
  type Room,
  type ParticipantView,
  type TrackPublication,
} from '@/lib/livekit'

export function CallStage({
  room,
  channelName,
  onLeave,
}: {
  room: Room
  channelName: string
  onLeave: () => void
}) {
  const [views, setViews] = useState<ParticipantView[]>(() => participantViews(room))
  const [micMuted, setMicMuted] = useState(false)
  const [camOn, setCamOn] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [fs, setFs] = useState(false)
  // Two-participant layout: default top/bottom (each tile wide + tall — best on a
  // portrait phone); toggle to side-by-side. No control existed before.
  const [sideBySide, setSideBySide] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Put the phone into voice-communication mode for the life of the call so
  // WebRTC audio uses the VoIP path (HW echo-cancellation/AGC, low latency)
  // instead of the media path — the fix for the remaining choppiness after the
  // rAF starvation was resolved. Restored on leave. No-op on web.
  useEffect(() => {
    void import('@/lib/audioMode').then((m) => m.setCommunicationMode(true))
    return () => {
      void import('@/lib/audioMode').then((m) => m.setCommunicationMode(false))
    }
  }, [])

  // Re-snapshot participants on room events (structural changes), and animate the
  // audio-level rings on a THROTTLED timer — NOT requestAnimationFrame.
  //
  // ⚠️ The old 60fps rAF loop called setViews() (a full React re-render of the whole
  // call grid) every single frame. On the Android WebView that saturated the main
  // thread and starved the WebRTC audio playout → only ~1 in N samples played →
  // clipped, sped-up, high-pitched audio. The tell: audio worked the instant the
  // SCREEN turned OFF — precisely when the WebView pauses rAF and the churn stops.
  // 10fps ring updates are visually smooth and leave the audio thread the CPU it needs.
  useEffect(() => {
    const refresh = () => setViews(participantViews(room))
    const events: RoomEvent[] = [
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.ActiveSpeakersChanged,
    ]
    for (const e of events) room.on(e, refresh)
    const id = setInterval(refresh, 100) // ~10fps for the level rings (was ~60fps rAF)
    return () => {
      clearInterval(id)
      for (const e of events) room.off(e, refresh)
    }
  }, [room])

  async function toggleMic() {
    const next = !micMuted
    try {
      await room.localParticipant.setMicrophoneEnabled(!next)
      setMicMuted(next)
    } catch {
      setNote('Mic toggle failed')
    }
  }

  async function toggleCam() {
    setNote(null)
    try {
      const next = await setCameraEnabled(room, !camOn)
      setCamOn(next)
    } catch (e) {
      setNote(e instanceof Error && /denied|blocked|NotAllowed/i.test(e.message) ? 'Camera blocked' : 'Camera failed')
    }
  }

  async function toggleFullscreen() {
    const el = rootRef.current
    if (!el) return
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen()
        setFs(true)
      } else {
        await document.exitFullscreen()
        setFs(false)
      }
    } catch {
      // Fullscreen API unavailable in some WebViews → fall back to a CSS-fixed
      // overlay (the root is already fixed inset:0, so just flag it).
      setFs((v) => !v)
    }
  }

  useEffect(() => {
    const onFsChange = () => setFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const cols =
    views.length <= 1
      ? 1
      : views.length === 2
        ? (sideBySide ? 2 : 1) // 1 col = stacked top/bottom; 2 cols = side-by-side
        : views.length <= 4
          ? 2
          : 3

  return (
    <div ref={rootRef} style={stage}>
      {/* Header */}
      <div style={header}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--lcars-green)', fontWeight: 700, fontSize: '0.8rem' }}>
          <span style={liveDot} />
          IN VOICE · #{channelName} · {views.length}
        </span>
        <span style={{ display: 'flex', gap: 6 }}>
          {views.length === 2 && (
            <button
              type="button"
              onClick={() => setSideBySide((v) => !v)}
              style={iconPill('rgba(153,204,255,0.4)')}
              title={sideBySide ? 'Stack top / bottom' : 'Side by side'}
            >
              {sideBySide ? '⬍' : '⬌'}
            </button>
          )}
          <button type="button" onClick={toggleFullscreen} style={iconPill('rgba(153,204,255,0.4)')} title={fs ? 'Exit fullscreen' : 'Fullscreen'}>
            {fs ? '🗗' : '⛶'}
          </button>
        </span>
      </div>

      {/* Participant grid */}
      <div style={{ ...grid, gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {views.map((v) => (
          <ParticipantTile key={v.identity} view={v} />
        ))}
      </div>

      {/* Hidden audio sinks for remote participants */}
      {views.filter((v) => !v.isLocal).map((v) => (
        <RemoteAudio key={`a-${v.identity}`} room={room} identity={v.identity} />
      ))}

      {note && <div style={{ textAlign: 'center', fontSize: '0.66rem', color: 'var(--lcars-amber)', padding: '0 1rem' }}>{note}</div>}

      {/* Control bar */}
      <div style={controls}>
        <CtrlButton active={!micMuted} activeColor="var(--lcars-green)" onClick={toggleMic} label={micMuted ? 'Unmute' : 'Mute'}>
          {micMuted ? '🔇' : '🎙'}
        </CtrlButton>
        <CtrlButton active={camOn} activeColor="var(--lcars-blue)" onClick={toggleCam} label={camOn ? 'Stop video' : 'Start video'}>
          {camOn ? '📹' : '📷'}
        </CtrlButton>
        {camOn && (
          <CtrlButton active={false} onClick={() => switchCamera(room)} label="Flip camera">
            🔄
          </CtrlButton>
        )}
        <button type="button" onClick={onLeave} style={leaveBtn} aria-label="Leave call">
          Leave
        </button>
      </div>
    </div>
  )
}

/** One participant cell: video if publishing, else an audio-level avatar ring. */
function ParticipantTile({ view }: { view: ParticipantView }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraTrack = view.cameraPub?.videoTrack
  const hasVideo = Boolean(cameraTrack && !view.cameraPub?.isMuted)

  useEffect(() => {
    const el = videoRef.current
    const track = cameraTrack
    if (el && track && hasVideo) {
      track.attach(el)
      return () => { track.detach(el) }
    }
  }, [cameraTrack, hasVideo])

  // Audio-level → ring scale/opacity (0..1). Speaking adds a green ring.
  const lvl = Math.min(1, view.audioLevel * 3)
  const ringColor = view.isSpeaking ? 'var(--lcars-green)' : 'rgba(153,204,255,0.35)'

  return (
    <div style={tile}>
      {hasVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={view.isLocal}
          style={{ width: '100%', height: '100%', objectFit: 'cover', transform: view.isLocal ? 'scaleX(-1)' : undefined }}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, height: '100%' }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(153,204,255,0.12)',
              color: 'var(--lcars-blue)',
              fontSize: '1.4rem',
              fontWeight: 700,
              boxShadow: `0 0 0 ${2 + lvl * 10}px ${ringColor}`,
              transition: 'box-shadow 90ms linear',
            }}
          >
            {(view.name?.[0] || '?').toUpperCase()}
          </div>
        </div>
      )}
      {/* Name + mute badge overlay */}
      <div style={tileLabel}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {view.isLocal ? 'You' : view.name}
        </span>
        <span style={{ color: view.micEnabled ? 'var(--lcars-green)' : 'var(--lcars-red)' }}>
          {view.micEnabled ? '🎙' : '🔇'}
        </span>
      </div>
    </div>
  )
}

/** Mounts a remote participant's audio track so we actually HEAR them. */
function RemoteAudio({ room, identity }: { room: Room; identity: string }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const p = room.remoteParticipants.get(identity)
    const pub = p?.getTrackPublication(Track.Source.Microphone) as TrackPublication | undefined
    const track = pub?.audioTrack
    const el = ref.current
    if (el && track) {
      track.attach(el)
      return () => { track.detach(el) }
    }
  })
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return <audio ref={ref} autoPlay style={{ display: 'none' }} />
}

function CtrlButton({
  children,
  onClick,
  active,
  activeColor = 'var(--lcars-blue)',
  label,
}: {
  children: React.ReactNode
  onClick: () => void
  active: boolean
  activeColor?: string
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      style={{
        width: 52,
        height: 52,
        borderRadius: '50%',
        border: `1px solid ${active ? activeColor : 'rgba(153,204,255,0.3)'}`,
        background: active ? `${activeColor}22` : 'rgba(17,17,34,0.7)',
        color: active ? activeColor : '#cfd8ec',
        fontSize: '1.3rem',
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

const stage: React.CSSProperties = {
  // Full-screen overlay — the call takes over the viewport so the control bar
  // (mic / camera / flip / leave) is ALWAYS visible without needing the
  // fullscreen toggle. Previously CallStage rendered inline in the composer
  // slot with no height, which cramped the controls off-screen.
  position: 'fixed',
  inset: 0,
  zIndex: 1000,
  height: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--lcars-dark-bg)',
  paddingTop: 'env(safe-area-inset-top)',
}
const header: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0.5rem 1rem',
  borderBottom: '1px solid rgba(153,204,255,0.12)',
}
const grid: React.CSSProperties = {
  display: 'grid',
  gap: 8,
  padding: 8,
  flex: 1,
  minHeight: 200,
}
const tile: React.CSSProperties = {
  position: 'relative',
  borderRadius: 12,
  overflow: 'hidden',
  background: 'rgba(17,17,34,0.6)',
  border: '1px solid rgba(153,204,255,0.12)',
  minHeight: 120,
}
const tileLabel: React.CSSProperties = {
  position: 'absolute',
  bottom: 6,
  left: 6,
  right: 6,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  padding: '2px 8px',
  borderRadius: 8,
  background: 'rgba(0,0,0,0.5)',
  fontSize: '0.66rem',
  color: '#e8ecff',
}
const controls: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
  padding: '0.7rem 1rem',
  paddingBottom: 'max(0.7rem, env(safe-area-inset-bottom))',
  borderTop: '1px solid rgba(153,204,255,0.12)',
  background: 'rgba(10,10,20,0.9)',
}
const leaveBtn: React.CSSProperties = {
  padding: '0 1.1rem',
  height: 52,
  borderRadius: 999,
  border: 'none',
  background: 'var(--lcars-red)',
  color: '#fff',
  fontSize: '0.8rem',
  fontWeight: 700,
  letterSpacing: '0.04em',
  cursor: 'pointer',
}
const liveDot: React.CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: '50%',
  background: 'var(--lcars-green)',
  animation: 'lcars-heartbeat 2s ease-in-out infinite',
}
function iconPill(color: string): React.CSSProperties {
  return {
    width: 36,
    height: 32,
    borderRadius: 8,
    border: `1px solid ${color}`,
    background: 'transparent',
    color,
    fontSize: '0.9rem',
    cursor: 'pointer',
  }
}
