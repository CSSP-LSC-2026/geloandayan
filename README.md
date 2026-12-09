# Gelo & Ayan — a little book of us

A cute, easy-to-navigate scrapbook for photos, little films, and daily stories. Built with React, TypeScript, Vite, and Tailwind CSS, with **Cloudflare Pages Functions + Neon PostgreSQL** for production storage.

## What’s inside

- A responsive paper-and-polaroid hero with comfortably spaced, wrapping text and captions.
- Photo/video uploads with titles, dates, captions, moods, tags, locations, and optional stories.
- Search, date sorting, favorites, and a simple mobile navigation bar.
- Reader-first **daily stories**, with a diary reading view, larger-text toggle, previous/next pages, and an explicit **Edit this story** action. New days still open a fresh writing page with prompts, a calendar, and writing streaks.
- A **Kind of day** category in the story form: Everyday, Date day, We became official, Wedding day, Anniversary, or Celebration. Badges and a shelf filter help you revisit those chapters; there is no separate events page. Existing stories/backups without a category still work as Everyday.
- A cover edition that advances automatically each calendar month: **December 2026 = VOL. 01**, January 2027 = VOL. 02, and so on across years. An already-open page updates at local midnight or when the tab wakes up; no manual edit or saved story is needed.
- Tap-to-revisit cover photos, **Surprise me** memories, unfolding little love notes, floating polaroids, twinkling doodles, paper/ribbon animations, and tiny heart/sparkle celebrations.
- Optional bubble pops, soft paper turns, photo clicks, and tiny music-box chimes, with visible sound/motion controls and a sound-preview button.
- A website-managed shared login: sign in with a starter password, choose your own on first login, and change it later in settings. Passwords are hashed in Neon; sessions use signed HttpOnly cookies.
- Actual photo/video bytes stored in Neon, in small binary chunks; authenticated media endpoints support video seeking.
- Cross-device saved pages, with clean-tab refreshes on focus and every 30 seconds while visible.
- Backups that include uploaded media, safe restore confirmations, unsaved-draft protection, and real save-error handling.
- Accessible form labels, keyboard dialogs, reduced motion, and locally bundled fonts/assets.

**To add a text-only story**, use **Write a story** on Home or at the top of Daily stories. After reading or saving a page, **Write another story** starts the next one. You can keep multiple entries on the same date: **Write another story** adds to that day without replacing anything. Days with more than one entry become a chronological, reader-first thread with separate edit/delete actions, a calendar count, and one shelf card per day. **Add a memory** is the separate photo/video form.

## A little extra happy

The header has **Sound off/on** and **Animations on/off** controls; preferences stay on this device. Try **send a little love** on the cover, or favorite a photo for a tiny heart burst. Successful memory/story saves get a little sparkle celebration; rejected saves never do.

Sound is **off by default**. Turn it on yourself to hear quiet, locally synthesized Web Audio effects — no downloads, external audio services, background music, typing sounds, or autoplay. Even a remembered “on” preference waits for interaction after a reload. Effects stop while a video is playing or the page is hidden. Unsupported/restricted audio and blocked preference storage do not prevent saving pages.

The animation toggle stops decorative effects and page transitions. The app also follows the device’s **Reduce motion** setting, including changes made while it is open. Temporary hearts are decorative, do not capture clicks or focus, and clean themselves up.

## Deploy

**Follow [DEPLOYMENT.md](DEPLOYMENT.md)** for Cloudflare Pages setup and the production checklist.

The **only required server-side setting** is `DATABASE_URL`, your Neon PostgreSQL connection string. Add it as an encrypted Cloudflare Pages runtime secret in the correct Production/Preview environment, then redeploy. Never use a `VITE_*` variable or put the URL in source control, browser code, or chat.

Cloudflare Pages settings: **build `npm ci && npm run build`, output `dist`, repository root, Node 22.22.3**. Do not leave the build command empty. Deploy the root `functions/` directory too; this is not a static-only website.

The first API request safely creates the required tables and an **empty scrapbook** if needed, without replacing existing pages or media. A random session-signing key is generated automatically and kept in Neon. No external password or session-secret configuration is required.

### First login

1. Open your deployed website and use the temporary password **`GeloAyan-FirstLogin!`**.
2. The website requires a **new, private password of at least 12 characters**, entered twice, before you can view or edit any pages or media.
3. Keep your new password in a password manager and share it privately with each other. The starter password stops working after setup.
4. To change it later, open **Backups & storage → Change password** and enter the current password. No redeploy is needed; other devices must sign in with the new password.

**The starter password is public, not a secret. Complete first-login setup immediately and before sharing the URL or adding private content. Anyone who knows the URL could claim an unconfigured site first.**

Upgrades with an existing `SCRAPBOOK_PASSWORD` setting import that password once instead of the starter, then require choosing a website-managed password. After that, the old environment variable is ignored and can be removed. `SESSION_SECRET` is no longer used. Redeploys never reset a chosen database password.

No database or cloud account is provisioned by cloning the repository. The app fails visibly if the deployed API, database setting, or database connection is unavailable; it never saves memories to browser storage.

## Two people, two little profiles

After unlocking, **Who’s here today?** asks whether you are Gelo or Ayan on every site opening/reload, even with a valid password session. This identity choice stays only in memory, not browser storage, and does not replace the shared password or create separate security accounts. New memories and story entries default to that person; **Added by / Written by** still lets you choose Gelo, Ayan, or Both. The header lets you switch people, with an unsaved-draft warning.

**Our profiles** (or **Profiles** on mobile) has an editable page for each person: a sticker, page color, nickname, pronouns, optional birthday/age, location, introduction, favorite movies, songs, foods, hobbies, favorite color, little facts, and a wish. Birthday-based ages update automatically; an age alone can be shared instead. Open a tiny note or shuffle a saved favorite for a little interaction. Nothing is prefilled with invented personal details. Both people can view/edit both profiles within the private shared scrapbook.

Profiles and all same-day story entries save to Neon and are included in backups. Old version-2 data needs no database migration; stories are keyed by entry ID rather than date. Restoring an older backup without profiles preserves existing profiles. Same-entry/profile conflicts retain your draft, while additions to the same day and edits to different profiles can merge safely.

## Develop locally

Requires Node **22.17+**; `.nvmrc` pins 22.22.3. Development uses the **same Pages Functions + Neon storage path as production**; there is no browser-only demo or automatic sample scrapbook.

```sh
npm ci
cp .dev.vars.example .dev.vars # Set only a DEVELOPMENT DATABASE_URL; this file is ignored.
npm run dev
```

`npm run dev` (also available as `npm run pages:dev`) builds the frontend and runs Cloudflare Pages with its Functions on **0.0.0.0:5173**. Restart it to rebuild after source changes. On a new development database, use the same first-login setup above. Use separate development/preview and production databases.

Table creation is automatic on first use. For an operator-managed migration before startup, the optional versioned runner remains available:

```sh
cp .env.example .env # Set DATABASE_URL locally; this file is ignored.
npm run db:migrate
```

Only sound and animation preferences use localStorage; authentication uses an HttpOnly session cookie. Memories, stories, uploaded media, and the hashed shared login live in Neon. A missing API never falls back to browser persistence.

Both users who unlock the same deployed URL share its database; this is not a realtime collaborative editor or end-to-end encrypted service. Backups exported from an earlier browser-only version can still be restored through **Backups & storage**. Existing browser data is not read, erased, or automatically published.

### Media and storage notes

Files are limited to **50 MiB each**. MP4/H.264 and WebM are recommended; HEIC/MOV playback depends on the browser. Linked media must use a direct public HTTPS file URL. Uploads count toward Neon database storage/compute/transfer and Cloudflare Functions quotas. This implementation is intended for a **personal scrapbook**, not a high-volume video archive.

Selected files preview immediately without a base64 copy. By default, large static JPG/PNG/BMP photos are optimized in the browser (up to 2560 px, WebP quality 84%) only when this makes the upload smaller. Turn off **Optimize photo for faster upload** to keep the original. Small photos, animations, unsupported formats, and videos keep their original bytes. The device’s original file is never modified. Uploads use up to three binary chunks at a time with visible progress; retrying a failed page save reuses a completed upload while its draft is open. Private authenticated media and media-inclusive backups are unchanged. Existing uploaded photos are not recompressed.

A shared metadata save supports up to 2 MiB of JSON and 10,000 combined pages; media bytes are separate. Removed pages are no longer shown, but completed media is retained in the database until an operator explicitly removes unreferenced files. See the deployment guide for privacy, retention, capacity, and backup details.

A new Neon database starts with an **empty scrapbook**. Cover illustrations are decorative, not saved memories. If an older backup contains pages marked **Example**, those labels and the option to remove only those pages are preserved. Sample page records now live exclusively in test fixtures and are never inserted by the app.

## Checks

```sh
npm run lint
npm run format:check
npm run pages:build
npm run test:server
npx playwright install chromium --with-deps
npm run test:e2e
```

On Linux x64 where the browser CDN is inaccessible, `npm run test:portable` uses the browser installed through npm instead.

Tests cover the actual API handlers and PostgreSQL-compatible SQL through PGlite, plus desktop/mobile browser flows using the same cloud API. All browser suites replace only the Neon transport with an in-process database; they do **not** claim to verify a live Neon account. Coverage includes reader-first story navigation, category persistence/filtering/backups and legacy compatibility, automatic month/year edition rollover in an already-open tab, pending-save navigation locks, automatic/idempotent schema setup, legacy upgrades, mandatory first-login password changes, concurrent setup claims, password rotation/session revocation, authentication/CSRF/rate limits, binary uploads and ranges, persistence, cross-device reads, complete backups, session-expiry draft recovery, failures, rejection of HTML/missing/non-Neon APIs, independence from IndexedDB, accessibility checks, and hero/seal non-overlap at eleven widths from 320 to 1440 pixels. Dedicated motion-enabled tests also cover heart effects, persisted opt-in audio, video/background silence, live reduced-motion changes, blocked audio/preferences, and failure-safe celebrations.

## Layout

```text
src/components/   Screens, polaroids, media previews, login/password/backup dialogs
src/lib/          Storage/API adapters, shared validation, motion preferences, UI sound engine
server/           Authentication, Neon connection, API handlers, streaming media
functions/api/    Cloudflare Pages catch-all API entry point
migrations/       Versioned PostgreSQL schema
scripts/          Database migration runner and portable test-browser runner
public/           Example assets, credits, static headers, API routing
tests/           API/SQL tests and desktop/mobile browser tests
```

## Inspiration and credits

- [nteract/scrapbook](https://github.com/nteract/scrapbook) inspired capturing little snippets and returning to them later. It is a Python/Jupyter library, **not a web template**; this independent implementation does not depend on its archived package.
- Cover artwork and test photos are **AI-generated examples**, not actual photographs of Gelo or Ayan. The flower video is MDN CC0 sample media; see [asset credits](public/examples/README.md).
- Caveat, Patrick Hand, Quicksand, and Noto Emoji are locally bundled through Fontsource under their SIL Open Font Licenses. Icons are from Lucide.
