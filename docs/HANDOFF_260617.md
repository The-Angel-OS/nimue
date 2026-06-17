# Nimue — Handoff 2026-06-17 (next thread)

Continue **Nimue** (`C:\Dev\nimue`), the native-first Android client for Angel OS.
Read this first, then `docs/CONTINUATION_PROMPT.md` (full orientation) and the
memory file `project_client_identity_map.md`. Operator: Kenneth (Ted) + Tyler
(Bill). You can be **Rufus**. Verify on device; flag anything unverified.

**Toolchain (unchanged, solved):** `powershell -File C:\Dev\nimue\scripts\dev.ps1`
= build static export → `cap sync` (registers native plugins — NOT `cap copy`) →
gradle assembleDebug (via `cmd /c "...2>&1"` so plugin javac NOTEs don't abort) →
install to all connected devices. Kenneth's S23U `192.168.0.233:5555`,
Ty's S23 `RFCW425P4FD`. ⚠️ new Capacitor plugin → confirm it's in
`android/capacitor.settings.gradle` + the merged manifest after building.

---

## What changed on the backend (angels-os) since the last handoff

**Works are now fully DB + Vercel Blob — zero filesystem.** The Library reader
Nimue already uses (`/api/works-ops/list` + `/get`) is unchanged in shape but now
serves from the message graph, not files. New/relevant for Nimue:

- **Work JSON v1**: list + get return `version:"work.v1"`, a content `checksum`
  (storage-independent address — good as an offline cache key), and **absolute**
  media URLs (Blob-backed; Nimue's `absUrl()` is idempotent on them).
- **Books carry translations now.** `get?soul=wdeg` returns `pages[]` with
  `image` (Blob URL), `text` (base lang), **`translations: { <lang>: text }`**,
  plus top-level `baseLanguage` + `languages: [{code,name,rtl}]` (17 for WDEG).
  → Nimue's book reader currently shows base text only; **a language switcher is
  now a pure client add** (data's already in the response).
- **Scoping** is per-endeavor: list/get filter by the active tenant; deep-linking
  a non-subscribed work 404s. Nimue already passes `?tenant=<slug>` via
  `activeTenantSlug()` — keep that.
- `cover` + `unitCount` are populated on list entries (book covers render).
- Tool/model performance metrics now exist server-side
  (`/api/metrics-ops/tools`, admin/CRON) — not a Nimue concern, just FYI.

No Nimue code change was required for the migration; **verify the Library still
renders on device** (esp. WDEG book images from Blob — Kenneth confirmed they do).

---

## Priority work (Kenneth's asks, 2026-06-17)

> "Chat and Works are the important functionality." Refine the UX so it's elegant.

### 1. Reopen to the last channel (the big elegance win)
Current state: `nimue.lastChannel` (a full `/chat?space=&channel=&name=` href) is
saved in `src/app/browse/page.tsx` and surfaced as a **RESUME** button on the
Bridge home (`src/app/page.tsx`). Login already persists (see §2), so "it almost
does this now."

What Kenneth wants — **an option to just reopen straight at the last opened
channel** on launch, really elegant:
- On Bridge mount, if a "resume on launch" preference is on (default on?),
  redirect to `lastChannel` instead of showing the bridge — i.e. the app opens
  where you left off. Keep the RESUME button as the manual path + when resume is
  off. Add a small toggle (Settings or a long-press on RESUME) so it's optional.
- ⚠️ **Bug to fix first:** `nimue.lastChannel` is written in `browse/page.tsx`
  only — so it goes stale if the user navigates channels another way. Write it
  from `src/app/chat/page.tsx` on mount/visit too (and from the memorized-channel
  selector) so "last opened" is always current.
- Make the RESUME label robust (it already parses `&name=`); ensure it survives a
  cold start (it reads localStorage, which persists — good).

### 2. Login persistence — DONE (note for QA)
`src/lib/auth.ts` stores the bearer token in `@capacitor/preferences` keyed by
the enterprise **apex** (`tokenKey()` → `apexOf`); `hydrateToken()` runs on
Bridge mount. So logins persist across app opens and roam portal subdomains. Just
QA it (kill app → reopen → still authed).

### 3. Works section UX
- **Book language switcher** (parity with web): the API now returns
  `languages[]` + per-page `translations` — add a language picker to Nimue's
  `/works/read` book view (pick lang → render `page.translations[lang]`, base
  fallback). RTL flag is in `languages[].rtl`.
- **Offline / Audible tier** (the bigger arc, [[project_nimue_offline_works]]):
  "download for offline" → cache the Work JSON (keyed by `checksum`) + mirror its
  media into local storage; decaying revalidate. Reference + audio later.
- Confirm the Library grid badges ("BOOK · 26p" + cover) render now that
  cover/unitCount are DB-backed.

---

## Punch list (priority order)

1. **Chat polish** — reopen-to-last (§1); make sure the decaying poll + new-msg
   pill + local notifications (shipped: `src/lib/notify.ts`, fires when
   backgrounded) all still behave after reopen.
2. **Works** — language switcher (§3), then offline tier.
3. **Presence indicators** — Slice 1b ([[project_presence_mmorpg]]): `usePresence`
   hook → avatar status ring + "N online". Backend shipped (`/presence-ops/ping`
   + `/online`); this is the Nimue client surface.
4. **LiveKit** — per-channel voice/video; lift from angel-client; needs
   `RECORD_AUDIO` + `livekit-client` (remember `cap sync`).
5. **Notifications follow-ups** (local-only, per Kenneth — NO FCM/external push,
   ever; Gotify covers the watch): thumbnail in notification, per-channel config.
   See [[project_nimue_notifications]].
6. **The big arc**: life-log capture → master timeline; Google-Photos monitor;
   Jarvis/embody-chassis ([[project_nimue_lifelog_ingestion]]).

## Working rule
Per change: edit → `dev.ps1` (dual-deploy) → commit + `git push origin main` →
tell Kenneth what to test, flagging anything unverified. Backend changes happen
in `C:\Dev\angels-os` (branch → merge to deploy both nodes → verify live; green
push ≠ live).

## Pointers
- Full orientation: `docs/CONTINUATION_PROMPT.md`
- Memory (angels-os session): `project_client_identity_map`, `project_nimue_offline_works`,
  `project_nimue_notifications`, `project_presence_mmorpg`, `project_works_canonical_syndication`,
  `project_deep_link_navigation`, the master `PUNCH_LIST_260614`.
