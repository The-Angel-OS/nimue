'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Player } from '@/components/Interactive/Player'
import {StoryShop} from '@/components/StoryShop'
import {WatchMemory} from '@/components/WatchMemory'
import {activeTenantSlug} from '@/lib/enterprise'
import {apiFetch,getCurrentEnterprise} from '@/lib/payload-client'
import { PortalRibbon } from '@/components/PortalRibbon'
import {
  formatTimestamp,
  getPostById,
  getPostNavList,
  listPosts,
  savePostNavList,
  type PostItem,
} from '@/lib/posts'

function PostDetailInner() {
  const router = useRouter()
  const sp = useSearchParams()
  const id = sp.get('id') || ''

  const [storyOrigin,setStoryOrigin]=useState('')
  const [post, setPost] = useState<PostItem | null>(null)
  const [navIds, setNavIds] = useState<string[]>([])
  const [err, setErr] = useState<string | null>(null)
  const videoRef=useRef<HTMLIFrameElement|null>(null)
  const [portal,setPortal]=useState<number>()
  useEffect(()=>{
    let live=true
    const ent=getCurrentEnterprise()
    const slug=activeTenantSlug(ent)
    setPortal(undefined)
    if(ent.tenantId)setPortal(Number(ent.tenantId))
    else if(slug&&post?.youtubeId){
     apiFetch('/api/tenants?depth=0&limit=1&select[slug]=true&where[slug][equals]='+encodeURIComponent(slug))
     .then(r=>r.ok?r.json():null).then(data=>{
        if(live&&data?.docs?.[0]?.slug===slug&&getCurrentEnterprise().baseUrl===ent.baseUrl)setPortal(Number(data.docs[0].id))
     }).catch(()=>{})
    }
    const clear=()=>{live=false;setPortal(undefined);setPost(null);setErr('Reopen this post from the current portal.')}
    window.addEventListener('nimue:portal',clear)
    return ()=>{live=false;window.removeEventListener('nimue:portal',clear)}
  },[post?.youtubeId])
  const [startSec, setStartSec] = useState(0)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [transcriptFilter, setTranscriptFilter] = useState('')
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const cached = getPostNavList()
    if (cached.length > 0 && (!id || cached.includes(id))) {
      setNavIds(cached)
      return
    }
    let live = true
    listPosts({ page: 1, limit: 40 })
      .then((res) => {
        if (!live) return
        const ids = res.docs.map((d) => d.id)
        savePostNavList(ids)
        setNavIds(ids)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [id])

  const currentIndex = id ? navIds.indexOf(id) : -1
  const prevId = currentIndex > 0 ? navIds[currentIndex - 1] : null
  const nextId = currentIndex >= 0 && currentIndex < navIds.length - 1 ? navIds[currentIndex + 1] : null

  const goToPost = useCallback(
    (targetId: string | null) => {
      if (!targetId) return
      const t=Number(sp.get('t'))
    setStartSec(Number.isSafeInteger(t)&&t>0&&t<=604800?t:0)
      setTranscriptOpen(false)
      setTranscriptFilter('')
      router.replace(`/posts/view?id=${encodeURIComponent(targetId)}`)
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },
    [router],
  )

  useEffect(() => {
    if (!id) {
      setErr('No post selected.')
      return
    }
    let live = true
    setPost(null)
    setErr(null)
    setStartSec(0)
    setTranscriptOpen(false)
    const origin=new URL(getCurrentEnterprise().baseUrl).origin
    setStoryOrigin(origin)
    getPostById(id)
      .then((p) => {
        if(live&&origin===new URL(getCurrentEnterprise().baseUrl).origin)setPost(p)
        else if(live)setErr('Portal changed. Return to the feed to choose a story.')
      })
      .catch((e) => {
        if (live) setErr(e instanceof Error ? e.message : String(e))
      })
    return () => {
      live = false
    }
  }, [id])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowLeft' && prevId) goToPost(prevId)
      if (e.key === 'ArrowRight' && nextId) goToPost(nextId)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [prevId, nextId, goToPost])

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    if (!t) return
    touchStartRef.current = { x: t.clientX, y: t.clientY }
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    const t = e.changedTouches[0]
    if (!start || !t) return
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    // Require deliberate horizontal swipe so vertical scrolling never misfires
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return
    if (dx < 0 && nextId) {
      goToPost(nextId)
    } else if (dx > 0 && prevId) {
      goToPost(prevId)
    }
  }

  async function openExternal(url: string) {
    try {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url })
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  const renderNavBar = () => {
    if (currentIndex < 0 || navIds.length <= 1) return null
    return (
      <div
        style={{
          maxWidth: 760,
          margin: '0 auto 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <button
          type="button"
          disabled={!prevId}
          onClick={() => goToPost(prevId)}
          style={{
            padding: '0.42rem 0.85rem',
            borderRadius: 999,
            border: `1px solid ${prevId ? 'rgba(153,204,255,0.45)' : 'rgba(153,204,255,0.14)'}`,
            background: prevId ? 'rgba(17,17,34,0.78)' : 'rgba(17,17,34,0.3)',
            color: prevId ? 'var(--lcars-blue)' : 'var(--lcars-text-muted)',
            fontSize: '0.64rem',
            fontWeight: 700,
            letterSpacing: '0.14em',
            cursor: prevId ? 'pointer' : 'default',
            opacity: prevId ? 1 : 0.45,
          }}
        >
          ‹ PREV
        </button>

        <span
          style={{
            fontSize: '0.6rem',
            fontFamily: 'monospace',
            letterSpacing: '0.14em',
            color: 'var(--lcars-text-muted)',
            textTransform: 'uppercase',
          }}
        >
          {currentIndex + 1} / {navIds.length} · SWIPE ⇄
        </span>

        <button
          type="button"
          disabled={!nextId}
          onClick={() => goToPost(nextId)}
          style={{
            padding: '0.42rem 0.85rem',
            borderRadius: 999,
            border: `1px solid ${nextId ? 'rgba(245,166,35,0.5)' : 'rgba(153,204,255,0.14)'}`,
            background: nextId ? 'rgba(245,166,35,0.12)' : 'rgba(17,17,34,0.3)',
            color: nextId ? 'var(--lcars-amber)' : 'var(--lcars-text-muted)',
            fontSize: '0.64rem',
            fontWeight: 700,
            letterSpacing: '0.14em',
            cursor: nextId ? 'pointer' : 'default',
            opacity: nextId ? 1 : 0.45,
          }}
        >
          NEXT ›
        </button>
      </div>
    )
  }

  return (
    <main
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1rem 3rem' }}
    >
      <PortalRibbon backHref="/posts" backLabel="POSTS" />

      {renderNavBar()}

      {err && <p style={{ color: 'var(--lcars-red)', fontSize: '0.82rem' }}>{err}</p>}
      {!err && !post && (
        <p style={{ fontSize: '0.72rem', letterSpacing: '0.18em', color: 'var(--lcars-blue)' }}>⟳ LOADING POST…</p>
      )}

      {post && (
        <article style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Embedded YouTube Player */}
          {post.youtubeId && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 9',
                  borderRadius: 14,
                  overflow: 'hidden',
                  background: '#000',
                  border: '1px solid rgba(245,166,35,0.28)',
                }}
              >
                <iframe ref={videoRef}
                  key={post.youtubeId}
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(post.youtubeId)}?enablejsapi=1&rel=0&start=${startSec}${startSec > 0 ? '&autoplay=1' : ''}`}
                  title={post.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              </div>
              {portal&&<WatchMemory key={portal+'-'+post.id} post={Number(post.id)} tenant={portal} video={post.youtubeId} frame={videoRef} seek={setStartSec} request={(path,init)=>{
                 if(new URL(getCurrentEnterprise().baseUrl).origin!==storyOrigin)throw Error()
                 return apiFetch(path,init)
              }}/>}
              {post.sourceUrl && (
                <button
                  type="button"
                  onClick={() =>
                    openExternal(
                      startSec > 0
                        ? `https://www.youtube.com/watch?v=${encodeURIComponent(post.youtubeId!)}&t=${startSec}s`
                        : post.sourceUrl!,
                    )
                  }
                  style={{
                    alignSelf: 'flex-start',
                    padding: '0.38rem 0.8rem',
                    borderRadius: 999,
                    border: '1px solid rgba(245,166,35,0.45)',
                    background: 'rgba(245,166,35,0.1)',
                    color: 'var(--lcars-amber)',
                    fontSize: '0.62rem',
                    fontWeight: 700,
                    letterSpacing: '0.14em',
                    cursor: 'pointer',
                  }}
                >
                  OPEN IN YOUTUBE ↗
                </button>
              )}
            </div>
          )}

          {/* Hero image for non-video posts */}
          {!post.youtubeId && post.thumbnailUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={post.thumbnailUrl}
              alt={post.title}
              style={{ width: '100%', maxHeight: 360, objectFit: 'cover', borderRadius: 14 }}
            />
          )}

          <header>
            <h1 style={{ fontSize: '1.25rem', lineHeight: 1.35, fontWeight: 700, color: '#f0f4ff' }}>
              {post.title}
            </h1>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6, fontSize: '0.62rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)' }}>
              {post.date && <span>{new Date(post.date).toLocaleDateString()}</span>}
              {post.durationLabel && (
                <span style={{ color: 'var(--lcars-amber)', fontFamily: 'monospace' }}>
                  · ⏱ {post.durationLabel}
                </span>
              )}
              {post.categories.length > 0 && (
                <span style={{ color: 'var(--lcars-blue)' }}>· {post.categories.join(' · ')}</span>
              )}
            </div>
          </header>

          {storyOrigin&&<StoryShop key={storyOrigin+post.id} origin={storyOrigin} slug={post.slug}/>}
          {/* Post body */}
          {post.interactive?.map(item => <Player key={item.url} item={item} />)}
          {post.bodyParagraphs.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: '0.95rem 1rem',
                borderRadius: 14,
                background: 'rgba(17,17,34,0.6)',
                border: '1px solid rgba(153,204,255,0.14)',
                fontSize: '0.88rem',
                lineHeight: 1.6,
                color: '#dde4ff',
              }}
            >
              {post.bodyParagraphs.map((para, idx) => (
                <p key={idx} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                  {para}
                </p>
              ))}
            </div>
          )}

          {/* Collapsible searchable Transcripts */}
          {post.transcripts.map((tr, tIdx) => {
            const q = transcriptFilter.trim().toLowerCase()
            const filtered = q
              ? tr.segments.filter((s) => s.text.toLowerCase().includes(q))
              : tr.segments
            return (
              <section
                key={tIdx}
                style={{
                  borderRadius: 14,
                  border: '1px solid rgba(204,153,204,0.28)',
                  background: 'rgba(17,17,34,0.68)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setTranscriptOpen((o) => !o)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.8rem 1rem',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--lcars-lavender)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    letterSpacing: '0.16em',
                    cursor: 'pointer',
                  }}
                >
                  <span>
                    {transcriptOpen ? '▾' : '▸'} {tr.title.toUpperCase()} ({tr.segments.length || 1})
                  </span>
                  <span style={{ fontSize: '0.58rem', color: 'var(--lcars-text-muted)' }}>
                    {transcriptOpen ? 'HIDE' : 'SHOW'}
                  </span>
                </button>

                {transcriptOpen && (
                  <div style={{ padding: '0 0.9rem 0.9rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {tr.segments.length > 0 && (
                      <input
                        type="search"
                        value={transcriptFilter}
                        onChange={(e) => setTranscriptFilter(e.target.value)}
                        placeholder="Filter transcript…"
                        style={{
                          width: '100%',
                          padding: '0.5rem 0.75rem',
                          borderRadius: 10,
                          border: '1px solid rgba(153,204,255,0.22)',
                          background: 'rgba(10,10,20,0.75)',
                          color: '#e8ecff',
                          fontSize: '0.8rem',
                        }}
                      />
                    )}
                    {filtered.length > 0 ? (
                      <div style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {filtered.map((seg, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => setStartSec(seg.startSec)}
                            style={{
                              display: 'flex',
                              gap: 8,
                              alignItems: 'flex-start',
                              textAlign: 'left',
                              padding: '0.35rem 0.45rem',
                              borderRadius: 8,
                              border: 'none',
                              background: 'rgba(255,255,255,0.03)',
                              color: '#dce4ff',
                              fontSize: '0.78rem',
                              lineHeight: 1.45,
                              cursor: 'pointer',
                            }}
                          >
                            <span style={{ color: 'var(--lcars-amber)', fontFamily: 'monospace', fontSize: '0.72rem', flexShrink: 0 }}>
                              [{formatTimestamp(seg.startSec)}]
                            </span>
                            <span>{seg.text}</span>
                          </button>
                        ))}
                      </div>
                    ) : tr.rawText ? (
                      <p style={{ fontSize: '0.78rem', lineHeight: 1.55, color: '#dce4ff', whiteSpace: 'pre-wrap' }}>
                        {tr.rawText}
                      </p>
                    ) : (
                      <p style={{ fontSize: '0.76rem', color: 'var(--lcars-text-muted)' }}>No matching lines.</p>
                    )}
                  </div>
                )}
              </section>
            )
          })}
        </article>
      )}
    </main>
  )
}

export default function PostDetailPage() {
  return (
    <Suspense fallback={<main style={{ minHeight: '100dvh', background: '#0a0a14' }} />}>
      <PostDetailInner />
    </Suspense>
  )
}
