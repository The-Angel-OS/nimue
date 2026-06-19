/**
 * reflexes.ts — the cerebellum. Cheap, local, synchronous handlers that react to
 * events with NO network and NO model. Import this module once (side-effect) to
 * register them; see docs/EVENT_LOOP.md.
 *
 * Slice 1 ships exactly one reflex: a haptic tap when a photo post lands. It's
 * the proof that the loop fires a real side effect instantly — and in the field
 * it feels like the post "clicked" home before any upload finishes.
 */
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { registerReflex, type AppEvent } from './events'

registerReflex('photo.posted', (e: AppEvent) => {
  // Fire-and-forget; no-ops on web, taps on device. Never awaited — reflexes are sync.
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
  if (typeof console !== 'undefined') {
    const p = e.payload as { count?: number } | undefined
    console.log(`[reflex] photo.posted ×${p?.count ?? '?'} — perception logged`)
  }
})
