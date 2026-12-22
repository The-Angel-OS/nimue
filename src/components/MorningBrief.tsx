'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getAuthToken, getCurrentEnterprise } from '@/lib/payload-client'
import { localDay } from './photoDay'
import { morningCard, quests, type Morning } from './journalCommands'
import { TripBook } from './TripBook'
import { miles } from './road'
const control = {
  background: '#14323a',
  color: '#cef8ee',
  border: '1px solid #63878e',
  padding: '9px 12px',
  font: 'inherit',
  borderRadius: 10,
  minHeight: 44,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
}
export function MorningBrief({ origin, space }: { origin: string; space: number }) {
  const [day] = useState(() => localDay('yesterday'))
  const [data, set] = useState<Morning | null>(null)
  const [open, show] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    const close = () => {
      abort.abort()
      set(null)
      show(false)
    }
    const jwt = getAuthToken()
    if (
      !jwt ||
      document.hidden ||
      origin !== new URL(getCurrentEnterprise().baseUrl).origin ||
      !/^https:\/\/([a-z0-9-]+\.)?spacesangels\.com$/.test(origin)
    )
      return
    fetch(origin + '/api/nimue/logbook', {
      method: 'POST',
      headers: { Authorization: 'JWT ' + jwt, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'morning',
        day,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: abort.signal,
    })
      .then(async (res) => {
        if (!res.ok) return
        const card = morningCard(await res.json(), day)
        if (
          !abort.signal.aborted &&
          !document.hidden &&
          jwt === getAuthToken() &&
          origin === new URL(getCurrentEnterprise().baseUrl).origin
        )
          set(card)
      })
      .catch(() => {})
    window.addEventListener('nimue:portal', close)
    document.addEventListener('visibilitychange', close)
    return () => {
      abort.abort()
      window.removeEventListener('nimue:portal', close)
      document.removeEventListener('visibilitychange', close)
    }
  }, [day, origin])
  if (!data) return null
  const tasks = quests(data)
  return (
    <section style={{ borderTop: '1px solid #ffffff35', marginTop: 12, paddingTop: 12 }}>
      <strong>Morning briefing · {day}</strong>
      <p style={{ lineHeight: 1.6, margin: '6px 0' }}>
        {data.photos} photo syncs · {data.receipts} receipt syncs · {data.trips} drives ·{' '}
        {miles(data.tenths)} mi · {data.videos} linked videos
      </p>
      {tasks.length > 0 ? (
        <small>Suggested quests · linked by day only. Manage in the journal.</small>
      ) : (
        <small>Caught up. Open the journal to review quest history.</small>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        {data.receipts > 0 && (
          <Link style={control} href={'/chat?channel=receipts&space=' + space + '&name=Receipts'}>
            Open receipts
          </Link>
        )}
        {tasks.map((t) =>
          t.draft ? (
            <Link key={t.label} style={control} href={'/leo?draft=' + encodeURIComponent(t.draft)}>
              {t.label} → Leo
            </Link>
          ) : (
            <button type="button" style={control} key={t.label} onClick={() => show(true)}>
              {t.label}
            </button>
          ),
        )}
        <button style={control} type="button" onClick={() => show(!open)}>
          {open ? 'Hide journal' : 'Open journal'}
        </button>
      </div>
      {open && (
        <TripBook
          onBrief={set}
          origin={origin}
          day={day}
          token={() =>
            new URL(getCurrentEnterprise().baseUrl).origin === origin ? getAuthToken() : null
          }
        />
      )}
    </section>
  )
}
