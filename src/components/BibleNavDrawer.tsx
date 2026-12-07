'use client'

import React, { useMemo, useState } from 'react'
import { DAILY_PACES, type DailyPaceConfig, type DailyPaceId } from '@/lib/workProgress'

export interface BookGroupItem {
  name: string
  indices: number[]
}

interface BibleNavDrawerProps {
  open: boolean
  initialTab?: 'books' | 'chapters' | 'pace'
  books: BookGroupItem[]
  activeBookIdx: number
  activePageIdx: number
  chapterLabel: (globalIdx: number) => string
  pace: DailyPaceConfig
  streak: number
  onSelectPage: (globalIdx: number) => void
  onChangePace: (id: DailyPaceId) => void
  onClose: () => void
}

const HEAD = "var(--font-orbitron), 'Orbitron', sans-serif"

export function BibleNavDrawer({
  open,
  initialTab = 'books',
  books,
  activeBookIdx,
  activePageIdx,
  chapterLabel,
  pace,
  streak,
  onSelectPage,
  onChangePace,
  onClose,
}: BibleNavDrawerProps) {
  const [tab, setTab] = useState<'books' | 'chapters' | 'pace'>(initialTab)
  const [pickedBookIdx, setPickedBookIdx] = useState(Math.max(0, activeBookIdx))
  const [testament, setTestament] = useState<'all' | 'ot' | 'nt'>('all')
  const [query, setQuery] = useState('')

  React.useEffect(() => {
    if (open) {
      setTab(initialTab)
      setPickedBookIdx(Math.max(0, activeBookIdx))
      setQuery('')
    }
  }, [open, initialTab, activeBookIdx])

  const isStandardBible = books.length === 66

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase()
    return books
      .map((b, i) => ({ book: b, idx: i }))
      .filter(({ book, idx }) => {
        if (isStandardBible && testament === 'ot' && idx >= 39) return false
        if (isStandardBible && testament === 'nt' && idx < 39) return false
        if (q && !book.name.toLowerCase().includes(q)) return false
        return true
      })
  }, [books, isStandardBible, testament, query])

  if (!open) return null

  const selectedBook = books[pickedBookIdx] ?? books[0]

  return (
    <div
      role="dialog"
      aria-label="Bible navigation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(5,5,12,0.96)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        flexDirection: 'column',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* Top header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.75rem 1rem',
          borderBottom: '1px solid rgba(245,166,35,0.22)',
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={() => setTab('books')} style={tabBtn(tab === 'books')}>
            BOOKS ({books.length})
          </button>
          <button type="button" onClick={() => setTab('chapters')} style={tabBtn(tab === 'chapters')}>
            {selectedBook ? `${selectedBook.name.slice(0, 12).toUpperCase()} CH` : 'CHAPTERS'}
          </button>
          <button type="button" onClick={() => setTab('pace')} style={tabBtn(tab === 'pace')}>
            DAILY PACE
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation"
          style={{
            padding: '0.32rem 0.65rem',
            borderRadius: 999,
            border: '1px solid rgba(153,204,255,0.3)',
            background: 'transparent',
            color: 'var(--lcars-blue)',
            fontSize: '0.66rem',
            fontWeight: 700,
            letterSpacing: '0.1em',
            cursor: 'pointer',
          }}
        >
          ✕
        </button>
      </div>

      {/* Body */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem 1rem 1.5rem' }}>
        {tab === 'books' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search books (e.g. Psalms, John, Revelation)…"
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                borderRadius: 12,
                border: '1px solid rgba(245,166,35,0.3)',
                background: 'rgba(17,17,34,0.85)',
                color: '#eef2ff',
                fontSize: '0.88rem',
                outline: 'none',
              }}
            />

            {isStandardBible && (
              <div style={{ display: 'flex', gap: 6 }}>
                {(['all', 'ot', 'nt'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTestament(t)}
                    style={{
                      flex: 1,
                      padding: '0.4rem',
                      borderRadius: 999,
                      fontSize: '0.6rem',
                      fontWeight: 700,
                      letterSpacing: '0.12em',
                      border: `1px solid ${testament === t ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.22)'}`,
                      background: testament === t ? 'rgba(245,166,35,0.18)' : 'transparent',
                      color: testament === t ? 'var(--lcars-amber)' : 'var(--lcars-text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {t === 'all' ? 'ALL (66)' : t === 'ot' ? 'OLD TESTAMENT (39)' : 'NEW TESTAMENT (27)'}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {filteredBooks.map(({ book, idx }) => {
                const isCurrent = idx === activeBookIdx
                return (
                  <button
                    key={`${book.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      setPickedBookIdx(idx)
                      if (book.indices.length === 1) {
                        onSelectPage(book.indices[0])
                        onClose()
                      } else {
                        setTab('chapters')
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      padding: '0.68rem 0.78rem',
                      borderRadius: 12,
                      border: `1px solid ${isCurrent ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.18)'}`,
                      background: isCurrent ? 'rgba(245,166,35,0.14)' : 'rgba(17,17,34,0.68)',
                      color: isCurrent ? 'var(--lcars-amber)' : '#e8ecff',
                      fontSize: '0.8rem',
                      fontWeight: isCurrent ? 700 : 500,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {book.name}
                    </span>
                    <span style={{ fontSize: '0.6rem', color: 'var(--lcars-text-muted)', flexShrink: 0 }}>
                      {book.indices.length}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {tab === 'chapters' && selectedBook && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontFamily: HEAD, fontSize: '1.05rem', color: 'var(--lcars-amber)', letterSpacing: '0.08em' }}>
                {selectedBook.name}
              </h2>
              <button
                type="button"
                onClick={() => setTab('books')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--lcars-blue)',
                  fontSize: '0.68rem',
                  letterSpacing: '0.12em',
                  cursor: 'pointer',
                }}
              >
                ‹ CHANGE BOOK
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
              {selectedBook.indices.map((globalIdx) => {
                const active = globalIdx === activePageIdx
                return (
                  <button
                    key={globalIdx}
                    type="button"
                    onClick={() => {
                      onSelectPage(globalIdx)
                      onClose()
                    }}
                    style={{
                      padding: '0.72rem 0.25rem',
                      borderRadius: 10,
                      border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(245,166,35,0.22)'}`,
                      background: active ? 'var(--lcars-amber)' : 'rgba(17,17,34,0.72)',
                      color: active ? '#0a0a14' : '#eef2ff',
                      fontFamily: HEAD,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {chapterLabel(globalIdx)}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {tab === 'pace' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.5, color: 'var(--lcars-text-muted)' }}>
              Choose your Daily Bread reading pace. Chapter modes open all of today&rsquo;s chapters in one continuous scrollable window and track your daily streak on <span style={{ color: 'var(--lcars-amber)' }}>spacesangels.com</span>.
            </p>
            {streak > 0 && (
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--lcars-green)', letterSpacing: '0.1em' }}>
                🔥 CURRENT STREAK: {streak} DAY{streak === 1 ? '' : 'S'}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {DAILY_PACES.map((p) => {
                const active = p.id === pace.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onChangePace(p.id)
                      onClose()
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.85rem 1rem',
                      borderRadius: 12,
                      border: `1px solid ${active ? 'var(--lcars-green)' : 'rgba(153,204,255,0.22)'}`,
                      background: active ? 'rgba(34,204,136,0.14)' : 'rgba(17,17,34,0.7)',
                      color: active ? 'var(--lcars-green)' : '#eef2ff',
                      fontSize: '0.86rem',
                      fontWeight: active ? 700 : 500,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{p.label}</span>
                    <span style={{ fontSize: '0.68rem', letterSpacing: '0.12em' }}>
                      {active ? '● ACTIVE' : 'SELECT'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function tabBtn(active: boolean): React.CSSProperties {
  return {
    padding: '0.34rem 0.7rem',
    borderRadius: 999,
    fontSize: '0.58rem',
    fontWeight: 700,
    letterSpacing: '0.12em',
    border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.22)'}`,
    background: active ? 'var(--lcars-amber)' : 'transparent',
    color: active ? '#0a0a14' : 'var(--lcars-blue)',
    cursor: 'pointer',
  }
}
