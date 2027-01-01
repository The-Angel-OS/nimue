<p align="center">
  <img src="src/app/icon.png" alt="Nimue — The Angel OS Android Companion" width="110" />
</p>

Phase 41 · Open Reports on Home for collapsible portal and Guardian briefings. Tap Reports again to return. In private Leo chat, Plan a room lets portal managers check and confirm room time with setup and cleanup. Provider appointments and event registrations stay separate. These changes follow Alpha 212.

Phase 40 · In private Leo chat, try Plan a booking, Plan a room or Plan an event. The local time calculator does not check availability or reserve space. Staged for a later build after the 212 hotfix.

Android 212 · Update through Google Play to keep existing data. Build 211 could close before sign-in because an empty server URL bypassed the bundled origin. For releases, unset CAP_SERVER_URL, rebuild the static export, sync Android and run ./gradlew :app:checkBundledOrigin from android. Both CI and the release build check the synced assets.

Guardian XVII · Camera Sync prepares a private My Nimue space for the signed-in owner on one selected portal. Changing portals pauses sync and starts from new photos. Updating the same destination keeps its checkpoint. The suitcase preview shows per-channel counts only. Ask Leo opens the existing DM with an editable draft. No Play release.

Guardian XVI · Open the current portal’s public Community board or Learn guide from Network Desk. Browser links carry no Nimue token. Sign in on the web to contribute. My Nimue personal sync spaces and the suitcase transfer are proposals. Sync destinations have not changed.

Guardian XV · Studio shows Printify catalog-only mode for connected portals. Counts are portal-wide. The mobile view cannot place supplier orders. Verify variant costs in the portal’s Products dashboard.

<h1 align="center">Nimue — The Angel OS Android Companion</h1>

## Guardian Phase Twelve · 209 candidate

Expand UAP research on Home in the flagship or UAP portal. Open a timestamped clip to check a lead. On the flagship, signed-in platform administrators also see their latest patch decisions and prioritized issue numbers. The app clears the private view when hidden and opens the browser for decisions. Browser sign-in may be required.

## Guardian Phase Ten · Alpha 208

With owner alerts enabled, keep Nimue active for the initial poll and the next update. Participating portals can announce new field notes. Flagship administrators receive a generic alert for their own new research leads. Tap to open Home and use the private briefing to inspect a lead. Background push is unavailable for these alerts. [Operator guide](https://www.spacesangels.com/learn)

### Build 208 · 1.3.8 · Available to selected Alpha testers

Home shows the selected portal, recent publication and available field note. Check the saved-copy label while offline, then reconnect to refresh. Open Guardian quests from Home or Circle and confirm the sponsoring portal before joining. A shared investigation counts reports while each member submits separately. New escrow-enabled crews hold AT on enrollment. Other board reservations remain subject to sponsor funds. All reports need independent review. See the [operator guide](https://www.spacesangels.com/learn).

<p align="center">
  <strong>Open-source, voice-first Android companion for <a href="https://github.com/The-Angel-OS/angels-os">The Angel OS</a>.</strong><br/>
  5-tab LCARS Home Bridge · On-device 4K Media3 Video Stitcher · Gemini Snap &amp; Auto-Sync · Gotify-free native alerts · Offline Library &amp; Bible Reader.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f5a623.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Android-7.0%2B%20(API%2024)-3ddc84.svg" alt="Android 7.0+" />
  <img src="https://img.shields.io/badge/Next.js%2016%20%2B%20Capacitor%207-0d2434.svg" alt="Next.js + Capacitor" />
  <img src="https://img.shields.io/badge/Media3-4K%20GPU%20Compositor-9ad0ff.svg" alt="Media3 4K GPU" />
  <a href="https://play.google.com/apps/testing/com.angels.nimue"><img src="https://img.shields.io/badge/Google%20Play-Closed%20Beta-22cc88.svg" alt="Google Play Closed Beta" /></a>
</p>

---

## Screenshots

| Home Bridge & AI Applet Strip | 4K On-Device Video Stitcher | Timed Titles & GPU Export | Snap & Gemini Auto-Sync |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/01_home_bridge.png" alt="Home Bridge" width="210" /> | <img src="docs/screenshots/02_video_stitch_clips.png" alt="4K Video Stitcher" width="210" /> | <img src="docs/screenshots/03_video_stitch_export.png" alt="Timed Titles and Audio Mix" width="210" /> | <img src="docs/screenshots/04_snap_camera_sync.png" alt="Snap and Camera Sync" width="210" /> |

| Spaces & Live Channels | Offline Library & Bible Reader | Posts, Videos & Studio | Customizable SQLite Switchboard |
| :---: | :---: | :---: | :---: |
| <img src="docs/screenshots/05_spaces_channels.png" alt="Spaces and Channels" width="210" /> | <img src="docs/screenshots/06_bible_reader.png" alt="Bible Reader" width="210" /> | <img src="docs/screenshots/07_posts_videos.png" alt="Posts and Videos" width="210" /> | <img src="docs/screenshots/08_switchboard_settings.png" alt="SQLite Switchboard Settings" width="210" /> |

---

## Why Nimue?

Nimue is the native Android thin client for **[The Angel OS](https://github.com/The-Angel-OS/angels-os)** — a federated, open-source platform where every individual, creator, ministry, or small business can own their own portal, Spaces community, media vault, and Guardian Angel AI (`LEO` / `Nimue`).

Nimue has **no proprietary backend of its own**: connect it to `spacesangels.com`, your own `*.spacesangels.com` portal, or any self-hosted Angel OS instance.

### Core Features

* **5-Tab Home Applet Strip (`HomeAppletStage`)**
  * **👼 NIMUE** — Tap the LCARS delta to speak or type; streams live responses and tool calls from your portal's Guardian Angel AI with optional voice read-back.
  * **💬 CHANNELS** — 1-tap quick-jump into your most active Spaces channels and Direct Messages.
  * **📷 MEDIA** — Live portal gallery preview with permanent Cloudflare R2 image rotation (`-90°` / `+90°`).
  * **📖 BREAD** — Daily Bread scripture passage with direct deep-link into the offline Bible Reader.
  * **📊 OPS** *(Portal Owners)* — 7-day human Site Log traffic spark-bars and live unresolved application error viewer.
* **4K On-Device Hardware Video Stitcher (`VideoComposerPlugin` + AndroidX Media3)**
  * Combine mixed portrait and landscape clips directly on-device using Snapdragon/GPU hardware codecs (`1080p H.264` or `4K UHD HEVC`).
  * **Automatic Portrait Blur (`PortraitBlurEffect` GLSL shader)** — portrait clips automatically get a zoomed, softly blurred 16:9 background with zero cloud upload.
  * **Timed Title & Per-Clip Caption Overlays** — configurable durations (`3s | 5s | 8s | 12s | FULL`) with smooth `400ms` GPU alpha fade-out.
  * **Soundtrack & Audio Mix (`VolumeAudioProcessor`)** — mix MP3/M4A/WAV music tracks with independent original clip and soundtrack volume sliders.
  * Saves straight to `Movies/Nimue/` via Android `MediaStore` using the system Document Picker (zero broad video permissions).
* **Snap & Gemini AI Auto-Sync (`CameraSyncPlugin`)**
  * Opt-in background sync for `DCIM/Camera` and `DCIM/Screenshots` with Wi-Fi-only rules, date cutoffs, native EXIF auto-orientation, and mutex-locked deduplication.
  * Gemini Vision automatically classifies and routes receipts, fuel pumps, and odometers to `#receipts`, photos to `#photos`, and screenshots to `#screenshots` in your portal's **AI Bus**.
  * One-tap **Draft Today's Photoblog** compiler and multi-channel media picker (`#this`, `#photos`, `#receipts`, `#screenshots`, `ALL MEDIA`).
* **Native Gotify-Free Owner Alerts (`alerts.ts` + `@capacitor/local-notifications`)**
  * Receive instant Android notifications when a visitor talks to LEO, LEO requests a human handoff (`notify_owner`), or a critical error hits your portal's logs — zero Gotify server or third-party push SaaS required.
* **Customizable SQLite Switchboard (`switchboard.ts`)**
  * Inspired by the classic Microsoft Access ADHB Switchboard Manager: menu panes (`Home`, `Settings`, `Hidden`) are stored in a real local SQLite `switchboard_items` table (`@capacitor-community/sqlite`), letting you reorder, resize (`Full` vs `Half` width), move buttons, or pin custom channel shortcuts.
* **Multi-Portal Roaming, Circle & Native `/start` Wizard**
  * Seamlessly switch between portals you belong to or own, manage Circle members with privacy-safe directory search, or launch a brand-new `*.spacesangels.com` portal right from your phone in 60 seconds.
* **Offline-First Library & Bible Reader**
  * Cached offline reading for Works and the Holy Bible (World English Bible / KJV), with Daily Bread pacing and native Read-Along TTS narration.

---

## Architecture & Tech Stack

| Layer | Technology |
| :--- | :--- |
| **UI & Routing** | Next.js 16 (App Router, static export to `./out`), React 19, TypeScript, custom LCARS theme |
| **Native Shell** | Capacitor 7 (`android/`), `minSdkVersion 24`, `targetSdkVersion 36` |
| **Custom Native Android Plugins** | `VideoComposerPlugin.java` (Media3 Transformer), `PortraitBlurEffect.java` (GLSL), `VolumeAudioProcessor.java`, `CameraSyncPlugin.java` (MediaStore + EXIF), `AudioModePlugin.java` |
| **Local Storage & Offline** | `@capacitor-community/sqlite` (Switchboard table), IndexedDB cache + `@capacitor/preferences` (apex-scoped bearer tokens) |
| **Voice & Media** | `@capacitor-community/speech-recognition`, `@capacitor-community/text-to-speech`, `@capacitor/camera`, `@capacitor/haptics` |
| **Notifications & Auth** | `@capacitor/local-notifications`, `@capacitor/browser` (Google OAuth Custom Tab + `nimue://auth/callback` + Verified Android App Links) |
| **Monetization** | `@revenuecat/purchases-capacitor` + Google Play Billing (`com.android.vending.BILLING`) |

---

## Getting Started (Build from Source)

### Prerequisites
* **Node.js 20+** and **pnpm**
* **JDK 21** (`JAVA_HOME`)
* **Android SDK** (`ANDROID_HOME`, Platform 36, Build-Tools, `platform-tools` / `adb`)

### 1. Install & Build Web Assets
```bash
git clone https://github.com/The-Angel-OS/nimue.git
cd nimue
pnpm install
pnpm run build          # Next.js static export → ./out
npx cap sync android    # copies ./out + updates Capacitor plugins
```

### 2. Build & Sideload Debug APK (USB or Wireless ADB)
```bash
cd android
./gradlew assembleDebug --no-daemon
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### 3. Build a Signed Release App Bundle (`.aab`) for Google Play
Create a gitignored `android/keystore.properties`:
```properties
storeFile=nimue-upload.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=nimue-upload
keyPassword=YOUR_KEY_PASSWORD
```
Then build the signed bundle:
```bash
cd android
./gradlew bundleRelease --no-daemon
# Output: android/app/build/outputs/bundle/release/app-release.aab
```

### 4. Live-Reload Dev Loop (Optional)
```bash
CAP_SERVER_URL=http://<YOUR_LAN_IP>:3002 pnpm dev
```

---

## Ecosystem & Links

* **Angel OS Core (Backend + Web + LEO AI)**: [github.com/The-Angel-OS/angels-os](https://github.com/The-Angel-OS/angels-os)
* **Live Platform**: [spacesangels.com](https://www.spacesangels.com)
* **Google Play Closed Beta**: [Join on the Web](https://play.google.com/apps/testing/com.angels.nimue)

## License

Released under the **[MIT License](LICENSE)** — fork it, self-host it, or connect it to your own Angel OS portal.

Build 209 · The flagship engineering desk opens public issue details on GitHub. Patch review still requires a separate signed-in browser. Empty queues and missing priority lists have distinct messages.

Build 210 (1.3.10) · Across the portals shows public stories without switching portals. Portal managers see catalog and order counts. Private results clear on backgrounding and account or portal changes. The catalog opens in an authenticated browser.


## Guardian XVIII · Portal activity

The Home briefing distinguishes the browsing portal from the Camera Sync destination. The ribbon follows the active portal. Personal activity comes from an authenticated, uncached request. Ask Leo opens a draft for review. Switching portals never changes the sync target. No Alpha release.

## Guardian Phase Nineteen

Home previews four eligible listings from the active portal and opens its shop and product pages in the browser. Studio users can open Site Log. Portal changes clear the shelf. Verify on Android by switching between a stocked portal and an empty one, checking domains and back navigation. Native checkout, device verification and Alpha release remain pending.

## Guardian Phase Twenty

Stories show their portal hostname and open the full story or shop in the browser. Close the browser to return. A portal change disables stale links. The shelf reports an empty catalog explicitly. Verify web handoff and back navigation in a separate BlueStacks debug build without signing in or placing orders. Alpha remains on hold.

## Guardian Phase Twenty-One

Guests can select a public portal in the ribbon and open its posts without enrolling. Authenticated users keep the membership selector. Check the story hostname before browser handoff and confirm the original sync destination remains selected. Alpha is held.

## Guardian Phase Twenty-Two

The manager-only Creator desk links to the portal’s private Printify cost review when its catalog connection is available. Supplier prices stay in the authenticated web workspace. A separate web login may be required. This link never submits an order or changes pricing.

## Guardian Phase Twenty-Three

Connected managers can request a delivery summary on demand in the Creator desk. The versioned response contains checked, unresolved and nonpositive draft counts. No private unit prices are needed in the mobile view. Open the web worksheet for details. Switching portals, backgrounding or signing out invalidates the summary. BlueStacks QA builds use a separate package. Play distribution stays on hold.

## Guardian Phase Twenty-Four

In your own Leo DM ask "Compare Printify shipping and margins on my drafts." Choose **Try a different price** to open a private, read-only estimate. Pick a draft and a US rate, then try a price. Close the panel to discard the preview. Requires current portal manager access and Core's delivery-price v1 response. The card clears when switching portals or leaving the app. The QA application is separate from Google Play.

## Guardian Phase Twenty-Five

In the portal you sync to, open your own Leo DM and ask "Leo, show me yesterday." Choose **Show my photos**. Synced labels indicate a server timestamp when the original capture date is missing. The photo day card uses the device time zone and loads eight previews at a time. Select up to 20 across pages, then explicitly create a new draft. Only eligible creators can save. No image goes into the question. Close or switch portals to clear the selection. The Android QA package is independent of closed Alpha.

## Guardian Phase Twenty-Six

In your personal Leo conversation on the sync portal, ask "Show my journal for yesterday." Select Show my photos, pick images and edit the order, introduction, stops or optional YouTube link. "Move photo 2 to 1" works in the local Edit request field. Create draft is the only save action. Refinements create new drafts and preserve earlier copies.

Google sign-in now requests an account choice. The isolated BlueStacks QA build needs the standard auth intent filter. Choose Nimue QA just once in Android when testing that build. Do not set the test build as the default.

The app bundles Latin WOFF2 files for Geist, Orbitron and Rajdhani from @fontsource packages at 5.3.1. The licenses are alongside the fonts in src/app/fonts. No Google Fonts request is needed during Next compilation.

## Guardian Phase Twenty-Seven

Open Camera Sync on your owned portal or ask your personal Leo DM "Show my mileage for today." Open Journeys & verified videos. Enter a label and start and end odometer readings. The portal stores the private record only after Record journey. It uses miles to one decimal place. Odometer entry needs no location permission.

## Guardian Phase Thirty-Four — What stays in the shop?

### Set the target

Open Dashboard → Products → Open merchant desk. Portal managers can save a target contribution in USD, fixed processing fee, processing percentage and a per-order reserve for other costs. Enter a percentage like 3.00 for three percent. No amounts are assumed. Saving changes the portal’s estimates only. Refresh if another manager has changed the policy.

The calculator considers one unit per order with the seller covering the highest listed US catalog shipping rate. The minimum is the lowest cent that meets the target after the percentage fee rounds to cents. Actual taxes, returns and other costs require your own estimates. Verify rates for the customer’s destination before launch.

### Talk to Leo

In a private Leo conversation on Core or Nimue, try “Show merchant desk”. Load the desk and use your portal’s IDs. “Preview product 42 at $24.95” compares a price without editing the product. The desk checks up to 20 recent Printify drafts against the first catalog page. Missing variants, costs or delivery rates require review.

“Set category 3 to media” or “Label media 17 with category 3” previews the matching record. Check the portal and name before confirming. These controls do not order, charge or publish anything.

### Inspect your story

Ask for a daily briefing, select photos and open the story editor. Tap a thumbnail for a larger view, step through the sequence or choose Move to front. Check your title and introduction. Changes stay local until you create a draft.

### Verification

Apply scripts/merchant-policy.sql before Core. Run the seven offline commerce checks on the Products dashboard. They simulate callbacks, delivery, cancellation and refunds.

For a separate Square provider test, supply SQUARE_SANDBOX_ACCESS_TOKEN and SQUARE_SANDBOX_LOCATION_ID only in a protected environment. Run node node_modules/payload/bin.js run scripts/square-rehearsal.mts with a unique 8–32 character run ID. The script uses a $25 USD test payment and a matching full test refund. Reuse the same ID on retries. Only a completed refund with matching identifiers and amount passes. Supplier events remain simulated. Keep live payments, supplier orders and Alpha releases on hold.

## Guardian Phase Thirty-Three — Before opening the doors

### Separate categories by use

In Dashboard Overview open Category management under Private space access. Auto follows existing use across Posts, Products and Media. Unused categories remain available. Choose a single surface or Shared to control future editor choices. Previous relationships remain in place. Public post and shop filters depend on actual published content.

Use Organize media on the Media dashboard or enter a media ID on Overview to set or remove a manager label. These labels organize files without changing access, ownership or the underlying upload.

### Review membership history

In Overview expand Review onboarding grants. Confirm intent with the space owner before marking Owner confirmed. Investigate flags a grant for follow-up. Neither action grants or removes access. A change to the membership puts it back into review. Historical sources may be unknown. New membership creation through the five automated enrollment paths records its source.

### Rehearse a product

In Dashboard Products, check Printify costs and pricing. Compare the lowest and highest remaining amounts for one US shipment and the price needed to cover every listed rate. Enter actual processing fees and other expenses in the worksheet. Rates vary. This check places no order and changes no price.

### Draft privately with Leo

Ask Leo for a daily briefing, select photographs, then open Journeys & verified videos and Daily timeline. Leo’s private questions draw on the day’s activity. The suggested opening uses broad periods of selected photographs only. Use opening in editor fills empty text fields. Review the result before creating a draft.

### Deployment

Apply scripts/portal-review.sql before Core. Keep Nimue Alpha, supplier ordering and live transactions on hold.

## Guardian Phase Thirty-Two — When did we get there?

### Ask Leo in your personal conversation

Try “Show my daily timeline for yesterday”, “Show my quests”, “Mark photos quest done”, “Dismiss receipts quest for yesterday” or “Undo receipts quest for yesterday”. Choose Review daily timeline and quests and check the date. A change needs a separate confirmation. The available task names are photos, receipts, mileage, videos and journal. Use today, yesterday or a date like 2026-12-20. Without a date the request uses today.

### Read the clock

On the selected sync portal, open Journeys & verified videos and then Leo quests & history. The private timeline groups photo and receipt syncs by local hour alongside journal entries for drives and linked videos. These times describe recording activity. They cannot establish the time of a drive or the moment a photo was taken. Entries saved on another date appear separately. No route, merchant or video title is included in the hourly counts.

### Review sync and access

My Nimue shows whether this is the verified destination, creator credit counts and file transfer eligibility. Check the device for actual sync status. Review missing creator credits in the suitcase and use the journal for private previews on the selected portal.

On Overview, managers can compare the scheduled window with invitation evidence, later edits and missing active portal memberships. Counts can overlap. A missing invitation field is insufficient evidence to revoke access. Check the space and get confirmation from its owner before changing a grant.

## Guardian Phase Thirty-One — The middle photograph

### Keep a private checklist

On your sync portal, open the journal for the day you want to review. Choose Leo quests & history. Done and Dismiss remove a suggestion from that day. Undo clears the decision. A task returns if the activity still supports it. On a quiet day, check the journal itself. Morning suggestions refresh when you review yesterday from Home.

History shows the selected day and up to 20 other recent decisions. Return to the original date to undo. Decisions are private to your account, portal and My Nimue space. They do not submit work, trigger payouts, publish a story or change your files.

### Pick the middle photograph

Ask Leo for a daily briefing and choose Suggest a photo sequence. From the available photos on this page, keep the first and last. The middle pick favors a photo within 30 minutes of a receipt, fuel pump or odometer sync. Without a nearby sync, use the midpoint. A late upload can be misleading. Check the order and edit the draft yourself.

### Review private access

On Dashboard Overview, portal managers can see aggregate ownership conflicts, portal mismatches and memberships created near the scheduled enrollment window. Check individual membership intent in Spaces. No changes are made by this card.

### Deployment

Apply scripts/journal-quests.sql to the existing angel_journal schema before Core. Verify the signed-in journal and denial of guest requests. Keep Alpha and live transactions on hold.

## Guardian Phase Thirty — The morning after

### Start on Nimue Home

With an owned portal and My Nimue set up, Home shows a private morning briefing for yesterday in your device time zone. Photo and receipt counts refer to sync events. Drives and video links use the journal date. Mileage includes saved GPS estimates. No activity still leaves a way to open the journal.

Suggested quests are optional next steps. Open receipts goes to the personal receipts channel. The photo suggestion prepares a request in your personal Leo chat. Review and send it yourself. Dates alone cannot link a particular receipt to a drive. No automatic expense categorization, payment or reward occurs.

### Check older uploads

Open My Nimue or Camera Sync, select the correct portal, then open Journeys & verified videos. Expand Legacy upload review and choose Check older uploads. Cards show media ID, channel, sync date and review status. The date is the first matching sync, not necessarily the capture date.

Load private previews requests up to four consistent matches on the current page. The service rechecks your personal space, current media access, attachment references, storage URL and file constraints. Unsupported or unavailable files may stay blank. Held images are never requested by the picker. Closing the log or switching portals clears previews.

Acknowledgment still covers the channel batch indicated on the button, across pages. Inspect the media IDs before confirming. It only records a reversible reminder decision. It never sets ownership or transfer eligibility.

### Work with Leo

Use your personal Leo DM or Ask Leo in the journal. In chat choose Review mileage request. Check the selected day, vehicle and odometer values before confirmation. The journal parses these patterns locally. Chat messages themselves remain part of the conversation.

- Show mileage for Escape
- Log drive Escape from 120 to 132 for Pier
- Add vehicle Bluebird
- Rename vehicle Bluebird to Robin

A vehicle rename also updates names on prior reports. A report uses the selected month. A change requires a separate confirmation.

### Build a story

Ask “Show my daily briefing for yesterday” and choose Show my photos. With permission to create drafts and no existing selection, Suggest a photo sequence selects the first, middle and last available photographs on this page. It uses their order, without analyzing the images. Change the selection, add stops or a linked video, and review before creating a draft. Private receipt and mileage counts stay out of the story.

## Guardian Phase Twenty-Nine — What belongs in the book

### Review reminders

Open My Nimue on the dashboard or preview an owned portal in Camera Sync. Confirm the portal, open Journeys & verified videos and expand Legacy upload review. Choose Check older uploads. This is an all-dates review of the active sync entries in your personal space.

A consistent item has one channel, matching media links and no references outside this account, portal and space. It lacks a signed upload marker and newer sync metadata. Consistency alone cannot prove who created a file. Other cases stay held.

Inspect the media IDs against your inventory. Choose Acknowledge for a channel, then confirm. The server checks the IDs again. Refresh if the evidence changed. Each batch handles up to 200 items. Undo reverses a reminder decision. Reopen the home briefing to refresh its count. Conflicts override prior acknowledgments. Inventories above 5,000 items need operator review.

A note changes neither the creator field nor media permissions, publication or suitcase transfer eligibility. The inventory still marks unsigned records for ownership review. No upload is automatically claimed.

### Vehicle names and mileage

Under Manage vehicles, select a vehicle to rename or an empty slot to add one. Save vehicle applies to this account and portal on both clients. There are six slots, including Soul Van and Escape. Keep each slot for one vehicle because a rename also changes previous reports and CSV labels. Unassigned stays available for older trips.

Choose any day of the month, then expand Mileage report. Each row separates odometer miles from estimated GPS miles. Export CSV uses all vehicles. A downloaded file retains its original labels.

### Ask Leo

In your personal Leo conversation, ask “Show my daily briefing for today” or “Show my briefing for yesterday.” Check the date and choose Show my photos. The summary combines eligible photos, receipt sync events, logged drives and playback-checked videos. Receipt events use sync time, not purchase time. Portal videos are listed separately. The private totals stay out of the story preview. Review the stops and linked video before creating a draft.

## Guardian Phase Twenty-Eight — Two sets of keys

Open My Nimue or Camera Sync on your sync portal. In your personal Leo conversation, try “Show my journeys for today.” Check the date and open **Journeys & verified videos**.

### Record one drive once

Choose Soul Van, Escape or Unassigned. These are fixed presets. Existing journeys remain unassigned. A pair of odometer readings can be recorded once per vehicle per day. Changing the selector changes the daily vehicle subtotal. The headline totals always include all vehicles and saved GPS estimates. A day with 100 or more records omits the vehicle subtotal because the list is capped.

For manual entry, label the drive and enter the start and end readings in miles. No location permission is needed.

For today's journey you can instead start a foreground GPS estimate while parked. Allow location only if you want this feature. Leave the journal visible. Hiding it, changing the day or closing the log discards unsaved tracking. Check the distance while parked, enter a label and choose Save GPS estimate. Do not enter the same trip again by odometer.

The tracker holds the last accepted position in memory and adds straight segments between qualifying fixes. Poor accuracy, short movements, high speeds and signal gaps can cause undercounting. No route is saved. Only the estimate, label, vehicle, date and record identifier go into the private journal. Use actual odometer readings for formal records.

### Take a copy

Export the selected calendar month as CSV for all vehicles. The portal checks your session and sync ownership again. Video links are excluded. GPS rows have blank start and end columns. Exports over 5,000 journeys are rejected to avoid silent truncation. Choose a trusted location. Removing journal records will not erase exported copies.

### Assemble a preview

In the photo editor, open the log with empty stops and video. Preview brings in up to twelve labels of at most 80 characters from the displayed records, earliest entered first. It includes a video only when exactly one is linked in that list. If several are linked, choose Use video yourself. Review the labels for private details and arrange them in travel order. Select at least one photograph before creating a draft. Mileage and vehicle fields stay private.


After checking playback in Video Stitch, choose the journal day and Link to my journal. Confirm the date and sync hostname before saving. Only the video ID and title accompany the date. Old device-wide history is never automatically imported. The journal does not authorize local cleanup. See Core's Phase Twenty-Seven guide for database setup and the editing vocabulary.

## Guardian 35

In your private Leo conversation, ask to show the merchant desk. Portal managers can expand Review checkout to inspect a one-item price, shipping, processing and reserves. Example targets are labeled. Sandbox payments and refunds are limited to platform administrators on the Core web dashboard.

## Guardian 36

Open Browse or a story for the active portal shop and My orders & tracking. The portal opens in a browser and may require sign-in. In private Leo chat, ask to propose draft prices. Approval saves a review only. Sample destination shipping requires provider access.

## Guardian 37

Ask Leo to Compare shipping in a private conversation. In Buyer preview choose a sample city to see available delivery services and the estimated amount left at the trial price. No listing changes or shipments occur.

## Phase 38 · Closed Alpha candidate 211 (1.3.11)

Ask Leo privately to Compare shipping. Choose a sample city and preview shop-paid, buyer-paid or capped shipping. Rehearse tracking steps through simulated events only. The preview never saves a rate or submits an order.

## Phase 39 · Personal shipping previews

Ask Leo privately to Diagnose my shop. Open the merchant desk and check the suggested next steps. Save my preview preference remembers your shipping split for this portal across sessions. Only a new sample quote uses it. Checkout and supplier orders stay unchanged. Requires Phase 39 Core and client.

## Phase 42 · Weekly room planning

Build 213 (1.3.13) adds a weekly room view, linked services and events, and alternative openings. On Home, tap Reports again to close it, or press Escape from inside the Reports panel. This is a release candidate.

## Phase 43 · Room capacity

In your private conversation with Leo, try “Plan a room for 80 people tomorrow at 6 pm for 90 minutes”. You can also use today or a future YYYY-MM-DD date, a 12-hour time with am or pm, and a duration in whole minutes or hours. Without a duration the plan starts at one hour. Check the displayed device time zone. For an ambiguous or invalid time, use “Plan a room” and choose an unambiguous time manually.

## Phase 44 · Provider hours and weekly rooms

In a private chat with Leo, enter “Plan a service” and select a date and duration. Find provider times reads the portal’s public booking calendar and shows start times and seats remaining. Times follow the booking page. Check again on that page before making an appointment. An empty list can mean hours have not been configured.

For a recurring room, enter “Plan a room” or open Dashboard → Bookings & Rooms. Load the schedule, select Space, choose a room, and set Repeat for two to twelve weekly dates. Review each occupied interval, including setup and cleanup. The planner uses the device time zone and preserves local start time across daylight saving changes. A skipped or ambiguous start needs another time.

A preview lasts five minutes and holds nothing. Confirmation saves all dates together. If any date conflicts, no dates are saved. Adjust the time, room or number of dates and check again. Release individual dates from the dashboard. Linked appointments and events stay single. Reserving a room does not book a provider, register attendees or collect payment.

## Phase 45 · Coordinated planning

In private chat with Leo, open Tools → Plan a service without sending a message, find provider times and choose Compare rooms. Verify local time, seats and setup before checking a room. Provider bookings stay separate. Managers change recurring dates on the web dashboard.

## Phase 46 · Alpha 213 review

Open a private Leo conversation → Tools → Plan a room, Plan a service or Plan an event. Verify the named portal. Try demo facility rehearses a single practice day in memory, including setup, conflicts, moves and release. Leaving clears practice data. Search Portals by name or address. Camera Sync keeps its separate destination. On Home, use Review files to open the current portal’s My Nimue inventory. A browser sign-in may be required.

## Phase 47 · Next build after 213

Private Leo tools include Review file ownership. Select IDs on the portal and authorize a review request. In Try demo facility use Save practice day and Resume saved day for one private practice snapshot per portal. Local edits are discarded on exit. Reset leaves the saved copy intact. Requires Phase 47 Core.

## Phase 48 · Next build after 213

Open a private Leo planner → Try demo facility → Try as customer. Review up to 12 weekly visits, reschedule or cancel an individual visit. The saved rehearsal needs Phase 48 Core. Review file ownership opens the portal inventory, where an owner can request an independent administrator finding.

## Phase 49 · Leo’s portal overview

In private Leo chat, ask “What needs attention?” or open Portal overview. Choose Set as focus, review the wording and confirm. Each person has one focus per portal. Use Forget to clear it. In the booking demo, switch between customer and organizer to rehearse requests and a waitlist without contacting anyone.

## Phase 50 · Coming back to the queue

In private Leo chat, ask “Review drafts” or “Review recent media” and open the card. Managers see counts for drafts without either cover field and images uploaded in the past 24 hours with blank alt text. Open for review goes to the relevant dashboard list. Preview as focus requires confirmation and leaves content unchanged.

In the demo facility, Save practice day now includes up to 24 single-visit requests in order. Resume saved day replaces local edits. Withdraw or decline a request, then save again to keep the change. Older saved days open with an empty queue. Use the updated client to edit a day containing requests.

Android candidate 214 (1.3.14) includes the private review cards and queue support. Run `node scripts/check-switchboard.mjs` on Node 22.13+ before packaging. The Android SQLite adapter strips double-dash comments, even in a quoted CSS value. Keep accents in bound parameters. On first native initialization the switchboard imports existing fallback pins in one transaction. Check the custom buttons again after a cold start.

## Phase 51 · Working in one portal

Open private Leo on the intended portal. Active membership and the private room must agree before streaming. Human DMs retain their existing behavior. Pre-cutover conversation records remain with their original channels. Earlier clients that open a different portal’s thread may need to use the web dashboard. The Guardian inbox records reviewed counts on this device until the count or UTC day changes.

Menu Editor supports moving a page branch before, inside or after another row. Use the arrows and Parent selector on touch devices. Add a child draft with + Child. Menu shortcuts promote individual public posts, upcoming or live events and published products. The Clearwater field walk under Guardian quests awards a local badge only.

The Nimue 215 development build adds an edit plan to Stitch history. Save clip order, included clips and a pasted transcript. Backup text contains names and notes and needs the matching stitch record to restore. Keep the original videos for future rendering.

## Phase 52 · Transcript search

Search timestamped lines in a stitch edit plan. MM:SS and HH:MM:SS cues use the start time and original clip lengths. Check boundaries before excluding a whole clip. Save locally to keep decisions. No video is rendered or removed.

## Phase 53 · Revised timeline

Open a saved stitch plan and select Preview revised timeline. Copy the decision sheet to review clip order and cue starts. Use one timestamp plus text per line. Whole-clip durations are estimates. Source footage and the original transcript are preserved.

## Phase 54 · Prepare another cut

Reselect the original local clips, open the history edit plan and choose Prepare another cut. Apply the plan, check titles, sound and captions, then explicitly use Stitch for a new output. Keep the original sources. Missing, ambiguous or cloud-only matches are refused. The plan does not automatically render, publish or clean up files.

## Phase 55 · Account favorites

In Posts & Videos open Favorites & field progress. Save a story from the first ten feed items or remove a saved link. The list follows the signed-in account within the active portal. On Clearwater Cruisin you can also read the completed field walk count. Write notes and choose Save progress on the web dashboard. Notes stay in that browser.

Home defers the intro and reports bundles. Guardian network queries wait until you expand that section. QA builds only.

## Phase 56 · Continue exploring

Open Posts & Videos → Favorites & field progress. Reopen the latest saved story or ask for recent public posts. Clearwater suggests related drives by title. In your private portal Leo thread try “Show my saved stories” or “Show my quest progress”. Home → Startup diagnostics shows elapsed time from web navigation to token restoration, excluding Android launch.

An isolated guardianqa package built with NEXT_PUBLIC_GUARDIAN_QA=1 checks session and preference reads on the active Spaces Angels portal. It reports only pass or failure stages. No account changes or provider orders.

## Phase 57 · Return to a video

On a YouTube post open Save or resume video. Save the current position or enter minutes and seconds. A single position per portal follows your account across devices. Save replaces the previous position. Clear removes it. No background viewing history is uploaded.

In Posts & Videos → Favorites & field progress → Open Guardian briefing, choose an interest or reopen the last public video. Ask private Leo “My Guardian briefing”. The isolated QA build compares private Leo replies with the account preferences without logging message contents.

## Phase 58 · Welcome back

Open account favorites and the Guardian briefing. Refresh to see the latest change in each activity, including bookmarks, interests, favorites and the Clearwater field walk. Times use the current device clock zone. Passive viewing is never added to this list. In the portal’s private Leo chat try “Set my interest to Nature”, “Show my video bookmark” or “Clear my interest”. Use “Clear my video bookmark” to see the confirmation command. The isolated Android QA build checks the private briefing without writing preferences.

## Phase 59 · Video collections and Guardian cards

In Save or resume video, enter a time or use the player time, then save a named moment and collection. Quick resume stays separate. Open collections under account favorites → Guardian briefing. Two different available videos in a collection named for your interest complete the personal field quest. The default collection is Highlights. Private Leo briefings open matching public posts in the active portal.

Release candidate 215 (1.3.15) is for review. Verify Google sign-in, portal switching, private Leo, a named moment, a stitch and playback on a Play-signed device before promotion. The QA build is separate. No checkout or supplier order changes.

## Phase 60 · Private video projects

Under Favorites & field progress, open collections and choose a collection. Edit video project makes a private draft from its available moments. Adjust the title, captions and order. Removing a shot leaves its bookmark alone. Save and review the timestamped post text, then finish with at least two different videos. Saving a revision reopens the quest. Copying text is manual. No video is rendered or published. This change is separate from Alpha 215.

## Phase 61 · People

Open People from Home, Spaces or Channels. Search the current portal by name or member number. Message opens a two-person conversation shared across your common portals. Voice room prepares an editable invitation. Send it yourself, then both tap Join voice. This is an in-app room without background ringing. The private Leo conversation remains portal-specific. Direct history uses the network to avoid restoring another account’s cache.

## Phase 62 · Explore and incoming voice

In Core Pages add **Conversational Interface** to a layout. Set the heading, put up to five examples on separate lines and choose whether to allow guest searches. Public search is available on a portal with an enabled published public block. Members get History on the website and Nimue → Explore. Use Manage to pin, rename, archive or delete. History stores result snapshots and questions separately from the main Leo DM, scoped to account and portal. It shows the most recent 200 threads with pins first. Start a new conversation after 60 questions.

Try **Dog park videos** and **Where did I say “dog park”?**. Results link to up to eight public posts. A timestamp starts the matching transcript passage. Captions are incomplete and do not identify the speaker. This first release uses phrase search, with no paid model calls or editing tools. For changes use private Leo on the post.

In People open a message and choose Ring & join. Voice starts after microphone permission. The other member can open the chat and choose Join voice or dismiss. Alerts depend on the app running and Android scheduling. An unanswered invitation appears as missed for up to a day. No killed-app push service is configured.
