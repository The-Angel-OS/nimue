'use client'

/**
 * /circle — manage the people in the current portal. Adapts to CIRCLE (your
 * personal guardian portal — family & friends) or ENDEAVOR (a business/ministry
 * portal — your team). Members list + pending invites + invite-by-email + remove.
 * All gated server-side (space admin/mod); non-managers get a read-only roster.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { PortalRibbon } from '@/components/PortalRibbon'
import { getCircle, inviteToCircle, removeCircleMember, resendInvite, type CircleInfo } from '@/lib/circle'

const roleColor: Record<string, string> = {
  space_admin: 'var(--lcars-amber)',
  moderator: 'var(--lcars-blue)',
  member: 'var(--lcars-text-muted)',
  guest: 'var(--lcars-text-muted)',
}
const roleLabel: Record<string, string> = { space_admin: 'ADMIN', moderator: 'MOD', member: 'MEMBER', guest: 'GUEST' }

export default function CirclePage() {
  const [info, setInfo] = useState<CircleInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const r = await getCircle().catch(() => null)
    setInfo(r)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const label = info?.kind === 'circle' ? 'CIRCLE' : 'ENDEAVOR'
  const accent = info?.kind === 'circle' ? 'var(--lcars-amber)' : 'var(--lcars-green)'
  const peopleWord = info?.kind === 'circle' ? 'the people in your circle' : 'your team'

  async function onInvite(e: React.FormEvent) {
    e.preventDefault()
    if (!info) return
    const addr = email.trim()
    if (!addr) return
    setBusy(true)
    setErr(null)
    setNote(null)
    const r = await inviteToCircle(info.spaceId, addr)
    setBusy(false)
    if (r.ok) {
      setEmail('')
      setNote(`Invite sent to ${addr}`)
      void load()
    } else {
      setErr(r.error || 'Invite failed')
    }
  }

  async function onRemove(membershipId: string, name: string) {
    if (!info) return
    setErr(null)
    setNote(null)
    const r = await removeCircleMember(membershipId, info.spaceId)
    if (r.ok) {
      setNote(`Removed ${name}`)
      void load()
    } else {
      setErr(r.error || 'Remove failed')
    }
  }

  async function onRevoke(membershipId: string, who: string) {
    if (!info) return
    setErr(null)
    setNote(null)
    const r = await removeCircleMember(membershipId, info.spaceId)
    if (r.ok) {
      setNote(`Revoked invite to ${who}`)
      void load()
    } else {
      setErr(r.error || 'Revoke failed')
    }
  }

  async function onResend(membershipId: string, who: string) {
    setErr(null)
    setNote(null)
    setBusy(true)
    const r = await resendInvite(membershipId)
    setBusy(false)
    if (r.ok) setNote(`Invite re-sent to ${who}`)
    else setErr(r.error || 'Resend failed')
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(3.4rem + env(safe-area-inset-top)) 1rem 2rem' }}>
      <PortalRibbon backHref="/" />

      <header style={{ marginBottom: '1.1rem' }}>
        <div style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: accent, fontWeight: 700 }}>
          {info?.kind === 'circle' ? '👤 YOUR ' : '🏛 '}
          {label}
        </div>
        <h1 style={{ marginTop: 4, fontSize: '1.6rem', letterSpacing: '0.14em', fontWeight: 700, color: accent, textShadow: `0 0 14px ${accent}44` }}>
          {info?.spaceName || (loading ? '…' : 'Community')}
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {loading
            ? 'Loading people…'
            : info
              ? `${info.members.length} member${info.members.length === 1 ? '' : 's'}${info.pending.length ? ` · ${info.pending.length} pending` : ''}${info.canManage ? '' : ' · view only'}`
              : 'No portal resolved'}
        </p>
      </header>

      {/* Invite — only when you can manage. */}
      {info?.canManage && (
        <form onSubmit={onInvite} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <input
            type="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder={`Invite someone to ${peopleWord}…`}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ flex: 1, minWidth: 0, padding: '0.7rem 0.9rem', borderRadius: 10, border: '1px solid rgba(153,204,255,0.25)', background: 'rgba(17,17,34,0.6)', color: '#e8ecff', fontSize: '0.85rem', fontFamily: 'inherit', outline: 'none' }}
          />
          <button
            type="submit"
            disabled={busy || !email.trim()}
            style={{ padding: '0.7rem 1.1rem', borderRadius: 999, border: 'none', background: busy ? `${accent}66` : accent, color: '#0a0a14', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.12em', cursor: busy || !email.trim() ? 'default' : 'pointer', WebkitTapHighlightColor: 'transparent' }}
          >
            {busy ? '…' : '＋ INVITE'}
          </button>
        </form>
      )}

      {note && <div style={{ marginBottom: 12, fontSize: '0.72rem', color: 'var(--lcars-green)' }}>{note}</div>}
      {err && <div style={{ marginBottom: 12, fontSize: '0.72rem', color: 'var(--lcars-red)' }}>{err}</div>}

      {loading ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: accent }}>⟳ GATHERING YOUR {label}…</p>
      ) : !info ? (
        <div style={{ border: '1px solid rgba(245,166,35,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
          Couldn&apos;t resolve this portal&apos;s community space. Switch to a portal you belong to and try again.
        </div>
      ) : (
        <>
          {/* Pending invites */}
          {info.pending.length > 0 && (
            <section style={{ marginBottom: 18 }}>
              <SectionHeader label="PENDING INVITES" color="var(--lcars-peach)" n={info.pending.length} />
              <div style={{ display: 'grid', gap: 8 }}>
                {info.pending.map((p) => (
                  <Row
                    key={p.membershipId}
                    title={p.email || p.name}
                    subtitle="Invited · awaiting acceptance"
                    accent="var(--lcars-peach)"
                    dim
                    onResend={info.canManage ? () => onResend(p.membershipId, p.email || p.name) : undefined}
                    onRemove={info.canManage ? () => onRevoke(p.membershipId, p.email || p.name) : undefined}
                    removeLabel="Revoke invite"
                    disabled={busy}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Members */}
          <section>
            <SectionHeader label={info.kind === 'circle' ? 'YOUR PEOPLE' : 'TEAM'} color={accent} n={info.members.length} />
            {info.members.length === 0 ? (
              <div style={{ border: `1px solid ${accent}22`, borderRadius: 12, padding: '1.1rem', fontSize: '0.78rem', color: 'var(--lcars-text-muted)' }}>
                {info.kind === 'circle' ? 'No one in your circle yet — invite family or friends above.' : 'No team members yet — invite someone above.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {info.members.map((m) => (
                  <Row
                    key={m.membershipId}
                    title={m.name}
                    subtitle={m.email}
                    accent={roleColor[m.role] || 'var(--lcars-text-muted)'}
                    badge={roleLabel[m.role] || m.role.toUpperCase()}
                    onRemove={info.canManage && m.role !== 'space_admin' ? () => onRemove(m.membershipId, m.name) : undefined}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  )
}

function SectionHeader({ label, color, n }: { label: string; color: string; n: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 2px 8px' }}>
      <span style={{ fontSize: '0.6rem', letterSpacing: '0.18em', fontWeight: 700, color }}>{label}</span>
      <span style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${color}44, transparent)` }} />
      <span style={{ fontSize: '0.55rem', letterSpacing: '0.1em', color: 'var(--lcars-text-muted)' }}>{n}</span>
    </div>
  )
}

function Row({
  title,
  subtitle,
  accent,
  badge,
  dim,
  onRemove,
  onResend,
  removeLabel = 'Remove',
  disabled,
}: {
  title: string
  subtitle?: string
  accent: string
  badge?: string
  dim?: boolean
  onRemove?: () => void
  onResend?: () => void
  removeLabel?: string
  disabled?: boolean
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderRadius: 12, background: 'rgba(17,17,34,0.55)', border: `1px solid ${accent}22`, overflow: 'hidden', opacity: dim ? 0.75 : 1 }}>
      <div style={{ width: 6, alignSelf: 'stretch', background: accent }} />
      <div style={{ flex: 1, minWidth: 0, padding: '0.7rem 0' }}>
        <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#e8ecff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
        {subtitle && <div style={{ marginTop: 1, fontSize: '0.62rem', color: 'var(--lcars-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle}</div>}
      </div>
      {badge && (
        <span style={{ fontSize: '0.5rem', letterSpacing: '0.12em', fontWeight: 700, color: accent, border: `1px solid ${accent}55`, borderRadius: 4, padding: '1px 5px' }}>{badge}</span>
      )}
      {onResend && (
        <button
          type="button"
          onClick={onResend}
          disabled={disabled}
          aria-label={`Resend invite to ${title}`}
          title="Resend invite"
          style={{ marginLeft: '0.3rem', width: 26, height: 26, borderRadius: '50%', border: `1px solid ${accent}55`, background: 'transparent', color: accent, fontSize: '0.8rem', cursor: disabled ? 'wait' : 'pointer', lineHeight: 1, WebkitTapHighlightColor: 'transparent', flexShrink: 0 }}
        >
          ↻
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled}
          aria-label={`${removeLabel} ${title}`}
          title={removeLabel}
          style={{ margin: '0 0.6rem', width: 26, height: 26, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.05)', color: 'var(--lcars-text-muted)', fontSize: '0.8rem', cursor: disabled ? 'wait' : 'pointer', lineHeight: 1, WebkitTapHighlightColor: 'transparent', flexShrink: 0 }}
        >
          ✕
        </button>
      )}
    </div>
  )
}
