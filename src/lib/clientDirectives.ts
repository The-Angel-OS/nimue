'use client'

/**
 * Pattern 1 — Nimue Client-Side Directive Executor (`clientDirectives[]`)
 *
 * Executes structured directives emitted by server-side LEO tools over
 * `/api/leo/stream` (`done.clientDirectives`), letting LEO agentically drive
 * Nimue's local SQLite Switchboard, active portal, navigation, and Camera Sync.
 */
import { listMyPortals } from '@/lib/portals'
import { setCurrentEnterprise } from '@/lib/payload-client'
import {
  listAllSwitchboardItems,
  saveAllSwitchboardItems,
  type SwitchboardItem,
} from '@/lib/switchboard'
import { leoNavToRoute } from '@/lib/leo'

export type ClientDirective =
  | { type: 'navigate'; route: string; label?: string; auto?: boolean }
  | { type: 'switch_portal'; slug: string }
  | {
      type: 'switchboard_upsert'
      id?: string
      itemText: string
      route: string
      pane?: 'home' | 'settings'
      span?: 'full' | 'half'
    }
  | { type: 'switchboard_remove'; routeOrId: string }
  | { type: 'invalidate_cache'; scopes: Array<'posts' | 'media' | 'switchboard' | 'portals'> }
  | { type: 'open_camera_sync'; autoScan?: boolean }
  | { type: 'toast'; level?: 'ok' | 'info' | 'err'; text: string }

export async function executeClientDirectives(
  directives: ClientDirective[] | undefined,
  ctx: {
    navigate?: (route: string) => void
    onToast?: (text: string) => void
  } = {},
): Promise<string[]> {
  if (!Array.isArray(directives) || directives.length === 0) return []
  const applied: string[] = []

  for (const dir of directives) {
    try {
      if (dir.type === 'switchboard_upsert' && dir.itemText && dir.route) {
        const all = await listAllSwitchboardItems()
        const pane = dir.pane === 'settings' ? 'settings' : 'home'
        const route = dir.route.startsWith('/') ? dir.route : `/${dir.route}`
        const id = dir.id || `leo-${route.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
        const existingIdx = all.findIndex((i) => i.id === id || i.argument === route)
        const nextItem: SwitchboardItem = {
          id,
          switchboardId: pane,
          itemNumber: existingIdx >= 0 ? all[existingIdx]!.itemNumber : all.filter((i) => i.switchboardId === pane).length + 1,
          itemText: dir.itemText.toUpperCase(),
          command: 1,
          argument: route,
          accent: 'var(--lcars-amber)',
          span: dir.span === 'full' ? 'full' : 'half',
          visible: true,
        }
        const next = existingIdx >= 0 ? all.map((i, idx) => (idx === existingIdx ? nextItem : i)) : [...all, nextItem]
        await saveAllSwitchboardItems(next)
        applied.push(`Pinned "${nextItem.itemText}" to ${pane}`)
      } else if (dir.type === 'switchboard_remove' && dir.routeOrId) {
        const all = await listAllSwitchboardItems()
        const needle = dir.routeOrId.trim().toLowerCase()
        const next = all.filter(
          (i) => i.id.toLowerCase() !== needle && i.argument.toLowerCase() !== needle,
        )
        if (next.length !== all.length) {
          await saveAllSwitchboardItems(next)
          applied.push(`Removed "${dir.routeOrId}" from Switchboard`)
        }
      } else if (dir.type === 'switch_portal' && dir.slug) {
        const portals = await listMyPortals().catch(() => [])
        const slugLower = dir.slug.trim().toLowerCase()
        const match = portals.find(
          (p) =>
            p.baseUrl.toLowerCase().includes(`://${slugLower}.`) ||
            p.name.toLowerCase().includes(slugLower),
        )
        if (match) {
          setCurrentEnterprise(match)
          applied.push(`Switched portal to ${match.name}`)
        }
      } else if (dir.type === 'open_camera_sync') {
        ctx.navigate?.('/camera-sync')
        applied.push('Opened Snap & Camera Sync')
      } else if (dir.type === 'navigate' && dir.route) {
        ctx.navigate?.(leoNavToRoute(dir.route))
        applied.push(`Navigated to ${dir.route}`)
      } else if (dir.type === 'toast' && dir.text) {
        ctx.onToast?.(dir.text)
        applied.push(dir.text)
      }
    } catch {
      // Non-fatal per directive
    }
  }

  return applied
}
