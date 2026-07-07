'use client'

/**
 * CameraRecovery — registers the Capacitor `appRestoredResult` listener once, so
 * a photo taken right before Android killed Nimue isn't lost. Mounted in the root
 * layout. Stashes the recovered photo URI; the chat screen re-stages it on mount.
 *
 * @see src/lib/cameraRecovery.ts
 */
import { useEffect } from 'react'
import { saveRecoveredPhoto } from '@/lib/cameraRecovery'

export default function CameraRecovery() {
  useEffect(() => {
    let remove: (() => void) | undefined
    let cancelled = false

    ;(async () => {
      try {
        const [{ App }, { Capacitor }] = await Promise.all([
          import('@capacitor/app'),
          import('@capacitor/core'),
        ])
        if (Capacitor.getPlatform() === 'web') return

        const handle = await App.addListener('appRestoredResult', (event) => {
          try {
            // Only care about a restored camera capture.
            if (event?.pluginId !== 'Camera' || event?.success === false) return
            const data = (event.data ?? {}) as { webPath?: string; path?: string }
            // Prefer the web-servable path; fall back to converting the file path.
            const uri =
              data.webPath ||
              (data.path ? Capacitor.convertFileSrc(data.path) : '')
            if (uri) saveRecoveredPhoto(uri)
          } catch {
            /* never let recovery throw */
          }
        })
        if (cancelled) handle.remove()
        else remove = () => handle.remove()
      } catch {
        /* plugin unavailable — nothing to recover */
      }
    })()

    return () => {
      cancelled = true
      if (remove) remove()
    }
  }, [])

  return null
}
