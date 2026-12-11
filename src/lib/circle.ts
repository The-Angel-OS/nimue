'use client'

/**
 * circle.ts — manage the people in a portal: your CIRCLE (your personal guardian
 * portal's family/friends) or an ENDEAVOR (a business/ministry portal's team).
 * One adaptive model over the SAME membership machinery — the only difference is
 * whether the current portal is your guardian angel.
 *
 * Operates on the current enterprise's MAIN space (the community space every
 * portal has). All server-side gates already exist in Core (space-ops/invite,
 * space-ops/members/*, space-memberships read); this is the thin client.
 */
import { apiFetch, getCurrentEnterprise } from './payload-client'

export type CircleKind = 'circle' | 'endeavor'

export interface DirectoryUser {
  id: string
  name: string
}

/** Search existing Angel OS members by name (privacy-safe: zero peer email exposure). */
export async function searchAngelOsDirectory(q: string): Promise<DirectoryUser[]> {
  const trimmed = q.trim()
  if (trimmed.length < 2) return []
  try {
    const res = await apiFetch(`/api/circle-ops/directory?q=${encodeURIComponent(trimmed)}`)
    const j = (await res.json().catch(() => ({}))) as { users?: DirectoryUser[] }
    return Array.isArray(j?.users) ? j.users : []
  } catch {
    return []
  }
}

/** Add an existing Angel OS user by userId straight into this Circle / Space. */
export async function addAngelOsMemberToCircle(
  spaceId: string,
  userId: string,
  role: 'member' | 'moderator' | 'space_admin' = 'member',
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await apiFetch('/api/circle-ops/add-member', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId, userId, role }),
    })
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
    if (!res.ok || !j?.ok) return { ok: false, error: j?.error || `HTTP ${res.status}` }
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export interface CircleMember {
  membershipId: string
  userId?: string
  name: string
  email: string
  role: string
  status: string
  pending: boolean
}

export interface CircleInfo {
  spaceId: string
  spaceName: string
  kind: CircleKind
  /** active people in the portal. */
  members: CircleMember[]
  /** outstanding invites (status: 'pending'). */
  pending: CircleMember[]
  /** whether the signed-in user can invite/remove (space admin/mod). */
  canManage: boolean
}

/** The current portal's main/community space — where its people live. */
async function resolveMainSpace(): Promise<{ id: string; name: string } | null> {
  const { tenantId } = getCurrentEnterprise()
  const scope = tenantId != null ? `&where[tenant][equals]=${encodeURIComponent(String(tenantId))}` : ''
  try {
    const res = await apiFetch(`/api/spaces?where[isMain][equals]=true${scope}&limit=1&depth=0`)
    const j = (await res.json().catch(() => ({}))) as { docs?: Array<{ id: string | number; name?: string }> }
    const s = j?.docs?.[0]
    return s ? { id: String(s.id), name: s.name || 'Community' } : null
  } catch {
    return null
  }
}

/** Is the current portal the user's guardian angel (→ "Circle") vs an endeavor? */
async function isGuardianPortal(): Promise<boolean> {
  try {
    const { listMyPortals } = await import('./portals')
    const cur = getCurrentEnterprise().baseUrl
    const portals = await listMyPortals()
    return Boolean(portals.find((p) => p.baseUrl === cur)?.isGuardianAngel)
  } catch {
    return false
  }
}

/** Everything the panel needs in one call: people, pending invites, can-manage, kind. */
export async function getCircle(): Promise<CircleInfo | null> {
  const space = await resolveMainSpace()
  if (!space) return null
  const guardian = await isGuardianPortal()

  let docs: Array<Record<string, unknown>> = []
  try {
    const res = await apiFetch(`/api/space-memberships?where[space][equals]=${encodeURIComponent(space.id)}&limit=200&depth=1`)
    const j = (await res.json().catch(() => ({}))) as { docs?: Array<Record<string, unknown>> }
    docs = j?.docs ?? []
  } catch {
    /* leave empty */
  }

  const members: CircleMember[] = []
  const pending: CircleMember[] = []
  let canManage = false
  const meId = await currentUserId()

  for (const d of docs) {
    const status = String(d.status ?? '')
    if (status === 'left') continue
    const u = typeof d.user === 'object' && d.user ? (d.user as Record<string, unknown>) : null
    const invite = (d.invitationDetails as { invitationEmail?: string } | undefined)?.invitationEmail
    const role = String(d.role ?? 'member')
    const m: CircleMember = {
      membershipId: String(d.id),
      userId: u ? String(u.id) : undefined,
      name: u ? String(u.name || u.email || 'Member') : invite || 'Invited',
      email: u ? String(u.email || '') : invite || '',
      role,
      status,
      pending: status === 'pending',
    }
    // The viewer can manage if they're an active admin/mod of this space.
    if (m.userId && meId && m.userId === meId && status === 'active' && (role === 'space_admin' || role === 'moderator')) {
      canManage = true
    }
    if (m.pending) pending.push(m)
    else members.push(m)
  }

  // Sort: admins first, then alpha.
  const rank = (r: string) => (r === 'space_admin' ? 0 : r === 'moderator' ? 1 : 2)
  members.sort((a, b) => rank(a.role) - rank(b.role) || a.name.localeCompare(b.name))

  return { spaceId: space.id, spaceName: space.name, kind: guardian ? 'circle' : 'endeavor', members, pending, canManage }
}

async function currentUserId(): Promise<string> {
  try {
    const { getMe } = await import('./auth')
    const me = await getMe().catch(() => null)
    return me?.id != null ? String(me.id) : ''
  } catch {
    return ''
  }
}

/** Send an email invite into the portal (creates a pending membership + emails). */
export async function inviteToCircle(spaceId: string, email: string, role = 'member'): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await apiFetch('/api/space-ops/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId, email: email.trim(), role }),
    })
    const j = (await res.json().catch(() => ({}))) as { error?: string }
    return { ok: res.ok, error: res.ok ? undefined : j?.error || `Invite failed (${res.status})` }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invite failed' }
  }
}

/** Re-send a pending invite's email (same membership, fresh email). */
export async function resendInvite(membershipId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await apiFetch('/api/space-ops/invite/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ membershipId }),
    })
    const j = (await res.json().catch(() => ({}))) as { error?: string }
    return { ok: res.ok, error: res.ok ? undefined : j?.error || `Resend failed (${res.status})` }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Resend failed' }
  }
}

/** Remove a member (soft-delete → status 'left'). Also revokes a pending invite. */
export async function removeCircleMember(membershipId: string, spaceId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await apiFetch('/api/space-ops/members/remove', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ membershipId, spaceId }),
    })
    const j = (await res.json().catch(() => ({}))) as { error?: string }
    return { ok: res.ok, error: res.ok ? undefined : j?.error || `Remove failed (${res.status})` }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Remove failed' }
  }
}
