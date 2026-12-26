'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArcadeShelf } from '@/components/Interactive/ArcadeShelf'
import { tenantScopeClause } from '@/lib/payload-client'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { loadChannelHistory, sendChannelMessage, listChannels, listDirectMessages, listPortalChannelsAndDms, type ChannelMsg, type Channel } from '@/lib/channels'
import { askLeoStream, leoNavToRoute, type LeoImage } from '@/lib/leo'
import { executeClientDirectives } from '@/lib/clientDirectives'
import { uploadMedia, uploadMediaDirect, pickPhotos, pickVideo, MAX_CLIP_BYTES } from '@/lib/media'
import { takeRecoveredPhotoBlobs } from '@/lib/cameraRecovery'
import { dispatch, updateEventStatus, type AppEvent } from '@/lib/events'
import '@/lib/reflexes'
import { getMe } from '@/lib/auth'
import { ensureNotifPermission, notifyMessages } from '@/lib/notify'
import { MsgImages, MsgVideos } from '@/components/MsgImage'
import { VoiceBar } from '@/components/VoiceBar'
import { MessageActions } from '@/components/MessageActions'
import {MobileBriefing,briefingCards} from '@/components/BriefingCards'
import { ChatMarkdown } from '@/components/ChatMarkdown'
import { PortalRibbon } from '@/components/PortalRibbon'
import { isChannelPinnedToHome, togglePinChannelToHome } from '@/lib/switchboard'
import { useDictation, useSpeech } from '@/lib/speech'
import { PrimerCard } from '@/components/PrimerPanel'
import { apiFetch, getCurrentEnterprise, getAuthToken } from '@/lib/payload-client'


function ChatSkeleton() {
  // Alternating left/right shimmer bubbles while the thread loads.
  const rows = [
    { me: false, w: '62%' },
    { me: true, w: '45%' },
    { me: false, w: '78%' },
    { me: false, w: '54%' },
    { me: true, w: '38%' },
    { me: false, w: '70%' },
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 8 }}>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: r.me ? 'flex-end' : 'flex-start' }}>
          <div
            style={{
              width: r.w,
              height: 38,
              borderRadius: r.me ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
              background: r.me ? 'var(--chat-user-bg)' : 'var(--chat-leo-bg)',
              animation: `chat-shimmer 1.4s ease-in-out ${i * 0.12}s infinite`,
            }}
          />
        </div>
      ))}
    </div>
  )
}

function ChatRoute(){
 const params=useSearchParams()
 return <ChatInner key={getCurrentEnterprise().baseUrl+'|'+params.toString()}/>
}
function ChatInner() {
  const sp = useSearchParams()
  const spaceId = sp.get('space') || ''
  const channelSlug = sp.get('channel') || ''
  const directPerson=/^dm-\d+-\d+$/.test(channelSlug)
  const channelName = sp.get('name') || channelSlug
  const spaceName = sp.get('space_name') || ''
  // The Leo/Nimue guardian DM opens with reserved=1 (set by the /leo redirect).
  // It's reached exclusively through the delta button, so it must NEVER be saved
  // as nimue.lastChannel — that slot backs RESUME, and RESUME is for the last
  // PLACE you were, not the always-one-tap-away guardian line.
  const reserved = directPerson || sp.get('reserved') === '1'

  const [identity,identify]=useState('')
  useEffect(()=>{
    if(!/^dm-[0-9]+-leo$/.test(channelSlug))return
    const origin=getCurrentEnterprise().baseUrl
    let active=true
    void apiFetch('/api/messages-ops/dm-roster',{cache:'no-store'}).then(async r=>{
      if(!r.ok)return
      const d=await r.json()
      if(active&&origin===getCurrentEnterprise().baseUrl&&channelSlug==='dm-'+d.owner+'-leo'&&d.portal&&d.role)identify(d.portal+' · '+String(d.role).replaceAll('_',' '))
    }).catch(()=>{})
    return ()=>{active=false}
  },[channelSlug])
  const [msgs, setMsgs] = useState<ChannelMsg[]>([])
  // ?draft= prefills the composer — how a link elsewhere in the app can hand
  // Leo an opening line (e.g. "I would like my own portal." from /portals).
  const [input, setInput] = useState(sp.get('draft') || '')
  // Auto-growing composer: the box expands with content up to a cap, then scrolls
  // (modern chat behavior). taRef + autosize() reset height to content on every
  // change — including programmatic ones (send clears it, dictation fills it).
  const taRef = useRef<HTMLTextAreaElement>(null)
  const COMPOSER_MAX_H = 160
  const autosizeComposer = useCallback(() => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_H)}px`
  }, [])
  useEffect(() => {
    autosizeComposer()
  }, [input, autosizeComposer])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // A pending attachment is either a freshly-picked blob (to upload) or a REUSE of
  // an image already in the channel (just its media id — no re-upload).
  const [pending, setPending] = useState<Array<{ blob?: Blob; preview: string; mediaId?: number | string; video?: boolean }>>([])
  const tools = useRef<HTMLDialogElement>(null)
  const planner = useRef<HTMLDialogElement>(null)
  const [planQuestion,choosePlan]=useState("Plan a service")
  const [showPlanner,setShowPlanner] = useState(false)
  useEffect(()=>{planner.current?.close();setShowPlanner(false)},[spaceId,channelSlug])
  const arcade = useRef<HTMLDialogElement>(null)
  const [showArcade, setShowArcade] = useState(false)
  const toolStyle: React.CSSProperties = {minHeight:58, display:'grid', placeItems:'center', borderRadius:14, background:'#19263b', color:'var(--lcars-blue)', border:'1px solid #344763', fontSize:15, textDecoration:'none'}
  const panelStyle: React.CSSProperties = {width:'min(96vw, 42rem)', maxHeight:'85dvh', margin:'auto', background:'#0b1322', color:'#e4ebfa', border:'1px solid #344763', borderRadius:20, padding:14}
  const [picker, setPicker] = useState<boolean>(false)
  const [pickerSource, setPickerSource] = useState<'channel' | 'photos' | 'receipts' | 'screenshots' | 'library'>('channel')
  const [chanImgs, setChanImgs] = useState<import('@/lib/media').MediaImage[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [newCount, setNewCount] = useState(0)
  const [reported, setReported] = useState<Set<string | number>>(new Set())
  const [switcher, setSwitcher] = useState(false)
  const [pinnedToHome, setPinnedToHome] = useState(false)

  useEffect(() => {
    if (!spaceId || !channelSlug || reserved) {
      setPinnedToHome(false)
      return
    }
    isChannelPinnedToHome(spaceId, channelSlug).then(setPinnedToHome).catch(() => {})
  }, [spaceId, channelSlug, reserved])

  async function handleTogglePin() {
    if (!spaceId || !channelSlug) return
    const next = await togglePinChannelToHome({
      spaceId,
      channelSlug,
      channelName,
      spaceName,
    })
    setPinnedToHome(next)
  }
  const [channels, setChannels] = useState<Channel[] | null>(null)
  const [dms, setDms] = useState<Channel[] | null>(null)
  // meRef for closures (the poll filter, which must not capture a stale value);
  // meId state for RENDER — a ref update doesn't re-render, so message alignment
  // would keep showing your own messages as "other" until the next setMsgs.
  const meRef = useRef<string | undefined>(undefined)
  const [meId, setMeId] = useState<string | undefined>(undefined)
  const router = useRouter()

  // Voice loop: dictation in, TTS out. autoSubmit (default ON) fires the message
  // on end-of-speech so you can talk hands-free; when a voice turn is in flight,
  // LEO's reply is auto-read. `inputRef` gives the dictation callback the current
  // draft without stale closure.
  const [autoSubmit, setAutoSubmit] = useState(true)
  const inputRef = useRef('')
  inputRef.current = input
  const voiceReplyPendingRef = useRef(false)
  const { speaking, toggle: toggleSpeak } = useSpeech()

  // Re-stage any photo recovered after Android killed us mid-camera (fail-soft).
  useEffect(() => {
    takeRecoveredPhotoBlobs()
      .then((blobs) => {
        if (blobs.length) {
          setPending((p) => [...p, ...blobs.map((b) => ({ blob: b, preview: URL.createObjectURL(b) }))])
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('nimue.voiceAutoSubmit')
      if (saved != null) setAutoSubmit(saved === '1')
    } catch {
      /* ignore */
    }
  }, [])
  function toggleAutoSubmit() {
    setAutoSubmit((v) => {
      const next = !v
      try {
        window.localStorage.setItem('nimue.voiceAutoSubmit', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  // Speak-to-record. autoSubmit → send immediately on end-of-speech (mark the
  // turn so the reply auto-reads); otherwise append to the draft.
  const { listening, supported: dictationSupported, toggle: toggleDictation } = useDictation((heard) => {
    if (autoSubmit) {
      const combined = inputRef.current.trim() ? `${inputRef.current.trim()} ${heard}` : heard
      void send(combined, true)
    } else {
      setInput((prev) => (prev ? `${prev} ${heard}` : heard))
    }
    wake()
  }, { spaceId })

  // Lazy-load the PORTAL's channels AND DMs the first time the switcher opens —
  // aggregated across every space the member belongs to, so from any channel you
  // can reach any channel or DM (incl. the Leo guardian DM, which lives in the DM
  // space). Falls back to the current space alone if the portal sweep comes back
  // empty (offline / access-denied).
  function openSwitcher() {
    setSwitcher(true)
    if (channels == null && dms == null && spaceId) {
      listPortalChannelsAndDms()
        .then(({ channels: chs, dms: dmList }) => {
          if (chs.length || dmList.length) {
            setChannels(chs)
            setDms(dmList)
          } else {
            // Fallback: at least show the current space.
            listChannels(spaceId).then(setChannels).catch(() => setChannels([]))
            listDirectMessages(spaceId).then(setDms).catch(() => setDms([]))
          }
        })
        .catch(() => {
          listChannels(spaceId).then(setChannels).catch(() => setChannels([]))
          listDirectMessages(spaceId).then(setDms).catch(() => setDms([]))
        })
    }
  }

  // Swap channel in place — no "navigate up and back". URL change re-runs the
  // load/poll effects; lastChannel persistence (above) follows automatically.
  // A channel may live in a DIFFERENT space than the current one (portal-wide
  // switcher), so hop to its spaceId when present.
  function switchTo(c: Channel) {
    setSwitcher(false)
    const targetSpace = c.spaceId || spaceId
    if (c.slug === channelSlug && targetSpace === spaceId) return
    // Crossing into a DM space → label it "Direct Messages" like the /leo path.
    const targetSpaceName = c.type === 'dm' && targetSpace !== spaceId ? 'Direct Messages' : spaceName
    router.replace(
      `/chat?space=${encodeURIComponent(targetSpace)}&channel=${encodeURIComponent(c.slug)}&name=${encodeURIComponent(c.name)}&space_name=${encodeURIComponent(targetSpaceName)}`,
    )
  }

  // Report a message for moderator review (Google UGC-policy: users can report
  // content). Posts to Core, which records it + escalates to a human moderator.
  async function reportMsg(id: string | number) {
    if (reported.has(id)) return
    if (typeof window !== 'undefined' && !window.confirm('Report this message to a moderator?')) return
    try {
      const res = await apiFetch('/api/moderation/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: id }),
      })
      if (res.ok) setReported((s) => new Set(s).add(id))
      else setErr('Could not send report — try again.')
    } catch {
      setErr('Could not send report — try again.')
    }
  }
  const oldestRef = useRef<string | undefined>(undefined)
  const msgsRef = useRef<ChannelMsg[]>([])
  // While LEO is streaming into a bubble, the decaying poll must NOT overwrite its
  // live text with the (stale placeholder) persisted copy of the same id.
  const streamingIdRef = useRef<string | null>(null)
  const loadingMoreRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Decaying poll: cheap on idle channels, snappy when there's activity.
  const POLL_MIN = 2500
  const POLL_MAX = 30000
  // Open with a tiny window; older pages come in on scroll-up.
  const INITIAL_LIMIT = 5
  const pollDelayRef = useRef(POLL_MIN)
  const wake = () => {
    pollDelayRef.current = POLL_MIN
  }

  const scrollToBottom = (smooth = true) =>
    requestAnimationFrame(() => {
      const el = scrollRef.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    })

  // Chronological order by createdAt (ISO strings compare lexically). Fixes the
  // out-of-sequence bug: rapid turns + SSE streaming used to APPEND polled messages
  // in arrival order, so a message persisted a beat late landed at the bottom. Sort
  // by time and order is correct no matter when a copy arrives. Stable for equal ts.
  const byCreatedAt = (a: ChannelMsg, b: ChannelMsg) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0

  // Add new messages AND update existing ones in place — LEO streams its reply
  // into a single message whose content changes over time (same id).
  function merge(incoming: ChannelMsg[], prepend = false) {
    const cur = msgsRef.current
    const byId = new Map(cur.map((m) => [m.id, m]))
    let changed = false
    const additions: ChannelMsg[] = []
    for (const m of incoming) {
      const ex = byId.get(m.id)
      if (!ex) {
        additions.push(m)
        changed = true
      } else if (m.id === streamingIdRef.current) {
        // This bubble is being streamed locally — don't let the poll's stale copy
        // clobber the live text; the stream owns it until it finishes.
        continue
      } else {
        // Never let a poll SHORTEN a message — the server sometimes persists LESS
        // than it streamed, and truncating a reply the user already read is jarring.
        const nextText = m.text.length >= ex.text.length ? m.text : ex.text
        const nextImages = m.images.length >= ex.images.length ? m.images : ex.images
        if (ex.text !== nextText || ex.images.length !== nextImages.length) {
          byId.set(m.id, { ...ex, text: nextText, images: nextImages })
          changed = true
        }
      }
    }
    if (!changed) return false
    const updated = cur.map((m) => byId.get(m.id) || m)
    const next = [...updated, ...additions].sort(byCreatedAt)
    msgsRef.current = next
    setMsgs(next)
    return true
  }

  // Create/update the ephemeral LEO bubble as its reply streams in.
  function upsertStreaming(id: string, patch: Partial<ChannelMsg>) {
    const cur = msgsRef.current
    const has = cur.some((m) => m.id === id)
    const next = has
      ? cur.map((m) => (m.id === id ? { ...m, ...patch } : m))
      : [
          ...cur,
          {
            id,
            text: '',
            images: [],
            videos: [],
            authorName: 'LEO',
            isAgent: true,
            createdAt: new Date().toISOString(),
            ...patch,
          } as ChannelMsg,
        ]
    msgsRef.current = next
    setMsgs(next)
  }

  // Persist the last-viewed channel from the CHAT page itself — the single source
  // of truth. Entering a channel via the channels list used a plain <Link> that
  // never updated nimue.lastChannel, so Resume kept reopening whatever `browse`
  // last stored (the #Page:Home default). Writing it here covers every entry path.
  useEffect(() => {
    if (!spaceId || !channelSlug || reserved) return
    try {
      const url = `/chat?space=${encodeURIComponent(spaceId)}&channel=${encodeURIComponent(channelSlug)}&name=${encodeURIComponent(channelName)}&space_name=${encodeURIComponent(spaceName)}`
      window.localStorage.setItem('nimue.lastChannel', url)
      window.localStorage.setItem('nimue.lastSpace', spaceId)
    } catch {
      /* ignore */
    }
  }, [spaceId, channelSlug, channelName, spaceName, reserved])

  useEffect(() => {
    getMe().then((u) => {
      const id = u ? String(u.id) : undefined
      meRef.current = id
      setMeId(id)
    })
    ensureNotifPermission() // ask once so backgrounded new-message alerts can fire
    if (!spaceId || !channelSlug) return
    // Small initial window (5) for a fast open; scroll up loads older pages.
    loadChannelHistory(spaceId, channelSlug, undefined, INITIAL_LIMIT)
      .then((page) => {
        msgsRef.current = page.messages
        setMsgs(page.messages)
        setHasMore(page.hasMore)
        oldestRef.current = page.oldestCreatedAt
        scrollToBottom(false)
      })
      .catch(() => {})
      .finally(() => setLoaded(true))

    // Decaying live poll: picks up new messages AND LEO's streaming reply (same
    // id, content updates in place). Resets to fast on any change; backs off to
    // POLL_MAX when idle so dead channels barely touch the network.
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (stopped) return
      try {
        const page = await loadChannelHistory(spaceId, channelSlug, undefined, 15)
        const el = scrollRef.current
        const atBottom = el ? el.scrollHeight - el.scrollTop - el.clientHeight < 80 : true
        const before = msgsRef.current.length
        const knownIds = new Set(msgsRef.current.map((m) => m.id))
        // Only merge NEW/updated messages — never the older ones the 15-wide poll
        // includes, so the small initial window stays small until the user scrolls
        // up (loadOlder owns backfilling). createdAt is ISO → lexical compare.
        // Watermark from SERVER-sourced messages only: the local streaming bubble
        // carries a client-clock createdAt that can out-timestamp a just-sent
        // message's server time, silently filtering the user's own message out.
        const serverMsgs = msgsRef.current.filter((m) => m.id !== streamingIdRef.current)
        const newest = serverMsgs.length ? serverMsgs[serverMsgs.length - 1].createdAt : ''
        const relevant = page.messages.filter((m) => knownIds.has(m.id) || m.createdAt >= newest)
        if (merge(relevant)) {
          pollDelayRef.current = POLL_MIN // activity → stay snappy
          // Backgrounded? notify about genuinely-new messages from others.
          const fresh = relevant.filter((m) => !knownIds.has(m.id) && m.authorId !== meRef.current)
          if (fresh.length) void notifyMessages(fresh, channelName)
          if (atBottom) scrollToBottom()
          else setNewCount((n) => n + Math.max(0, msgsRef.current.length - before)) // jump pill
        } else {
          pollDelayRef.current = Math.min(POLL_MAX, Math.round(pollDelayRef.current * 1.6))
        }
      } catch {
        pollDelayRef.current = Math.min(POLL_MAX, Math.round(pollDelayRef.current * 1.6))
      }
      if (!stopped) timer = setTimeout(tick, pollDelayRef.current)
    }
    timer = setTimeout(tick, pollDelayRef.current)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [spaceId, channelSlug])

  async function loadOlder() {
    if (!hasMore || loadingMoreRef.current) return
    loadingMoreRef.current = true
    const el = scrollRef.current
    const prevH = el?.scrollHeight ?? 0
    try {
      const page = await loadChannelHistory(spaceId, channelSlug, oldestRef.current)
      merge(page.messages, true)
      oldestRef.current = page.oldestCreatedAt
      setHasMore(page.hasMore)
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevH })
    } catch {
      /* ignore */
    } finally {
      loadingMoreRef.current = false
    }
  }

  function onScroll() {
    wake()
    const el = scrollRef.current
    if (!el) return
    if (el.scrollTop < 60) loadOlder()
    if (newCount && el.scrollHeight - el.scrollTop - el.clientHeight < 80) setNewCount(0)
  }

  function jumpToNew() {
    setNewCount(0)
    scrollToBottom()
  }

  async function attach(source: 'camera' | 'photos') {
    try {
      const blobs = await pickPhotos(source)
      setPending((p) => [...p, ...blobs.map((b) => ({ blob: b, preview: URL.createObjectURL(b) }))])
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(m)) setErr(m)
    }
  }

  // Record/pick a SHORT clip. Client-side size guard mirrors Core's (~4MB) so we
  // reject oversize before wasting an upload — longer video → embed a link.
  async function attachVideo() {
    setErr(null)
    try {
      const file = await pickVideo()
      if (!file) return
      if (!file.type.startsWith('video/')) {
        setErr('That didn’t look like a video.')
        return
      }
      if (file.size > MAX_CLIP_BYTES) {
        setErr(`That clip is ${(file.size / 1_000_000).toFixed(0)} MB — keep it under ${Math.round(MAX_CLIP_BYTES / 1024 / 1024)} MB, or paste a YouTube link for longer video.`)
        return
      }
      setPending((p) => [...p, { blob: file, preview: '', video: true }])
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(m)) setErr(m)
    }
  }

  // Open the "reuse existing media" picker — supports This Channel, #photos,
  // #receipts, #screenshots (resolved across portal Spaces), and All Media.
  async function loadPickerSource(src: 'channel' | 'photos' | 'receipts' | 'screenshots' | 'library') {
    setPickerSource(src)
    setChanImgs(null)
    try {
      const { listChannelImages, listImagesPage } = await import('@/lib/media')
      if (src === 'library') {
        const res = await listImagesPage(1, 60, true)
        setChanImgs(res.docs.filter((i) => !/^https?:/i.test(i.id)))
        return
      }
      let targetSpace = spaceId
      let targetSlug = channelSlug
      if (src !== 'channel') {
        targetSlug = src
        const { channels } = await listPortalChannelsAndDms()
        const found = channels.find((c) => c.slug.toLowerCase() === src)
        if (!found?.spaceId) {
          setChanImgs([])
          return
        }
        targetSpace = found.spaceId
      }
      const imgs = await listChannelImages(targetSpace, targetSlug, 60)
      setChanImgs(imgs.filter((i) => !/^https?:/i.test(i.id)))
    } catch {
      setChanImgs([])
    }
  }
  async function openChannelPicker() {
    setPicker(true)
    await loadPickerSource('channel')
  }
  function reuseChannelImage(img: import('@/lib/media').MediaImage) {
    setPending((p) => [...p, { preview: img.url, mediaId: img.id }])
    setPicker(false)
  }

  async function send(override?: string, viaVoice = false) {
    const text = (override ?? input).trim()
    if ((!text && pending.length === 0) || busy) return
    // Mark the turn so LEO's reply auto-reads — only once we're actually sending.
    voiceReplyPendingRef.current = viaVoice
    setErr(null)
    setInput('')
    const shots = pending
    setPending([])
    setBusy(true)
    // Event Loop: a photo post becomes a durable event BEFORE the upload (the log
    // is the offline outbox). Fires the cerebellum reflex; reconciled below.
    let evt: AppEvent | null = null
    // Optimistic echo — your own message appears the INSTANT you send it, with
    // the local previews as its images. Before this, a photo post showed only an
    // "Uploading media" toast and the bubble did not exist until the upload, the
    // send AND a fresh history read had all completed: seconds of staring at a
    // chat that looked like it had swallowed the photo. Reconciled below.
    const echoId = `__local_${Date.now()}`
    if (text || shots.length > 0) {
      const localImages = shots
        .filter((sh) => !sh.video && sh.preview)
        .map((sh) => ({ url: sh.preview, mediaId: sh.mediaId }))
      msgsRef.current = [
        ...msgsRef.current,
        {
          id: echoId,
          text: text || (shots.some((sh) => sh.video) ? '(video)' : '(photos)'),
          images: localImages as ChannelMsg['images'],
          videos: [],
          authorId: meId,
          authorName: 'You',
          isAgent: false,
          createdAt: new Date().toISOString(),
        } as ChannelMsg,
      ]
      setMsgs(msgsRef.current)
      scrollToBottom()
    }
    // Whatever happens next — sent, failed, reloaded — this bubble is temporary.
    const dropLocal = () => {
      const without = msgsRef.current.filter((m) => m.id !== echoId)
      if (without.length !== msgsRef.current.length) {
        msgsRef.current = without
        setMsgs(without)
      }
    }
    try {
      if (shots.length > 0) {
        evt = await dispatch({
          type: 'photo.posted',
          actor: 'me',
          source: 'nimue',
          status: 'syncing',
          payload: { spaceId, channelSlug, count: shots.length, caption: text || undefined },
        })
      }
      const attachments: Array<{ media: number | string; caption?: string }> = []
      const visionImages: LeoImage[] = []
      for (let i = 0; i < shots.length; i++) {
        const shot = shots[i]!
        if (shot.mediaId != null) {
          // Reused channel image — already in cloud storage, just reference it.
          attachments.push({ media: shot.mediaId })
          visionImages.push({ url: shot.preview, mediaId: shot.mediaId })
          continue
        }
        if (!shot.blob) continue
        if (shot.video) {
          // A clip — upload DIRECT to R2 (presigned PUT), bypassing Vercel's
          // ~4.5 MB function wall so big clips work. Preserve the real filename
          // (extension) when we have it.
          const name = (shot.blob as File).name || `clip-${i + 1}.mp4`
          const up = await uploadMediaDirect(shot.blob, `${channelName} clip ${i + 1}`, name)
          attachments.push({ media: up.mediaId })
          continue
        }
        const up = await uploadMedia(shot.blob, `${channelName} photo ${i + 1}`, `c-${i + 1}.jpg`)
        attachments.push({ media: up.mediaId })
        visionImages.push({ url: up.url, mediaId: up.mediaId })
      }
      const hasVideo = shots.some((s) => s?.video)
      await sendChannelMessage(spaceId, channelSlug, text || (hasVideo ? '(video)' : '(photos)'), attachments)
      if (evt) await updateEventStatus(evt.id, 'synced')
      // Reload latest so our message (and any media) appears canonically.
      // MUST be a fresh network read — cache-first here returned the pre-send
      // page, so the sent bubble never appeared until re-entering the channel.
      const page = await loadChannelHistory(spaceId, channelSlug, undefined, 15, true)
      // Canonical copy is in hand — retire the optimistic one BEFORE merging so
      // the message never appears twice, even for a frame.
      dropLocal()
      merge(page.messages)
      scrollToBottom()
      wake() // poll fast to catch LEO's reply

      if(directPerson)return
      // Drive LEO's response — same as the web (post msg, THEN trigger /api/leo/stream).
      // Without this, channel messages never reach LEO. The decaying poll surfaces
      // the reply (persisted by the stream endpoint) within a couple seconds.
      askLeoStream(
        text || 'Take an inventory of the items in these photos.',
        { spaceId, channelSlug, images: visionImages },
        (ev) => {
          if (ev.type === 'start') {
            const id = ev.messageId != null ? String(ev.messageId) : '__leo_streaming__'
            streamingIdRef.current = id
            upsertStreaming(id, { text: '', activeTool: undefined })
            scrollToBottom()
          } else if (ev.type === 'delta') {
            const id = streamingIdRef.current
            if (id) {
              const prev = msgsRef.current.find((m) => m.id === id)?.text || ''
              upsertStreaming(id, { text: prev + (ev.text || ''), activeTool: undefined })
              scrollToBottom()
            }
          } else if (ev.type === 'tool_call') {
            const id = streamingIdRef.current
            if (id && ev.name) {
              const verb = ev.toolStatus === 'executed' ? 'ran' : ev.toolStatus === 'executing' ? 'running' : 'calling'
              upsertStreaming(id, { activeTool: `${verb} ${ev.name}` })
            }
          }
        },
      )
        .then((reply) => {
          if (reply.clientDirectives && reply.clientDirectives.length > 0) {
            void executeClientDirectives(reply.clientDirectives, {
              navigate: (route) => router.push(route),
            })
          }
          const localId = streamingIdRef.current
          streamingIdRef.current = null
          if (localId) {
            // Rename the streaming bubble to the SERVER message id (from the `done`
            // event) so the decaying poll reconciles it BY ID instead of leaving a
            // duplicate — and lock in the full streamed text. Never remove it (the
            // old drop-and-repoll path is what made replies vanish then re-appear
            // truncated).
            const finalId = reply.messageId != null ? String(reply.messageId) : localId
            const cur = msgsRef.current
            const renamed = cur.map((m) =>
              m.id === localId
                ? {
                    ...m,
                    id: finalId,
                    text: reply.text || m.text,
                    images: reply.images && reply.images.length ? reply.images : m.images,
                    activeTool: undefined,
                  }
                : m,
            )
            // If the poll already inserted finalId, keep only the first (the renamed
            // bubble, which holds the full text).
            const seen = new Set<string>()
            const deduped = renamed.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
            msgsRef.current = deduped
            setMsgs(deduped)
          }
          wake()
          // Auto-read: if this turn was voice-initiated, speak LEO's complete reply once.
          if (voiceReplyPendingRef.current && reply.text?.trim()) {
            voiceReplyPendingRef.current = false
            toggleSpeak(reply.text)
          }
          // Navigation directive (e.g. "take me to Psalm 32" → open_passage). DON'T
          // auto-redirect — that interrupts read-aloud and is presumptuous. Attach it
          // to the message as a tap-to-open chip instead (also how Nimue hands off to
          // the user portal for admin functions it doesn't implement).
          if (reply.navigateTo?.path && localId) {
            const nav = reply.navigateTo
            const cur2 = msgsRef.current.map((m) =>
              m.id === (reply.messageId != null ? String(reply.messageId) : localId)
                ? { ...m, navAction: { path: nav.path, label: nav.label } }
                : m,
            )
            msgsRef.current = cur2
            setMsgs(cur2)
          }
        })
        .catch(() => {
          streamingIdRef.current = null
          /* LEO trigger is best-effort; the message is already posted */
        })
    } catch (e) {
      if (evt) await updateEventStatus(evt.id, 'failed')
      // The echo represented a message that never landed — take it back rather
      // than leave a bubble that looks sent. The error banner says what happened.
      dropLocal()
      setErr(e instanceof Error ? e.message : 'Send failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', paddingTop: 'calc(4.1rem + env(safe-area-inset-top))' }}>
      <PortalRibbon
        backHref={directPerson?'/people':spaceId ? `/channels?space=${encodeURIComponent(spaceId)}&name=${encodeURIComponent(spaceName)}` : '/spaces'}
        backLabel={directPerson?'PEOPLE':'CHANNELS'}
      />
      <header style={{ padding: '0 1rem 0.5rem', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <Link href={directPerson?'/people':`/channels?space=${encodeURIComponent(spaceId)}&name=${encodeURIComponent(spaceName)}`} style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
            ‹ {directPerson?'PEOPLE · PRIVATE MESSAGE':spaceName.toUpperCase() || 'CHANNELS'}
          </Link>
          <button type="button" onClick={openSwitcher} style={{ marginTop: 4, padding: 0, border: 'none', background: 'transparent', fontSize: '1.25rem', letterSpacing: '0.08em', fontWeight: 700, color: 'var(--lcars-blue)', cursor: 'pointer', textAlign: 'left', display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} aria-label="Switch channel"># {channelName} <span style={{ fontSize: '0.7rem', color: 'var(--lcars-text-muted)' }}>▾</span></button>
        </div>
        {identity&&<small style={{maxWidth:'42%',fontSize:12,color:'var(--lcars-amber)'}}>{identity}</small>}
        {/* Pin favorite channel to Home Switchboard */}
        {spaceId && channelSlug && !reserved && (
          <button
            type="button"
            onClick={() => void handleTogglePin()}
            aria-label={pinnedToHome ? 'Unpin channel from Home' : 'Pin channel to Home'}
            title={pinnedToHome ? 'Pinned to Home Switchboard (tap to unpin)' : 'Pin channel to Home Switchboard'}
            style={{
              flexShrink: 0,
              marginTop: 2,
              marginRight: 6,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 34,
              height: 34,
              borderRadius: 9,
              border: `1px solid ${pinnedToHome ? 'var(--lcars-amber)' : 'rgba(150,170,210,0.3)'}`,
              background: pinnedToHome ? 'rgba(245,166,35,0.16)' : 'transparent',
              color: pinnedToHome ? 'var(--lcars-amber)' : 'var(--lcars-text-muted)',
              fontSize: '1rem',
              cursor: 'pointer',
            }}
          >
            {pinnedToHome ? '★' : '☆'}
          </button>
        )}
        <button type="button" aria-haspopup="dialog" style={{...toolStyle, minHeight:44, padding:'0 14px', flexShrink:0}} onClick={() => tools.current?.showModal()}>Tools</button>
      </header>
      <dialog ref={tools} aria-label="Channel tools" style={panelStyle}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
          <strong>Channel tools</strong>
          <button type="button" style={{...toolStyle,minHeight:44,padding:'0 12px'}} onClick={() => tools.current?.close()}>Close</button>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
          <Link style={toolStyle} href={`/media?space=${encodeURIComponent(spaceId)}&channel=${encodeURIComponent(channelSlug)}&name=${encodeURIComponent(channelName)}`}>Channel media</Link>
          <button type="button" style={toolStyle} onClick={() => { tools.current?.close(); setShowArcade(true); arcade.current?.showModal() }}>Arcade</button>
          <button type="button" style={toolStyle} onClick={() => { tools.current?.close(); void openChannelPicker() }}>Attach photo</button>
          <button type="button" style={toolStyle} onClick={() => { tools.current?.close(); openSwitcher() }}>Switch channel</button>
          {meId && channelSlug === 'dm-'+meId+'-leo' && ['Portal overview','Review drafts','Review recent media','Plan a service','Plan a room','Plan an event','Review file ownership'].map(label=><button key={label} type="button" style={toolStyle} onClick={()=>{tools.current?.close();choosePlan(label);setShowPlanner(true);planner.current?.showModal()}}>{label}</button>)}
          <Link href="/portals" style={toolStyle} onClick={()=>tools.current?.close()}>Switch portal</Link>
          <Link style={toolStyle} href="/posts">Portal posts</Link>
          <Link style={toolStyle} href="/camera-sync">Camera sync</Link>
        </div>
      </dialog>
      <dialog ref={planner} aria-label="Service and room planner" style={panelStyle} onClose={()=>setShowPlanner(false)}>
        <button type="button" style={{...toolStyle,minHeight:44,padding:'0 14px'}} onClick={()=>planner.current?.close()}>Back to chat</button>
        {showPlanner && <p>{getCurrentEnterprise().name} · {planQuestion}</p>}
        {showPlanner && meId && channelSlug === 'dm-'+meId+'-leo' && (()=>{
          const origin=new URL(getCurrentEnterprise().baseUrl).origin
          return <PrimerCard space={spaceId} channel={channelSlug} user={meId} question={planQuestion} origin={origin}
            token={()=>new URL(getCurrentEnterprise().baseUrl).origin===origin?getAuthToken():null}/>
        })()}
      </dialog>
      <dialog ref={arcade} aria-label="Arcade" style={panelStyle} onClose={() => setShowArcade(false)}>
        <button type="button" style={{...toolStyle,minHeight:44,padding:'0 14px'}} onClick={() => arcade.current?.close()}>Back to chat</button>
        {showArcade && <ArcadeShelf key={tenantScopeClause()} scope={tenantScopeClause()} />}
      </dialog>

      <div ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflowY: 'auto', padding: '0.5rem 1rem 1rem', display: 'flex', flexDirection: 'column', gap: 10, position: 'relative' }}>
        {!loaded && <ChatSkeleton />}
        {loaded && !hasMore && msgs.length > 0 && (
          <div style={{ textAlign: 'center', fontSize: '0.55rem', letterSpacing: '0.16em', color: 'var(--lcars-blue-deep)' }}>◇ START OF CHANNEL</div>
        )}
        {loaded && msgs.length === 0 && (
          <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)', marginTop: '1rem' }}>No messages yet — say hello.</p>
        )}
        {msgs.map((m) => {
          const isMe = m.authorId && meId && m.authorId === meId
          return (
            <div key={m.id} style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start' }}>
              <div style={{ maxWidth: '85%' }}>
                {!isMe && (
                  <div style={{ fontSize: '0.55rem', letterSpacing: '0.1em', color: m.isAgent ? 'var(--chat-leo-name)' : 'var(--chat-name-muted)', marginBottom: 2, paddingLeft: 6 }}>
                    {m.authorName}
                  </div>
                )}
                <div
                  style={{
                    padding: '0.55rem 0.8rem',
                    borderRadius: isMe ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                    background: isMe ? 'var(--chat-user-bg)' : m.isAgent ? 'var(--chat-leo-bg)' : 'var(--chat-other-bg)',
                    border: m.isAgent ? '1px solid var(--chat-leo-border)' : isMe ? 'none' : '1px solid rgba(180,200,230,0.10)',
                    color: isMe ? 'var(--chat-user-text)' : m.isAgent ? 'var(--chat-leo-text)' : 'var(--chat-other-text)',
                    fontSize: '0.85rem',
                    lineHeight: 1.45,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {m.isAgent&&briefingCards(m.text).length ? <MobileBriefing text={m.text}/> : <ChatMarkdown text={m.text} />}
                  {/* Live tool-call chip while LEO is working (streams in real time). */}
                  {m.activeTool && (
                    <div style={{ marginTop: m.text ? 6 : 0, fontSize: '0.6rem', letterSpacing: '0.05em', color: 'var(--lcars-amber)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span aria-hidden style={{ animation: 'lcars-glow-pulse 1.4s ease-in-out infinite' }}>⚙</span>
                      {m.activeTool}…
                    </div>
                  )}
                  {/* Nothing yet (just started, before the first token) — a quiet pulse. */}
                  {m.isAgent && !m.text && !m.activeTool && (
                    <span aria-hidden style={{ color: 'var(--lcars-text-muted)', animation: 'lcars-glow-pulse 1.4s ease-in-out infinite' }}>…</span>
                  )}
                  {m.images.length > 0 && <MsgImages images={m.images} />}
                  {m.videos?.length > 0 && <MsgVideos videos={m.videos} />}
                  {/* Tap-to-navigate chip — never auto-redirects (respects read-aloud). */}
                  {m.navAction && (
                    <button
                      type="button"
                      onClick={() => router.push(leoNavToRoute(m.navAction!.path))}
                      style={{
                        marginTop: 8,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '0.4rem 0.7rem',
                        borderRadius: 10,
                        border: '1px solid rgba(245,166,35,0.4)',
                        background: 'rgba(245,166,35,0.1)',
                        color: 'var(--lcars-amber)',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      📖 {m.navAction.label || 'Open in reader'} →
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', justifyContent: isMe ? 'flex-end' : 'flex-start', alignItems: 'center', flexWrap: 'wrap' }}>
                  {m.text && <MessageActions text={m.text} />}
                  {!isMe && !m.isAgent && (
                    <button
                      type="button"
                      onClick={() => reportMsg(m.id)}
                      disabled={reported.has(m.id)}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: '2px 6px',
                        fontSize: '0.55rem',
                        letterSpacing: '0.08em',
                        color: reported.has(m.id) ? 'var(--lcars-amber)' : 'var(--chat-name-muted)',
                        cursor: reported.has(m.id) ? 'default' : 'pointer',
                        opacity: reported.has(m.id) ? 0.9 : 0.5,
                      }}
                    >
                      {reported.has(m.id) ? '⚑ Reported' : '⚑ Report'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
        {err && <div style={{ fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}
      </div>

      {meId && channelSlug === 'dm-'+meId+'-leo' && (() => {
        const origin = new URL(getCurrentEnterprise().baseUrl).origin
        const question = [...msgs].reverse().find(m=>m.authorId===meId && !m.isAgent)?.text || ''
        return <PrimerCard space={spaceId} channel={channelSlug} user={meId} question={question}
          origin={origin} token={()=>new URL(getCurrentEnterprise().baseUrl).origin===origin?getAuthToken():null} />
      })()}

      {newCount > 0 && (
        <button
          type="button"
          onClick={jumpToNew}
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            bottom: 78,
            zIndex: 20,
            padding: '0.4rem 0.9rem',
            borderRadius: 999,
            border: 'none',
            background: 'var(--lcars-blue)',
            color: '#08111f',
            fontSize: '0.66rem',
            fontWeight: 700,
            letterSpacing: '0.08em',
            boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
            cursor: 'pointer',
          }}
        >
          ↓ {newCount} NEW MESSAGE{newCount === 1 ? '' : 'S'}
        </button>
      )}

      {pending.length > 0 && (
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '0.5rem 0.8rem', borderTop: '1px solid rgba(34,204,136,0.15)' }}>
          {pending.map((p, i) => (
            <div key={i} style={{ position: 'relative', flexShrink: 0 }}>
              {p.video ? (
                <div style={{ width: 52, height: 52, borderRadius: 8, border: '1px solid var(--lcars-amber)', background: 'rgba(245,166,35,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }} aria-label="Video clip">🎬</div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.preview} alt="" style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--lcars-green)' }} />
              )}
              <button type="button" onClick={() => setPending((pp) => pp.filter((_, j) => j !== i))} style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', border: 'none', background: 'var(--lcars-red)', color: '#fff', fontSize: 11, cursor: 'pointer' }}>×</button>
            </div>
          ))}
        </div>
      )}

      {/* Channel quick-switcher (slide-up bottom sheet) — thumb-zone, one-handed. */}
      {switcher && (
        <div
          onClick={() => setSwitcher(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(0,0,0,0.55)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'rgba(14,16,28,0.98)',
              borderTop: '1px solid rgba(153,204,255,0.18)',
              borderRadius: '18px 18px 0 0',
              maxHeight: '62vh',
              display: 'flex',
              flexDirection: 'column',
              paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))',
              boxShadow: '0 -12px 40px rgba(0,0,0,0.5)',
              animation: 'nimueSheetUp 180ms ease-out',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'center', padding: '0.6rem 0 0.3rem' }}>
              <div style={{ width: 40, height: 4, borderRadius: 999, background: 'rgba(153,204,255,0.3)' }} />
            </div>
            <Link
              href="/"
              onClick={() => setSwitcher(false)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                margin: '0 0.6rem 0.3rem',
                padding: '0.85rem 0.9rem',
                borderRadius: 12,
                background: 'rgba(245,166,35,0.10)',
                border: '1px solid rgba(245,166,35,0.25)',
                color: 'var(--lcars-amber)',
                fontSize: '0.9rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                textDecoration: 'none',
              }}
            >
              <span style={{ fontSize: '1.05rem' }}>⌂</span>
              <span style={{ flex: 1 }}>Home</span>
              <span style={{ fontSize: '0.6rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)' }}>↗</span>
            </Link>
            <div style={{ padding: '0.2rem 1.1rem 0.5rem', fontSize: '0.55rem', letterSpacing: '0.18em', color: 'var(--lcars-text-muted)' }}>
              CHANNELS
            </div>
            <div style={{ overflowY: 'auto', padding: '0 0.6rem 0.4rem' }}>
              {channels == null ? (
                <p style={{ padding: '1rem 0.6rem', fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>Loading channels…</p>
              ) : channels.length === 0 ? (
                <p style={{ padding: '1rem 0.6rem', fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>No channels here.</p>
              ) : (
                channels.map((c) => {
                  const active = c.slug === channelSlug && (c.spaceId ? c.spaceId === spaceId : true)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => switchTo(c)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        width: '100%',
                        textAlign: 'left',
                        padding: '0.85rem 0.9rem',
                        marginBottom: 2,
                        borderRadius: 12,
                        border: 'none',
                        background: active ? 'rgba(68,136,204,0.18)' : 'transparent',
                        color: active ? 'var(--lcars-blue)' : '#e8ecff',
                        fontSize: '0.95rem',
                        fontWeight: active ? 700 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ fontSize: '1rem', color: active ? 'var(--lcars-blue)' : 'var(--lcars-text-muted)' }}>#</span>
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                      {active && <span style={{ fontSize: '0.7rem', color: 'var(--lcars-blue)' }}>●</span>}
                    </button>
                  )
                })
              )}

              {/* Direct messages — LEO + any person DMs in this space, reachable
                  without backing out to Portals. */}
              {dms && dms.length > 0 && (
                <>
                  <div style={{ padding: '0.6rem 0.5rem 0.35rem', fontSize: '0.55rem', letterSpacing: '0.18em', color: 'var(--lcars-lavender)' }}>
                    DIRECT MESSAGES
                  </div>
                  {dms.map((c) => {
                    const active = c.slug === channelSlug && (c.spaceId ? c.spaceId === spaceId : true)
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => switchTo(c)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          width: '100%',
                          textAlign: 'left',
                          padding: '0.85rem 0.9rem',
                          marginBottom: 2,
                          borderRadius: 12,
                          border: 'none',
                          background: active ? 'rgba(68,136,204,0.18)' : 'transparent',
                          color: active ? 'var(--lcars-blue)' : '#e8ecff',
                          fontSize: '0.95rem',
                          fontWeight: active ? 700 : 500,
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ fontSize: '1rem', color: active ? 'var(--lcars-blue)' : 'var(--lcars-text-muted)' }}>✉</span>
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                        {active && <span style={{ fontSize: '0.7rem', color: 'var(--lcars-blue)' }}>●</span>}
                      </button>
                    )
                  })}
                </>
              )}
            </div>
          </div>
          <style>{`@keyframes nimueSheetUp{from{transform:translateY(100%)}to{transform:translateY(0)}}`}</style>
        </div>
      )}

      {/* Voice for this channel — fail-soft when the node has no LiveKit. */}
      {spaceId && channelSlug && <VoiceBar key={spaceId+'.'+channelSlug} spaceId={spaceId} channelSlug={channelSlug} channelName={channelName} />}

      {/* Thumb-zone channel bar — tap to switch without leaving the conversation. */}
      <button
        type="button"
        onClick={openSwitcher}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          width: '100%',
          padding: '0.4rem 1rem',
          border: 'none',
          borderTop: '1px solid rgba(153,204,255,0.10)',
          background: 'rgba(10,10,20,0.9)',
          color: 'var(--lcars-blue)',
          fontSize: '0.78rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          cursor: 'pointer',
        }}
        aria-label="Switch channel"
      >
        <span style={{ fontSize: '0.66rem', color: 'var(--lcars-text-muted)' }}>▾</span>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}># {channelName}</span>
        <span style={{ marginLeft: 'auto', fontSize: '0.55rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)' }}>SWITCH</span>
      </button>

      {/* Unified composer pill (Anthropic-style): controls grouped inside one
          rounded container with the textarea, mic, and send. */}
      {picker && (
        <div
          onClick={() => setPicker(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: 'rgba(0,0,0,0.55)' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--lcars-dark-bg, #0a0a14)',
              borderTop: '1px solid rgba(204,153,204,0.3)',
              borderRadius: '16px 16px 0 0',
              padding: '1rem',
              paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
              maxHeight: '60vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: '0.68rem', letterSpacing: '0.14em', fontWeight: 700, color: 'var(--lcars-lavender)' }}>
                SELECT EXISTING MEDIA
              </span>
              <button type="button" onClick={() => setPicker(false)} style={{ background: 'transparent', border: 'none', color: 'var(--lcars-text-muted)', fontSize: '0.85rem', cursor: 'pointer' }}>
                ✕
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {(
                [
                  { id: 'channel', label: `#${channelName || 'this'}` },
                  { id: 'photos', label: '#photos' },
                  { id: 'receipts', label: '#receipts' },
                  { id: 'screenshots', label: '#screenshots' },
                  { id: 'library', label: 'ALL MEDIA' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void loadPickerSource(opt.id)}
                  style={{
                    padding: '0.3rem 0.65rem',
                    borderRadius: 999,
                    border: `1px solid ${pickerSource === opt.id ? 'var(--lcars-amber)' : 'rgba(204,153,204,0.3)'}`,
                    background: pickerSource === opt.id ? 'var(--lcars-amber)' : 'transparent',
                    color: pickerSource === opt.id ? '#0a0a14' : 'var(--lcars-lavender)',
                    fontSize: '0.58rem',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {chanImgs == null ? (
              <p style={{ fontSize: '0.7rem', color: 'var(--lcars-blue)', letterSpacing: '0.1em' }}>⟳ LOADING…</p>
            ) : chanImgs.length === 0 ? (
              <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)' }}>No reusable images in this channel yet.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 8 }}>
                {chanImgs.map((img) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => reuseChannelImage(img)}
                    style={{ padding: 0, border: '1px solid rgba(204,153,204,0.25)', borderRadius: 10, overflow: 'hidden', background: 'transparent', cursor: 'pointer', aspectRatio: '1', WebkitTapHighlightColor: 'transparent' }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.thumbnailURL || img.url} alt={img.alt || 'channel image'} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div style={{ padding: '0.5rem 0.7rem', paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))', borderTop: '1px solid rgba(153,204,255,0.12)', background: 'rgba(10,10,20,0.9)' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '0.45rem 0.55rem',
            borderRadius: 20,
            border: `1px solid ${listening ? 'var(--lcars-red)' : 'rgba(153,204,255,0.22)'}`,
            background: 'rgba(17,17,34,0.7)',
            transition: 'border-color 150ms',
          }}
        >
          {/* Row 1 — the message field, FULL WIDTH so it never squeezes to a sliver;
              grows with content up to the cap, then scrolls. */}
          <textarea
            ref={taRef}
            value={input}
            onChange={(e) => { setInput(e.target.value); autosizeComposer(); wake() }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
            placeholder={listening ? 'Listening…' : `Message #${channelName}…`}
            rows={1}
            inputMode="text"
            autoCapitalize="sentences"
            autoCorrect="on"
            spellCheck
            enterKeyHint="send"
            style={{ width: '100%', padding: '0.3rem 0.35rem', resize: 'none', height: 'auto', maxHeight: COMPOSER_MAX_H, overflowY: 'auto', lineHeight: 1.35, border: 'none', background: 'transparent', color: '#e8ecff', fontSize: '0.95rem', fontFamily: 'inherit', outline: 'none' }}
          />
          {/* Row 2 — toolbar UNDER the field: attach on the left, voice + send on the right. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button type="button" onClick={() => attach('camera')} disabled={busy} title="Camera" style={composerIcon('var(--lcars-green)', busy)} aria-label="Camera">＋</button>
            <button type="button" onClick={() => attach('photos')} disabled={busy} title="Photos / gallery" style={composerIcon('var(--lcars-blue)', busy)} aria-label="Pick from gallery">🖼</button>
            <button type="button" onClick={attachVideo} disabled={busy} title="Record / attach a short clip" style={composerIcon('var(--lcars-amber)', busy)} aria-label="Attach a short video clip">🎬</button>
            <button type="button" onClick={openChannelPicker} disabled={busy} title="Reuse an image from this channel" style={composerIcon('var(--lcars-lavender)', busy)} aria-label="Reuse a channel image">🗂</button>
            <div style={{ flex: 1 }} />
            {dictationSupported && (
              <button
                type="button"
                onClick={toggleAutoSubmit}
                title={autoSubmit ? 'Auto-send on: dictation sends when you pause' : 'Auto-send off: dictation fills the box'}
                aria-label="Toggle auto-send"
                aria-pressed={autoSubmit}
                style={{
                  flexShrink: 0,
                  padding: '0 0.5rem',
                  height: 28,
                  borderRadius: 999,
                  border: `1px solid ${autoSubmit ? 'var(--lcars-green)' : 'rgba(153,204,255,0.3)'}`,
                  background: autoSubmit ? 'rgba(34,204,136,0.14)' : 'transparent',
                  color: autoSubmit ? 'var(--lcars-green)' : 'var(--lcars-text-muted)',
                  fontSize: '0.52rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  cursor: 'pointer',
                }}
              >
                {autoSubmit ? 'AUTO ●' : 'AUTO ○'}
              </button>
            )}
            {dictationSupported && (
              <button
                type="button"
                onClick={toggleDictation}
                disabled={busy}
                title={listening ? 'Stop dictation' : 'Speak to record'}
                aria-label={listening ? 'Stop dictation' : 'Speak to record'}
                style={{
                  ...composerIcon(listening ? 'var(--lcars-red)' : 'var(--lcars-blue)', busy),
                  background: listening ? 'rgba(204,68,68,0.16)' : 'transparent',
                  animation: listening ? 'lcars-heartbeat 1.4s ease-in-out infinite' : undefined,
                  fontSize: '1.05rem',
                }}
              >
                🎙
              </button>
            )}
            <button
              type="button"
              onClick={() => send()}
              disabled={busy || (!input.trim() && pending.length === 0)}
              style={{
                width: 40,
                height: 40,
                flexShrink: 0,
                borderRadius: '50%',
                border: 'none',
                background: busy || (!input.trim() && pending.length === 0) ? 'rgba(153,204,255,0.30)' : 'var(--lcars-blue)',
                color: '#0a0a14',
                fontSize: '1.15rem',
                fontWeight: 700,
                cursor: busy ? 'wait' : 'pointer',
                transition: 'background 150ms',
              }}
              aria-label="Send"
            >▸</button>
          </div>
        </div>
      </div>
    </main>
  )
}

/** Round composer control button (attach / gallery / mic) inside the pill. */
function composerIcon(color: string, busy: boolean): React.CSSProperties {
  return {
    width: 38,
    height: 38,
    flexShrink: 0,
    borderRadius: '50%',
    border: 'none',
    background: 'transparent',
    color,
    fontSize: '1.2rem',
    lineHeight: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: busy ? 'wait' : 'pointer',
    opacity: busy ? 0.5 : 1,
  }
}

export default function ChatPage() {
  return (
    <Suspense fallback={<main style={{ padding: '3rem 1rem', color: 'var(--lcars-blue)' }}>⟳ LOADING…</main>}>
      <ChatRoute />
    </Suspense>
  )
}
