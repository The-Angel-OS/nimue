'use client'

/**
 * Plans & Upgrades (/plans)
 *
 * Crystal-clear Free Forever vs Creator ($10) / Pro ($29) / Studio ($79)
 * monetization experience for Nimue.
 *
 * Dual-rail fulfillment:
 *   1. Native Google Play Billing / Apple IAP via RevenueCat (`src/lib/iap.ts`)
 *      when configured on Android/iOS, syncing `Tenants.portalPlan` via
 *      `POST /api/payment-ops/iap-webhook`.
 *   2. Graceful Square / Stripe Web Checkout fallback (`/dashboard/plan` on
 *      the active portal) via Capacitor Browser so no user ever hits a dead end.
 */
import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { PortalRibbon } from '@/components/PortalRibbon'
import { getCurrentEnterprise, payloadFetch } from '@/lib/payload-client'
import {
  isIapSupported,
  loadIapPlanOptions,
  purchaseIapPlan,
  restoreIapPurchases,
  type IapPlanOption,
} from '@/lib/iap'

type PlanKey = 'free' | 'creator' | 'site' | 'business'

interface QuotaSnapshot {
  plan?: string
  storageUsedBytes?: number
  storageLimitBytes?: number
  visionScansUsed?: number
  visionScansLimit?: number
  tenantId?: number | string
  portalSlug?: string
}

const FREE_FOREVER_ITEMS = [
  'Unlimited Spaces, Channels & LiveKit Voice/Video',
  'LEO AI Assistant & Your Own Free Portal (*.spacesangels.com)',
  'Full Library & Bible Reader with Audio Read-Along',
  '4K On-Device Media3 Video Stitcher (100% local, zero cloud fees)',
  'Starter Cloud R2 Storage & Private AI Bus Snap & Sync',
]

const PAID_TIERS: Array<{
  planKey: 'creator' | 'site' | 'business'
  productId: string
  name: string
  price: string
  badge?: string
  accent: string
  tagline: string
  highlights: string[]
}> = [
  {
    planKey: 'creator',
    productId: 'angel_creator_monthly',
    name: 'CREATOR',
    price: '$10 / mo',
    accent: 'var(--lcars-green)',
    tagline: 'For solo creators, photo journals & daily capture.',
    highlights: [
      '25 GB Cloud R2 Media Storage',
      '100 / mo AI Vision Receipt & Screenshot Scans',
      'Automated Photoblog Compiler',
      'Priority AI Bus Sync & Owner Alerts',
    ],
  },
  {
    planKey: 'site',
    productId: 'angel_pro_monthly',
    name: 'PRO',
    price: '$29 / mo',
    badge: 'MOST POPULAR',
    accent: 'var(--lcars-amber)',
    tagline: 'For growing creators, churches & local businesses.',
    highlights: [
      'Everything in Creator + Custom Domain (yourdomain.com)',
      '100 GB Cloud R2 Media Storage',
      '500 / mo AI Vision Scans & Multi-Digest YouTube Harvester',
      'Platform Commerce Fee Cut 5% → 2%',
    ],
  },
  {
    planKey: 'business',
    productId: 'angel_studio_monthly',
    name: 'STUDIO',
    price: '$79 / mo',
    accent: 'var(--lcars-lavender)',
    tagline: 'Full-scale multi-portal studio & zero platform fees.',
    highlights: [
      'Everything in Pro + 0% Platform Commerce Fee',
      '500 GB Cloud R2 Media Storage & Unlimited AI Vision',
      'Up to 10 Portals under One Account',
      'White-Label Branding & Priority Support',
    ],
  },
]

function normalizePlan(raw?: string | null): PlanKey {
  const v = String(raw || 'free').toLowerCase()
  if (v === 'business' || v === 'studio' || v === 'agency') return 'business'
  if (v === 'site' || v === 'pro') return 'site'
  if (v === 'creator') return 'creator'
  return 'free'
}

function formatGb(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '0 MB'
  if (bytes < 1024 * 1024 * 1024) return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

export default function PlansPage() {
  const [portalName, setPortalName] = useState('')
  const [portalBaseUrl, setPortalBaseUrl] = useState('https://www.spacesangels.com')
  const [currentPlan, setCurrentPlan] = useState<PlanKey>('free')
  const [quota, setQuota] = useState<QuotaSnapshot | null>(null)
  const [iapOptions, setIapOptions] = useState<IapPlanOption[]>([])
  const [iapAvailable, setIapAvailable] = useState(false)
  const [busyPlan, setBusyPlan] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    const ent = getCurrentEnterprise()
    setPortalName(ent.name || 'Angel OS')
    setPortalBaseUrl(ent.baseUrl.replace(/\/+$/, ''))
    setIapAvailable(isIapSupported())

    // Load live quota / plan status (fail-soft to Free)
    payloadFetch<{ ok?: boolean; quota?: QuotaSnapshot; plan?: string; tenantId?: number | string; portalSlug?: string }>(
      '/api/camera-sync-ops/quota',
      { cacheMode: 'network-first', timeoutMs: 8000 },
    )
      .then(async (r) => {
        const d = r.data
        const q: QuotaSnapshot | null = d?.quota || (d ? { plan: d.plan, tenantId: d.tenantId, portalSlug: d.portalSlug } : null)
        if (q) {
          setQuota(q)
          setCurrentPlan(normalizePlan(q.plan))
        }
        if (isIapSupported()) {
          const opts = await loadIapPlanOptions({
            tenantId: q?.tenantId ?? ent.tenantId ?? null,
            portalSlug: q?.portalSlug ?? ent.name ?? null,
          }).catch(() => [])
          setIapOptions(opts)
        }
      })
      .catch(() => {})
  }, [])

  async function openWebCheckout(planKey: 'creator' | 'site' | 'business') {
    const url = `${portalBaseUrl}/dashboard/plan?plan=${encodeURIComponent(planKey)}`
    try {
      const { Browser } = await import('@capacitor/browser')
      await Browser.open({ url })
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  async function handleSubscribe(tier: (typeof PAID_TIERS)[number]) {
    setBusyPlan(tier.planKey)
    setNotice(null)
    try {
      const ent = getCurrentEnterprise()
      const iapMatch = iapOptions.find((o) => o.planKey === tier.planKey)
      if (iapMatch) {
        const res = await purchaseIapPlan(iapMatch, {
          tenantId: quota?.tenantId ?? ent.tenantId ?? null,
          portalSlug: quota?.portalSlug ?? ent.name ?? null,
        })
        setCurrentPlan(tier.planKey)
        setNotice({
          kind: 'ok',
          text:
            res.activeEntitlements.length > 0
              ? `${tier.name} active via Google Play! Your portal entitlements are syncing now.`
              : `${tier.name} purchase submitted — entitlements will activate momentarily.`,
        })
        return
      }
      // Graceful fallback to Square / Stripe Web Checkout
      await openWebCheckout(tier.planKey)
      setNotice({
        kind: 'ok',
        text: `Opened secure web checkout for ${tier.name} on ${portalName}.`,
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Subscription cancelled or failed.'
      setNotice({ kind: 'err', text: msg })
    } finally {
      setBusyPlan(null)
    }
  }

  async function handleRestore() {
    setBusyPlan('restore')
    setNotice(null)
    try {
      const ent = getCurrentEnterprise()
      const res = await restoreIapPurchases({
        tenantId: quota?.tenantId ?? ent.tenantId ?? null,
        portalSlug: quota?.portalSlug ?? ent.name ?? null,
      })
      if (res.activeEntitlements.length > 0) {
        setNotice({
          kind: 'ok',
          text: `Restored active entitlements: ${res.activeEntitlements.join(', ')} ✓`,
        })
      } else {
        setNotice({
          kind: 'ok',
          text: 'No previous Google Play subscriptions found for this account.',
        })
      }
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Restore failed.' })
    } finally {
      setBusyPlan(null)
    }
  }

  const currentLabel =
    currentPlan === 'business'
      ? 'STUDIO'
      : currentPlan === 'site'
        ? 'PRO'
        : currentPlan === 'creator'
          ? 'CREATOR'
          : 'FREE FOREVER'

  return (
    <main
      style={{
        minHeight: '100dvh',
        padding: 'calc(4.6rem + env(safe-area-inset-top)) 1rem calc(2.5rem + env(safe-area-inset-bottom))',
        maxWidth: 560,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <PortalRibbon backHref="/settings" backLabel="SETTINGS" />

      <header>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h1 style={{ fontSize: '1.15rem', fontWeight: 800, letterSpacing: '0.2em', color: 'var(--lcars-amber)', margin: 0 }}>
            PLANS &amp; UPGRADES
          </h1>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              border: '1px solid rgba(34,204,136,0.45)',
              background: 'rgba(34,204,136,0.14)',
              color: 'var(--lcars-green)',
              fontSize: '0.58rem',
              fontWeight: 800,
              letterSpacing: '0.14em',
            }}
          >
            ACTIVE: {currentLabel}
          </span>
        </div>
        <p style={{ fontSize: '0.72rem', color: 'var(--lcars-text-muted)', marginTop: 6, lineHeight: 1.5 }}>
          Portal: <strong style={{ color: '#e8ecff' }}>{portalName}</strong>. Core tools are free forever — upgrade only when you want expanded cloud storage, AI Vision scans, custom domains, or 0% commerce fees.
        </p>
      </header>

      {quota && (quota.storageLimitBytes || quota.visionScansLimit) ? (
        <section
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: 12,
            border: '1px solid rgba(153,204,255,0.22)',
            background: 'rgba(14,16,32,0.75)',
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: '0.68rem',
          }}
        >
          <div>
            <div style={{ color: 'var(--lcars-text-muted)', fontSize: '0.58rem', letterSpacing: '0.12em' }}>CLOUD STORAGE</div>
            <div style={{ color: '#e8ecff', fontWeight: 700, marginTop: 2 }}>
              {formatGb(quota.storageUsedBytes)} / {formatGb(quota.storageLimitBytes)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ color: 'var(--lcars-text-muted)', fontSize: '0.58rem', letterSpacing: '0.12em' }}>AI VISION SCANS</div>
            <div style={{ color: '#e8ecff', fontWeight: 700, marginTop: 2 }}>
              {quota.visionScansUsed ?? 0} / {quota.visionScansLimit ?? 0} this mo
            </div>
          </div>
        </section>
      ) : null}

      {notice && (
        <div
          style={{
            padding: '0.7rem 0.9rem',
            borderRadius: 12,
            border: `1px solid ${notice.kind === 'ok' ? 'rgba(34,204,136,0.45)' : 'rgba(255,90,90,0.45)'}`,
            background: notice.kind === 'ok' ? 'rgba(34,204,136,0.12)' : 'rgba(255,60,60,0.12)',
            color: notice.kind === 'ok' ? 'var(--lcars-green)' : '#ffb4b4',
            fontSize: '0.72rem',
            lineHeight: 1.45,
          }}
        >
          {notice.text}
        </div>
      )}

      {/* FREE FOREVER GUARANTEE */}
      <section
        style={{
          padding: '0.95rem 1rem',
          borderRadius: 14,
          border: '1px solid rgba(34,204,136,0.35)',
          background: 'rgba(14,24,30,0.78)',
        }}
      >
        <div style={{ fontSize: '0.64rem', fontWeight: 800, letterSpacing: '0.18em', color: 'var(--lcars-green)' }}>
          ✓ FREE FOREVER — INCLUDED FOR EVERY ACCOUNT
        </div>
        <ul style={{ margin: '8px 0 0', paddingLeft: 16, fontSize: '0.72rem', color: '#dbe7ff', lineHeight: 1.65 }}>
          {FREE_FOREVER_ITEMS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* PAID TIER CARDS */}
      {PAID_TIERS.map((tier) => {
        const isCurrent = currentPlan === tier.planKey
        const iapMatch = iapOptions.find((o) => o.planKey === tier.planKey)
        const displayPrice = iapMatch?.priceString || tier.price
        const isBusy = busyPlan === tier.planKey

        return (
          <section
            key={tier.planKey}
            style={{
              padding: '1rem',
              borderRadius: 16,
              borderLeft: `6px solid ${tier.accent}`,
              borderTop: `1px solid ${isCurrent ? tier.accent : 'rgba(255,255,255,0.14)'}`,
              borderRight: `1px solid ${isCurrent ? tier.accent : 'rgba(255,255,255,0.14)'}`,
              borderBottom: `1px solid ${isCurrent ? tier.accent : 'rgba(255,255,255,0.14)'}`,
              background: 'rgba(14,16,32,0.88)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.92rem', fontWeight: 800, letterSpacing: '0.16em', color: tier.accent }}>
                    {tier.name}
                  </span>
                  {tier.badge && (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: 'rgba(245,166,35,0.2)',
                        color: 'var(--lcars-amber)',
                        fontSize: '0.52rem',
                        fontWeight: 800,
                        letterSpacing: '0.12em',
                      }}
                    >
                      {tier.badge}
                    </span>
                  )}
                </div>
                <p style={{ margin: '3px 0 0', fontSize: '0.68rem', color: 'var(--lcars-text-muted)' }}>
                  {tier.tagline}
                </p>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#f0f4ff' }}>{displayPrice}</div>
                <div style={{ fontSize: '0.54rem', color: 'var(--lcars-text-muted)' }}>Cancel anytime</div>
              </div>
            </div>

            <ul style={{ margin: 0, paddingLeft: 16, fontSize: '0.72rem', color: '#e2e8ff', lineHeight: 1.6 }}>
              {tier.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>

            <button
              type="button"
              disabled={isCurrent || busyPlan !== null}
              onClick={() => void handleSubscribe(tier)}
              style={{
                width: '100%',
                padding: '0.72rem 1rem',
                borderRadius: 999,
                border: isCurrent ? `1px solid ${tier.accent}` : 'none',
                background: isCurrent ? 'transparent' : tier.accent,
                color: isCurrent ? tier.accent : '#0a0a14',
                fontSize: '0.72rem',
                fontWeight: 800,
                letterSpacing: '0.14em',
                cursor: isCurrent || busyPlan !== null ? 'default' : 'pointer',
                opacity: busyPlan !== null && !isBusy ? 0.6 : 1,
              }}
            >
              {isCurrent
                ? '✓ CURRENT PLAN'
                : isBusy
                  ? 'OPENING CHECKOUT…'
                  : iapMatch
                    ? `SUBSCRIBE VIA GOOGLE PLAY (${displayPrice})`
                    : `UPGRADE TO ${tier.name} (${displayPrice}) →`}
            </button>
          </section>
        )
      })}

      {/* Restore & Billing Transparency Footer */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          alignItems: 'center',
          paddingTop: 4,
          textAlign: 'center',
        }}
      >
        {iapAvailable && (
          <button
            type="button"
            disabled={busyPlan !== null}
            onClick={() => void handleRestore()}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 999,
              border: '1px solid rgba(153,204,255,0.3)',
              background: 'transparent',
              color: 'var(--lcars-blue)',
              fontSize: '0.64rem',
              fontWeight: 700,
              letterSpacing: '0.12em',
              cursor: 'pointer',
            }}
          >
            {busyPlan === 'restore' ? 'RESTORING…' : 'RESTORE GOOGLE PLAY PURCHASES'}
          </button>
        )}
        <p style={{ margin: 0, fontSize: '0.62rem', color: 'var(--lcars-text-muted)', lineHeight: 1.5, maxWidth: 420 }}>
          Subscriptions sync automatically to your Angel OS portal across Nimue &amp; Web. Don&apos;t have your own portal yet?{' '}
          <Link href="/start" style={{ color: 'var(--lcars-green)', textDecoration: 'underline' }}>
            Create one free in 60s
          </Link>
          .
        </p>
      </div>
    </main>
  )
}
