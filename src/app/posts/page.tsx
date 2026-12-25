'use client'

import React, { useEffect, useState } from 'react'
import { ArcadeShelf } from '@/components/Interactive/ArcadeShelf'
import { apiFetch,getCurrentEnterprise,tenantScopeClause } from '@/lib/payload-client'
import {activeTenantSlug} from '@/lib/enterprise'
import {SavedStories} from '@/components/SavedStories'
import Link from 'next/link'
import { PortalRibbon } from '@/components/PortalRibbon'
import {
  listPostCategories,
  listPosts,
  savePostNavList,
  type PostCategoryOption,
  type PostItem,
} from '@/lib/posts'

type FeedKind = 'all' | 'videos' | 'posts'

export default function PostsPage() {
  const [revision,reset]=useState(0)
  useEffect(()=>{
    const change=()=>reset(v=>v+1)
    window.addEventListener('nimue:portal',change)
    return ()=>window.removeEventListener('nimue:portal',change)
  },[])
  return <PortalPosts key={revision}/>
}
function PortalPosts() {
  const [library,setLibrary]=useState<number>()
  const [opening,setOpening]=useState(false)
  const [libraryError,setLibraryError]=useState('')
  async function openLibrary(){
    if(library){setLibrary(undefined);return}
    setOpening(true);setLibraryError('')
    try{
      const ent=getCurrentEnterprise()
      let id=Number(ent.tenantId)
      if(!id){
        const slug=activeTenantSlug(ent)
        if(!slug)throw Error()
        const r=await apiFetch('/api/tenants?depth=0&limit=1&select[slug]=true&where[slug][equals]='+encodeURIComponent(slug))
        if(!r.ok)throw Error()
        const row=(await r.json()).docs[0]
        if(row?.slug!==slug)throw Error()
        id=Number(row.id)
      }
      if(!Number.isSafeInteger(id)||id<1)throw Error()
      setLibrary(id)
    }catch{setLibraryError('Select a portal to open favorites.')}
    finally{setOpening(false)}
  }
  const [playing, setPlaying] = useState(false)
  const scope = playing ? tenantScopeClause() : ''
  const [kind, setKind] = useState<FeedKind>('all')
  const [categories, setCategories] = useState<PostCategoryOption[]>([])
  const [categoryId, setCategoryId] = useState<string>('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [posts, setPosts] = useState<PostItem[] | null>(null)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    listPostCategories().then(setCategories).catch(() => {})
  }, [])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    let live = true
    setPosts(null)
    setErr(null)
    setPage(1)
    listPosts({ page: 1, limit: 20, search: debouncedQuery, kind, categoryId: categoryId || undefined, sortOrder })
      .then((res) => {
        if (!live) return
        setPosts(res.docs)
        savePostNavList(res.docs.map((d) => d.id))
        setHasMore(res.hasNextPage)
        setTotal(res.totalDocs)
      })
      .catch((e) => {
        if (!live) return
        setErr(e instanceof Error ? e.message : String(e))
        setPosts([])
      })
    return () => {
      live = false
    }
  }, [kind, debouncedQuery, categoryId, sortOrder])

  async function loadMore() {
    if (!hasMore || loadingMore) return
    setLoadingMore(true)
    try {
      const next = page + 1
      const res = await listPosts({ page: next, limit: 20, search: debouncedQuery, kind, categoryId: categoryId || undefined, sortOrder })
      setPosts((prev) => {
        const merged = [...(prev ?? []), ...res.docs]
        savePostNavList(merged.map((d) => d.id))
        return merged
      })
      setPage(next)
      setHasMore(res.hasNextPage)
      setTotal(res.totalDocs)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1rem 3rem' }}>
      <PortalRibbon backHref="/" />

      <header style={{ marginBottom: '0.9rem' }}>
        <h1
          style={{
            fontSize: '1.5rem',
            letterSpacing: '0.2em',
            fontWeight: 700,
            color: 'var(--lcars-lavender)',
            textShadow: '0 0 14px rgba(204,153,204,0.3)',
          }}
        >
          {playing ? 'INTERACTIVE POSTS' : 'POSTS & VIDEOS'}
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {playing ? 'From this portal' : posts == null ? 'Loading portal stream…' : `${total} item${total === 1 ? '' : 's'} in this portal`}
        </p>
      </header>

      <button style={{minHeight:44,color:'var(--lcars-amber)'}} type="button" disabled={opening} aria-expanded={Boolean(library)} onClick={openLibrary}>{library?'Close favorites':'★ Favorites & field progress'}</button>
      {libraryError&&<p role="status">{libraryError}</p>}
      {library&&<SavedStories key={library} tenant={library} request={apiFetch}
        walk={library===5&&new URL(getCurrentEnterprise().baseUrl).hostname==='clearwater-cruisin.spacesangels.com'}
        href={p=>'/posts/view?id='+p.id}
        candidates={(posts||[]).slice(0,10).map(p=>({id:Number(p.id),title:p.title,slug:p.slug})).filter(p=>Number.isSafeInteger(p.id)&&p.id>0)}/>}
      <div role="group" aria-label="Browse portal" style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
        {['Read & watch', '▶ Play'].map((label, i) => (
          <button key={label} type="button" aria-pressed={playing === Boolean(i)}
            onClick={() => setPlaying(Boolean(i))}
            style={{ flex: 1, minHeight: 46, borderRadius: 24, fontWeight: 700,
              border: '1px solid #48556f', background: playing === Boolean(i) ? 'var(--lcars-amber)' : '#111122',
              color: playing === Boolean(i) ? '#101321' : 'var(--lcars-blue)' }}>
            {label}
          </button>
        ))}
      </div>
      {playing ? <ArcadeShelf key={scope} scope={scope} /> : <>
      {/* Search + Kind filter pills */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: '1rem' }}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search posts & videos…"
          style={{
            width: '100%',
            padding: '0.65rem 0.9rem',
            borderRadius: 12,
            border: '1px solid rgba(204,153,204,0.28)',
            background: 'rgba(17,17,34,0.72)',
            color: '#e8ecff',
            fontSize: '0.88rem',
            outline: 'none',
          }}
        />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {(['all', 'videos', 'posts'] as FeedKind[]).map((k) => {
            const active = kind === k
            const label = k === 'all' ? 'ALL' : k === 'videos' ? '▶ VIDEOS' : '📄 POSTS'
            return (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                style={{
                  padding: '0.35rem 0.8rem',
                  borderRadius: 999,
                  fontSize: '0.6rem',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.25)'}`,
                  background: active ? 'var(--lcars-amber)' : 'rgba(17,17,34,0.6)',
                  color: active ? '#0a0a14' : 'var(--lcars-blue)',
                  cursor: 'pointer',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                {label}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
            style={{
              marginLeft: 'auto',
              padding: '0.35rem 0.72rem',
              borderRadius: 999,
              fontSize: '0.58rem',
              fontWeight: 700,
              letterSpacing: '0.1em',
              border: '1px solid rgba(204,153,204,0.35)',
              background: 'rgba(17,17,34,0.7)',
              color: 'var(--lcars-lavender)',
              cursor: 'pointer',
            }}
          >
            {sortOrder === 'newest' ? '↓ NEWEST' : '↑ OLDEST'}
          </button>
        </div>

        {/* Dynamic portal category filter chips */}
        {categories.length > 0 && (
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, WebkitOverflowScrolling: 'touch' }}>
            <button
              type="button"
              onClick={() => setCategoryId('')}
              style={{
                flexShrink: 0,
                padding: '0.28rem 0.7rem',
                borderRadius: 999,
                fontSize: '0.58rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                border: `1px solid ${categoryId === '' ? 'var(--lcars-green)' : 'rgba(153,204,255,0.2)'}`,
                background: categoryId === '' ? 'rgba(34,204,136,0.18)' : 'transparent',
                color: categoryId === '' ? 'var(--lcars-green)' : 'var(--lcars-text-muted)',
                cursor: 'pointer',
              }}
            >
              ALL CATEGORIES
            </button>
            {categories.map((c) => {
              const active = categoryId === c.id
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(active ? '' : c.id)}
                  style={{
                    flexShrink: 0,
                    padding: '0.28rem 0.7rem',
                    borderRadius: 999,
                    fontSize: '0.58rem',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    border: `1px solid ${active ? 'var(--lcars-green)' : 'rgba(153,204,255,0.2)'}`,
                    background: active ? 'rgba(34,204,136,0.18)' : 'transparent',
                    color: active ? 'var(--lcars-green)' : 'var(--lcars-text-muted)',
                    cursor: 'pointer',
                  }}
                >
                  {c.title.toUpperCase()}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {err && (
        <p style={{ color: 'var(--lcars-red)', fontSize: '0.78rem', marginBottom: 12 }}>{err}</p>
      )}

      {posts == null ? (
        <p style={{ fontSize: '0.72rem', letterSpacing: '0.18em', color: 'var(--lcars-blue)' }}>⟳ LOADING STREAM…</p>
      ) : posts.length === 0 ? (
        <div
          style={{
            border: '1px solid rgba(204,153,204,0.2)',
            borderRadius: 14,
            padding: '1.25rem',
            fontSize: '0.82rem',
            color: 'var(--lcars-text-muted)',
          }}
        >
          No posts or videos found for this filter.
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 12,
            }}
          >
            {posts.map((p) => (
              <Link
                key={p.id}
                href={`/posts/view?id=${encodeURIComponent(p.id)}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  borderRadius: 14,
                  overflow: 'hidden',
                  background: 'rgba(17,17,34,0.68)',
                  border: '1px solid rgba(204,153,204,0.22)',
                  textDecoration: 'none',
                  color: 'inherit',
                }}
              >
                {p.thumbnailUrl ? (
                  <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', background: '#05050b', overflow: 'hidden' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.thumbnailUrl}
                      alt={p.title}
                      loading="lazy"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    {p.youtubeId && (
                      <span
                        style={{
                          position: 'absolute',
                          right: 8,
                          bottom: 8,
                          padding: '0.2rem 0.5rem',
                          borderRadius: 999,
                          background: 'rgba(10,10,20,0.85)',
                          border: '1px solid var(--lcars-amber)',
                          color: 'var(--lcars-amber)',
                          fontSize: '0.58rem',
                          fontWeight: 700,
                          letterSpacing: '0.12em',
                        }}
                      >
                        {p.durationLabel ? `▶ ${p.durationLabel}` : '▶ VIDEO'}
                      </span>
                    )}
                    {p.access !== 'public' && (
                      <span
                        style={{
                          position: 'absolute',
                          left: 8,
                          top: 8,
                          padding: '0.18rem 0.5rem',
                          borderRadius: 999,
                          background: 'rgba(10,10,20,0.88)',
                          border: '1px solid var(--lcars-lavender)',
                          color: 'var(--lcars-lavender)',
                          fontSize: '0.55rem',
                          fontWeight: 700,
                          letterSpacing: '0.12em',
                        }}
                      >
                        🔒 MEMBERS
                      </span>
                    )}
                  </div>
                ) : (
                  <div
                    style={{
                      position: 'relative',
                      width: '100%',
                      aspectRatio: '16 / 9',
                      background: 'linear-gradient(135deg, #0a0a18 0%, #121830 55%, #0c263b 100%)',
                      padding: '0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid rgba(153,204,255,0.16)',
                    }}
                  >
                    <span
                      style={{
                        alignSelf: 'flex-start',
                        padding: '0.18rem 0.55rem',
                        borderRadius: 999,
                        background: 'rgba(153,204,255,0.14)',
                        border: '1px solid rgba(153,204,255,0.35)',
                        color: 'var(--lcars-blue)',
                        fontSize: '0.54rem',
                        fontWeight: 700,
                        letterSpacing: '0.14em',
                        textTransform: 'uppercase',
                      }}
                    >
                      {p.categories[0] || 'BRIEFING'}
                    </span>
                    <span
                      style={{
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        lineHeight: 1.3,
                        color: '#eef2ff',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {p.title}
                    </span>
                  </div>
                )}

                <div style={{ padding: '0.75rem 0.85rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: '0.9rem', fontWeight: 700, lineHeight: 1.35, color: '#eef2ff' }}>
                    {p.title}
                  </div>
                  {p.excerpt && (
                    <div
                      style={{
                        fontSize: '0.74rem',
                        lineHeight: 1.45,
                        color: 'var(--lcars-text-muted)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {p.excerpt}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                    <span style={{ fontSize: '0.56rem', letterSpacing: '0.12em', color: 'var(--lcars-blue)', textTransform: 'uppercase' }}>
                      {p.categories.slice(0, 2).join(' · ') || (p.youtubeId ? 'Video' : 'Post')}
                    </span>
                    {p.date && (
                      <span style={{ fontSize: '0.56rem', letterSpacing: '0.1em', color: 'var(--lcars-text-muted)' }}>
                        {new Date(p.date).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {hasMore && (
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              style={{
                marginTop: 18,
                width: '100%',
                padding: '0.8rem',
                borderRadius: 999,
                border: '1px solid var(--lcars-blue)',
                background: 'rgba(17,17,34,0.75)',
                color: 'var(--lcars-blue)',
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.18em',
                cursor: loadingMore ? 'default' : 'pointer',
              }}
            >
              {loadingMore ? 'LOADING MORE…' : 'LOAD MORE'}
            </button>
          )}
        </>
      )}
      </>}
    </main>
  )
}
