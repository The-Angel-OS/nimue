'use client'

import React, { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { listChannels, listMyDms, createChannel, createSpaceInvite, type Channel } from '@/lib/channels'
import { apiFetch } from '@/lib/payload-client'
import { PortalRibbon } from '@/components/PortalRibbon'

/** Share a link via the native sheet if available, else copy to clipboard. */
async function shareLink(url: string, title: string): Promise<'shared' | 'copied' | 'none'> {
  try {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> }
    if (typeof nav.share === 'function') {
      await nav.share({ title, text: title, url })
      return 'shared'
    }
  } catch {
    /* user cancelled or unsupported → fall back to copy */
  }
  try {
    await navigator.clipboard.writeText(url)
    return 'copied'
  } catch {
    return 'none'
  }
}

const pill = (color: string): React.CSSProperties => ({
  padding: '0.35rem 0.7rem',
  borderRadius: 999,
  fontSize: '0.58rem',
  letterSpacing: '0.12em',
  fontWeight: 700,
  color,
  background: 'transparent',
  border: `1px solid ${color}66`,
  cursor: 'pointer',
  WebkitTapHighlightColor: 'transparent',
})
const inputStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: '0.6rem 0.75rem',
  borderRadius: 10,
  border: '1px solid rgba(153,204,255,0.25)',
  background: 'rgba(17,17,34,0.7)',
  color: '#e8ecff',
  fontSize: '0.85rem',
}

function ChannelsInner() {
  const sp = useSearchParams()
  const spaceId = sp.get('space') || ''
  const spaceName = sp.get('name') || 'Space'
  const [channels, setChannels] = useState<Channel[] | null>(null)
  // Your DMs — guardian (Nimue/Leo) + human — surfaced on the AI Bus view too, so
  // every channel is visible/navigable even when it's a DM (membership-scoped, so
  // only YOUR own). Cross-space by membership, so your guardian follows you here.
  const [dms, setDms] = useState<Channel[] | null>(null)

  // Create-channel + invite panels.
  const [panel, setPanel] = useState<'none' | 'create' | 'invite'>('none')
  const [chName, setChName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  // Invite autocomplete: "my people" (DM partners + contacts across my tenants),
  // fetched once when the invite panel opens, filtered locally as you type. Surfaces
  // an email you've already entered — like a brother who has no portal yet.
  const [people, setPeople] = useState<Array<{ name: string; email: string }>>([])
  const [peopleLoaded, setPeopleLoaded] = useState(false)
  const [sugPicked, setSugPicked] = useState(false)

  // Load my people the first time the invite panel opens.
  useEffect(() => {
    if (panel !== 'invite' || peopleLoaded) return
    apiFetch('/api/address-book-ops/all')
      .then((r) => (r.ok ? r.json() : { people: [] }))
      .then((d) => setPeople(Array.isArray(d?.people) ? d.people : []))
      .catch(() => {})
      .finally(() => setPeopleLoaded(true))
  }, [panel, peopleLoaded])

  useEffect(() => {
    if (!spaceId) {
      setChannels([])
      return
    }
    listChannels(spaceId).then(setChannels).catch(() => setChannels([]))
    listMyDms().then(setDms).catch(() => setDms([]))
  }, [spaceId])

  async function submitChannel() {
    if (busy) return
    setBusy(true)
    setNote(null)
    const r = await createChannel(spaceId, chName)
    setBusy(false)
    if (!r.ok) {
      setNote(r.error || 'Could not create the channel.')
      return
    }
    if (r.channel) setChannels((cur) => [...(cur || []), r.channel!])
    setChName('')
    setPanel('none')
    setNote(null)
  }

  async function submitInvite() {
    if (busy) return
    setBusy(true)
    setNote(null)
    const r = await createSpaceInvite(spaceId, inviteEmail.trim() || undefined)
    setBusy(false)
    if (!r.ok || !r.inviteUrl) {
      setNote(r.error || 'Could not create the invite.')
      return
    }
    const outcome = await shareLink(r.inviteUrl, `Join ${spaceName} on The Angel OS`)
    setInviteEmail('')
    setPanel('none')
    setNote(
      outcome === 'shared'
        ? 'Invite shared.'
        : outcome === 'copied'
          ? 'Invite link copied to clipboard.'
          : `Invite link: ${r.inviteUrl}`,
    )
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(3.4rem + env(safe-area-inset-top)) 1rem 2rem' }}>
      <PortalRibbon backHref="/spaces" backLabel="SPACES" />
      <header style={{ marginBottom: '1rem' }}>
        <Link href="/spaces" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ SPACES
        </Link>
        <h1 style={{ marginTop: 6, fontSize: '1.5rem', letterSpacing: '0.16em', fontWeight: 700, color: 'var(--lcars-blue)', textShadow: '0 0 14px rgba(153,204,255,0.3)' }}>
          {spaceName}
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {channels == null ? 'Loading channels…' : `${channels.length} channel${channels.length === 1 ? '' : 's'}`}
        </p>
        {/* Actions — create a channel, invite people (Life360-style share). */}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" style={pill('var(--lcars-green)')} onClick={() => { setPanel(panel === 'create' ? 'none' : 'create'); setNote(null) }}>
            + CHANNEL
          </button>
          <button type="button" style={pill('var(--lcars-amber)')} onClick={() => { setPanel(panel === 'invite' ? 'none' : 'invite'); setNote(null) }}>
            ⤴ INVITE
          </button>
        </div>
      </header>
      <Link href="/people" style={{display:'inline-block',color:'var(--lcars-blue)',padding:'10px 14px',border:'1px solid #779abb77',borderRadius:22}}>People · Messages & voice</Link>

      {panel === 'create' && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input
            style={inputStyle}
            placeholder="New channel name…"
            value={chName}
            onChange={(e) => setChName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitChannel()}
            autoFocus
          />
          <button type="button" style={pill('var(--lcars-green)')} disabled={busy || !chName.trim()} onClick={submitChannel}>
            {busy ? '…' : 'CREATE'}
          </button>
        </div>
      )}

      {panel === 'invite' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              style={inputStyle}
              placeholder="Email to invite…"
              type="email"
              inputMode="email"
              value={inviteEmail}
              onChange={(e) => { setInviteEmail(e.target.value); setSugPicked(false) }}
              onKeyDown={(e) => e.key === 'Enter' && submitInvite()}
              autoFocus
            />
            <button type="button" style={pill('var(--lcars-amber)')} disabled={busy || !inviteEmail.trim()} onClick={submitInvite}>
              {busy ? '…' : 'SEND'}
            </button>
          </div>

          {/* Autocomplete from my people — surfaces an email I've already entered. */}
          {(() => {
            const q = inviteEmail.trim().toLowerCase()
            const sug = !sugPicked && q.length >= 1
              ? people
                  .filter((p) => p.email && (p.email.toLowerCase().includes(q) || (p.name || '').toLowerCase().includes(q)) && p.email.toLowerCase() !== q)
                  .slice(0, 6)
              : []
            if (sug.length === 0) return null
            return (
              <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid rgba(245,166,35,0.25)', borderRadius: 10, overflow: 'hidden' }}>
                {sug.map((p) => (
                  <button
                    key={p.email}
                    type="button"
                    onClick={() => { setInviteEmail(p.email); setSugPicked(true) }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'flex-start', padding: '0.5rem 0.7rem', background: 'transparent', border: 'none', borderBottom: '1px solid rgba(180,200,230,0.08)', cursor: 'pointer', textAlign: 'left' }}
                  >
                    <span style={{ fontSize: '0.78rem', color: '#e8ecff' }}>{p.name}</span>
                    <span style={{ fontSize: '0.66rem', color: 'var(--lcars-blue)' }}>{p.email}</span>
                  </button>
                ))}
              </div>
            )
          })()}

          <p style={{ fontSize: '0.6rem', color: 'var(--lcars-text-muted)', letterSpacing: '0.04em' }}>
            They get a link to join {spaceName}. You can share it however you like.
          </p>
        </div>
      )}

      {note && (
        <div style={{ marginBottom: 14, padding: '0.7rem 0.85rem', borderRadius: 10, border: '1px solid rgba(245,166,35,0.3)', background: 'rgba(245,166,35,0.06)', fontSize: '0.72rem', color: 'var(--lcars-text-muted)', wordBreak: 'break-all' }}>
          {note}
        </div>
      )}

      {/* Direct & Guardian — your DMs (Nimue/Leo guardian threads + human DMs)
          surfaced right here on the AI Bus, distinguished from # channels. */}
      {dms && dms.length > 0 && (
        <section style={{ marginBottom: 16 }}>
          <div style={{ fontSize: '0.58rem', letterSpacing: '0.18em', fontWeight: 700, color: 'var(--lcars-amber)', margin: '0 2px 8px' }}>
            DIRECT &amp; GUARDIAN
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {dms.map((d) => {
              const isNimue = /-nimue$/i.test(d.slug)
              const isLeo = /-leo$/i.test(d.slug)
              const guardian = isNimue || isLeo
              const label = isNimue ? 'Nimue' : isLeo ? 'Leo' : d.name
              const accent = guardian ? 'var(--lcars-amber)' : 'var(--lcars-lavender)'
              const dmSpace = d.spaceId || spaceId
              return (
                <Link
                  key={d.id}
                  href={`/chat?space=${encodeURIComponent(dmSpace)}&channel=${encodeURIComponent(d.slug)}&name=${encodeURIComponent(label)}&space_name=${encodeURIComponent('Direct Messages')}${guardian ? '&reserved=1' : ''}`}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 12, background: 'rgba(17,17,34,0.55)', border: `1px solid ${accent}22`, overflow: 'hidden', textDecoration: 'none', color: 'inherit' }}
                >
                  <div style={{ width: 8, alignSelf: 'stretch', background: accent }} />
                  <div style={{ padding: '0.85rem 0.75rem 0.85rem 0', flex: 1 }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#e8ecff' }}>{guardian ? '✦' : '✉'} {label}</div>
                    <div style={{ marginTop: 2, fontSize: '0.58rem', letterSpacing: '0.1em', color: 'var(--lcars-blue-deep)' }}>
                      {guardian ? 'guardian thread' : 'direct message'}
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {channels != null && channels.length > 0 && (
        <div style={{ fontSize: '0.58rem', letterSpacing: '0.18em', fontWeight: 700, color: 'var(--lcars-blue)', margin: '0 2px 8px' }}>
          CHANNELS
        </div>
      )}
      {channels == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)' }}>⟳ LOADING…</p>
      ) : channels.length === 0 ? (
        <div style={{ border: '1px solid rgba(153,204,255,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)', textAlign: 'center' }}>
          <p style={{ margin: 0 }}>No channels here yet.</p>
          <button type="button" style={{ ...pill('var(--lcars-green)'), marginTop: 12 }} onClick={() => { setPanel('create'); setNote(null) }}>
            + CREATE THE FIRST CHANNEL
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {channels.map((c) => (
            <Link
              key={c.id}
              href={`/chat?space=${encodeURIComponent(spaceId)}&channel=${encodeURIComponent(c.slug)}&name=${encodeURIComponent(c.name)}&space_name=${encodeURIComponent(spaceName)}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                borderRadius: 12,
                background: 'rgba(17,17,34,0.55)',
                border: '1px solid rgba(153,204,255,0.12)',
                overflow: 'hidden',
                textDecoration: 'none',
                color: 'inherit',
              }}
            >
              <div style={{ width: 8, alignSelf: 'stretch', background: 'var(--lcars-blue)' }} />
              <div style={{ padding: '0.85rem 0.75rem 0.85rem 0', flex: 1 }}>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#e8ecff' }}># {c.name}</div>
                <div style={{ marginTop: 2, fontSize: '0.58rem', letterSpacing: '0.1em', color: 'var(--lcars-blue-deep)' }}>/{c.slug}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  )
}

export default function ChannelsPage() {
  return (
    <Suspense fallback={<main style={{ padding: '3rem 1rem', color: 'var(--lcars-blue)' }}>⟳ LOADING…</main>}>
      <ChannelsInner />
    </Suspense>
  )
}
