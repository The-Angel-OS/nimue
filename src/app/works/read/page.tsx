'use client'

/**
 * /works/read?soul=<id>[&doc=<docId>] — the Work reader.
 *
 * Document souls: chapter chips + selected chapter markdown (deep-linkable via
 * &doc=), with bottom prev/next. Book works: paginated chapter-by-chapter
 * (image + text), with page chips + prev/next — mirrors the Core reader.
 * Suspense-wrapped because output:'export' requires it around useSearchParams.
 */

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { getWork, type WorkDetail, type WorkDoc, type WorkPage } from '@/lib/works'
import { absUrl } from '@/lib/payload-client'
import { MarkdownView } from '@/components/MarkdownView'
import { ReadAloudButton } from '@/components/ReadAloudButton'
import { ReadAlong } from '@/components/ReadAlong'
import {
  completeChapterDailySlice,
  getChapterDailyState,
  getDailyPace,
  getReaderFontScale,
  getWorkPosition,
  setDailyPace,
  setReaderFontScale,
  setWorkPosition,
  todayLocalIso,
  type DailyPaceConfig,
  type DailyPaceId,
} from '@/lib/workProgress'
import { ZoomImage } from '@/components/Lightbox'
import { PortalRibbon } from '@/components/PortalRibbon'
import { BibleNavDrawer } from '@/components/BibleNavDrawer'
import { chipLabel } from '@/lib/chipLabel'

const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"

/** Bottom sequential navigation — previous / next, auto-hidden at the ends. */
function ReaderNav({
  prevLabel,
  nextLabel,
  position,
  onPrev,
  onNext,
}: {
  prevLabel?: string | null
  nextLabel?: string | null
  position?: string
  onPrev?: () => void
  onNext?: () => void
}) {
  if (!prevLabel && !nextLabel) return null
  const btn: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
    maxWidth: '44%',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    padding: '0.6rem 0.8rem',
    borderRadius: 10,
    border: '1px solid rgba(245,166,35,0.28)',
    background: 'rgba(245,166,35,0.06)',
    color: '#e8ecff',
    cursor: 'pointer',
    textAlign: 'left',
  }
  const cap: React.CSSProperties = { fontSize: '0.52rem', letterSpacing: '0.14em', color: 'var(--lcars-blue)' }
  const ttl: React.CSSProperties = { fontFamily: HEAD, fontSize: '0.8rem', color: 'var(--lcars-amber)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  return (
    <nav style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '1.9rem 1.1rem 0' }}>
      {prevLabel ? (
        <button type="button" onClick={onPrev} style={btn}>
          <span style={cap}>‹ PREVIOUS</span>
          <span style={ttl}>{prevLabel}</span>
        </button>
      ) : <span style={{ flex: 1 }} />}
      {position && <span style={{ fontSize: '0.56rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)', flexShrink: 0 }}>{position}</span>}
      {nextLabel ? (
        <button type="button" onClick={onNext} style={{ ...btn, textAlign: 'right', alignItems: 'flex-end' }}>
          <span style={cap}>NEXT ›</span>
          <span style={ttl}>{nextLabel}</span>
        </button>
      ) : <span style={{ flex: 1 }} />}
    </nav>
  )
}

/** Horizontally-scrollable chips for jumping between chapters/pages. */
function Chips({ items, activeIdx, onPick }: { items: string[]; activeIdx: number; onPick: (i: number) => void }) {
  return (
    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '0.25rem 1rem 0.75rem', WebkitOverflowScrolling: 'touch' }}>
      {items.map((label, i) => {
        const on = i === activeIdx
        return (
          <button
            key={i}
            type="button"
            onClick={() => onPick(i)}
            style={{
              flexShrink: 0,
              padding: '0.4rem 0.8rem',
              borderRadius: 999,
              border: '1px solid ' + (on ? 'var(--lcars-amber)' : 'rgba(245,166,35,0.2)'),
              background: on ? 'var(--lcars-amber)' : 'transparent',
              color: on ? '#0a0a14' : 'var(--lcars-text-muted)',
              fontFamily: HEAD,
              fontSize: '0.62rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            {chipLabel(label)}
          </button>
        )
      })}
    </div>
  )
}

function ReaderInner() {
  const params = useSearchParams()
  const router = useRouter()
  const soulId = params.get('soul') || ''
  const docId = params.get('doc') || ''
  // Deep-link into a book work's page (e.g. Daily Bread → today's chapter).
  // Prefer `ref` (GEN.22) — stable across sources; `order` is a fallback but
  // differs by source (manifest 1-based vs message JSON 0-based).
  const pageRef = params.get('ref') || ''
  const pageOrder = Number(params.get('page') || 0)

  const [work, setWork] = useState<WorkDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    // No ?soul= (malformed deep link): don't sit on the spinner forever — clear
    // loading so the "Work not found" branch renders.
    if (!soulId) {
      setWork(null)
      setError('no work specified')
      setLoading(false)
      return
    }
    setLoading(true)
    getWork(soulId).then((r) => {
      setWork(r.work)
      setError(r.error)
      setLoading(false)
    })
  }, [soulId])

  const activeDoc = useMemo(() => {
    if (!work?.docs?.length) return null
    return work.docs.find((d) => d.id === docId) || work.docs.find((d) => d.id === work.defaultDoc) || work.docs[0]
  }, [work, docId])

  function selectDoc(id: string) {
    router.replace(`/works/read?soul=${encodeURIComponent(soulId)}&doc=${encodeURIComponent(id)}`)
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(3.4rem + env(safe-area-inset-top)) 0 3rem' }}>
      <PortalRibbon backHref="/works" backLabel="LIBRARY" />

      {loading ? (
        <p style={{ padding: '1rem', fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ RETRIEVING WORK…</p>
      ) : !work ? (
        <div style={{ margin: '1rem', border: '1px solid rgba(204,99,99,0.3)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          Work not found.{error && <span style={{ color: 'var(--lcars-red)' }}> ({error})</span>}
        </div>
      ) : (
        <>
          <header style={{ padding: '0.5rem 1rem 0.75rem' }}>
            <h1 style={{ fontFamily: HEAD, fontSize: '1.5rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--lcars-amber)', textShadow: '0 0 14px rgba(245,166,35,0.25)' }}>
              {work.title}
            </h1>
            {work.subtitle && <p style={{ marginTop: 2, fontSize: '0.82rem', color: 'var(--lcars-lavender)' }}>{work.subtitle}</p>}
            {work.canonicalOrigin && (
              <p style={{ marginTop: 4, fontSize: '0.54rem', letterSpacing: '0.1em', color: 'var(--lcars-text-muted)' }}>
                CANONICAL · {work.canonicalOrigin.replace(/^https?:\/\//, '')}
              </p>
            )}
          </header>

          {work.type === 'document' ? (
            <DocumentReader work={work} activeDocId={activeDoc?.id} onSelect={selectDoc} />
          ) : (
            <BookReader work={work} soulId={soulId} initialPageOrder={pageOrder} initialPageRef={pageRef} />
          )}
        </>
      )}
    </main>
  )
}

function DocumentReader({ work, activeDocId, onSelect }: { work: WorkDetail; activeDocId?: string; onSelect: (id: string) => void }) {
  const docs: WorkDoc[] = work.docs || []
  const idx = docs.findIndex((d) => d.id === activeDocId)
  const active = idx >= 0 ? docs[idx] : undefined
  const prev = idx > 0 ? docs[idx - 1] : null
  const next = idx >= 0 && idx < docs.length - 1 ? docs[idx + 1] : null

  // Scroll to top when the chapter changes.
  useEffect(() => { window.scrollTo({ top: 0 }) }, [activeDocId])

  return (
    <>
      <Chips items={docs.map((d) => d.title)} activeIdx={idx} onPick={(i) => onSelect(docs[i].id)} />

      {active && (
        <article style={{ padding: '0 1.1rem' }}>
          {active.image && (
            <ZoomImage src={absUrl(active.image)} style={{ width: '100%', borderRadius: 10, marginBottom: '0.8rem' }} />
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <p style={{ fontSize: '0.56rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--lcars-blue-deep)' }}>
              {active.tier}
              {active.date ? ` · ${active.date}` : ''}
            </p>
            <ReadAloudButton text={active.body} />
          </div>
          <MarkdownView body={active.body} />
        </article>
      )}

      <ReaderNav
        prevLabel={prev ? chipLabel(prev.title, 32) : undefined}
        nextLabel={next ? chipLabel(next.title, 32) : undefined}
        position={idx >= 0 ? `${idx + 1} / ${docs.length}` : undefined}
        onPrev={() => prev && onSelect(prev.id)}
        onNext={() => next && onSelect(next.id)}
      />

      {work.links && work.links.length > 0 && (
        <div style={{ margin: '1.5rem 1.1rem 0', borderTop: '1px solid rgba(245,166,35,0.14)', paddingTop: '0.9rem' }}>
          <p style={{ fontSize: '0.56rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)', marginBottom: 6 }}>LINKS</p>
          {work.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--lcars-blue)', padding: '0.2rem 0' }}>
              ↗ {l.label}
            </a>
          ))}
        </div>
      )}
    </>
  )
}

/**
 * Resolve a page's (bookName, chapter) — prefer the explicit hierarchy fields
 * (post-deploy getWorkJson), else parse the title "Genesis 1" → ("Genesis", 1).
 * Returns null bookName for flat single-book works so the reader stays 2-level.
 */
function pageBook(pg: WorkPage): { bookName: string | null; chapter: number | null } {
  if (pg.bookName) return { bookName: pg.bookName, chapter: pg.chapter ?? null }
  const t = pg.title?.trim()
  if (t) {
    // Trailing integer = chapter; everything before it = book name (handles
    // "1 Kings 3", "Song of Solomon 2", "Genesis 1").
    const m = t.match(/^(.*?)\s+(\d+)$/)
    if (m) return { bookName: m[1].trim(), chapter: Number(m[2]) }
  }
  return { bookName: null, chapter: null }
}

interface BookGroup {
  name: string
  /** Global page indices belonging to this book, in order. */
  indices: number[]
}

function BookReader({ work, soulId, initialPageOrder = 0, initialPageRef = '' }: { work: WorkDetail; soulId: string; initialPageOrder?: number; initialPageRef?: string }) {
  const pages: WorkPage[] = work.pages || []
  const saved = React.useMemo(() => (soulId ? getWorkPosition(soulId) : null), [soulId])
  const [idx, setIdx] = useState(() => {
    // ref is the stable key (order differs by source); order is the fallback.
    if (initialPageRef) {
      const r = pages.findIndex((p) => p.ref === initialPageRef)
      if (r >= 0) return r
    }
    if (initialPageOrder) {
      const i = pages.findIndex((p) => p.order === initialPageOrder)
      if (i >= 0) return i
    }
    // No deep-link → resume where they left off.
    if (saved && saved.chapterIdx >= 0 && saved.chapterIdx < pages.length) return saved.chapterIdx
    return 0
  })
  // Continuous autoplay: set when a chapter finishes so the next one auto-reads.
  const [continuous, setContinuous] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerTab, setDrawerTab] = useState<'books' | 'chapters' | 'pace'>('books')
  const [fontScale, setFontScale] = useState(1)
  const [pace, setPace] = useState<DailyPaceConfig>(() => getDailyPace())
  const [dailyView, setDailyView] = useState(false)
  const [dailyState, setDailyState] = useState(() => getChapterDailyState(soulId))
  const touchX = useRef<number | null>(null)

  useEffect(() => {
    setFontScale(getReaderFontScale())
    const loadedPace = getDailyPace()
    setPace(loadedPace)
    setDailyState(getChapterDailyState(soulId))
  }, [soulId])

  const goTo = (i: number) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, i))
    setContinuous(false)
    setDailyView(false)
    setIdx(clamped)
    setWorkPosition(soulId, {
      chapterIdx: clamped,
      segIdx: 0,
      percent: pages.length ? clamped / pages.length : undefined,
    })
  }

  // Group pages into books (collection-of-books works, e.g. Bible).
  const books = useMemo<BookGroup[]>(() => {
    const groups: BookGroup[] = []
    const byName = new Map<string, BookGroup>()
    pages.forEach((pg, i) => {
      const { bookName } = pageBook(pg)
      const key = bookName || ''
      let g = byName.get(key)
      if (!g) { g = { name: bookName || work.title, indices: [] }; byName.set(key, g); groups.push(g) }
      g.indices.push(i)
    })
    return groups
  }, [pages, work.title])

  const isCollection = books.length > 1
  const activeBookIdx = isCollection ? books.findIndex((b) => b.indices.includes(idx)) : 0
  const activeBook = books[activeBookIdx] ?? books[0]

  useEffect(() => { window.scrollTo({ top: 0 }) }, [idx, dailyView])

  if (!pages.length) return null

  const p = pages[idx]
  const label = (pg: WorkPage, i: number) => pg.title?.trim() || `${i + 1}`
  const chapterLabel = (gi: number) => {
    const { chapter } = pageBook(pages[gi])
    return chapter != null ? String(chapter) : label(pages[gi], gi)
  }

  function handleChangePace(id: DailyPaceId) {
    const next = setDailyPace(id)
    setPace(next)
    if (next.mode === 'chapters') {
      setDailyView(true)
    } else {
      setDailyView(false)
    }
  }

  function adjustFont(delta: number) {
    setFontScale((prev) => setReaderFontScale(prev + delta))
  }

  function onTouchStart(e: React.TouchEvent) {
    touchX.current = e.touches[0]?.clientX ?? null
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (!isCollection || dailyView || touchX.current == null) return
    const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current
    touchX.current = null
    if (Math.abs(dx) > 75) {
      if (dx < 0 && idx < pages.length - 1) goTo(idx + 1)
      else if (dx > 0 && idx > 0) goTo(idx - 1)
    }
  }

  // Daily multi-chapter slice (1, 3, or 5 chapters in one continuous scrollable window)
  const sliceCount = pace.mode === 'chapters' ? pace.count : 3
  const sliceStart = Math.max(0, Math.min(pages.length - 1, dailyState.cursorIdx))
  const dailySliceIndices = Array.from(
    { length: Math.min(sliceCount, pages.length - sliceStart) },
    (_, offset) => sliceStart + offset,
  )
  const completedToday = dailyState.lastCompletedDate === todayLocalIso()

  return (
    <>
      {isCollection ? (
        <>
          {/* Sticky YouVersion-style Reference Bar (only for multi-book collections like the Bible) */}
          <div
            style={{
              position: 'sticky',
              top: 'calc(4.1rem + env(safe-area-inset-top))',
              zIndex: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0.45rem 0.75rem',
              marginBottom: '0.75rem',
              background: 'rgba(10,10,20,0.94)',
              backdropFilter: 'blur(8px)',
              borderTop: '1px solid rgba(245,166,35,0.16)',
              borderBottom: '1px solid rgba(245,166,35,0.16)',
            }}
          >
            <button
              type="button"
              disabled={idx <= 0 || dailyView}
              onClick={() => goTo(idx - 1)}
              aria-label="Previous chapter"
              style={refStepBtn(idx <= 0 || dailyView)}
            >
              ‹
            </button>

            <button
              type="button"
              onClick={() => {
                setDrawerTab('books')
                setDrawerOpen(true)
              }}
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '0.44rem 0.7rem',
                borderRadius: 999,
                border: '1px solid rgba(245,166,35,0.4)',
                background: 'rgba(245,166,35,0.12)',
                color: 'var(--lcars-amber)',
                fontFamily: HEAD,
                fontSize: '0.72rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                cursor: 'pointer',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                📖 {dailyView ? `DAILY · ${pace.shortLabel.toUpperCase()}` : label(p, idx)}
              </span>
              <span style={{ fontSize: '0.62rem', opacity: 0.85 }}>▾</span>
            </button>

            <button
              type="button"
              disabled={idx >= pages.length - 1 || dailyView}
              onClick={() => goTo(idx + 1)}
              aria-label="Next chapter"
              style={refStepBtn(idx >= pages.length - 1 || dailyView)}
            >
              ›
            </button>

            <button
              type="button"
              onClick={() => adjustFont(-0.1)}
              aria-label="Decrease text size"
              style={miniToolBtn(false)}
            >
              A-
            </button>
            <button
              type="button"
              onClick={() => adjustFont(0.1)}
              aria-label="Increase text size"
              style={miniToolBtn(false)}
            >
              A+
            </button>

            <button
              type="button"
              onClick={() => {
                if (pace.mode === 'chapters') {
                  setDailyView((v) => !v)
                } else {
                  setDrawerTab('pace')
                  setDrawerOpen(true)
                }
              }}
              title="Daily reading pace"
              style={miniToolBtn(dailyView)}
            >
              {dailyView ? 'SINGLE' : pace.shortLabel}
            </button>
          </div>

          <BibleNavDrawer
            open={drawerOpen}
            initialTab={drawerTab}
            books={books}
            activeBookIdx={activeBookIdx}
            activePageIdx={idx}
            chapterLabel={chapterLabel}
            pace={pace}
            streak={dailyState.streak}
            onSelectPage={goTo}
            onChangePace={handleChangePace}
            onClose={() => setDrawerOpen(false)}
          />
        </>
      ) : (
        /* Non-Bible single-book works keep their clean flat strip untouched */
        <Chips items={pages.map(label)} activeIdx={idx} onPick={goTo} />
      )}

      {/* MULTI-CHAPTER SCROLLABLE DAILY BREAD WINDOW */}
      {isCollection && dailyView ? (
        <section style={{ padding: '0 1.1rem 2rem', fontSize: `${fontScale}rem` }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '0.7rem 0.85rem',
              borderRadius: 12,
              border: '1px solid rgba(34,204,136,0.32)',
              background: 'rgba(34,204,136,0.08)',
              marginBottom: '1rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.16em', color: 'var(--lcars-green)' }}>
                ✦ TODAY&rsquo;S READING · {pace.label.toUpperCase()}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#dce4ff', marginTop: 2 }}>
                {dailySliceIndices.map((gi) => label(pages[gi], gi)).join(' · ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawerTab('pace')
                setDrawerOpen(true)
              }}
              style={{
                padding: '0.3rem 0.65rem',
                borderRadius: 999,
                border: '1px solid rgba(153,204,255,0.3)',
                background: 'transparent',
                color: 'var(--lcars-blue)',
                fontSize: '0.58rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                cursor: 'pointer',
              }}
            >
              ⚙ PACE
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.8rem' }}>
            {dailySliceIndices.map((gi) => {
              const ch = pages[gi]
              return (
                <article key={gi} style={{ borderBottom: '1px solid rgba(245,166,35,0.16)', paddingBottom: '1.4rem' }}>
                  <h2
                    style={{
                      fontFamily: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
                      fontSize: `${1.35 * fontScale}rem`,
                      fontWeight: 600,
                      color: 'var(--lcars-amber)',
                      margin: '0 0 0.65rem',
                    }}
                  >
                    {label(ch, gi)}
                  </h2>
                  {ch.text && (
                    <ReadAlong
                      key={`daily-${gi}`}
                      text={ch.text}
                      autoPlay={false}
                      startSeg={0}
                      onSegment={() => {}}
                    />
                  )}
                </article>
              )
            })}
          </div>

          <div style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              onClick={() => {
                const nextCursor = sliceStart + dailySliceIndices.length
                const updated = completeChapterDailySlice(soulId, nextCursor, pages.length)
                setDailyState(updated)
                setIdx(updated.cursorIdx)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              style={{
                width: '100%',
                padding: '0.9rem 1rem',
                borderRadius: 999,
                border: 'none',
                background: 'var(--lcars-green)',
                color: '#0a0a14',
                fontFamily: HEAD,
                fontSize: '0.76rem',
                fontWeight: 700,
                letterSpacing: '0.14em',
                cursor: 'pointer',
              }}
            >
              {completedToday
                ? `✓ COMPLETED TODAY (🔥 ${dailyState.streak}d) · READ NEXT ${sliceCount} CHAPTERS ▸`
                : `✓ COMPLETE TODAY'S ${dailySliceIndices.length} CHAPTER${dailySliceIndices.length === 1 ? '' : 'S'} & ADVANCE`}
            </button>
            <div style={{ textAlign: 'center', fontSize: '0.62rem', letterSpacing: '0.12em', color: 'var(--lcars-text-muted)' }}>
              PROGRESS: {sliceStart + dailySliceIndices.length} / {pages.length} CHAPTERS ({Math.round(((sliceStart + dailySliceIndices.length) / pages.length) * 100)}%)
              {dailyState.streak > 0 ? ` · 🔥 ${dailyState.streak}-DAY STREAK` : ''}
            </div>
          </div>
        </section>
      ) : (
        /* SINGLE-CHAPTER READER (with swipe + font scale on collections) */
        <>
          {p && (
            <section
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
              style={{ padding: '0 1.1rem', fontSize: `${fontScale}rem` }}
            >
              {p.image && (
                <ZoomImage src={absUrl(p.image)} alt={p.title || ''} style={{ width: '100%', borderRadius: 10, marginBottom: '0.8rem' }} />
              )}
              <div style={{ margin: '0 0 0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                {p.title && (
                  <h2
                    title={p.title}
                    style={{
                      fontFamily: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
                      fontSize: `${1.4 * fontScale}rem`,
                      fontWeight: 600,
                      color: '#f5f2f0',
                      margin: 0,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '100%',
                    }}
                  >
                    {p.title}
                  </h2>
                )}
              </div>
              {p.text && (
                <ReadAlong
                  key={idx}
                  text={p.text}
                  autoPlay={continuous}
                  startSeg={saved && idx === saved.chapterIdx ? saved.segIdx : 0}
                  onSegment={(seg, total) =>
                    setWorkPosition(soulId, {
                      chapterIdx: idx,
                      segIdx: seg,
                      percent: pages.length ? (idx + seg / Math.max(1, total)) / pages.length : undefined,
                    })
                  }
                  onChapterEnd={() => {
                    if (idx < pages.length - 1) {
                      setWorkPosition(soulId, { chapterIdx: idx + 1, segIdx: 0 })
                      setContinuous(true)
                      setIdx(idx + 1)
                    } else {
                      setContinuous(false)
                    }
                  }}
                />
              )}
            </section>
          )}

          <ReaderNav
            prevLabel={idx > 0 ? label(pages[idx - 1], idx - 1) : null}
            nextLabel={idx < pages.length - 1 ? label(pages[idx + 1], idx + 1) : null}
            position={isCollection && activeBook ? `${activeBook.name} · ${idx + 1}/${pages.length}` : `${idx + 1} / ${pages.length}`}
            onPrev={() => goTo(Math.max(0, idx - 1))}
            onNext={() => goTo(Math.min(pages.length - 1, idx + 1))}
          />
        </>
      )}
    </>
  )
}

function refStepBtn(disabled: boolean): React.CSSProperties {
  return {
    width: 32,
    height: 32,
    borderRadius: 999,
    border: '1px solid rgba(153,204,255,0.28)',
    background: 'rgba(17,17,34,0.75)',
    color: disabled ? 'rgba(153,204,255,0.28)' : 'var(--lcars-blue)',
    fontSize: '1.1rem',
    lineHeight: 1,
    cursor: disabled ? 'default' : 'pointer',
    flexShrink: 0,
  }
}

function miniToolBtn(active: boolean): React.CSSProperties {
  return {
    padding: '0.28rem 0.5rem',
    height: 30,
    borderRadius: 999,
    border: `1px solid ${active ? 'var(--lcars-green)' : 'rgba(153,204,255,0.26)'}`,
    background: active ? 'rgba(34,204,136,0.18)' : 'rgba(17,17,34,0.75)',
    color: active ? 'var(--lcars-green)' : 'var(--lcars-blue)',
    fontSize: '0.56rem',
    fontWeight: 700,
    letterSpacing: '0.06em',
    cursor: 'pointer',
    flexShrink: 0,
  }
}

export default function WorksReadPage() {
  return (
    <Suspense fallback={<p style={{ padding: '3rem 1rem', fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ …</p>}>
      <ReaderInner />
    </Suspense>
  )
}
