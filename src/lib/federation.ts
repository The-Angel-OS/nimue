/**
 * federation.ts — discover any Enterprise in the federation.
 *
 * Each node publicly lists its tenants at `/api/tenants`. Nimue queries the
 * known entry nodes (platform + federation), maps each tenant → an Enterprise
 * the client can talk to (its subdomain), dedupes, and lets the user search +
 * select one. This is "find any Enterprise out of the box" — no auth required
 * to browse; auth happens after you pick where to sign in.
 */

import { ENTERPRISES, apexOf, type Enterprise } from './enterprise'

export interface DiscoveredEnterprise extends Enterprise {
  logo?: string | null
  primaryColor?: string | null
  /** Which entry node surfaced this enterprise */
  via: string
  /** Personal guardian-angel portal (badged + pinned as "home" in the chooser). */
  isGuardianAngel?: boolean
}

// Entry nodes we trust to enumerate the federation (the https registry entries).
const DISCOVERY_NODES = ENTERPRISES.filter((e) => e.baseUrl.startsWith('https://'))

// Hosts that can never resolve from a real device — local dev addresses.
function isUnreachable(host: string): boolean {
  return (
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host === 'localhost' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) // bare LAN IPs
  )
}

// Resolve a tenant to a reachable host. Prefer a real published domain; if the
// only addresses are local-dev (.local / IPs), remap to <slug>.<node apex>, which
// the platform serves via wildcard subdomains. Returns null if nothing resolves.
function resolveHost(t: any, node: Enterprise): string | null {
  const candidates = [t?.domain, ...(Array.isArray(t?.domains) ? t.domains : [])]
    .filter((d: unknown): d is string => typeof d === 'string' && d.length > 0)
    .map((d) => d.replace(/^https?:\/\//, '').replace(/\/$/, ''))
  const apex = apexOf(node)
  let host = candidates.find((d) => !isUnreachable(d)) ?? null
  if (!host && t?.slug && apex) host = `${t.slug}.${apex}`
  if (!host) return null
  // The root portal often advertises the apex or a `www.` alias, which can have a
  // misconfigured auth redirect. Route it through the known entry-node host.
  if (apex && (host === apex || host === `www.${apex}`)) {
    try {
      host = new URL(node.baseUrl).host
    } catch {
      /* keep host */
    }
  }
  return host
}

/** Map a tenant doc → a talk-able Enterprise, relative to the node it came from. */
export function mapTenantToEnterprise(t: any, node: Enterprise): DiscoveredEnterprise | null {
  const host = resolveHost(t, node)
  if (!host) return null
  const b = t?.branding ?? {}
  return {
    id: t?.slug ?? String(t?.id),
    name: b.siteName ?? t?.name ?? t?.slug ?? host,
    baseUrl: `https://${host}`,
    tagline: b.tagline ?? node.name,
    logo: b.logo ?? null,
    primaryColor: b.primaryColor ?? null,
    tenantId: t?.id,
    via: node.name,
    isGuardianAngel: t?.isGuardianAngel === true,
  }
}

/** Fan out to entry nodes, return a deduped list of discoverable enterprises. */
export async function discoverEnterprises(signal?: AbortSignal): Promise<DiscoveredEnterprise[]> {
  const batches = await Promise.all(
    DISCOVERY_NODES.map(async (node) => {
      try {
        const res = await fetch(`${node.baseUrl}/api/tenants?limit=200&depth=0`, {
          headers: { Accept: 'application/json' },
          signal,
        })
        if (!res.ok) return [] as DiscoveredEnterprise[]
        const data = await res.json().catch(() => ({}))
        const docs: any[] = data?.docs ?? []
        return docs
          .filter((t) => (t?.status ? t.status === 'active' : true))
          .map((t) => mapTenantToEnterprise(t, node))
          .filter((e): e is DiscoveredEnterprise => Boolean(e))
      } catch {
        return [] as DiscoveredEnterprise[]
      }
    }),
  )
  const byUrl = new Map<string, DiscoveredEnterprise>()
  for (const e of batches.flat()) if (!byUrl.has(e.baseUrl)) byUrl.set(e.baseUrl, e)
  return [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Client-side filter for the search box. */
export function filterEnterprises(list: DiscoveredEnterprise[], q: string): DiscoveredEnterprise[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return list
  return list.filter(
    (e) =>
      e.name.toLowerCase().includes(needle) ||
      e.baseUrl.toLowerCase().includes(needle) ||
      (e.tagline ?? '').toLowerCase().includes(needle),
  )
}
