'use client'
import React, { useEffect, useState } from 'react'
import { MorningBrief } from './MorningBrief'
import Link from 'next/link'
import { getCurrentEnterprise, getAuthToken } from '@/lib/payload-client'
import { getCameraSyncConfig } from '@/lib/cameraSync'

type Pulse = { space: number | null; entries: number; review: number; latest: string | null }
export default function PortalBriefing() {
  const [card, set] = useState<{
    name: string
    host: string
    sync: string
    pulse?: Pulse
    conflict?: boolean
  } | null>(null)
  useEffect(() => {
    let controller: AbortController | undefined
    function refresh() {
      controller?.abort()
      const active = new AbortController()
      controller = active
      set(null)
      const current = getCurrentEnterprise()
      const jwt = getAuthToken()
      if (!jwt || !/^https:\/\/(?:[a-z0-9-]+\.)?spacesangels\.com\/?$/i.test(current.baseUrl))
        return
      const url = new URL(current.baseUrl)
      const cfg = getCameraSyncConfig()
      const info = {
        name: current.name,
        host: url.host,
        sync: cfg.enabled
          ? 'Sync destination · ' + (cfg.targetPortalName || 'Check Camera Sync')
          : 'Camera Sync paused',
      }
      set(info)
      fetch(url.origin + '/api/nimue/pulse', {
        headers: { Authorization: 'JWT ' + jwt },
        signal: active.signal,
        redirect: 'error',
        cache: 'no-store',
      })
        .then(async (response) => {
          if (
            response.status === 409 &&
            !active.signal.aborted &&
            jwt === getAuthToken() &&
            current.baseUrl === getCurrentEnterprise().baseUrl
          ) {
            set({ ...info, conflict: true })
            return
          }
          if (!response.ok) return
          const pulse = await response.json()
          if (
            !active.signal.aborted &&
            jwt === getAuthToken() &&
            current.baseUrl === getCurrentEnterprise().baseUrl
          )
            set({ ...info, pulse })
        })
        .catch(() => {})
    }
    refresh()
    window.addEventListener('nimue:portal', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      controller?.abort()
      window.removeEventListener('nimue:portal', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  if (!card) return null
  const hue = [...card.host].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 0)
  const accent = 'hsl(' + hue + ' 82% 77%)'
  return (
    <section
      aria-label="Portal briefing"
      aria-live="polite"
      style={{
        borderLeft: '5px solid ' + accent,
        borderRadius: 12,
        background: 'hsl(' + hue + ' 35% 16%)',
        padding: 14,
        margin: '12px 0',
      }}
    >
      <Link href="/portals" style={{ color: accent, fontWeight: 700 }}>
        Browsing {card.name} · Switch →
      </Link>
      <p style={{ margin: '6px 0' }}>
        {card.conflict
          ? 'My Nimue needs a membership review. Personal activity is hidden until the space is private to you again.'
          : card.pulse?.space
            ? card.pulse.entries +
              ' synced here in 24h · ' +
              card.pulse.review +
              ' need ownership review'
            : card.pulse
              ? 'No personal sync space here yet.'
              : 'Personal activity unavailable.'}
      </p>
      {card.pulse?.space && !card.conflict && <div><a href={'https://'+card.host+'/dashboard/my-nimue#my-files'} target="_blank" rel="noopener noreferrer" style={{color:accent}}>Review files on {card.name} ↗</a></div>}
      <Link href="/camera-sync" style={{ color: accent }}>
        {card.sync} →
      </Link>
      {card.pulse?.space && (
        <div style={{ marginTop: 8 }}>
          <Link
            style={{ color: accent }}
            href={
              '/leo?draft=' +
              encodeURIComponent(
                'Review My Nimue counts on ' +
                  card.name +
                  ' in space ' +
                  card.pulse.space +
                  '. What needs attention? Do not change or publish anything.',
              )
            }
          >
            Ask Leo about this space →
          </Link>
        </div>
      )}
      {card.pulse?.space && (
        <MorningBrief space={card.pulse.space} key={card.host} origin={'https://' + card.host} />
      )}
    </section>
  )
}
