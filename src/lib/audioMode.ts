'use client'

/**
 * audioMode.ts — thin bridge to the native AudioMode plugin.
 *
 * Toggles Android into MODE_IN_COMMUNICATION for the duration of a LiveKit call
 * so WebRTC audio uses the VoIP path (HW echo-cancellation / AGC, low latency)
 * instead of the media path (choppy, tinny). No-op on the web. See the plugin
 * (android/.../AudioModePlugin.java) for the rationale.
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

interface AudioModePlugin {
  setCommunicationMode(options: { enabled: boolean; speakerphone?: boolean }): Promise<void>
}

const AudioMode = registerPlugin<AudioModePlugin>('AudioMode')

export async function setCommunicationMode(enabled: boolean, speakerphone = true): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await AudioMode.setCommunicationMode({ enabled, speakerphone })
  } catch {
    /* plugin unavailable — call still works, just on the media audio path */
  }
}
