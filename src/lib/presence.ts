'use client'

import { getAuthToken } from './payload-client'

const ROOT_URL = 'https://www.spacesangels.com'

export interface OnlineMember {
  userId: string | number
  name: string | null
  email: string | null
  status: string
  lastSeenAt: string
  spaceId: string | number | null
}

export interface OnlineSummary {
  count: number
  online: OnlineMember[]
}

/** Mark the signed-in Nimue user online on Angel OS (fail-soft). */
export async function pingPresence(path?: string): Promise<void> {
  const token = getAuthToken()
  if (!token) return
  try {
    await fetch(`${ROOT_URL}/api/presence-ops/ping`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `JWT ${token}`,
      },
      body: JSON.stringify({ status: 'online', path: path || '/nimue' }),
    })
  } catch {
    /* non-fatal */
  }
}

/** Fetch currently online crew/users within the freshness window. */
export async function fetchOnlineUsers(windowSec = 90): Promise<OnlineSummary> {
  const token = getAuthToken()
  if (!token) return { count: 0, online: [] }
  try {
    const res = await fetch(`${ROOT_URL}/api/presence-ops/online?windowSec=${windowSec}`, {
      headers: { Authorization: `JWT ${token}` },
    })
    if (!res.ok) return { count: 0, online: [] }
    const json = await res.json()
    return {
      count: Number(json?.count ?? 0),
      online: Array.isArray(json?.online) ? (json.online as OnlineMember[]) : [],
    }
  } catch {
    return { count: 0, online: [] }
  }
}
