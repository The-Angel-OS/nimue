/**
 * Native In-App Subscriptions (Google Play Billing / Apple IAP via RevenueCat)
 *
 * Uses `@revenuecat/purchases-capacitor` so digital portal plans
 * (`angel_creator_monthly`, `angel_pro_monthly`, `angel_studio_monthly`)
 * purchase natively through Google Play / Google Pay (and Apple IAP on iOS)
 * and automatically sync `Tenants.portalPlan` via `POST /api/payment-ops/iap-webhook`.
 *
 * Safe when `NEXT_PUBLIC_REVENUECAT_ANDROID_KEY` is not yet configured:
 * returns `{ configured: false }` and never throws on startup.
 */
import { Capacitor } from '@capacitor/core'
import {
  Purchases,
  type PurchasesPackage,
} from '@revenuecat/purchases-capacitor'
import { getMe } from '@/lib/auth'

const ANDROID_KEY = (process.env.NEXT_PUBLIC_REVENUECAT_ANDROID_KEY || '').trim()
const IOS_KEY = (process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY || '').trim()

let configuredForUser: string | null = null

export interface IapPlanOption {
  id: string
  planKey: 'creator' | 'site' | 'business'
  title: string
  priceString: string
  description: string
  pkg: PurchasesPackage
}

export function isIapSupported(): boolean {
  const platform = Capacitor.getPlatform()
  if (platform === 'android') return Boolean(ANDROID_KEY)
  if (platform === 'ios') return Boolean(IOS_KEY)
  return false
}

export async function ensureIapConfigured(opts?: {
  tenantId?: number | string | null
  portalSlug?: string | null
}): Promise<boolean> {
  if (!isIapSupported()) return false
  const platform = Capacitor.getPlatform()
  const apiKey = platform === 'ios' ? IOS_KEY : ANDROID_KEY
  if (!apiKey) return false

  const me = await getMe().catch(() => null)
  const appUserID = me?.id ? String(me.id) : undefined

  if (configuredForUser !== (appUserID || 'anon')) {
    await Purchases.configure({
      apiKey,
      ...(appUserID ? { appUserID } : {}),
    })
    configuredForUser = appUserID || 'anon'
  }

  const attrs: Record<string, string | null> = {}
  if (opts?.tenantId != null) attrs.tenantId = String(opts.tenantId)
  if (opts?.portalSlug) attrs.portalSlug = opts.portalSlug
  if (me?.email) attrs.$email = me.email
  if (Object.keys(attrs).length > 0) {
    await Purchases.setAttributes(attrs).catch(() => {})
  }

  return true
}

function inferPlanKey(productId: string): 'creator' | 'site' | 'business' {
  const id = productId.toLowerCase()
  if (id.includes('studio') || id.includes('business')) return 'business'
  if (id.includes('pro') || id.includes('site')) return 'site'
  return 'creator'
}

export async function loadIapPlanOptions(opts?: {
  tenantId?: number | string | null
  portalSlug?: string | null
}): Promise<IapPlanOption[]> {
  const ok = await ensureIapConfigured(opts)
  if (!ok) return []

  const offerings = await Purchases.getOfferings()
  const current = offerings.current
  if (!current?.availablePackages?.length) return []

  return current.availablePackages.map((pkg) => {
    const prod = pkg.product
    const planKey = inferPlanKey(prod.identifier || pkg.identifier)
    return {
      id: pkg.identifier,
      planKey,
      title: prod.title || (planKey === 'business' ? 'Studio' : planKey === 'site' ? 'Pro' : 'Creator'),
      priceString: prod.priceString || (planKey === 'business' ? '$79/mo' : planKey === 'site' ? '$29/mo' : '$10/mo'),
      description: prod.description || 'Monthly Angel OS portal plan via Google Play',
      pkg,
    }
  })
}

export async function purchaseIapPlan(
  option: IapPlanOption,
  opts?: { tenantId?: number | string | null; portalSlug?: string | null },
): Promise<{ activeEntitlements: string[] }> {
  await ensureIapConfigured(opts)
  const res = await Purchases.purchasePackage({ aPackage: option.pkg })
  const activeEntitlements = Object.keys(res.customerInfo?.entitlements?.active || {})
  return { activeEntitlements }
}

export async function restoreIapPurchases(opts?: {
  tenantId?: number | string | null
  portalSlug?: string | null
}): Promise<{ activeEntitlements: string[] }> {
  await ensureIapConfigured(opts)
  const res = await Purchases.restorePurchases()
  const activeEntitlements = Object.keys(res.customerInfo?.entitlements?.active || {})
  return { activeEntitlements }
}
