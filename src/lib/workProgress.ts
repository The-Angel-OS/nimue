'use client'

/**
 * workProgress — where you are in a Work (chapter + segment), for resume.
 *
 * v1 is local-first (localStorage) so resume is instant and offline. The goal is
 * to sync this to spacesangels.com (the identity anchor) so progress follows you
 * across portals + surfaces in your dashboard — that's the follow-on: a
 * best-effort POST to a generic /api/works-ops/progress endpoint. Kept generic by
 * soulId so ANY work (Daily Bread, a book, the Primer, a training arc) tracks the
 * same way.
 */

export interface WorkPosition {
  /** Chapter / page index in the work. */
  chapterIdx: number
  /** Segment (paragraph/verse) index within the chapter. */
  segIdx: number
  /** 0..1 rough progress through the work, for a dashboard readout. */
  percent?: number
  updatedAt?: string
}

const key = (soulId: string) => `nimue.workProgress.${soulId}`

export function getWorkPosition(soulId: string): WorkPosition | null {
  try {
    const raw = window.localStorage.getItem(key(soulId))
    return raw ? (JSON.parse(raw) as WorkPosition) : null
  } catch {
    return null
  }
}

export function setWorkPosition(soulId: string, pos: WorkPosition): void {
  try {
    window.localStorage.setItem(key(soulId), JSON.stringify({ ...pos, updatedAt: new Date().toISOString() }))
  } catch {
    /* ignore */
  }
  // Best-effort global sync (identity anchor). Silent if the endpoint isn't live yet.
  void syncToServer(soulId, pos).catch(() => {})
}

async function syncToServer(soulId: string, pos: WorkPosition): Promise<void> {
  const { apiFetch } = await import('./payload-client')
  await apiFetch('/api/works-ops/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ soulId, chapterIdx: pos.chapterIdx, segIdx: pos.segIdx, percent: pos.percent }),
  }).catch(() => {})
}
