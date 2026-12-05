'use client'

import React, { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { PortalRibbon } from '@/components/PortalRibbon'
import { formatTimestamp, getPostById, type PostItem } from '@/lib/posts'

function PostDetailInner() {
  const sp = useSearchParams()
  const id = sp.get('id') || ''

  const [post, setPost] = useState<PostItem | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [startSec, setStartSec] = useState(0)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [transcriptFilter, setTranscriptFilter] = useState('')

  useEffect(() => {
    if (!id) {
      setErr('No post selected.')
      return
    }
    let live = true
    setPost(null)
    setErr(null)
    getPostById(id)
      .then((p) => {
        if (live) setPost(p)
      })
      .catch((e) => {
        if (live) setErr(e instanceof Error ? e.message : String(e))
      })
    return () => {
      live = false
    }
  }, [id])

  async function openExternal(url: string) {
    try {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url })
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1rem 3rem' }}>
      <PortalRibbon backHref="/posts" backLabel="POSTS" />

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
                <iframe
                  key={`${post.youtubeId}-${startSec}`}
                  src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(post.youtubeId)}?rel=0&start=${startSec}${startSec > 0 ? '&autoplay=1' : ''}`}
                  title={post.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              </div>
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
              {post.categories.length > 0 && (
                <span style={{ color: 'var(--lcars-blue)' }}>· {post.categories.join(' · ')}</span>
              )}
            </div>
          </header>

          {/* Post body */}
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
