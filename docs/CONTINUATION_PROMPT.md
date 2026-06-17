# Nimue — Continuation Prompt (handoff 2026-06-16)

> ⭐ **NEWEST HANDOFF: [docs/HANDOFF_260617.md](HANDOFF_260617.md)** — start there
> (Works now DB+Blob w/ translations; reopen-to-last-channel UX; presence; LiveKit;
> punch list). This file is the deeper background orientation.

Paste this into a fresh session to continue building the **Nimue** Android client.

---

## Who/what

You are continuing work on **Nimue** (`C:\Dev\nimue`), the **native-first Android client** for **Angel OS** — a Starfleet/LCARS "communicator" (Next.js 16 static export wrapped in **Capacitor 7**). Project identity map (names were historically FLIPPED — verified):

- **`C:\Dev\angel-client`** = thin **web** client for Angel OS (separate).
- **`C:\Dev\mediaserver`** = the media server, renamed conceptually to **Merlin** (needs pruning/test-resync — separate stream).
- **`C:\Dev\nimue`** = THIS — the Android client. Repo: `github.com/The-Angel-OS/nimue` (private).
- **`C:\Dev\angels-os`** = the **backend** (Payload 3.77 + Next 16), deploys via Vercel `main` → **both** `platform.spacesangels.com` AND `federation.kendev.co`.

Operator: Kenneth (Ted) + partner Tyler (Bill). You can call yourself **Rufus**. Tone: warm, candid, momentum-driven; verify before claiming; honest about what's not tested.

## Architecture (Nimue)

- **Thin client**: owns no backend. `serverUrl()`/`apiFetch()`/`payloadFetch()` in `src/lib/payload-client.ts` resolve every `/api/*` against the **selected enterprise** (`getCurrentEnterprise().baseUrl`).
- **Native fetch** (CapacitorHttp DISABLED) — backend CORS now allows `https://localhost`, so standard WebView fetch works (multipart uploads + real streaming possible). Don't re-enable CapacitorHttp.
- **Auth** = bearer token (Payload JWT via `POST /api/users/login`), stored in `@capacitor/preferences` keyed by **apex** (`apexOf`) so one login roams all portal subdomains. Replayed as `Authorization: JWT <token>`.
- **Federation model**: Tenant ≈ Endeavor. `/enterprises` = discover any portal (public `/api/tenants` across entry nodes). `/portals` = your memberships (super_admin sees all node tenants). `/browse` = Discord-style space+channel selector. Spaces scoped `where[tenant][equals]=tenantId`.
- **Images**: media URLs are relative → `absUrl()` prefixes them with the enterprise base (origin is `https://localhost`). Uploads use native `FormData` + `_payload` JSON + explicit `tenant` (resolved via `resolveTenantId`).
- **LEO**: web persists user msg via `/api/chat/send` THEN streams reply via `/api/leo/stream` (which only persists the ai_agent reply). Nimue mirrors this in BOTH `/leo` (DM) and `/chat` (channels). Decaying poll (2.5s→30s) surfaces replies; `merge()` updates-in-place so the "…" placeholder advances.

## Build / deploy (toolchain is SOLVED)

- **`powershell -File C:\Dev\nimue\scripts\dev.ps1`** = build static export → cap copy → gradle assembleDebug → **install to ALL connected devices** (dual-deploy to both phones) → launch.
- Devices over **wireless adb**: Kenneth's S23U `192.168.0.233:5555` (tcpip), Ty's S23 `RFCW425P4FD` (Wireless Debugging — sleeps when idle; `adb devices` re-discovers via mDNS). Reconnect Kenneth: `adb connect 192.168.0.233:5555`.
- ⚠️ Gradle from git-bash fails (`gradlew` vs `gradlew.bat`) — always build via PowerShell/dev.ps1. First gradle build ~6min; after, ~20-40s.
- ⚠️ `.env.local`/`.env` are gitignored; secrets go there locally + Vercel for prod. NEVER commit secrets (repo is public for angels-os).

## DONE + verified on device

Phase 0 LCARS shell · 1a data spine · 1c bearer auth + federation search · 1e portal switcher · 1f Google OAuth (deep-link) · 1d LEO chat · 1h LEO vision + photo upload · persistent paginated history · inline images + tap-to-zoom · voice + glide typing (was `captureInput:true` killing it) · Discord-style combined selector + memorized "resume" channel · pastel theme + loading skeleton + new-message pill · channel-LEO-trigger · camera+gallery buttons · **multi-user verified** (two phones, two accounts, messages echo with correct names/timestamps).

**Backend deployed** (angels-os main): native-client CORS (`https://localhost` etc.) · Google OAuth `?native=1` deep-link branch · **Gemini vision fallback + circuit breaker** (`providerHealth.ts`, `geminiVision.ts`, `mediaAnalysis.ts`; reads `GOOGLE_AI_API_KEY`) · **Works API** `GET /api/works-ops/list` + `/api/works-ops/get?soul=<id>` (public, read-only, file-based souls — `src/endpoints/works.ts`; verified live both nodes, 5 works).

**Works reader SHIPPED 260616** (Nimue, deployed Kenneth's S23U — ⚠️ UNVERIFIED on device): `/works` Audible-like LCARS Library grid + `/works/read?soul=&doc=` reader (document souls = chapter chips + markdown via react-markdown/remark-gfm; books = illustrated scroll). `lib/works.ts` (cached via payloadFetch), `components/MarkdownView.tsx`, THE LIBRARY in Bridge nav. This is the ONLINE tier; offline download/cache + audio player still TODO. Today's Works are file-based souls; message-based Works (life-log) plug into the same reader later.

## OPEN / next

1. **`fix-invitations-list` branch** (angels-os, committed not merged) — invitations admin list read `space-memberships` but Quick Invite writes `tenant-memberships`. Merge to deploy: `git checkout main && git merge --ff-only fix-invitations-list && git push`.
2. **Vision follow-ups** (angels-os): PDF path (`analyzePdf`) still direct-Anthropic; wire `dispatchEscalation` (gotify) on the breaker down-transition; CIC "Provider Outages" panel reads `providerHealth.listOutages()`; runtime provider configurator (Settings bag).
3. **The big arc** (memory `project_nimue_lifelog_ingestion`, `project_nimue_offline_works`): multi-photo capture → LEO auto-classifies → master timeline (mileage/receipts) · read-only **Google-Photos monitor** → input channel · **Jarvis/embody-the-chassis** (native device control) · **offline** (lift angel-client Dexie/outbox/sync spine) + **Audible-like Works** library.
4. Theme is CSS-variable driven (`globals.css --chat-*`) → user-uploadable **background image** is a small add.

## Working rule

Per change: edit → `dev.ps1` (dual-deploy) → commit + `git push origin main` → tell the user what to test, honestly flagging anything unverified. Backend changes → branch in angels-os → user/you merges to deploy both nodes → verify CORS/behavior live (green push ≠ live).

Start by reading memory file `project_client_identity_map.md` and this doc, then ask Kenneth what's next.
