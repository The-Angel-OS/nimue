'use client'

/**
 * /leo — "Talk to Leo" is just a shortcut to the Leo DM channel, rendered by the
 * SAME channel chat control every other channel uses (so it gets copy, read-
 * aloud, dictation, the AUTO-send toggle, auto-read — all of it). This page only
 * resolves the Leo DM channel and forwards into /chat; it renders no chat UI of
 * its own. (Previously it was a separate bespoke chat missing those controls.)
 */
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { resolveLeoChannel } from '@/lib/leo'
import { hydrateToken } from '@/lib/auth'

export default function LeoRedirect() {
  const router = useRouter()
  const [note, setNote] = useState('Opening your line to Leo…')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        // ponytail: read the query off location, not useSearchParams — this page
        // is statically exported and the hook forces a Suspense boundary.
        const draft = new URLSearchParams(window.location.search).get('draft') || ''
        await hydrateToken().catch(() => {})
        const ch = await resolveLeoChannel()
        if (cancelled) return
        if (ch) {
          const q =
            `/chat?space=${encodeURIComponent(ch.spaceId)}` +
            `&channel=${encodeURIComponent(ch.channelSlug)}` +
            `&name=${encodeURIComponent('Leo')}` +
            `&space_name=${encodeURIComponent('Direct Messages')}` +
            // Reserved: reached only via the delta button, so /chat must not persist
            // it as the RESUME channel (see chat page `reserved`).
            `&reserved=1` +
            (draft ? `&draft=${encodeURIComponent(draft)}` : '')
          router.replace(q)
        } else {
          setNote('Sign in to talk to Leo.')
          router.replace('/login?next=/leo')
        }
      } catch {
        if (!cancelled) {
          setNote('Could not reach Leo — try again.')
          router.replace('/login?next=/leo')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [router])

  return (
    <main style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
      <p style={{ fontSize: '0.72rem', letterSpacing: '0.2em', color: 'var(--lcars-amber)', textTransform: 'uppercase' }}>⟳ {note}</p>
    </main>
  )
}
