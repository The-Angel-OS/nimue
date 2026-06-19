'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  discoverEnterprises,
  type DiscoveredEnterprise,
} from '@/lib/federation'
import { ENTERPRISES, type Enterprise } from '@/lib/enterprise'
import { setCurrentEnterprise } from '@/lib/payload-client'

const railTop = (
  <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 4, padding: 8, zIndex: 10 }}>
    <div style={{ width: 64, height: 14, borderRadius: '0 0 0 14px', background: 'var(--lcars-lavender)' }} />
    <div style={{ flex: 1, height: 14, background: 'rgba(204,153,204,0.10)' }} />
    <div style={{ width: 28, height: 14, background: 'var(--lcars-amber)' }} />
    <div style={{ width: 44, height: 14, borderRadius: '0 0 14px 0', background: 'var(--lcars-blue-deep)' }} />
  </div>
)

/** One Enterprise (federation node) + the Endeavors it surfaced. */
interface NodeGroup {
  node: Enterprise
  endeavors: DiscoveredEnterprise[]
}

/** Group discovered Endeavors by the entry node (`via`) that surfaced them. */
function groupByEnterprise(all: DiscoveredEnterprise[]): NodeGroup[] {
  const byVia = new Map<string, DiscoveredEnterprise[]>()
  for (const e of all) {
    const list = byVia.get(e.via) ?? []
    list.push(e)
    byVia.set(e.via, list)
  }
  return [...byVia.entries()]
    .map(([via, endeavors]) => ({
      node: ENTERPRISES.find((n) => n.name === via) ?? synthNode(via, endeavors[0]),
      endeavors: endeavors.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.node.name.localeCompare(b.node.name))
}

function synthNode(via: string, sample?: DiscoveredEnterprise): Enterprise {
  return { id: via, name: via, baseUrl: sample?.baseUrl ?? '' }
}

export default function EnterprisesPage() {
  const router = useRouter()
  const [all, setAll] = useState<DiscoveredEnterprise[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  // Drill state: lock an Enterprise (server), then an Endeavor, then subspace.
  const [lockedNode, setLockedNode] = useState<Enterprise | null>(null)
  const [lockedEndeavor, setLockedEndeavor] = useState<DiscoveredEnterprise | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    discoverEnterprises(ctrl.signal)
      .then(setAll)
      .catch((e) => {
        setErr(e instanceof Error ? e.message : String(e))
        setAll([])
      })
    return () => ctrl.abort()
  }, [])

  const groups = useMemo(() => (all ? groupByEnterprise(all) : []), [all])
  const activeGroup = useMemo(
    () => groups.find((g) => g.node.id === lockedNode?.id) ?? null,
    [groups, lockedNode],
  )
  const endeavors = useMemo(() => {
    const list = activeGroup?.endeavors ?? []
    const needle = q.trim().toLowerCase()
    if (!needle) return list
    return list.filter(
      (e) => e.name.toLowerCase().includes(needle) || e.baseUrl.toLowerCase().includes(needle),
    )
  }, [activeGroup, q])

  function lockEndeavor(e: DiscoveredEnterprise) {
    setCurrentEnterprise(e)
    setLockedEndeavor(e)
  }

  return (
    <main style={{ minHeight: '100dvh', padding: '2.5rem 1rem 2rem' }}>
      {railTop}

      <header style={{ marginBottom: '1rem' }}>
        <Link href="/" style={{ fontSize: '0.6rem', letterSpacing: '0.2em', color: 'var(--lcars-blue)', textDecoration: 'none' }}>
          ‹ BRIDGE
        </Link>
        <h1
          style={{
            marginTop: 6,
            fontSize: '1.6rem',
            letterSpacing: '0.2em',
            fontWeight: 700,
            color: 'var(--lcars-lavender)',
            textShadow: '0 0 14px rgba(204,153,204,0.3)',
          }}
        >
          SERVER BROWSER
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.6rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--lcars-text-muted)' }}>
          {all == null
            ? 'Scanning the federation…'
            : `${all.length} endeavor${all.length === 1 ? '' : 's'} in range on ${groups.length} enterprise${groups.length === 1 ? '' : 's'}`}
        </p>
      </header>

      {all == null ? (
        <p style={{ fontSize: '0.7rem', letterSpacing: '0.2em', color: 'var(--lcars-lavender)' }}>⟳ HAILING ENTRY NODES…</p>
      ) : err && all.length === 0 ? (
        <div style={{ border: '1px solid rgba(204,153,204,0.15)', borderRadius: 12, padding: '1.25rem', fontSize: '0.78rem', color: 'var(--lcars-red)' }}>{err}</div>
      ) : (
        <div style={{ display: 'grid', gap: 6 }}>
          {/* ─── LEVEL 1 — ENTERPRISE ─────────────────────────────── */}
          {lockedNode ? (
            <LockChip
              level="LEVEL 1 — ENTERPRISE"
              icon="◎"
              name={lockedNode.name}
              sub={hostOf(lockedNode.baseUrl)}
              onChange={() => {
                setLockedNode(null)
                setLockedEndeavor(null)
                setQ('')
              }}
            />
          ) : (
            <Section label="LEVEL 1 — ENTERPRISE · SELECT A SERVER">
              {groups.map((g) => (
                <Row
                  key={g.node.id}
                  name={g.node.name}
                  sub={hostOf(g.node.baseUrl)}
                  meta={`${g.endeavors.length} endeavor${g.endeavors.length === 1 ? '' : 's'}`}
                  accent="var(--lcars-amber)"
                  onClick={() => setLockedNode(g.node)}
                />
              ))}
            </Section>
          )}

          {/* ─── LEVEL 2 — ENDEAVOR ───────────────────────────────── */}
          {lockedNode && (lockedEndeavor ? (
            <LockChip
              level="LEVEL 2 — ENDEAVOR"
              icon="((•))"
              name={lockedEndeavor.name}
              sub={hostOf(lockedEndeavor.baseUrl)}
              onChange={() => setLockedEndeavor(null)}
            />
          ) : (
            <Section label="LEVEL 2 — ENDEAVOR · SELECT ONE">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search endeavors…"
                autoCapitalize="none"
                autoCorrect="off"
                style={{
                  width: '100%', padding: '0.6rem 0.9rem', marginBottom: 8, borderRadius: 999,
                  border: '1px solid rgba(204,153,204,0.25)', background: 'rgba(17,17,34,0.6)',
                  color: '#e8ecff', fontSize: '0.82rem', fontFamily: 'inherit', outline: 'none',
                }}
              />
              {endeavors.length === 0 ? (
                <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)', padding: '0.5rem 0' }}>No endeavors match.</p>
              ) : (
                endeavors.map((e) => (
                  <Row
                    key={e.baseUrl}
                    name={e.name}
                    sub={hostOf(e.baseUrl)}
                    accent={e.primaryColor || 'var(--lcars-lavender)'}
                    onClick={() => lockEndeavor(e)}
                  />
                ))
              )}
            </Section>
          ))}

          {/* ─── LEVEL 3 — SUBSPACE ───────────────────────────────── */}
          {lockedEndeavor && (
            <div style={{ borderRadius: 10, border: '1px solid rgba(204,153,204,0.35)', background: 'rgba(17,17,34,0.55)', padding: '0.7rem 0.8rem' }}>
              <div style={{ fontSize: '0.6rem', letterSpacing: '0.14em', color: 'var(--lcars-lavender)', marginBottom: 8 }}>
                LEVEL 3 — SUBSPACE · NAVIGATION
              </div>
              <button
                type="button"
                onClick={() => router.push('/browse')}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0.8rem 0.9rem', borderRadius: 10, cursor: 'pointer',
                  border: '1px solid var(--lcars-amber)', background: 'rgba(245,166,35,0.08)',
                  color: '#e8ecff', fontFamily: 'inherit',
                }}
              >
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Enter subspace — spaces &amp; channels</span>
                <span style={{ fontSize: '0.7rem', letterSpacing: '0.12em', color: 'var(--lcars-amber)' }}>OPEN ›</span>
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ borderRadius: 10, border: '1px solid rgba(204,153,204,0.18)', background: 'rgba(17,17,34,0.4)', padding: '0.7rem 0.7rem 0.8rem' }}>
      <div style={{ fontSize: '0.6rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)', marginBottom: 8 }}>{label}</div>
      <div style={{ display: 'grid', gap: 6 }}>{children}</div>
    </div>
  )
}

function Row({
  name, sub, meta, accent, onClick,
}: { name: string; sub: string; meta?: string; accent: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'stretch', gap: 0, textAlign: 'left', borderRadius: 10,
        padding: 0, overflow: 'hidden', cursor: 'pointer', color: 'inherit',
        background: 'rgba(17,17,34,0.55)', border: '1px solid rgba(204,153,204,0.12)',
      }}
    >
      <div style={{ width: 7, background: accent }} />
      <div style={{ flex: 1, minWidth: 0, padding: '0.7rem 0.7rem 0.7rem 0.6rem' }}>
        <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#e8ecff' }}>{name}</div>
        <div style={{ marginTop: 2, fontSize: '0.62rem', color: 'var(--lcars-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</div>
      </div>
      {meta && (
        <span style={{ alignSelf: 'center', paddingRight: 12, fontSize: '0.55rem', letterSpacing: '0.1em', color: 'var(--lcars-blue)' }}>{meta}</span>
      )}
    </button>
  )
}

function LockChip({
  level, icon, name, sub, onChange,
}: { level: string; icon: string; name: string; sub: string; onChange: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(245,166,35,0.55)', background: 'rgba(245,166,35,0.08)' }}>
      <div style={{ width: 7, background: 'var(--lcars-amber)' }} />
      <div style={{ flex: 1, minWidth: 0, padding: '0.6rem 0.7rem' }}>
        <div style={{ fontSize: '0.58rem', letterSpacing: '0.14em', color: 'var(--lcars-text-muted)' }}>
          <span style={{ color: 'var(--lcars-amber)', marginRight: 6 }}>{icon}</span>{level}
        </div>
        <div style={{ marginTop: 2, fontSize: '0.88rem', fontWeight: 600, color: '#e8ecff' }}>{name}</div>
        <div style={{ fontSize: '0.6rem', color: 'var(--lcars-text-muted)' }}>{sub}</div>
      </div>
      <button
        type="button"
        onClick={onChange}
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, padding: '0 14px', background: 'transparent', border: 'none', cursor: 'pointer' }}
        aria-label={`Change ${level}`}
      >
        <span style={{ fontSize: '0.8rem', color: 'var(--lcars-amber)' }}>⌷</span>
        <span style={{ fontSize: '0.5rem', letterSpacing: '0.1em', color: 'var(--lcars-blue)' }}>CHANGE</span>
      </button>
    </div>
  )
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}
