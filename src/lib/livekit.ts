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
import { Room, RoomEvent, type RemoteParticipant } from 'livekit-client'
import { apiFetch } from './payload-client'

export type VoiceError = 'unauthenticated' | 'forbidden' | 'unconfigured' | 'failed'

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
  } catch {
    throw 'failed' as VoiceError
  }
  if (res.status === 401) throw 'unauthenticated' as VoiceError
  if (res.status === 403) throw 'forbidden' as VoiceError
  if (res.status === 503) throw 'unconfigured' as VoiceError
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.token || !data?.url) throw 'failed' as VoiceError
  return { token: data.token, url: data.url, roomName: data.roomName }
}

/**
 * Connect to a voice room and publish the mic. Returns the live Room.
 * Caller wires RoomEvent handlers for participant/connection UI, then
 * `room.disconnect()` to leave.
 */
export async function joinVoiceRoom(t: VoiceToken): Promise<Room> {
  const room = new Room({ adaptiveStream: true, dynacast: true })
  await room.connect(t.url, t.token)
  await room.localParticipant.setMicrophoneEnabled(true)
  return room
}

/** Count of remote participants currently in the room (for a presence pill). */
export function peerCount(room: Room): number {
  return room.remoteParticipants.size
}

export { Room, RoomEvent }
export type { RemoteParticipant }
