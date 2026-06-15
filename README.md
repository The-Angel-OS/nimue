# Nimue

**The handheld Starfleet client for Angel OS.** Native-first Android app (Capacitor + Next.js
static export). A thin client to Angel OS enterprise backends — no backend of its own.

- **angel-client** = the thin *web* client (sibling).
- **Merlin** = the media server (`C:\Dev\mediaserver`).
- **Nimue** = this — the *Android* client. Also the shared AI personality.

## Phase 0 — toolchain bring-up (current)

A minimal LCARS boot screen on the device. Tap the delta → haptic pulse (proves the native bridge).

```bash
# one-time
setx ANDROID_HOME "%LOCALAPPDATA%\Android\Sdk"   # + add %ANDROID_HOME%\platform-tools to PATH

pnpm install
pnpm build                 # static export → ./out
npx cap add android        # first time only — generates ./android
pnpm cap:run               # build + sync + install on the connected S23 Ultra

# open in Android Studio instead:
pnpm cap:open
```

### Live-reload on device (dev loop)
```bash
CAP_SERVER_URL=http://192.168.0.234:3002 pnpm dev   # phone loads from your machine over Wi-Fi
# (set the same URL when launching the app, or temporarily in capacitor.config.ts)
```

## Roadmap
- **Phase 1** — lift the angel-client spine (Dexie/outbox/sync) + LCARS UI; real enterprise data.
- **Phase 2** — native superpowers: tricorder camera, push, GPS, biometrics, LEO voice.
- **Phase 3** — signed release, app icon, distribution.

Auth on device: **bearer token** (clean on mobile; no third-party cookies).

See `../angel-client/docs/NIMUE_ANDROID_PLAN.md` for the full plan.
