/**
 * cameraRecovery — don't lose the photo (or the app) when Android kills Nimue
 * during the camera.
 *
 * On Android, launching the native camera can push Nimue out of memory; when the
 * user returns, the app is restarted fresh and the in-flight `Camera.getPhoto`
 * result — and the photo — are gone. Capacitor re-delivers that result via the
 * `appRestoredResult` app event. We stash the recovered photo's URI so the chat
 * screen can pick it back up into its pending tray on next mount. So even if the
 * app got dumped, the picture survives and the user just finds it staged.
 *
 * Entirely fail-soft: if the URI didn't survive, recovery silently no-ops — it
 * can only ever help.
 *
 * @see src/components/CameraRecovery.tsx — registers the listener (mounted once)
 * @see src/app/chat/page.tsx — consumes recovered photos on mount
 */
const KEY = 'nimue.recoveredPhotos'

function read(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

function write(list: string[]): void {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list))
    else window.localStorage.removeItem(KEY)
  } catch {
    /* quota / unavailable — nothing we can do */
  }
}

/** Persist a recovered photo URI (from appRestoredResult). */
export function saveRecoveredPhoto(uri: string): void {
  if (!uri) return
  const list = read()
  list.push(uri)
  write(list)
}

export function hasRecoveredPhotos(): boolean {
  return read().length > 0
}

/**
 * Take (and clear) any recovered photos as Blobs, ready to drop into the chat
 * pending tray. Fetches each URI; drops any that no longer resolve.
 */
export async function takeRecoveredPhotoBlobs(): Promise<Blob[]> {
  const uris = read()
  if (uris.length === 0) return []
  write([]) // consume — one shot
  const blobs: Blob[] = []
  for (const uri of uris) {
    try {
      const r = await fetch(uri)
      if (r.ok) blobs.push(await r.blob())
    } catch {
      /* URI didn't survive — skip */
    }
  }
  return blobs
}
