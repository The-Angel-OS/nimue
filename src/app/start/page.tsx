'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PortalRibbon } from '@/components/PortalRibbon'
import { isAuthed } from '@/lib/auth'
import { startGoogleLogin } from '@/lib/oauth'
import {
  previewYouTubeChannel,
  sanitizeHandle,
  selfProvisionPortal,
  type SelfProvisionResult,
  type YouTubePreviewResult,
} from '@/lib/portalStart'
import { saveCameraSyncConfig } from '@/lib/cameraSync'

const ARCHETYPES = [
  { id: 'creator', label: 'Creator / YouTuber', focus: ['Videos', 'Memberships', 'Spaces', 'Shop'] },
  { id: 'coach', label: 'Coach / Educator', focus: ['Bookings', 'Memberships', 'Spaces'] },
  { id: 'business', label: 'Local Business', focus: ['Bookings', 'Shop', 'Spaces'] },
  { id: 'ministry', label: 'Ministry / Nonprofit', focus: ['Donations', 'Events', 'Spaces', 'Library'] },
  { id: 'personal', label: 'Personal Sanctuary', focus: ['Spaces', 'Library', 'Media'] },
] as const

export default function StartPortalPage() {
  const router = useRouter()
  const [authed, setAuthed] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)

  const [archetype, setArchetype] = useState<string>('creator')
  const [ytInput, setYtInput] = useState('')
  const [ytBusy, setYtBusy] = useState(false)
  const [ytPreview, setYtPreview] = useState<YouTubePreviewResult | null>(null)

  const [handle, setHandle] = useState('')
  const [name, setName] = useState('')
  const [tagline, setTagline] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [created, setCreated] = useState<SelfProvisionResult | null>(null)
  const [shareMsg, setShareMsg] = useState<string | null>(null)

  useEffect(() => {
    setAuthed(isAuthed())
  }, [])

  async function handleGoogleSignIn() {
    setAuthBusy(true)
    setErr(null)
    try {
      await startGoogleLogin(false)
      setAuthed(true)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleYouTubePreview() {
    if (!ytInput.trim()) return
    setYtBusy(true)
    setErr(null)
    try {
      const ch = await previewYouTubeChannel(ytInput)
      setYtPreview(ch)
      setHandle(ch.handle)
      if (!name.trim()) setName(ch.title)
      if (!tagline.trim() && ch.tagline) setTagline(ch.tagline.slice(0, 140))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setYtBusy(false)
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    const clean = sanitizeHandle(handle)
    if (clean.length < 3) {
      setErr('Choose a handle of at least 3 letters or numbers (e.g. my-studio).')
      return
    }
    setSubmitting(true)
    setErr(null)
    try {
      const selected = ARCHETYPES.find((a) => a.id === archetype)
      const res = await selfProvisionPortal({
        handle: clean,
        name: name.trim() || `${clean.charAt(0).toUpperCase() + clean.slice(1)} Portal`,
        tagline: tagline.trim() || undefined,
        youtubeChannel: ytInput.trim() || ytPreview?.canonicalUrl || undefined,
        youtubeChannelId: ytPreview?.channelId || undefined,
        focus: selected ? [...selected.focus] : undefined,
      })
      // Automatically bind Snap & Camera Sync to the user's brand-new Guardian Angel portal
      if (res?.url) {
        saveCameraSyncConfig({
          targetBaseUrl: res.url.replace(/\/+$/, ''),
          targetTenantId: res.tenantId,
          targetPortalName: name.trim() || res.slug || clean,
        })
      }
      setCreated(res)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  async function sharePortal(url: string) {
    try {
      const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> }
      if (typeof nav.share === 'function') {
        await nav.share({ title: name || 'My Angel OS Portal', text: 'Visit my new portal on Angel OS:', url })
        setShareMsg('Shared!')
        return
      }
    } catch {
      /* fallback to clipboard */
    }
    try {
      await navigator.clipboard.writeText(url)
      setShareMsg('Link copied!')
    } catch {
      setShareMsg(url)
    }
  }

  async function openExternal(url: string) {
    try {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url })
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  const cleanPreviewHandle = sanitizeHandle(handle) || 'your-handle'

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1rem 3rem', maxWidth: 560, margin: '0 auto' }}>
      <PortalRibbon backHref="/portals" backLabel="PORTALS" />

      <header style={{ marginBottom: '1rem' }}>
        <h1
          style={{
            fontSize: '1.45rem',
            letterSpacing: '0.18em',
            fontWeight: 700,
            color: 'var(--lcars-green)',
            textShadow: '0 0 14px rgba(34,204,136,0.3)',
          }}
        >
          START YOUR PORTAL
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.74rem', lineHeight: 1.5, color: 'var(--lcars-text-muted)' }}>
          Launch your own <strong style={{ color: 'var(--lcars-green)' }}>free forever</strong> site, Spaces community, LEO assistant &amp; private AI Bus Snap &amp; Sync on{' '}
          <span style={{ color: 'var(--lcars-amber)' }}>*.spacesangels.com</span> in 60 seconds — no credit card required.
        </p>
      </header>

      {err && (
        <div
          style={{
            marginBottom: 14,
            padding: '0.7rem 0.9rem',
            borderRadius: 12,
            border: '1px solid rgba(255,90,90,0.45)',
            background: 'rgba(255,60,60,0.1)',
            color: '#ffb4b4',
            fontSize: '0.78rem',
          }}
        >
          {err}
        </div>
      )}

      {/* Gate: Sign in first */}
      {!authed ? (
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: '1.2rem',
            borderRadius: 16,
            border: '1px solid rgba(245,166,35,0.28)',
            background: 'rgba(17,17,34,0.72)',
          }}
        >
          <p style={{ fontSize: '0.84rem', lineHeight: 1.5, color: '#e8ecff', margin: 0 }}>
            Sign in first so we can bind your new portal to your account.
          </p>
          <button
            type="button"
            disabled={authBusy}
            onClick={handleGoogleSignIn}
            style={{
              padding: '0.85rem 1.1rem',
              borderRadius: 999,
              border: 'none',
              background: '#fff',
              color: '#111',
              fontSize: '0.82rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              cursor: authBusy ? 'default' : 'pointer',
              opacity: authBusy ? 0.7 : 1,
            }}
          >
            {authBusy ? 'OPENING GOOGLE…' : 'G  CONTINUE WITH GOOGLE'}
          </button>
          <Link
            href="/login?next=/start"
            style={{
              textAlign: 'center',
              padding: '0.72rem 1rem',
              borderRadius: 999,
              border: '1px solid var(--lcars-blue)',
              color: 'var(--lcars-blue)',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textDecoration: 'none',
            }}
          >
            SIGN IN WITH EMAIL / CODE
          </Link>
        </section>
      ) : created ? (
        /* Step 3: Live Launch Celebration */
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            padding: '1.25rem',
            borderRadius: 16,
            border: '1px solid rgba(34,204,136,0.45)',
            background: 'rgba(17,17,34,0.8)',
          }}
        >
          <div style={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.2em', color: 'var(--lcars-green)' }}>
            ● PORTAL ONLINE
          </div>
          <h2 style={{ margin: 0, fontSize: '1.2rem', color: '#f0f4ff' }}>{name || created.slug}</h2>
          <div style={{ fontFamily: 'monospace', fontSize: '0.82rem', color: 'var(--lcars-amber)', wordBreak: 'break-all' }}>
            {created.url}
          </div>
          {created.youtubeConnected && (
            <div style={{ fontSize: '0.76rem', color: 'var(--lcars-blue)' }}>
              ✓ YouTube channel linked · {created.importedVideos} recent video{created.importedVideos === 1 ? '' : 's'} mirrored.
            </div>
          )}
          <p style={{ margin: 0, fontSize: '0.76rem', lineHeight: 1.5, color: 'var(--lcars-text-muted)' }}>
            Nimue is now attached to your new portal. You can jump straight into your Control Panel, share your link, or customize pages on the web.
          </p>

          <button
            type="button"
            onClick={() => router.push('/')}
            style={{
              padding: '0.85rem',
              borderRadius: 999,
              border: 'none',
              background: 'var(--lcars-amber)',
              color: '#0a0a14',
              fontSize: '0.78rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              cursor: 'pointer',
            }}
          >
            OPEN MY GUARDIAN ANGEL BRIDGE →
          </button>

          <button
            type="button"
            onClick={() => router.push('/camera-sync')}
            style={{
              padding: '0.75rem',
              borderRadius: 999,
              border: '1px solid var(--lcars-green)',
              background: 'rgba(34,204,136,0.12)',
              color: 'var(--lcars-green)',
              fontSize: '0.74rem',
              fontWeight: 700,
              letterSpacing: '0.12em',
              cursor: 'pointer',
            }}
          >
            📷 SET UP PRIVATE SNAP &amp; AUTO-SYNC
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => void sharePortal(created.url)}
              style={{
                flex: 1,
                padding: '0.72rem',
                borderRadius: 999,
                border: '1px solid var(--lcars-green)',
                background: 'rgba(34,204,136,0.1)',
                color: 'var(--lcars-green)',
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.12em',
                cursor: 'pointer',
              }}
            >
              {shareMsg || 'SHARE LINK'}
            </button>
            <button
              type="button"
              onClick={() => void openExternal(created.dashboardUrl)}
              style={{
                flex: 1,
                padding: '0.72rem',
                borderRadius: 999,
                border: '1px solid var(--lcars-blue)',
                background: 'transparent',
                color: 'var(--lcars-blue)',
                fontSize: '0.68rem',
                fontWeight: 700,
                letterSpacing: '0.12em',
                cursor: 'pointer',
              }}
            >
              WEB STUDIO ↗
            </button>
          </div>
        </section>
      ) : (
        /* Steps 1 & 2: Archetype + Optional YouTube Auto-Fill + Claim Handle */
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Step 1: Archetype */}
          <div>
            <label style={labelStyle}>1 · WHAT ARE YOU BUILDING?</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {ARCHETYPES.map((a) => {
                const active = archetype === a.id
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setArchetype(a.id)}
                    style={{
                      padding: '0.38rem 0.75rem',
                      borderRadius: 999,
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      border: `1px solid ${active ? 'var(--lcars-amber)' : 'rgba(153,204,255,0.25)'}`,
                      background: active ? 'var(--lcars-amber)' : 'rgba(17,17,34,0.65)',
                      color: active ? '#0a0a14' : '#dce4ff',
                      cursor: 'pointer',
                    }}
                  >
                    {a.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Optional YouTube Auto-Fill */}
          <div
            style={{
              padding: '0.85rem',
              borderRadius: 14,
              border: '1px solid rgba(204,153,204,0.28)',
              background: 'rgba(17,17,34,0.6)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <label style={labelStyle}>OPTIONAL · YOUTUBE CHANNEL AUTO-FILL</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                value={ytInput}
                onChange={(e) => setYtInput(e.target.value)}
                placeholder="@yourhandle or youtube.com/@..."
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                disabled={ytBusy || !ytInput.trim()}
                onClick={handleYouTubePreview}
                style={{
                  padding: '0 0.85rem',
                  borderRadius: 10,
                  border: '1px solid var(--lcars-lavender)',
                  background: 'rgba(204,153,204,0.16)',
                  color: 'var(--lcars-lavender)',
                  fontSize: '0.64rem',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  cursor: ytBusy ? 'default' : 'pointer',
                  flexShrink: 0,
                }}
              >
                {ytBusy ? '…' : 'AUTO-FILL'}
              </button>
            </div>
            {ytPreview && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 4 }}>
                {ytPreview.avatarUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={ytPreview.avatarUrl}
                    alt={ytPreview.title}
                    style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }}
                  />
                )}
                <div style={{ minWidth: 0, fontSize: '0.74rem' }}>
                  <div style={{ fontWeight: 700, color: '#eef2ff' }}>{ytPreview.title}</div>
                  <div style={{ color: 'var(--lcars-green)', fontSize: '0.64rem' }}>
                    ✓ Found {ytPreview.videoCount} recent video{ytPreview.videoCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Claim Handle + Name + Tagline */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={labelStyle}>2 · CLAIM YOUR FREE ADDRESS</label>
              <input
                type="text"
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                placeholder="my-channel"
                style={{ ...inputStyle, marginTop: 6 }}
              />
              <div style={{ marginTop: 4, fontSize: '0.68rem', fontFamily: 'monospace', color: 'var(--lcars-amber)' }}>
                https://{cleanPreviewHandle}.spacesangels.com
              </div>
            </div>

            <div>
              <label style={labelStyle}>PORTAL NAME</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="My Studio"
                style={{ ...inputStyle, marginTop: 6 }}
              />
            </div>

            <div>
              <label style={labelStyle}>SHORT TAGLINE (OPTIONAL)</label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Community, videos & updates"
                style={{ ...inputStyle, marginTop: 6 }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || sanitizeHandle(handle).length < 3}
            style={{
              padding: '0.92rem',
              borderRadius: 999,
              border: 'none',
              background: submitting ? 'rgba(34,204,136,0.45)' : 'var(--lcars-green)',
              color: '#0a0a14',
              fontSize: '0.8rem',
              fontWeight: 700,
              letterSpacing: '0.16em',
              cursor: submitting ? 'default' : 'pointer',
            }}
          >
            {submitting ? 'LAUNCHING PORTAL…' : 'LAUNCH FREE PORTAL'}
          </button>
        </form>
      )}
    </main>
  )
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.6rem',
  fontWeight: 700,
  letterSpacing: '0.16em',
  color: 'var(--lcars-blue)',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.7rem 0.85rem',
  borderRadius: 10,
  border: '1px solid rgba(153,204,255,0.28)',
  background: 'rgba(10,10,20,0.8)',
  color: '#eef2ff',
  fontSize: '0.9rem',
  outline: 'none',
}
