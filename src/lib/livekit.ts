/**
 * livekit.ts — Nimue's voice client.
 *
 * Core already mints LiveKit tokens (POST /api/livekit/token) from the node's
 * per-server credentials, scoped to a tenant-space-channel room and gated by
 * space membership. Nimue just fetches a token and joins the room with the mic.
 *
 * Fail-soft by design: a node without LiveKit configured returns 503 — we
 * surface that as `unconfigured` so the UI can say "Voice unavailable on this
 * node" instead of erroring. Voice is a signed-in feature (the endpoint needs
 * auth + membership), consistent with Nimue's progressive-access model.
 *
 * @see angels-os/src/endpoints/livekit-token.ts
 */
import {
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type Participant,
  type TrackPublication,
} from 'livekit-client'
import { apiFetch } from './payload-client'

export type VoiceErrorReason = 'unauthenticated' | 'forbidden' | 'unconfigured' | 'mic_denied' | 'failed'

/**
 * Carries a friendly `reason` (for UI text) AND the real underlying detail (for
 * the error log), so a connect failure is never reduced to an opaque "failed".
 */
export class VoiceError extends Error {
  reason: VoiceErrorReason
  /** Which step failed — helps triage token vs. media vs. transport. */
  stage: 'token' | 'connect' | 'mic'
  constructor(reason: VoiceErrorReason, stage: VoiceError['stage'], message: string, cause?: unknown) {
    super(message)
    this.name = 'VoiceError'
    this.reason = reason
    this.stage = stage
    if (cause instanceof Error && cause.stack) this.stack = `${this.stack}\nCaused by: ${cause.stack}`
  }
}

export interface VoiceToken {
  token: string
  url: string
  roomName: string
}

/** Ask Core for a join token for this channel's voice room. */
export async function getVoiceToken(spaceId: string, channelSlug: string): Promise<VoiceToken> {
  let res: Response
  try {
    res = await apiFetch('/api/livekit/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId, channelSlug }),
    })
  } catch (e) {
    throw new VoiceError('failed', 'token', `Token request failed to send: ${describe(e)}`, e)
  }
  if (res.status === 401) throw new VoiceError('unauthenticated', 'token', 'Not authenticated for voice token')
  if (res.status === 403) throw new VoiceError('forbidden', 'token', 'Not a member of this space')
  if (res.status === 503) throw new VoiceError('unconfigured', 'token', 'LiveKit not configured on this node')
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.token || !data?.url) {
    throw new VoiceError('failed', 'token', `Token endpoint returned ${res.status}: ${data?.error || 'no token/url'}`)
  }
  return { token: data.token, url: data.url, roomName: data.roomName }
}

/**
 * Connect to a voice room and publish the mic. Returns the live Room.
 * Distinguishes a transport/connect failure from a mic-permission denial so the
 * log says WHICH one — the common Capacitor-WebView getUserMedia gotcha shows up
 * here as `mic_denied`.
 */
export async function joinVoiceRoom(t: VoiceToken): Promise<Room> {
  const room = new Room({
    adaptiveStream: true,
    dynacast: true,
    // Scratchy voice on a mobile/lossy link is usually packet loss + raw capture.
    // RED (redundant audio encoding) masks loss; the capture flags clean the
    // signal at the source. DTX off keeps the stream continuous (some WebViews
    // click on DTX resume).
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    publishDefaults: {
      red: true,
      dtx: false,
      // Cap published video framerate — a very-high-FPS stream forces both peers'
      // WebViews to composite every frame, and that paint load compounds the
      // main-thread contention that was starving audio playout. 24fps is smooth.
      videoEncoding: { maxFramerate: 24, maxBitrate: 1_500_000 },
    },
  })
  try {
    await room.connect(t.url, t.token)
  } catch (e) {
    await room.disconnect().catch(() => {})
    throw new VoiceError('failed', 'connect', `Room connect failed (${t.url}): ${describe(e)}`, e)
  }
  try {
    await room.localParticipant.setMicrophoneEnabled(true)
  } catch (e) {
    await room.disconnect().catch(() => {})
    const denied = /denied|permission|NotAllowed|NotFound/i.test(describe(e))
    throw new VoiceError(denied ? 'mic_denied' : 'failed', 'mic', `Mic enable failed: ${describe(e)}`, e)
  }
  return room
}

const describe = (e: unknown): string =>
  e instanceof Error ? e.message || e.name : typeof e === 'string' ? e : String(e)

/** Count of remote participants currently in the room (for a presence pill). */
export function peerCount(room: Room): number {
  return room.remoteParticipants.size
}

/**
 * Toggle the local camera. Returns the new enabled state. The first enable
 * triggers the WebView getUserMedia(video) → native CAMERA permission prompt
 * (handled in MainActivity). Throws VoiceError('mic_denied') on a denied cam so
 * the UI can surface "camera blocked" distinctly.
 */
export async function setCameraEnabled(room: Room, enabled: boolean): Promise<boolean> {
  try {
    await room.localParticipant.setCameraEnabled(enabled)
    return enabled
  } catch (e) {
    const denied = /denied|permission|NotAllowed|NotFound/i.test(describe(e))
    throw new VoiceError(denied ? 'mic_denied' : 'failed', 'mic', `Camera toggle failed: ${describe(e)}`, e)
  }
}

// Which camera the local video is currently using. Tracked so the flip toggles
// front↔rear deterministically (facingMode is the reliable lever on mobile;
// deviceId enumeration is the desktop/fallback path).
let currentFacing: 'user' | 'environment' = 'user'

/** Flip between front/back camera (no-op if only one camera). */
export async function switchCamera(room: Room): Promise<void> {
  const pub = room.localParticipant.getTrackPublication(Track.Source.Camera)
  const track = pub?.videoTrack
  if (!track) return
  const nextFacing: 'user' | 'environment' = currentFacing === 'user' ? 'environment' : 'user'
  // Preferred: facingMode — on Android/iOS this reliably picks the other lens.
  try {
    await track.restartTrack({ facingMode: nextFacing })
    currentFacing = nextFacing
    return
  } catch {
    /* facingMode unsupported here — fall back to deviceId enumeration */
  }
  try {
    const devices = await Room.getLocalDevices('videoinput')
    if (devices.length < 2) return
    const current = track.mediaStreamTrack.getSettings().deviceId
    const next = devices.find((d) => d.deviceId !== current) ?? devices[0]
    await track.restartTrack({ deviceId: { exact: next.deviceId } })
    currentFacing = nextFacing
  } catch {
    /* single camera / restart unsupported — leave as is */
  }
}

/** A normalized view of a participant for the call grid. */
export interface ParticipantView {
  identity: string
  name: string
  isLocal: boolean
  isSpeaking: boolean
  audioLevel: number
  micEnabled: boolean
  /** The camera video track publication, if publishing video. */
  cameraPub?: TrackPublication
}

function micOn(p: Participant): boolean {
  const pub = p.getTrackPublication(Track.Source.Microphone)
  return Boolean(pub && !pub.isMuted && pub.track)
}

/** Snapshot every participant (local first) for rendering the call grid. */
export function participantViews(room: Room): ParticipantView[] {
  const toView = (p: Participant, isLocal: boolean): ParticipantView => ({
    identity: p.identity,
    name: p.name || p.identity,
    isLocal,
    isSpeaking: p.isSpeaking,
    audioLevel: p.audioLevel,
    micEnabled: micOn(p),
    cameraPub: p.getTrackPublication(Track.Source.Camera),
  })
  return [
    toView(room.localParticipant, true),
    ...Array.from(room.remoteParticipants.values()).map((p) => toView(p, false)),
  ]
}

export { Room, RoomEvent, Track }
export type { RemoteParticipant, Participant, TrackPublication }
