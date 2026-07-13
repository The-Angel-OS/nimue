'use client'

/**
 * The first Card Stage feeds — the two producers that prove the surface, plus the
 * image feed that makes the watch face image-forward (docs/CARD_STAGE.md §7).
 *
 * Each feed is SELF-CONTAINED: it owns its data source and emits Cards. The stage
 * knows nothing about verses or images — only about feeds. Adding a producer is a
 * new feed here, never a new screen.
 *
 * `nav` is threaded in so a card's action can route without the feed importing the
 * router (feeds are plain modules, not components).
 */
import type { Card, CardFeed } from './cards'

interface FeedDeps {
  nav: (href: string) => void
}

let seq = 0
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`

/**
 * `links` — today's Daily Bread verse as a link card. Subsumes the old bespoke
 * "verse chip": it's no longer a reader widget, it's a card feed. Tap → the reader
 * opens to the passage.
 */
export function makeDailyBreadFeed({ nav }: FeedDeps): CardFeed {
  return {
    id: 'links:daily-bread',
    subscribe(emit) {
      let cancelled = false
      import('./works')
        .then(({ getDailyBread }) => getDailyBread())
        .then((r) => {
          if (cancelled || !r?.bread?.verses?.length) return
          const b = r.bread
          const href = `/works/read?soul=${encodeURIComponent(b.soul)}${
            b.page?.ref ? `&ref=${encodeURIComponent(b.page.ref)}` : b.page ? `&page=${b.page.order}` : ''
          }`
          const card: Card = {
            id: 'daily-bread', // stable id → one card, refreshes in place
            kind: 'link',
            source: 'links:daily-bread',
            eyebrow: `✦ DAILY BREAD · ${b.ref.toUpperCase()}`,
            title: b.ref,
            body: b.verses.map((v) => v.t).join(' '),
            detailHref: href,
            createdAt: Date.now(),
            actions: [
              { label: 'READ ▸', kind: 'primary', run: () => nav(href) },
              { label: 'Later', kind: 'dismiss', run: () => {} },
            ],
          }
          emit(card)
        })
        .catch(() => {})
      return () => {
        cancelled = true
      }
    },
  }
}

/**
 * `suggestion` — Resume the last channel you were in. A stand-in for the proactive
 * cortex until the event-loop groundskeeper drives this feed. Skips the guardian
 * thread (reserved=1), which is reached via the delta face, not RESUME.
 */
export function makeResumeFeed({ nav }: FeedDeps): CardFeed {
  return {
    id: 'suggestion:resume',
    subscribe(emit) {
      let last = ''
      try {
        last = window.localStorage.getItem('nimue.lastChannel') || ''
      } catch {
        /* ignore */
      }
      if (!last || last.includes('reserved=1')) return () => {}
      const name = decodeURIComponent((last.match(/[?&]name=([^&]*)/)?.[1] || '').replace(/\+/g, ' '))
      emit({
        id: 'resume',
        kind: 'suggestion',
        source: 'suggestion:resume',
        eyebrow: '↻ PICK UP WHERE YOU LEFT OFF',
        title: name ? `#${name}` : 'Resume your last channel',
        detailHref: last,
        createdAt: Date.now(),
        ttlMs: 1000 * 60 * 30, // a resume nudge goes stale after 30 min
        actions: [
          { label: 'RESUME ▸', kind: 'primary', run: () => nav(last) },
          { label: 'Dismiss', kind: 'dismiss', run: () => {} },
        ],
      })
      return () => {}
    },
  }
}

/**
 * `dm` — a genuinely NEW incoming direct message surfaces as a card (the surface
 * comes alive). Polls the user's DMs (global, by membership — the fold model) and
 * emits when a DM's newest message is (a) newer than what we've seen and (b) not
 * from you. Agent DMs (dm-*-leo / dm-*-nimue) are EXCLUDED — those are the
 * guardian threads, reached through the Delta face, not the dm feed.
 *
 * First pass BASELINES silently (no dumping old DMs on launch); only arrivals
 * while the stage is mounted surface. Seen-state persists per channel so the same
 * message never re-cards. Only the top few most-recently-active DMs are checked to
 * bound requests (a new message bubbles a DM to the top of the -updatedAt sort).
 */
export function makeDmFeed({ nav }: FeedDeps): CardFeed {
  const SEEN_KEY = 'nimue.dmSeen'
  const readSeen = (): Record<string, string> => {
    try {
      return JSON.parse(window.localStorage.getItem(SEEN_KEY) || '{}')
    } catch {
      return {}
    }
  }
  const writeSeen = (s: Record<string, string>) => {
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(s))
    } catch {
      /* ignore */
    }
  }
  return {
    id: 'dm:incoming',
    subscribe(emit) {
      let stopped = false
      let timer: ReturnType<typeof setTimeout> | undefined
      let firstPass = true

      async function poll() {
        try {
          const [{ listMyDms, loadChannelHistory }, { getMe }] = await Promise.all([import('./channels'), import('./auth')])
          const me = await getMe().catch(() => null)
          const meId = me?.id != null ? String(me.id) : ''
          const dms = (await listMyDms()).filter((d) => !/-(leo|nimue)$/.test(d.slug)).slice(0, 6)
          const seen = readSeen()
          for (const dm of dms) {
            if (!dm.spaceId) continue
            const hist = await loadChannelHistory(dm.spaceId, dm.slug, undefined, 1).catch(() => null)
            const latest = hist?.messages?.[hist.messages.length - 1]
            if (!latest) continue
            if (firstPass) {
              seen[dm.id] = latest.createdAt // baseline; don't card old DMs on launch
              continue
            }
            if (latest.createdAt <= (seen[dm.id] || '')) continue
            seen[dm.id] = latest.createdAt // mark seen regardless (so it never re-cards)
            if (String(latest.authorId || '') === meId) continue // your own send
            const href = `/chat?space=${encodeURIComponent(dm.spaceId)}&channel=${encodeURIComponent(dm.slug)}&name=${encodeURIComponent(dm.name)}&space_name=${encodeURIComponent('Direct Messages')}`
            emit({
              id: `dm-${dm.id}`, // one card per DM; a newer message replaces it
              kind: 'dm',
              source: 'dm:incoming',
              eyebrow: `✉ ${latest.authorName || dm.name}`,
              title: dm.name,
              body: latest.text || '(sent an image)',
              detailHref: href,
              createdAt: Date.now(),
              actions: [
                { label: 'OPEN ▸', kind: 'primary', run: () => nav(href) },
                { label: 'Mark read', kind: 'dismiss', run: () => {} },
              ],
            })
          }
          writeSeen(seen)
          firstPass = false
        } catch {
          /* keep polling */
        }
        if (!stopped) timer = setTimeout(poll, 25_000)
      }
      void poll()
      return () => {
        stopped = true
        if (timer) clearTimeout(timer)
      }
    },
  }
}

/**
 * `image` — the most-recent image the user has (generated by Leo or arrived in a
 * channel), surfaced as an image card. Makes the surface image-forward; the same
 * card at watch scale IS the face. Reads the Media Gallery's cache-first list.
 */
export function makeLatestImageFeed({ nav }: FeedDeps): CardFeed {
  return {
    id: 'image:latest',
    subscribe(emit) {
      let cancelled = false
      import('./media')
        .then(async ({ listImages }) => {
          const images = await listImages(1)
          const first = images[0]
          if (cancelled || !first?.url) return
          emit({
            id: `image-${first.id}`,
            kind: 'image',
            source: 'image:latest',
            eyebrow: '❖ LATEST IN YOUR GALLERY',
            title: first.alt || 'New image',
            imageUrl: first.thumbnailURL || first.url,
            detailHref: '/media',
            createdAt: Date.now(),
            actions: [
              { label: 'OPEN GALLERY ▸', kind: 'primary', run: () => nav('/media') },
              { label: 'Dismiss', kind: 'dismiss', run: () => {} },
            ],
          })
        })
        .catch(() => {})
      return () => {
        cancelled = true
      }
    },
  }
}
