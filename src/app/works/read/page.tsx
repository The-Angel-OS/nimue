'use client'

/**
 * /works/read?soul=<id>[&doc=<docId>] — the Work reader.
 *
 * Document souls: chapter chips + selected chapter markdown (deep-linkable via
 * &doc=). Book works: illustrated vertical scroll (image + chapter text).
 * Suspense-wrapped because output:'export' requires it around useSearchParams.
 */

import React, { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { getWork, type WorkDetail } from '@/lib/works'
import { absUrl } from '@/lib/payload-client'
import { MarkdownView } from '@/components/MarkdownView'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 20, background: 'var(--lcars-dark-bg)' }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-lavender)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(204,153,204,0.10)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-amber)' }} />
  </div>
)

function ReaderInner() {
  const params = useSearchParams()
  const router = useRouter()
  const soulId = params.get('soul') || ''
  const docId = params.get('doc') || ''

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

  // Resolve the active document (document souls).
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
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--lcars-amber)', textShadow: '0 0 14px rgba(245,166,35,0.25)' }}>
              {work.title}
            </h1>
            {work.subtitle && <p style={{ marginTop: 2, fontSize: '0.78rem', color: 'var(--lcars-lavender)' }}>{work.subtitle}</p>}
            {work.canonicalOrigin && (
              <p style={{ marginTop: 4, fontSize: '0.54rem', letterSpacing: '0.1em', color: 'var(--lcars-text-muted)' }}>
                CANONICAL · {work.canonicalOrigin.replace(/^https?:\/\//, '')}
              </p>
            )}
          </header>

          {work.type === 'document' ? (
            <DocumentReader work={work} activeDocId={activeDoc?.id} onSelect={selectDoc} />
          ) : (
            <BookReader work={work} />
          )}
        </>
      )}
    </main>
  )
}

function DocumentReader({ work, activeDocId, onSelect }: { work: WorkDetail; activeDocId?: string; onSelect: (id: string) => void }) {
  const active = work.docs?.find((d) => d.id === activeDocId)
  return (
    <>
      {/* chapter chips — horizontal scroll */}
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '0.25rem 1rem 0.75rem', WebkitOverflowScrolling: 'touch' }}>
        {work.docs?.map((d) => {
          const on = d.id === activeDocId
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => onSelect(d.id)}
              style={{
                flexShrink: 0,
                padding: '0.4rem 0.8rem',
                borderRadius: 999,
                border: '1px solid ' + (on ? 'var(--lcars-amber)' : 'rgba(245,166,35,0.2)'),
                background: on ? 'var(--lcars-amber)' : 'transparent',
                color: on ? '#0a0a14' : 'var(--lcars-text-muted)',
                fontSize: '0.62rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {d.title}
            </button>
          )
        })}
      </div>

      {active && (
        <article style={{ padding: '0 1.1rem' }}>
          {active.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={absUrl(active.image)} alt="" style={{ width: '100%', borderRadius: 10, marginBottom: '0.8rem' }} />
          )}
          <p style={{ fontSize: '0.56rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--lcars-blue-deep)' }}>
            {active.tier}
            {active.date ? ` · ${active.date}` : ''}
          </p>
          <MarkdownView body={active.body} />
        </article>
      )}

      {/* external links */}
      {work.links && work.links.length > 0 && (
        <div style={{ margin: '1.5rem 1.1rem 0', borderTop: '1px solid rgba(245,166,35,0.14)', paddingTop: '0.9rem' }}>
          <p style={{ fontSize: '0.56rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)', marginBottom: 6 }}>LINKS</p>
          {work.links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer" style={{ display: 'block', fontSize: '0.75rem', color: 'var(--lcars-blue)', padding: '0.2rem 0' }}>
              ↗ {l.label}
            </a>
          ))}
        </div>
      )}
    </>
  )
}

function BookReader({ work }: { work: WorkDetail }) {
  return (
    <div style={{ padding: '0.25rem 1.1rem' }}>
      {work.pages?.map((p) => (
        <section key={p.order} style={{ margin: '0 0 1.6rem', paddingBottom: '1.2rem', borderBottom: '1px solid rgba(245,166,35,0.1)' }}>
          {p.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={absUrl(p.image)} alt={p.title || ''} style={{ width: '100%', borderRadius: 10, marginBottom: '0.7rem' }} />
          )}
          {p.text ? <MarkdownView body={p.text} /> : p.title ? <h2 style={{ color: 'var(--lcars-amber)' }}>{p.title}</h2> : null}
        </section>
      ))}
    </div>
  )
}

export default function WorksReadPage() {
  return (
    <Suspense fallback={<p style={{ padding: '3rem 1rem', fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ …</p>}>
      <ReaderInner />
    </Suspense>
  )
}
