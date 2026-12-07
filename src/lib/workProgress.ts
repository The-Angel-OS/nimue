'use client'

/**
 * workProgress — personal reading position, Daily Bread pace (3 verses/day vs
 * 1/3/5 chapters/day), and reader preferences.
 *
 * Always anchored to the root Angel OS portal (https://www.spacesangels.com)
 * so your Bible progress, streak, and preferences follow you seamlessly no
 * matter which community portal you are visiting.
 */

export const ROOT_ANGEL_OS_URL = 'https://www.spacesangels.com'

export type DailyPaceId = 'verses-3' | 'chapters-1' | 'chapters-3' | 'chapters-5'

export interface DailyPaceConfig {
  id: DailyPaceId
  mode: 'verses' | 'chapters'
  count: number
  label: string
  shortLabel: string
}

export const DAILY_PACES: DailyPaceConfig[] = [
  { id: 'verses-3', mode: 'verses', count: 3, label: '3 Verses / Day', shortLabel: '3v/day' },
  { id: 'chapters-1', mode: 'chapters', count: 1, label: '1 Chapter / Day', shortLabel: '1ch/day' },
  { id: 'chapters-3', mode: 'chapters', count: 3, label: '3 Chapters / Day (~1 yr)', shortLabel: '3ch/day' },
  { id: 'chapters-5', mode: 'chapters', count: 5, label: '5 Chapters / Day', shortLabel: '5ch/day' },
]

export interface WorkPosition {
  /** Chapter / page index in the work. */
  chapterIdx: number
  /** Segment (paragraph/verse) index within the chapter. */
  segIdx: number
  /** 0..1 rough progress through the work, for a dashboard readout. */
  percent?: number
  updatedAt?: string
}

export interface ChapterDailyState {
  /** Index of the next unread chapter (0-based into pages[]). */
  cursorIdx: number
  /** Local ISO date (YYYY-MM-DD) when today's slice was last completed. */
  lastCompletedDate: string | null
  streak: number
  totalDaysRead: number
}

const posKey = (soulId: string) => `nimue.workProgress.${soulId}`
const PACE_KEY = 'nimue.dailyPace'
const FONT_KEY = 'nimue.readerFontScale'
const CHAPTER_DAILY_KEY = (soulId: string) => `nimue.chapterDaily.${soulId}`

export function todayLocalIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function getDailyPace(): DailyPaceConfig {
  try {
    const raw = window.localStorage.getItem(PACE_KEY) as DailyPaceId | null
    const found = DAILY_PACES.find((p) => p.id === raw)
    if (found) return found
  } catch {
    /* ignore */
  }
  return DAILY_PACES[0]
}

export function setDailyPace(id: DailyPaceId): DailyPaceConfig {
  const cfg = DAILY_PACES.find((p) => p.id === id) ?? DAILY_PACES[0]
  try {
    window.localStorage.setItem(PACE_KEY, cfg.id)
  } catch {
    /* ignore */
  }
  return cfg
}

export function getReaderFontScale(): number {
  try {
    const n = Number(window.localStorage.getItem(FONT_KEY))
    if (Number.isFinite(n) && n >= 0.85 && n <= 1.5) return n
  } catch {
    /* ignore */
  }
  return 1
}

export function setReaderFontScale(scale: number): number {
  const clamped = Math.max(0.85, Math.min(1.5, Math.round(scale * 100) / 100))
  try {
    window.localStorage.setItem(FONT_KEY, String(clamped))
  } catch {
    /* ignore */
  }
  return clamped
}

export function getChapterDailyState(soulId: string): ChapterDailyState {
  try {
    const raw = window.localStorage.getItem(CHAPTER_DAILY_KEY(soulId))
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChapterDailyState>
      return {
        cursorIdx: Number.isFinite(parsed.cursorIdx) ? Math.max(0, Number(parsed.cursorIdx)) : 0,
        lastCompletedDate: typeof parsed.lastCompletedDate === 'string' ? parsed.lastCompletedDate : null,
        streak: Number.isFinite(parsed.streak) ? Math.max(0, Number(parsed.streak)) : 0,
        totalDaysRead: Number.isFinite(parsed.totalDaysRead) ? Math.max(0, Number(parsed.totalDaysRead)) : 0,
      }
    }
  } catch {
    /* ignore */
  }
  const savedPos = getWorkPosition(soulId)
  return {
    cursorIdx: savedPos?.chapterIdx ?? 0,
    lastCompletedDate: null,
    streak: 0,
    totalDaysRead: 0,
  }
}

export function completeChapterDailySlice(
  soulId: string,
  nextCursorIdx: number,
  totalChapters: number,
): ChapterDailyState {
  const prev = getChapterDailyState(soulId)
  const today = todayLocalIso()
  const alreadyDoneToday = prev.lastCompletedDate === today

  // Compute consecutive-day streak
  let streak = prev.streak
  if (!alreadyDoneToday) {
    const yest = new Date()
    yest.setDate(yest.getDate() - 1)
    const yestIso = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(yest.getDate()).padStart(2, '0')}`
    streak = prev.lastCompletedDate === yestIso ? prev.streak + 1 : 1
  }

  const wrappedCursor = totalChapters > 0 ? nextCursorIdx % totalChapters : 0
  const next: ChapterDailyState = {
    cursorIdx: wrappedCursor,
    lastCompletedDate: today,
    streak,
    totalDaysRead: alreadyDoneToday ? prev.totalDaysRead : prev.totalDaysRead + 1,
  }

  try {
    window.localStorage.setItem(CHAPTER_DAILY_KEY(soulId), JSON.stringify(next))
  } catch {
    /* ignore */
  }

  setWorkPosition(soulId, {
    chapterIdx: wrappedCursor,
    segIdx: 0,
    percent: totalChapters > 0 ? wrappedCursor / totalChapters : undefined,
  })

  return next
}

export function getWorkPosition(soulId: string): WorkPosition | null {
  try {
    const raw = window.localStorage.getItem(posKey(soulId))
    return raw ? (JSON.parse(raw) as WorkPosition) : null
  } catch {
    return null
  }
}

export function setWorkPosition(soulId: string, pos: WorkPosition): void {
  try {
    window.localStorage.setItem(posKey(soulId), JSON.stringify({ ...pos, updatedAt: new Date().toISOString() }))
  } catch {
    /* ignore */
  }
  // Anchor personal reading progress strictly to the root Angel OS portal (spacesangels.com)
  void syncToRootServer(soulId, pos).catch(() => {})
}

async function syncToRootServer(soulId: string, pos: WorkPosition): Promise<void> {
  const { getAuthToken } = await import('./payload-client')
  const token = getAuthToken()
  if (!token) return
  await fetch(`${ROOT_ANGEL_OS_URL}/api/works-ops/progress`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${token}`,
    },
    body: JSON.stringify({
      soulId,
      chapterIdx: pos.chapterIdx,
      segIdx: pos.segIdx,
      percent: pos.percent,
      dailyPace: getDailyPace().id,
    }),
  }).catch(() => {})
}
