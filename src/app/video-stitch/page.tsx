'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { PortalRibbon } from '@/components/PortalRibbon'
import {
  VideoComposer,
  cancelVideoCompose,
  composeVideoSequence,
  formatDuration,
  formatFileSize,
  isNativeVideoComposerAvailable,
  onComposeProgress,
  pickSoundtrackAudio,
  pickVideoClips,
  shareComposedVideo,
  type ComposeResult,
  type PickedAudioTrack,
  type PickedVideoClip,
} from '@/lib/videoComposer'

import {StitchProject,plannedClips} from '@/components/StitchProject'
import {StitchJournal} from '@/components/StitchJournal'
import {dailyDraft,localDay,cleanupList,historyRows,recordStitch,saveRow,youtubeId,type Stitch} from '@/lib/stitchLedger'

export default function VideoStitchPage() {
  const [history,setHistory]=useState<Stitch[]>([])
  useEffect(()=>{try {setHistory(historyRows())}catch{setError('Unable to read stitch history on this device.')}},[])
  const priorClips = new Map<string, Stitch>()
  for (const row of history) {
    for (const clip of row.clips) {
      const key = clip.localStamp || clip.uri
      if (!priorClips.has(key)) priorClips.set(key, row)
    }
  }
  const [clips, setClips] = useState<PickedVideoClip[]>([])
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [titlePosition, setTitlePosition] = useState<'top' | 'center' | 'bottom'>('bottom')
  const [titleMode, setTitleMode] = useState<'first' | 'all'>('first')
  const [titleDurationSec, setTitleDurationSec] = useState<number>(5)
  const [captionPosition, setCaptionPosition] = useState<'bottom' | 'top'>('bottom')
  const [captionDurationSec, setCaptionDurationSec] = useState<number>(5)
  const [resolution, setResolution] = useState<'1080p' | '4k'>('4k')
  const [blurStrength, setBlurStrength] = useState<'soft' | 'medium' | 'heavy'>('medium')
  const [originalVolume, setOriginalVolume] = useState(100)
  const [soundtrack, setSoundtrack] = useState<PickedAudioTrack | null>(null)
  const [soundtrackVolume, setSoundtrackVolume] = useState(35)
  const [outputName, setOutputName] = useState('')

  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressState, setProgressState] = useState<'idle' | 'composing' | 'saving'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ComposeResult | null>(null)
  const [isNative, setIsNative] = useState(true)

  useEffect(() => {
    setIsNative(isNativeVideoComposerAvailable())
    let handle: { remove: () => Promise<void> } | null = null
    onComposeProgress((ev) => {
      setProgress(ev.progress)
      setProgressState(ev.state)
    })
      .then((h) => {
        handle = h
      })
      .catch(() => {})
    return () => {
      void handle?.remove()
    }
  }, [])

  const totalDurationMs = useMemo(
    () => clips.reduce((acc, c) => acc + (c.durationMs || 0), 0),
    [clips],
  )
  const portraitCount = useMemo(() => clips.filter((c) => c.isPortrait).length, [clips])

  async function handleAddClips() {
    setError(null)
    try {
      const picked = await pickVideoClips()
      if (picked.length > 0) {
        setClips((prev) => [...prev, ...picked])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function handlePickSoundtrack() {
    setError(null)
    try {
      const track = await pickSoundtrackAudio()
      if (track) setSoundtrack(track)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function moveClip(index: number, delta: -1 | 1) {
    setClips((prev) => {
      const target = index + delta
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      copy.splice(target, 0, item)
      return copy
    })
  }

  function updateClip(index: number, patch: Partial<PickedVideoClip>) {
    setClips((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  }

  function removeClip(index: number) {
    setClips((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleCompose() {
    if (clips.length === 0) {
      setError('Add at least one video clip first.')
      return
    }
    setBusy(true)
    setError(null)
    setResult(null)
    setProgress(0)
    setProgressState('composing')
    try {
      const out = await composeVideoSequence({
        clips: clips.map((c) => ({
          uri: c.uri,
          durationMs: c.durationMs,
          isPortrait: c.isPortrait,
          caption: c.caption?.trim() || '',
          captionDurationSec:
            c.captionDurationSec !== undefined ? c.captionDurationSec : captionDurationSec,
          mute: Boolean(c.mute),
        })),
        title: title.trim(),
        subtitle: subtitle.trim(),
        titlePosition,
        titleMode,
        titleDurationSec,
        captionPosition,
        captionDurationSec,
        resolution,
        blurStrength,
        originalVolume: originalVolume / 100,
        soundtrackUri: soundtrack?.uri || '',
        soundtrackVolume: soundtrack ? soundtrackVolume / 100 : 0,
        outputName: outputName.trim(),
      })
      setResult(out)
      try {setHistory(recordStitch(out,clips))}
      catch {setError('Video saved, but history could not be saved. Keep the originals.')}
      setProgress(100)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setProgressState('idle')
    }
  }

  async function handleCancel() {
    await cancelVideoCompose()
    setBusy(false)
    setProgressState('idle')
  }

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: '#05070c',
        color: '#f2f4f8',
        paddingBottom: 96,
      }}
    >
      <PortalRibbon backHref="/" backLabel="HOME" />
      {!!history.length && <details style={{margin:'0 16px',padding:'12px 14px',background:'#122238',borderRadius:16}}>
        <summary style={{cursor:'pointer',fontWeight:750}}>Stitch history · {history.length} on this device</summary>
        <p style={{fontSize:13}}>Sharing opens the upload app. After YouTube finishes processing, paste its link here and check playback before cleaning up.</p>
        {history.map(row=><StitchReview key={row.output.contentUri} row={row} apply={cuts=>{
          if(busy)throw Error('Wait for the current export to finish.')
          const next=plannedClips(row,cuts,clips)
          setClips(next)
          setResult(null)
          setOutputName('Recut-'+Date.now())
          setError(null)
        }} all={history} update={setHistory} busy={busy}/>)}
      </details>}

      <div style={{ maxWidth: 640, margin: '0 auto', padding: '14px 14px 32px' }}>
        {/* Header banner */}
        <div
          style={{
            border: '1px solid rgba(255, 179, 71, 0.35)',
            borderLeft: '6px solid var(--lcars-amber, #ffb347)',
            borderRadius: 12,
            background: 'rgba(255, 179, 71, 0.07)',
            padding: '12px 14px',
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.08em', color: '#ffb347' }}>
            ON-DEVICE HARDWARE VIDEO COMPOSITOR
          </div>
          <div style={{ fontSize: 12, color: '#c4cad6', marginTop: 4, lineHeight: 1.45 }}>
            Link portrait &amp; landscape shots right on your phone. Portrait clips automatically get
            a zoomed, blurred 16:9 background. Landscape clips stay crisp 16:9. Saves straight to{' '}
            <code style={{ color: '#9ad0ff' }}>Movies/Nimue/</code>.
          </div>
        </div>

        {!isNative && (
          <div
            style={{
              border: '1px solid rgba(255, 120, 120, 0.45)',
              background: 'rgba(255, 80, 80, 0.12)',
              borderRadius: 10,
              padding: '10px 12px',
              fontSize: 12,
              marginBottom: 14,
            }}
          >
            Web preview mode — open this screen inside the Nimue Android app to pick clips and
            render with Media3 hardware acceleration.
          </div>
        )}

        {/* Section 1: Clips */}
        <section
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            background: '#0d111b',
            padding: 14,
            marginBottom: 14,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: '#9ad0ff' }}>
                1. CLIPS ({clips.length})
              </div>
              {clips.length > 0 && (
                <div style={{ fontSize: 11, color: '#9aa4b5', marginTop: 2 }}>
                  Total {formatDuration(totalDurationMs)} · {portraitCount} portrait (blur bg) ·{' '}
                  {clips.length - portraitCount} landscape
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleAddClips}
              style={{
                background: 'var(--lcars-amber, #ffb347)',
                color: '#05070c',
                border: 'none',
                borderRadius: 999,
                padding: '9px 16px',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: '0.06em',
                cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              + ADD CLIPS
            </button>
          </div>

          {clips.length === 0 ? (
            <div
              style={{
                border: '1px dashed rgba(255,255,255,0.18)',
                borderRadius: 10,
                padding: '22px 14px',
                textAlign: 'center',
                color: '#8f99ab',
                fontSize: 12,
              }}
            >
              Tap <strong>+ ADD CLIPS</strong> to pick 2 or more videos from your S23 Gallery.
              Multi-select is supported!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {clips.map((clip, idx) => (
                <div
                  key={`${clip.uri}-${idx}`}
                  style={{
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 10,
                    background: '#131926',
                    padding: 10,
                  }}
                >
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    {clip.thumbnailDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={clip.thumbnailDataUrl}
                        alt={clip.name}
                        style={{
                          width: 60,
                          height: 44,
                          objectFit: 'cover',
                          borderRadius: 6,
                          background: '#000',
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 60,
                          height: 44,
                          borderRadius: 6,
                          background: '#1f293b',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 16,
                          flexShrink: 0,
                        }}
                      >
                        🎬
                      </div>
                    )}

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {idx + 1}. {clip.name}
                      </div>
                      {priorClips.has(clip.localStamp || clip.uri) && (
                        <div style={{ color: '#ffce86', fontSize: 12 }}>
                          Previously used in {priorClips.get(clip.localStamp || clip.uri)?.output.displayName}
                        </div>
                      )}
                      <div style={{ fontSize: 11, color: '#9aa4b5', marginTop: 2 }}>
                        {clip.width}×{clip.height} · {formatDuration(clip.durationMs)}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateClip(idx, { isPortrait: !clip.isPortrait })}
                          style={{
                            fontSize: 10,
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: 999,
                            border: 'none',
                            background: clip.isPortrait
                              ? 'rgba(186, 148, 255, 0.25)'
                              : 'rgba(104, 211, 145, 0.2)',
                            color: clip.isPortrait ? '#d4b8ff' : '#8ef0b2',
                            cursor: 'pointer',
                          }}
                        >
                          {clip.isPortrait ? 'PORTRAIT · BLUR BG' : 'LANDSCAPE · 16:9'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => updateClip(idx, { mute: !clip.mute })}
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 999,
                            border: '1px solid rgba(255,255,255,0.16)',
                            background: clip.mute ? 'rgba(255,99,99,0.22)' : 'transparent',
                            color: clip.mute ? '#ff9999' : '#c4cad6',
                            cursor: 'pointer',
                          }}
                        >
                          {clip.mute ? '🔇 MUTED' : '🔊 AUDIO'}
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() => moveClip(idx, -1)}
                        style={miniBtnStyle(idx === 0)}
                        aria-label="Move up"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === clips.length - 1}
                        onClick={() => moveClip(idx, 1)}
                        style={miniBtnStyle(idx === clips.length - 1)}
                        aria-label="Move down"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removeClip(idx)}
                        style={{ ...miniBtnStyle(false), color: '#ff8a8a' }}
                        aria-label="Remove clip"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Per-clip caption input */}
                  <input
                    type="text"
                    disabled={busy}
                    value={clip.caption || ''}
                    onChange={(e) => updateClip(idx, { caption: e.target.value })}
                    placeholder={`Optional caption for clip ${idx + 1} (e.g., "Clearwater Pier")`}
                    style={{
                      ...inputStyle,
                      marginTop: 8,
                      fontSize: 12,
                      padding: '7px 10px',
                    }}
                  />
                  {(clip.caption || '').trim().length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        flexWrap: 'wrap',
                        marginTop: 6,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#9aa4b5',
                          letterSpacing: '0.06em',
                          marginRight: 2,
                        }}
                      >
                        SHOW FOR:
                      </span>
                      {(
                        [
                          [undefined, `AUTO (${captionDurationSec === 0 ? 'FULL' : `${captionDurationSec}s`})`],
                          [3, '3s'],
                          [5, '5s'],
                          [8, '8s'],
                          [12, '12s'],
                          [0, 'FULL'],
                        ] as Array<[number | undefined, string]>
                      ).map(([sec, lbl]) => {
                        const active = clip.captionDurationSec === sec
                        return (
                          <button
                            key={lbl}
                            type="button"
                            disabled={busy}
                            onClick={() => updateClip(idx, { captionDurationSec: sec })}
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              padding: '3px 8px',
                              borderRadius: 999,
                              border: active
                                ? '1px solid #ffb347'
                                : '1px solid rgba(255,255,255,0.16)',
                              background: active ? 'rgba(255,179,71,0.22)' : 'transparent',
                              color: active ? '#ffb347' : '#c4cad6',
                              cursor: busy ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {lbl}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 2: Title & Caption Controls */}
        <section
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            background: '#0d111b',
            padding: 14,
            marginBottom: 14,
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.08em',
              color: '#d4b8ff',
              marginBottom: 10,
            }}
          >
            2. TITLE &amp; CAPTION OVERLAYS
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              type="text"
              disabled={busy}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Video Title (optional, e.g. Weekend Road Trip)"
              style={inputStyle}
            />
            <input
              type="text"
              disabled={busy}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Subtitle / Date / Location (optional)"
              style={inputStyle}
            />

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              <div style={{ flex: 1, minWidth: 140 }}>
                <div style={labelStyle}>TITLE POSITION</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['top', 'center', 'bottom'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      disabled={busy}
                      onClick={() => setTitlePosition(pos)}
                      style={pillToggleStyle(titlePosition === pos)}
                    >
                      {pos.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 140 }}>
                <div style={labelStyle}>SHOW TITLE ON</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(
                    [
                      ['first', '1ST CLIP'],
                      ['all', 'ALL CLIPS'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={busy}
                      onClick={() => setTitleMode(val)}
                      style={pillToggleStyle(titleMode === val)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={labelStyle}>TITLE DURATION</div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {(
                    [
                      [3, '3S'],
                      [5, '5S'],
                      [8, '8S'],
                      [12, '12S'],
                      [0, 'FULL'],
                    ] as const
                  ).map(([sec, lbl]) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={busy}
                      onClick={() => setTitleDurationSec(sec)}
                      style={pillToggleStyle(titleDurationSec === sec)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={labelStyle}>CAPTION DURATION (DEFAULT)</div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {(
                    [
                      [3, '3S'],
                      [5, '5S'],
                      [8, '8S'],
                      [12, '12S'],
                      [0, 'FULL'],
                    ] as const
                  ).map(([sec, lbl]) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={busy}
                      onClick={() => setCaptionDurationSec(sec)}
                      style={pillToggleStyle(captionDurationSec === sec)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 4 }}>
              <div style={labelStyle}>PER-CLIP CAPTION POSITION</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['bottom', 'top'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    disabled={busy}
                    onClick={() => setCaptionPosition(pos)}
                    style={pillToggleStyle(captionPosition === pos)}
                  >
                    {pos.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Optional Soundtrack */}
        <section
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            background: '#0d111b',
            padding: 14,
            marginBottom: 14,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: '#8ef0b2' }}>
              3. SOUNDTRACK &amp; AUDIO MIX
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {soundtrack && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSoundtrack(null)}
                  style={{
                    background: 'rgba(255,99,99,0.18)',
                    color: '#ff9b9b',
                    border: 'none',
                    borderRadius: 999,
                    padding: '6px 10px',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  CLEAR
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handlePickSoundtrack}
                style={{
                  background: 'rgba(142, 240, 178, 0.2)',
                  color: '#8ef0b2',
                  border: '1px solid rgba(142, 240, 178, 0.45)',
                  borderRadius: 999,
                  padding: '6px 12px',
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                ♪ {soundtrack ? 'CHANGE AUDIO' : 'PICK AUDIO'}
              </button>
            </div>
          </div>

          {soundtrack ? (
            <div
              style={{
                background: '#131926',
                borderRadius: 8,
                padding: '8px 10px',
                fontSize: 12,
                marginBottom: 10,
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                🎵 {soundtrack.name}
              </span>
              <span style={{ color: '#9aa4b5', flexShrink: 0 }}>
                {formatDuration(soundtrack.durationMs)}
              </span>
            </div>
          ) : (
            <div style={{ fontSize: 11, color: '#8f99ab', marginBottom: 10 }}>
              Optional — pick an MP3, M4A, or WAV track. Loops/trims automatically to video length.
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ fontSize: 12, color: '#c4cad6' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span>Original Clip Audio</span>
                <strong style={{ color: '#fff' }}>{originalVolume}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                disabled={busy}
                value={originalVolume}
                onChange={(e) => setOriginalVolume(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </label>

            {soundtrack && (
              <label style={{ fontSize: 12, color: '#c4cad6' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                  <span>Soundtrack Music Volume</span>
                  <strong style={{ color: '#8ef0b2' }}>{soundtrackVolume}%</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={busy}
                  value={soundtrackVolume}
                  onChange={(e) => setSoundtrackVolume(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </label>
            )}
          </div>
        </section>

        {/* Section 4: Export Settings */}
        <section
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            background: '#0d111b',
            padding: 14,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              letterSpacing: '0.08em',
              color: '#ffb347',
              marginBottom: 10,
            }}
          >
            4. OUTPUT QUALITY
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ flex: 1, minWidth: 145 }}>
              <div style={labelStyle}>RESOLUTION</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setResolution('1080p')}
                  style={pillToggleStyle(resolution === '1080p')}
                >
                  1080P (H.264)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setResolution('4k')}
                  style={pillToggleStyle(resolution === '4k')}
                >
                  4K UHD (HEVC)
                </button>
              </div>
            </div>

            <div style={{ flex: 1, minWidth: 145 }}>
              <div style={labelStyle}>PORTRAIT BLUR</div>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['soft', 'medium', 'heavy'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    disabled={busy}
                    onClick={() => setBlurStrength(b)}
                    style={pillToggleStyle(blurStrength === b)}
                  >
                    {b.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <input
            type="text"
            disabled={busy}
            value={outputName}
            onChange={(e) => setOutputName(e.target.value)}
            placeholder="Output filename prefix (optional, e.g. RoadTrip)"
            style={inputStyle}
          />
        </section>

        {/* Action & Progress */}
        {busy ? (
          <div
            style={{
              border: '1px solid rgba(255, 179, 71, 0.45)',
              borderRadius: 12,
              background: '#131926',
              padding: 14,
              marginBottom: 14,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
              <span>
                {progressState === 'saving' ? 'Saving to Movies/Nimue…' : 'Composing on S23 GPU…'}
              </span>
              <span style={{ color: '#ffb347' }}>{progress}%</span>
            </div>
            <div
              style={{
                height: 10,
                background: 'rgba(255,255,255,0.12)',
                borderRadius: 999,
                overflow: 'hidden',
                marginTop: 10,
              }}
            >
              <div
                style={{
                  width: `${Math.max(4, progress)}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #ffb347, #ff8c42)',
                  transition: 'width 200ms ease',
                }}
              />
            </div>
            <button
              type="button"
              onClick={handleCancel}
              style={{
                marginTop: 12,
                width: '100%',
                padding: '10px 14px',
                borderRadius: 999,
                border: '1px solid rgba(255,120,120,0.5)',
                background: 'rgba(255,90,90,0.15)',
                color: '#ff9b9b',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: '0.06em',
                cursor: 'pointer',
              }}
            >
              CANCEL EXPORT
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleCompose}
            style={{
              width: '100%',
              padding: '15px 18px',
              borderRadius: 999,
              border: 'none',
              background:
                clips.length === 0
                  ? 'rgba(255,255,255,0.12)'
                  : 'linear-gradient(90deg, #ffb347, #ff9933)',
              color: clips.length === 0 ? '#778196' : '#05070c',
              fontSize: 14,
              fontWeight: 900,
              letterSpacing: '0.08em',
              cursor: clips.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            🎬 STITCH {clips.length > 0 ? `${clips.length} CLIP${clips.length === 1 ? '' : 'S'}` : 'VIDEO'} &amp; SAVE TO GALLERY
          </button>
        )}

        {error && (
          <div
            style={{
              marginTop: 12,
              border: '1px solid rgba(255, 100, 100, 0.5)',
              background: 'rgba(255, 70, 70, 0.14)',
              borderRadius: 10,
              padding: '10px 12px',
              fontSize: 12,
              color: '#ffb0b0',
            }}
          >
            {error}
          </div>
        )}

        {result && (
          <div
            style={{
              marginTop: 14,
              border: '1px solid rgba(142, 240, 178, 0.45)',
              background: 'rgba(142, 240, 178, 0.1)',
              borderRadius: 12,
              padding: 14,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: '#8ef0b2' }}>
              ✓ SAVED TO GALLERY ({result.folder})
            </div>
            <div style={{ fontSize: 12, color: '#e2e8f0', marginTop: 6 }}>
              <strong>{result.displayName}</strong>
              <br />
              {result.width}×{result.height} · {formatDuration(result.durationMs)} ·{' '}
              {formatFileSize(result.sizeBytes)}
            </div>
            <button
              type="button"
              onClick={() => void shareComposedVideo(result.contentUri)}
              style={{
                marginTop: 10,
                width: '100%',
                padding: '11px 14px',
                borderRadius: 999,
                border: 'none',
                background: '#8ef0b2',
                color: '#05070c',
                fontSize: 12,
                fontWeight: 900,
                letterSpacing: '0.07em',
                cursor: 'pointer',
              }}
            >
              📤 SHARE / UPLOAD TO YOUTUBE OR PHOTOS
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: '#131926',
  color: '#f2f4f8',
  border: '1px solid rgba(255,255,255,0.16)',
  borderRadius: 8,
  padding: '9px 11px',
  fontSize: 13,
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  letterSpacing: '0.08em',
  color: '#9aa4b5',
  marginBottom: 4,
}

function pillToggleStyle(active: boolean): React.CSSProperties {
  return {
    flex: 1,
    padding: '7px 8px',
    borderRadius: 8,
    border: active ? '1px solid #ffb347' : '1px solid rgba(255,255,255,0.14)',
    background: active ? 'rgba(255, 179, 71, 0.22)' : '#131926',
    color: active ? '#ffd08a' : '#b7c0d0',
    fontSize: 11,
    fontWeight: 800,
    cursor: 'pointer',
  }
}

function miniBtnStyle(disabled: boolean): React.CSSProperties {
  return {
    width: 28,
    height: 24,
    borderRadius: 6,
    border: '1px solid rgba(255,255,255,0.14)',
    background: '#0d111b',
    color: disabled ? '#4c5566' : '#e2e8f0',
    fontSize: 12,
    fontWeight: 800,
    cursor: disabled ? 'not-allowed' : 'pointer',
  }
}


function StitchReview({row,all,update,busy,apply}:{apply:(cuts:{index:number;keep:boolean}[])=>void;row:Stitch;all:Stitch[];update:(rows:Stitch[])=>void;busy:boolean}) {
  const [url,setUrl]=useState('')
  const [proof,setProof]=useState<{id:string;title:string;author:string}>()
  const [working,setWorking]=useState(false)
  const [notice,setNotice]=useState('')
  const [reviewed,setReviewed]=useState(false)
  const [day,setDay]=useState(()=>localDay(row.at))
  const draft=dailyDraft(row,day)
  const locked=working||busy
  const sources=cleanupList(row,all)
  const archive=row.archive||proof
  async function run(action:()=>Promise<void>){
    setWorking(true);setNotice('')
    try{await action()}catch(e){setNotice(e instanceof Error?e.message:'Could not complete this action.')}
    finally{setWorking(false)}
  }
  const actionStyle:React.CSSProperties={background:'#a8d8ff',color:'#0c1321',borderRadius:12,padding:12,minHeight:44,fontWeight:700}
  return <details style={{padding:'14px 0',borderTop:'1px solid #435670',overflowWrap:'anywhere'}}>
    <summary>{row.output.displayName} · {row.clips.length} clips · {formatDuration(row.output.durationMs)}
      <div style={{fontSize:13,color:'#b7dcff'}}>{new Date(row.at).toLocaleString()} · {row.trashedAt?'Android cleanup approved':row.archive?'Playback verified':'Keep originals'}</div>
    </summary>
    <div style={{display:'grid',gap:10,marginTop:10}}>
      <StitchProject apply={apply} busy={busy} key={row.output.contentUri} row={row}/>
      <ol style={{paddingLeft:20,fontSize:13}}>{row.clips.map((c,i)=><li key={i}>{c.name} · {formatDuration(c.durationMs)}</li>)}</ol>
      <button style={actionStyle} disabled={locked} onClick={()=>void run(()=>shareComposedVideo(row.output.contentUri))}>Share combined video</button>
      {!row.archive && <>
        <input style={inputStyle} aria-label="YouTube link" placeholder="Paste YouTube link" value={url} disabled={locked}
          onChange={e=>{setUrl(e.target.value);setProof(undefined);setReviewed(false)}}/>
        <button style={actionStyle} disabled={locked} onClick={()=>void run(async()=>{
          const id=youtubeId(url)
          if(!id)throw Error('Use a YouTube watch or youtu.be link.')
          setProof({id,...await VideoComposer.checkArchive({id})})
        })}>Check YouTube link</button>
      </>}
      {archive && <a style={{color:'#a8d8ff'}} target="_blank" rel="noopener noreferrer"
        href={'https://www.youtube.com/watch?v='+archive.id} onClick={()=>setReviewed(true)}>Play {archive.title} · {archive.author} ↗</a>}
      {proof && !row.archive && <>
        <small>Check this is your upload. Confirm the full duration and the first and last clips. A link alone cannot prove the videos match.</small>
        <button style={actionStyle} disabled={locked||!reviewed} onClick={()=>void run(async()=>{
          update(saveRow({...row,archive:{...proof,verifiedAt:Date.now()}}))
        })}>I verified the full stitch plays on YouTube</button>
      </>}
      {row.archive && <>
        <label>Photo day on this device
          <input type="date" style={inputStyle} value={day} onChange={e=>setDay(e.target.value)}/>
        </label>
        <small>Starts with the export date. Check the day and active portal. Review the YouTube link in Leo before sending.</small>
        <StitchJournal day={day} archive={row.archive}/>
        {draft && <a style={{...actionStyle,textAlign:'center'}} href={'/leo?draft='+encodeURIComponent(draft)}>Draft this day with Leo</a>}
      </>}
      {row.archive && !row.trashedAt && <>
        <button disabled={locked} onClick={()=>{setUrl('');setProof(undefined);setReviewed(false);update(saveRow({...row,archive:undefined}))}}>Unlink if this is the wrong upload</button>
        {sources.length ? <>
          <small>Android will ask to move only these local originals to trash. The combined export stays. Muted audio and original quality may be lost. Check backup settings in Google Photos before approving.</small>
          <button style={{...actionStyle,background:'#ffb979'}} disabled={locked} onClick={()=>void run(async()=>{
            const saved=row.archive!
            const current=await VideoComposer.checkArchive({id:saved.id})
            if(current.title!==saved.title || current.author!==saved.author)throw Error('Upload details changed. Verify again.')
            const latest=historyRows()
            const match=latest.find(s=>s.output.contentUri===row.output.contentUri)
            if(!match || match.archive?.id!==saved.id || JSON.stringify(cleanupList(match,latest))!==JSON.stringify(sources))
              throw Error('Stitch history changed. Reopen before cleanup.')
            const result=await VideoComposer.trashSources({output:row.output.contentUri,clips:sources})
            if(result.confirmed)update(saveRow({...row,trashedAt:Date.now()}))
            else setNotice('Cleanup canceled.')
          })}>Review {sources.length} local originals in Android Trash</button>
        </>:<small>Cleanup unavailable. Some clips cannot be identified as local originals or are needed by another unverified stitch.</small>}
      </>}
      {notice && <div role="status">{notice}</div>}
    </div>
  </details>
}
