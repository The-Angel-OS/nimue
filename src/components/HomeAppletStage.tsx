'use client'

/**
 * HomeAppletStage — LCARS Home Applet Strip for Nimue.
 *
 * Tabs:
 *   1. `nimue`    — Instant streaming Voice + Text Guardian Angel (askLeoStream)
 *   2. `channels` — 1-tap grid of the active portal's Spaces channels (zero detours)
 *   3. `media`    — Role-aware latest media feed for the active portal
 *   4. `bread`    — Daily Bread verse & 1-tap jump into Bible Reader 2.0
 *   5. `reports`  — portal and Guardian briefings on demand
 *   6. `ops`      — Owner-only (tenant_admin / super_admin): 7-day Site Log
 *                   traffic spark-bars + recent unresolved Application Logs
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { StarfleetSacredSVG } from '@/components/StarfleetSacredSVG'
import { ChatMarkdown } from '@/components/ChatMarkdown'
import { useDictation, useSpeech } from '@/lib/speech'
import {
  askLeoStream,
  resolveNimueChannel,
  type LeoChannel,
} from '@/lib/leo'
import {
  listPortalChannelsAndDms,
  sendChannelMessage,
  type Channel,
} from '@/lib/channels'
import { listImagesPage, type MediaImage } from '@/lib/media'
import { apiFetch } from '@/lib/payload-client'

import dynamic from 'next/dynamic'
const PortalBriefing=dynamic(()=>import('./PortalBriefing'))
const GuardianPulse=dynamic(()=>import('./GuardianPulse').then(m=>m.GuardianPulse))

type AppletTab = 'reports' | 'nimue' | 'channels' | 'media' | 'bread' | 'ops'

interface TrafficDay {
  label: string
  views: number
  visitors?: number
}

interface ErrorLogItem {
  id: string
  source: string
  message: string
  level: string
  createdAt: string
}

interface BreadSnippet {
  ref: string
  text: string
  href: string
}

const PRIORITY_SLUGS = ['main', 'general', 'photos', 'receipts', 'media', 'announcements']

function sortChannelsForQuickJump(list: Channel[]): Channel[] {
  return [...list].sort((a, b) => {
    const ai = PRIORITY_SLUGS.indexOf(a.slug.toLowerCase())
    const bi = PRIORITY_SLUGS.indexOf(b.slug.toLowerCase())
    if (ai >= 0 && bi >= 0) return ai - bi
    if (ai >= 0) return -1
    if (bi >= 0) return 1
    return a.name.localeCompare(b.name)
  })
}

export function HomeAppletStage({ isOwner = false }: { isOwner?: boolean }) {
  const router = useRouter()
  const [networkOpen,setNetworkOpen]=useState(false)
  const [tab, setTab] = useState<AppletTab>('nimue')

  // ── 1. Nimue Streaming Voice & Text State ──────────────────────────────────
  const [leoCh, setLeoCh] = useState<LeoChannel | null>(null)
  const leoChRef = useRef<LeoChannel | null>(null)
  leoChRef.current = leoCh

  const [promptInput, setPromptInput] = useState('')
  const [lastAsked, setLastAsked] = useState('')
  const [replyText, setReplyText] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [activeTool, setActiveTool] = useState<string | null>(null)
  const [voiceAutoSpeak, setVoiceAutoSpeak] = useState(true)
  const { speaking, toggle: toggleSpeak } = useSpeech()

  // ── 2. Channels Quick-Jump State ───────────────────────────────────────────
  const [channels, setChannels] = useState<Channel[]>([])
  const [channelsLoaded, setChannelsLoaded] = useState(false)

  // ── 3. Media Feed State ────────────────────────────────────────────────────
  const [media, setMedia] = useState<MediaImage[]>([])
  const [mediaLoaded, setMediaLoaded] = useState(false)

  // ── 4. Daily Bread State ───────────────────────────────────────────────────
  const [bread, setBread] = useState<BreadSnippet | null>(null)
  const [breadLoaded, setBreadLoaded] = useState(false)

  // ── 5. Owner Ops State (Site Log + Error Logs) ─────────────────────────────
  const [traffic, setTraffic] = useState<TrafficDay[]>([])
  const [errors, setErrors] = useState<ErrorLogItem[]>([])
  const [opsLoaded, setOpsLoaded] = useState(false)
  const [opsErr, setOpsErr] = useState<string | null>(null)

  useEffect(() => {
    try {
      const v = window.localStorage.getItem('nimue.deltaGuardianVoice')
      if (v != null) setVoiceAutoSpeak(v === '1')
    } catch {
      /* ignore */
    }
    resolveNimueChannel()
      .then((ch) => {
        if (ch) setLeoCh(ch)
      })
      .catch(() => {})
  }, [])

  // Lazy-load tab data on first visit (and keep Nimue snappy at startup)
  useEffect(() => {
    if (tab === 'channels' && !channelsLoaded) {
      listPortalChannelsAndDms()
        .then(({ channels: chs }) => {
          setChannels(sortChannelsForQuickJump(chs))
          setChannelsLoaded(true)
        })
        .catch(() => setChannelsLoaded(true))
    }
    if (tab === 'media' && !mediaLoaded) {
      listImagesPage(1, 6, true)
        .then((res) => {
          setMedia(res.docs)
          setMediaLoaded(true)
        })
        .catch(() => setMediaLoaded(true))
    }
    if (tab === 'bread' && !breadLoaded) {
      import('@/lib/works')
        .then(({ getDailyBread }) => getDailyBread())
        .then((r) => {
          const b = r?.bread
          if (b?.verses?.length) {
            const href = `/works/read?soul=${encodeURIComponent(b.soul)}${
              b.page?.ref ? `&ref=${encodeURIComponent(b.page.ref)}` : b.page ? `&page=${b.page.order}` : ''
            }`
            setBread({
              ref: b.ref,
              text: b.verses.map((v) => v.t).join(' '),
              href,
            })
          }
          setBreadLoaded(true)
        })
        .catch(() => setBreadLoaded(true))
    }
    if (tab === 'ops' && isOwner && !opsLoaded) {
      void loadOpsData()
    }
  }, [tab, isOwner, channelsLoaded, mediaLoaded, breadLoaded, opsLoaded])

  const loadOpsData = useCallback(async () => {
    setOpsErr(null)
    try {
      const [siteRes, errRes] = await Promise.all([
        apiFetch('/api/site-log/report?type=by-day&days=7').catch(() => null),
        apiFetch(
          '/api/application-logs?where[level][in]=error,fatal&where[resolved][not_equals]=true&sort=-createdAt&limit=5&depth=0',
        ).catch(() => null),
      ])

      if (siteRes && siteRes.ok) {
        const j = (await siteRes.json().catch(() => ({}))) as { rows?: TrafficDay[] }
        setTraffic(Array.isArray(j.rows) ? j.rows.slice(-7) : [])
      }
      if (errRes && errRes.ok) {
        const j = (await errRes.json().catch(() => ({}))) as {
          docs?: Array<Record<string, unknown>>
        }
        setErrors(
          (j.docs || []).map((d) => ({
            id: String(d.id),
            source: String(d.source || 'system'),
            message: String(d.message || 'Unknown error'),
            level: String(d.level || 'error'),
            createdAt: String(d.createdAt || ''),
          })),
        )
      }
    } catch (e) {
      setOpsErr(e instanceof Error ? e.message : 'Could not load Ops telemetry')
    } finally {
      setOpsLoaded(true)
    }
  }, [])

  const openGuardianThread = useCallback(() => {
    const ch = leoChRef.current
    if (!ch) {
      router.push('/leo')
      return
    }
    router.push(
      `/chat?space=${encodeURIComponent(ch.spaceId)}&channel=${encodeURIComponent(ch.channelSlug)}&name=${encodeURIComponent('Nimue')}&space_name=${encodeURIComponent('Direct Messages')}&reserved=1`,
    )
  }, [router])

  const askNimueNow = useCallback(
    async (rawText: string, fromVoice: boolean) => {
      const text = rawText.trim()
      if (!text) return
      setTab('nimue')
      setLastAsked(text)
      setReplyText('')
      setActiveTool(null)
      setStreaming(true)

      let ch = leoChRef.current
      if (!ch) {
        ch = await resolveNimueChannel().catch(() => null)
        if (ch) setLeoCh(ch)
      }

      // Persist user message in parallel (never block LEO's first token!)
      if (ch) {
        void sendChannelMessage(ch.spaceId, ch.channelSlug, text).catch(() => {})
      }

      let acc = ''
      try {
        const final = await askLeoStream(
          text,
          ch ? { spaceId: ch.spaceId, channelSlug: ch.channelSlug } : undefined,
          (ev) => {
            if (ev.type === 'tool_call' && ev.name) {
              setActiveTool(ev.toolStatus === 'executed' ? null : ev.name)
            } else if (ev.type === 'delta' && ev.text) {
              acc += ev.text
              setReplyText(acc)
            }
          },
        )
        const finalText = (final?.text || acc).trim()
        setReplyText(
          finalText || 'Nimue didn’t return a response that time — tap Open Thread to retry.',
        )
        if (fromVoice && voiceAutoSpeak && finalText) {
          toggleSpeak(finalText)
        }
      } catch (e) {
        setReplyText(
          `Could not reach Nimue: ${e instanceof Error ? e.message : 'Network error'}`,
        )
      } finally {
        setActiveTool(null)
        setStreaming(false)
      }
    },
    [toggleSpeak, voiceAutoSpeak],
  )

  const onHeard = useCallback(
    (heard: string) => {
      void askNimueNow(heard, true)
    },
    [askNimueNow],
  )

  const { listening, supported: dictationSupported, toggle: toggleDictation } = useDictation(
    onHeard,
    { spaceId: leoCh?.spaceId },
  )

  const handleDeltaTap = async () => {
    setTab('nimue')
    try {
      const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
      await Haptics.impact({ style: ImpactStyle.Medium })
    } catch {
      /* web */
    }
    if (speaking && replyText) {
      toggleSpeak(replyText)
      return
    }
    if (dictationSupported) {
      toggleDictation()
    }
  }

  const tabs: Array<{ id: AppletTab; label: string }> = [
    { id: 'nimue', label: '👼 NIMUE' },
    { id: 'channels', label: '💬 CHANNELS' },
    { id: 'media', label: '📷 MEDIA' },
    { id: 'bread', label: '📖 BREAD' },
    { id: 'reports', label: '📋 REPORTS' },
    ...(isOwner ? [{ id: 'ops' as const, label: '📊 OPS' }] : []),
  ]

  const totalViews7d = traffic.reduce((sum, d) => sum + Number(d.views || 0), 0)
  const maxDayViews = Math.max(1, ...traffic.map((d) => Number(d.views || 0)))

  return (
    <section
      style={{
        width: 'min(94vw, 520px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/*  Applet Strip */}
      <div
        role="tablist"
        aria-label="Home applets"
        style={{
          display: 'flex',
          gap: 5,
          justifyContent: 'center',
          flexWrap: 'wrap',
        }}
      >
        {tabs.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active?0:-1}
              onKeyDown={e=>{
                const index=tabs.indexOf(t)
                const next=e.key==='ArrowRight'?(index+1)%tabs.length:e.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1
                if(next<0)return
                e.preventDefault()
                setTab(tabs[next].id)
                document.getElementById('applet-'+tabs[next].id)?.focus()
              }}
              aria-controls="home-applet"
              id={'applet-' + t.id}
              onClick={() => setTab(active && t.id === 'reports' ? 'nimue' : t.id)}
              style={{
                minHeight: 44, padding: '0.42rem 0.68rem',
                borderRadius: 999,
                border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.28)'}`,
                background: active ? 'var(--lcars-amber)' : 'rgba(14,16,32,0.82)',
                color: active ? '#0a0a14' : 'var(--lcars-blue)',
                fontSize: '0.6rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Focused Applet Pane */}
      <div id="home-applet" role="tabpanel" onKeyDown={e=>{if(tab==='reports'&&e.key==='Escape'){setTab('nimue');document.getElementById('applet-nimue')?.focus()}}} aria-labelledby={'applet-' + tab}
        style={{
          minHeight: 220,
          borderRadius: 16,
          border: '1px solid rgba(153,204,255,0.26)',
          background: 'rgba(12,14,28,0.88)',
          padding: '0.9rem',
          textAlign: 'left',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {tab === 'reports' && (
          <>
            <button type="button" onClick={() => { setTab('nimue'); document.getElementById('applet-nimue')?.focus() }}
              style={{ alignSelf:'flex-end', minHeight:44, padding:'0 12px', background:'transparent', color:'var(--lcars-amber)', border:0 }}>
              Collapse reports ↑
            </button>
            <details open>
              <summary style={{cursor:'pointer', padding:'12px 0'}}>Portal &amp; Camera Sync</summary>
              <PortalBriefing />
            </details>
            <details onToggle={event=>setNetworkOpen(event.currentTarget.open)}>
              <summary style={{cursor:'pointer', padding:'12px 0'}}>Guardian &amp; network</summary>
              {networkOpen&&<GuardianPulse />}
            </details>
          </>
        )}
        {/* ── TAB 1: NIMUE VOICE + STREAMING TEXT ── */}
        {tab === 'nimue' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                onClick={() => void handleDeltaTap()}
                aria-label={listening ? 'Stop listening' : 'Tap to speak to Nimue'}
                style={{
                  width: 68,
                  height: 68,
                  flexShrink: 0,
                  borderRadius: '50%',
                  border: `2px solid ${listening ? 'var(--lcars-green)' : streaming ? 'var(--lcars-blue)' : 'var(--lcars-amber)'}`,
                  background: 'rgba(10,12,24,0.9)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 12,
                  cursor: 'pointer',
                  boxShadow: listening
                    ? '0 0 18px rgba(34,204,136,0.45)'
                    : streaming
                      ? '0 0 18px rgba(153,204,255,0.4)'
                      : '0 0 14px rgba(245,166,35,0.28)',
                  animation: listening || streaming ? 'lcars-heartbeat 1.2s ease-in-out infinite' : undefined,
                }}
              >
                <StarfleetSacredSVG className="w-full h-auto" />
              </button>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.16em', color: listening ? 'var(--lcars-green)' : streaming ? 'var(--lcars-blue)' : 'var(--lcars-amber)' }}>
                  {listening
                    ? '● LISTENING…'
                    : streaming
                      ? activeTool
                        ? `⟳ RUNNING ${activeTool.toUpperCase()}…`
                        : '⟳ NIMUE IS ANSWERING…'
                      : speaking
                        ? '🔊 SPEAKING… (TAP DELTA TO STOP)'
                        : 'TAP DELTA TO SPEAK OR TYPE BELOW'}
                </div>
                {lastAsked ? (
                  <div style={{ marginTop: 3, fontSize: '0.72rem', color: 'var(--lcars-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    You: “{lastAsked}”
                  </div>
                ) : (
                  <div style={{ marginTop: 3, fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>
                    Private Guardian Angel · streams live text &amp; voice
                  </div>
                )}
              </div>
            </div>

            {/* Streaming Reply Window */}
            {(replyText || streaming) && (
              <div
                style={{
                  maxHeight: 200,
                  overflowY: 'auto',
                  borderRadius: 12,
                  border: '1px solid rgba(245,166,35,0.32)',
                  background: 'rgba(20,22,40,0.85)',
                  padding: '0.7rem 0.8rem',
                  fontSize: '0.82rem',
                  lineHeight: 1.48,
                  color: '#eef2ff',
                }}
              >
                {replyText ? (
                  <ChatMarkdown text={replyText} />
                ) : (
                  <span style={{ color: 'var(--lcars-blue)', fontSize: '0.74rem' }}>
                    Opening neural link…
                  </span>
                )}
              </div>
            )}

            {/* Quick Reply Actions */}
            {replyText && !streaming && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => toggleSpeak(replyText)}
                  style={miniBtn(speaking ? 'var(--lcars-amber)' : 'var(--lcars-blue)')}
                >
                  {speaking ? '■ STOP VOICE' : '🔊 READ ALOUD'}
                </button>
                <button
                  type="button"
                  onClick={openGuardianThread}
                  style={miniBtn('var(--lcars-amber)', true)}
                >
                  OPEN FULL THREAD ▸
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReplyText('')
                    setLastAsked('')
                  }}
                  style={miniBtn('var(--lcars-text-muted)')}
                >
                  CLEAR
                </button>
              </div>
            )}

            {/* Inline Quick Text Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const q = promptInput.trim()
                if (!q || streaming) return
                setPromptInput('')
                void askNimueNow(q, false)
              }}
              style={{ display: 'flex', gap: 6 }}
            >
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Ask Nimue anything…"
                style={{
                  flex: 1,
                  padding: '0.55rem 0.8rem',
                  borderRadius: 999,
                  border: '1px solid rgba(153,204,255,0.3)',
                  background: 'rgba(8,10,20,0.9)',
                  color: '#eef2ff',
                  fontSize: '0.8rem',
                }}
              />
              <button
                type="submit"
                disabled={streaming || !promptInput.trim()}
                style={{
                  padding: '0.55rem 0.95rem',
                  borderRadius: 999,
                  border: 'none',
                  background: 'var(--lcars-amber)',
                  color: '#0a0a14',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  cursor: streaming ? 'default' : 'pointer',
                  opacity: streaming || !promptInput.trim() ? 0.5 : 1,
                }}
              >
                SEND
              </button>
            </form>
          </>
        )}

        {/* ── TAB 2: 1-TAP CHANNELS QUICK-JUMP ── */}
        {tab === 'channels' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={eyebrowStyle}>1-TAP PORTAL CHANNELS</span>
              <Link href="/spaces" style={{ fontSize: '0.62rem', color: 'var(--lcars-amber)', textDecoration: 'none', fontWeight: 700, letterSpacing: '0.1em' }}>
                ALL SPACES →
              </Link>
            </div>
            {!channelsLoaded ? (
              <div style={mutedMsg}>Loading portal channels…</div>
            ) : channels.length === 0 ? (
              <div style={mutedMsg}>No channels loaded yet. Tap All Spaces to browse.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 7 }}>
                {channels.slice(0, 8).map((ch) => (
                  <button
                    key={`${ch.spaceId}:${ch.slug}`}
                    type="button"
                    onClick={() => {
                      const q = new URLSearchParams({
                        space: ch.spaceId || '',
                        channel: ch.slug,
                        name: ch.name || ch.slug,
                      })
                      router.push(`/chat?${q.toString()}`)
                    }}
                    style={{
                      padding: '0.62rem 0.75rem',
                      borderRadius: 11,
                      border: '1px solid rgba(153,204,255,0.24)',
                      background: 'rgba(20,24,44,0.85)',
                      color: '#eef2ff',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      #{ch.slug}
                    </span>
                    <span style={{ fontSize: '0.65rem', color: 'var(--lcars-amber)' }}>▸</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* ── TAB 3: ROLE-AWARE PORTAL MEDIA ── */}
        {tab === 'media' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={eyebrowStyle}>
                {isOwner ? 'PORTAL MEDIA (OWNER VIEW)' : 'LATEST PORTAL MEDIA'}
              </span>
              <div style={{ display: 'flex', gap: 10 }}>
                <Link href="/camera-sync" style={{ fontSize: '0.6rem', color: 'var(--lcars-green)', textDecoration: 'none', fontWeight: 700 }}>
                  📷 SYNC
                </Link>
                <Link href="/media" style={{ fontSize: '0.6rem', color: 'var(--lcars-amber)', textDecoration: 'none', fontWeight: 700 }}>
                  GALLERY →
                </Link>
              </div>
            </div>
            {!mediaLoaded ? (
              <div style={mutedMsg}>Loading latest portal photos…</div>
            ) : media.length === 0 ? (
              <div style={mutedMsg}>No non-thumbnail photos in this portal yet.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                {media.slice(0, 6).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => router.push('/media')}
                    style={{
                      aspectRatio: '1 / 1',
                      borderRadius: 10,
                      overflow: 'hidden',
                      border: '1px solid rgba(153,204,255,0.22)',
                      padding: 0,
                      background: '#0a0c18',
                      cursor: 'pointer',
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={m.thumbnailURL || m.url}
                      alt={m.alt || m.filename || 'Media'}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* ── TAB 4: DAILY BREAD ── */}
        {tab === 'bread' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={eyebrowStyle}>✦ DAILY BREAD</span>
              <Link href="/works/read?soul=holy-bible" style={{ fontSize: '0.62rem', color: 'var(--lcars-amber)', textDecoration: 'none', fontWeight: 700 }}>
                BIBLE READER →
              </Link>
            </div>
            {!breadLoaded ? (
              <div style={mutedMsg}>Loading today’s passage…</div>
            ) : !bread ? (
              <div style={mutedMsg}>Open Bible Reader to choose your daily reading plan.</div>
            ) : (
              <>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--lcars-amber)' }}>
                  {bread.ref}
                </div>
                <div style={{ fontSize: '0.8rem', lineHeight: 1.5, color: '#dce4ff' }}>
                  {bread.text.slice(0, 260)}
                  {bread.text.length > 260 ? '…' : ''}
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => router.push(bread.href)}
                    style={miniBtn('var(--lcars-amber)', true)}
                  >
                    READ PASSAGE ▸
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {/* ── TAB 5: OWNER OPS (SITE LOG 7D GRAPH + RECENT ERRORS) ── */}
        {tab === 'ops' && isOwner && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={eyebrowStyle}>7-DAY TRAFFIC · {totalViews7d.toLocaleString()} VIEWS</span>
              <button
                type="button"
                onClick={() => void loadOpsData()}
                style={{ background: 'transparent', border: 'none', color: 'var(--lcars-amber)', fontSize: '0.6rem', fontWeight: 700, cursor: 'pointer' }}
              >
                ↻ REFRESH
              </button>
            </div>

            {opsErr && <div style={{ fontSize: '0.7rem', color: '#ffb4b4' }}>{opsErr}</div>}

            {/* 7-Day Spark Bar Chart */}
            {!opsLoaded ? (
              <div style={mutedMsg}>Loading Site Log &amp; Error telemetry…</div>
            ) : traffic.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 68, padding: '6px 4px 2px', borderRadius: 10, background: 'rgba(8,10,20,0.7)', border: '1px solid rgba(153,204,255,0.16)' }}>
                {traffic.map((d) => {
                  const pct = Math.max(8, Math.round((Number(d.views || 0) / maxDayViews) * 100))
                  return (
                    <div key={d.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, height: '100%', justifyContent: 'flex-end' }}>
                      <div style={{ fontSize: '0.52rem', color: 'var(--lcars-blue)' }}>{d.views}</div>
                      <div style={{ width: '75%', height: `${pct}%`, borderRadius: '4px 4px 0 0', background: 'var(--lcars-amber)' }} />
                      <div style={{ fontSize: '0.48rem', color: 'var(--lcars-text-muted)' }}>
                        {d.label.slice(-2)}
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div style={mutedMsg}>No human visits recorded in the last 7 days.</div>
            )}

            {/* Recent Unresolved Errors */}
            <div style={{ marginTop: 2 }}>
              <div style={{ ...eyebrowStyle, marginBottom: 6 }}>
                UNRESOLVED ERRORS ({errors.length})
              </div>
              {errors.length === 0 ? (
                <div style={{ fontSize: '0.72rem', color: 'var(--lcars-green)' }}>
                  ✓ Zero unresolved errors in application logs.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {errors.slice(0, 4).map((e) => (
                    <div
                      key={e.id}
                      style={{
                        padding: '0.5rem 0.65rem',
                        borderRadius: 10,
                        border: '1px solid rgba(255,100,100,0.3)',
                        background: 'rgba(255,60,60,0.08)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.56rem', fontWeight: 700, color: '#ffb4b4', letterSpacing: '0.08em' }}>
                          {e.source}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#eef2ff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {e.message}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void askNimueNow(
                            `Diagnose this recent error from ${e.source}: ${e.message}`,
                            false,
                          )
                        }
                        style={miniBtn('var(--lcars-amber)', true)}
                      >
                        ASK LEO
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  )
}

const eyebrowStyle: React.CSSProperties = {
  fontSize: '0.58rem',
  fontWeight: 700,
  letterSpacing: '0.16em',
  color: 'var(--lcars-blue)',
}

const mutedMsg: React.CSSProperties = {
  fontSize: '0.74rem',
  color: 'var(--lcars-text-muted)',
  padding: '0.6rem 0',
}

function miniBtn(color: string, solid = false): React.CSSProperties {
  return {
    padding: '0.38rem 0.72rem',
    borderRadius: 999,
    border: solid ? 'none' : `1px solid ${color}`,
    background: solid ? color : 'transparent',
    color: solid ? '#0a0a14' : color,
    fontSize: '0.58rem',
    fontWeight: 700,
    letterSpacing: '0.1em',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  }
}
