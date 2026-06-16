/**
 * Enterprise registry — list of Angel OS backends this client can talk to.
 *
 * The user picks one from the Header dropdown; the choice persists in
 * localStorage and drives every REST call made via `payloadFetch`.
 *
 * To add a new enterprise: append an entry below. Eventually this list
 * itself will be fetched from a federation discovery endpoint.
 */

export interface Enterprise {
  /** Unique slug — used as localStorage key + URL fragment */
  id: string
  /** Human-readable name shown in the picker */
  name: string
  /** Base URL of the Payload API (no trailing slash) */
  baseUrl: string
  /** Optional cookie domain for shared auth (e.g. .spacesangels.com) */
  cookieDomain?: string
  /** Tagline / short description */
  tagline?: string
  /**
   * Tenant id on the backend, when this enterprise is a specific federation
   * tenant (vs. a whole node). Used to scope reads (e.g. spaces) to THIS
   * enterprise only — important for super_admins who would otherwise see all.
   */
  tenantId?: string | number
}

// Default federation entry points. One of these should always answer; on login
// Nimue will use the live node to DISCOVER any other Enterprise in the federation
// (search-an-enterprise out of the box) and append it to this registry.
export const ENTERPRISES: Enterprise[] = [
  {
    id: 'platform',
    name: 'Spaces Angels',
    baseUrl: 'https://platform.spacesangels.com',
    cookieDomain: '.spacesangels.com',
    tagline: 'Angel OS platform node',
  },
  {
    id: 'federation',
    name: 'KenDev Federation',
    baseUrl: 'https://federation.kendev.co',
    cookieDomain: '.kendev.co',
    tagline: 'Federation node',
  },
  {
    id: 'local',
    name: 'Local Dev',
    baseUrl: 'http://localhost:3001',
    tagline: 'Local angels-os instance on :3001',
  },
]

export const DEFAULT_ENTERPRISE_ID = 'platform'
export const ENTERPRISE_STORAGE_KEY = 'nimue.enterprise'

export function getEnterpriseById(id: string | null | undefined): Enterprise {
  if (!id) return ENTERPRISES.find((e) => e.id === DEFAULT_ENTERPRISE_ID)!
  return ENTERPRISES.find((e) => e.id === id) ?? ENTERPRISES.find((e) => e.id === DEFAULT_ENTERPRISE_ID)!
}

/**
 * Registrable apex of an enterprise, e.g. grace-chapel.spacesangels.com →
 * spacesangels.com. Auth tokens are keyed by apex so one login roams every
 * portal subdomain of the same node (cross-subdomain SSO, mobile-style).
 */
export function apexOf(ent: Enterprise): string {
  if (ent.cookieDomain) return ent.cookieDomain.replace(/^\./, '')
  try {
    const host = new URL(ent.baseUrl).host
    const parts = host.split('.')
    return parts.length > 2 ? parts.slice(-2).join('.') : host
  } catch {
    return ent.id
  }
}
