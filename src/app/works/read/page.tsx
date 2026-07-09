'use client'

/**
 * /works/read?soul=<id>[&doc=<docId>] — the Work reader.
 *
 * Document souls: chapter chips + selected chapter markdown (deep-linkable via
 * &doc=), with bottom prev/next. Book works: paginated chapter-by-chapter
 * (image + text), with page chips + prev/next — mirrors the Core reader.
 * Suspense-wrapped because output:'export' requires it around useSearchParams.
 */

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { getWork, type WorkDetail, type WorkDoc, type WorkPage } from '@/lib/works'
import { absUrl } from '@/lib/payload-client'
import { MarkdownView } from '@/components/MarkdownView'
import { ReadAloudButton } from '@/components/ReadAloudButton'
import { ReadAlong } from '@/components/ReadAlong'
import { getWorkPosition, setWorkPosition } from '@/lib/workProgress'
import { ZoomImage } from '@/components/Lightbox'

const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 20, background: 'var(--lcars-dark-bg)' }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-lavender)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(204,153,204,0.10)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-amber)' }} />
  </div>
)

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
    maxWidth: '47%',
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
            {label}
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
    if (!soulId) return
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
    <main style={{ minHeight: '100dvh', padding: '2.5rem 0 3rem' }}>
      {railTop}

      <div style={{ padding: '0 1rem' }}>
        <Link href="/works" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ LIBRARY
        </Link>
      </div>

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
        prevLabel={prev?.title}
        nextLabel={next?.title}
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
  const goTo = (i: number) => { setContinuous(false); setIdx(i) }

  // Group pages into books (collection-of-books works). If nothing groups (a flat
  // book), `books` has a single anonymous group and we render the legacy strip.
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

  useEffect(() => { window.scrollTo({ top: 0 }) }, [idx])

  if (!pages.length) return null

  const p = pages[idx]
  const label = (pg: WorkPage, i: number) => pg.title?.trim() || `${i + 1}`
  // Within a collection, chapter chips show just the chapter number (the book is
  // already chosen above), keeping the strip short instead of 1189 long.
  const chapterLabel = (gi: number) => {
    const { chapter } = pageBook(pages[gi])
    return chapter != null ? String(chapter) : label(pages[gi], gi)
  }

  return (
    <>
      {isCollection && (
        <>
          {/* Level 1 — book picker */}
          <Chips
            items={books.map((b) => b.name)}
            activeIdx={activeBookIdx}
            onPick={(bi) => goTo(books[bi].indices[0])}
          />
          {/* Level 2 — chapters within the selected book */}
          <Chips
            items={activeBook.indices.map(chapterLabel)}
            activeIdx={Math.max(0, activeBook.indices.indexOf(idx))}
            onPick={(ci) => goTo(activeBook.indices[ci])}
          />
        </>
      )}
      {!isCollection && (
        <Chips items={pages.map(label)} activeIdx={idx} onPick={goTo} />
      )}

      {p && (
        <section style={{ padding: '0 1.1rem' }}>
          {p.image && (
            <ZoomImage src={absUrl(p.image)} alt={p.title || ''} style={{ width: '100%', borderRadius: 10, marginBottom: '0.8rem' }} />
          )}
          <div style={{ margin: '0 0 0.6rem' }}>
            {p.title && <h2 style={{ fontFamily: 'Georgia, "Iowan Old Style", "Times New Roman", serif', fontSize: '1.4rem', fontWeight: 600, color: '#f5f2f0', margin: 0 }}>{p.title}</h2>}
          </div>
          {/* Primer read-along: segment highlight + auto-scroll + autoplay-next,
              with resume. Tap any segment to read from there. */}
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
  )
}

export default function WorksReadPage() {
  return (
    <Suspense fallback={<p style={{ padding: '3rem 1rem', fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ …</p>}>
      <ReaderInner />
    </Suspense>
  )
}
