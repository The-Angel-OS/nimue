'use client'

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export interface PickedVideoClip {
  uri: string
  name: string
  durationMs: number
  width: number
  height: number
  rotation: number
  isPortrait: boolean
  localStamp?: string
  thumbnailDataUrl?: string
  /** Optional per-clip caption rendered onto this clip */
  caption?: string
  /** Optional per-clip caption duration in seconds (undefined = use global default, 0 = full clip) */
  captionDurationSec?: number
  /** Optional per-clip mute toggle */
  mute?: boolean
}

export interface PickedAudioTrack {
  uri: string
  name: string
  durationMs: number
}

export interface ComposeOptions {
  clips: Array<{
    uri: string
    durationMs: number
    isPortrait: boolean
    caption?: string
    /** Per-clip caption duration in seconds (0 = full clip) */
    captionDurationSec?: number
    mute?: boolean
  }>
  title?: string
  subtitle?: string
  titlePosition?: 'top' | 'center' | 'bottom'
  titleMode?: 'first' | 'all'
  /** Title overlay duration in seconds (0 = full clip, default 5) */
  titleDurationSec?: number
  captionPosition?: 'bottom' | 'top'
  /** Default per-clip caption duration in seconds (0 = full clip, default 5) */
  captionDurationSec?: number
  resolution?: '1080p' | '4k'
  blurStrength?: 'soft' | 'medium' | 'heavy'
  originalVolume?: number
  soundtrackUri?: string
  soundtrackVolume?: number
  outputName?: string
}

export interface ComposeResult {
  contentUri: string
  displayName: string
  folder: string
  sizeBytes: number
  durationMs: number
  width: number
  height: number
}

export interface ComposeProgressEvent {
  progress: number
  state: 'composing' | 'saving'
}

interface VideoComposerPlugin {
  checkArchive(input:{id:string}):Promise<{title:string;author:string}>
  trashSources(input:{output:string;clips:Array<{uri:string;localStamp:string}>}):Promise<{confirmed:boolean}>
  pickVideos(): Promise<{ clips: PickedVideoClip[]; cancelled: boolean }>
  pickAudio(): Promise<Partial<PickedAudioTrack> & { cancelled: boolean }>
  compose(options: ComposeOptions): Promise<ComposeResult>
  cancelCompose(): Promise<void>
  shareVideo(options: { contentUri: string }): Promise<void>
  addListener(
    eventName: 'composeProgress',
    listenerFunc: (event: ComposeProgressEvent) => void,
  ): Promise<PluginListenerHandle>
}

export const VideoComposer = registerPlugin<VideoComposerPlugin>('VideoComposer')

export function isNativeVideoComposerAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export async function pickVideoClips(): Promise<PickedVideoClip[]> {
  if (!isNativeVideoComposerAvailable()) {
    throw new Error('Video Stitcher runs natively on Android (Media3 hardware pipeline).')
  }
  const res = await VideoComposer.pickVideos()
  if (res.cancelled || !Array.isArray(res.clips)) return []
  return res.clips
}

export async function pickSoundtrackAudio(): Promise<PickedAudioTrack | null> {
  if (!isNativeVideoComposerAvailable()) {
    throw new Error('Audio picker runs natively on Android.')
  }
  const res = await VideoComposer.pickAudio()
  if (res.cancelled || !res.uri) return null
  return {
    uri: res.uri,
    name: res.name || 'soundtrack.mp3',
    durationMs: Number(res.durationMs || 0),
  }
}

export async function composeVideoSequence(options: ComposeOptions): Promise<ComposeResult> {
  if (!isNativeVideoComposerAvailable()) {
    throw new Error('Video Stitcher runs natively on Android.')
  }
  return VideoComposer.compose(options)
}

export async function cancelVideoCompose(): Promise<void> {
  if (!isNativeVideoComposerAvailable()) return
  await VideoComposer.cancelCompose()
}

export async function shareComposedVideo(contentUri: string): Promise<void> {
  if (!isNativeVideoComposerAvailable()) return
  await VideoComposer.shareVideo({ contentUri })
}

export async function onComposeProgress(
  cb: (event: ComposeProgressEvent) => void,
): Promise<PluginListenerHandle | null> {
  if (!isNativeVideoComposerAvailable()) return null
  return VideoComposer.addListener('composeProgress', cb)
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00'
  const totalSec = Math.round(ms / 1000)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
