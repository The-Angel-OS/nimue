'use client'

import { apiFetch, setCurrentEnterprise } from './payload-client'
import { getFavoritePortal, setFavoritePortal } from './portals'
import type { Enterprise } from './enterprise'

export interface YouTubePreviewResult {
  channelId: string
  handle: string
  originalHandle: string
  handleAvailable: boolean
  title: string
  tagline: string
  description: string
  avatarUrl?: string
  canonicalUrl?: string
  videoCount: number
}

export interface SelfProvisionInput {
  handle: string
  name: string
  tagline?: string
  youtubeChannel?: string
  youtubeChannelId?: string
  focus?: string[]
}

export interface SelfProvisionResult {
  slug: string
  tenantId: string | number
  domain: string
  url: string
  dashboardUrl: string
  youtubeConnected: boolean
  importedVideos: number
}

/** Normalize a user-typed handle into a valid subdomain slug candidate. */
export function sanitizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

/** Preview a public YouTube channel & check handle availability on spacesangels.com. */
export async function previewYouTubeChannel(input: string): Promise<YouTubePreviewResult> {
  const res = await apiFetch('/api/portal-ops/youtube-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ youtubeChannel: input.trim() }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json?.ok || !json?.channel) {
    throw new Error(json?.error || `Could not resolve channel (HTTP ${res.status})`)
  }
  return json.channel as YouTubePreviewResult
}

/** Provision a free Starter Preview portal (<handle>.spacesangels.com) for the signed-in user. */
export async function selfProvisionPortal(input: SelfProvisionInput): Promise<SelfProvisionResult> {
  const res = await apiFetch('/api/portal-ops/self-provision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      handle: sanitizeHandle(input.handle),
      name: input.name.trim(),
      tagline: input.tagline?.trim() || undefined,
      youtubeChannel: input.youtubeChannel?.trim() || undefined,
      youtubeChannelId: input.youtubeChannelId?.trim() || undefined,
      focus: input.focus,
      plan: 'starter',
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || `Could not create portal (HTTP ${res.status})`)
  }
  const result: SelfProvisionResult = {
    slug: String(json.slug),
    tenantId: json.tenantId,
    domain: String(json.domain || `${json.slug}.spacesangels.com`),
    url: String(json.url || `https://${json.slug}.spacesangels.com`),
    dashboardUrl: String(json.dashboardUrl || `https://${json.slug}.spacesangels.com/dashboard`),
    youtubeConnected: Boolean(json.youtubeConnected),
    importedVideos: Number(json.importedVideos ?? 0),
  }

  // Immediately attach Nimue to the newly minted portal so the user lands right inside it.
  const ent: Enterprise = {
    id: result.slug,
    name: input.name.trim() || result.slug,
    baseUrl: result.url,
    cookieDomain: '.spacesangels.com',
    tenantId: result.tenantId,
    tenantSlug: result.slug,
  }
  setCurrentEnterprise(ent)
  if (!getFavoritePortal()) {
    setFavoritePortal({
      ...ent,
      via: 'Spaces Angels',
      role: 'tenant_admin',
      status: 'active',
    })
  }

  return result
}
