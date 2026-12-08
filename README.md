# Gelo & Ayan — a little book of us

A cute, easy-to-navigate scrapbook for photos, little films, and daily stories. Built with React, TypeScript, Vite, and Tailwind CSS, with **Cloudflare Pages Functions + Neon PostgreSQL** for production storage.

## What’s inside

- A responsive paper-and-polaroid hero with comfortably spaced, wrapping text and captions.
- Photo/video uploads with titles, dates, captions, moods, tags, locations, and optional stories.
- Search, date sorting, favorites, and a simple mobile navigation bar.
- An editable **Story of the Day**, writing prompts, a calendar, and writing streaks.
- Floating polaroids, twinkling doodles, playful page/card entrances, and tiny heart/sparkle celebrations.
- Optional soft taps, paper turns, photo clicks, and save chimes, with visible sound/motion controls.
- A private shared scrapbook protected by a shared password and signed HttpOnly session cookies.
- Actual photo/video bytes stored in Neon, in small binary chunks; authenticated media endpoints support video seeking.
- Cross-device saved pages, with clean-tab refreshes on focus and every 30 seconds while visible.
- Backups that include uploaded media, safe restore confirmations, unsaved-draft protection, and real save-error handling.
- Accessible form labels, keyboard dialogs, reduced motion, and locally bundled fonts/assets.

## A little extra happy

The header has **Sound off/on** and **Animations on/off** controls; preferences stay on this device. Try **send a little love** on the cover, or favorite a photo for a tiny heart burst. Successful memory/story saves get a little sparkle celebration; rejected saves never do.

Sound is **off by default**. Turn it on yourself to hear quiet, locally synthesized Web Audio effects — no downloads, external audio services, background music, typing sounds, or autoplay. Even a remembered “on” preference waits for interaction after a reload. Effects stop while a video is playing or the page is hidden. Unsupported/restricted audio and blocked preference storage do not prevent saving pages.

The animation toggle stops decorative effects and page transitions. The app also follows the device’s **Reduce motion** setting, including changes made while it is open. Temporary hearts are decorative, do not capture clicks or focus, and clean themselves up.

## Deploy

**Follow [DEPLOYMENT.md](DEPLOYMENT.md)** for the Neon migration, Cloudflare Pages setup, and production checklist.

Required **server-only** runtime secrets:

- `DATABASE_URL` — Neon PostgreSQL connection string.
- `SCRAPBOOK_PASSWORD` — shared password, at least 12 characters.
- `SESSION_SECRET` — random signing secret, at least 32 characters.

Do **not** put these in a `VITE_*` variable, the browser bundle, source control, or chat.

Cloudflare Pages settings: **build `npm run build`, output `dist`, repository root, Node 22.22.3**. Deploy the root `functions/` directory too; this is not a static-only website. `wrangler.toml`, API routing, cache/security headers, migration scripts, and a CI check workflow are included.

```sh
npm ci
cp .env.example .env    # Set DATABASE_URL locally; .env is ignored.
npm run db:migrate
npm run pages:build    # Frontend + Functions compilation check.
# Configure the three runtime secrets in Cloudflare Pages, then deploy.
```

No database or cloud account is provisioned by cloning the repository. The app fails visibly if its deployed API or runtime secrets are missing; it never saves memories to browser storage, including during development.

## Develop locally

Requires Node **22.17+**; `.nvmrc` pins 22.22.3. Development uses the **same Pages Functions + Neon storage path as production**; there is no browser-only demo or automatic sample scrapbook.

```sh
npm ci
cp .env.example .env          # Set the development DATABASE_URL; used for migrations.
cp .dev.vars.example .dev.vars # Set the same URL plus the password and session secret.
npm run db:migrate
npm run dev
```

`npm run dev` (also available as `npm run pages:dev`) builds the frontend and runs Cloudflare Pages with its Functions on **0.0.0.0:5173**. Restart it to rebuild after source changes. Open the site and unlock with your development password. Both dotenv files are Git-ignored; never put secrets in `VITE_*` variables.

Use separate development/preview and production databases. Without the API/runtime secrets/migration, the app shows a setup error instead of pretending to save locally. Only sound and animation preferences use localStorage; authentication uses an HttpOnly session cookie. Memories, stories, and uploaded media go through the authenticated Neon API.

Both users who unlock the same deployed URL share its database; this is not a realtime collaborative editor or end-to-end encrypted service. Backups exported from an earlier browser-only version can still be restored through **Backups & storage**. Existing browser data is not read, erased, or automatically published.

### Media and storage notes

Files are limited to **50 MiB each**. MP4/H.264 and WebM are recommended; HEIC/MOV playback depends on the browser. Linked media must use a direct public HTTPS file URL. Uploads count toward Neon database storage/compute/transfer and Cloudflare Functions quotas. This implementation is intended for a **personal scrapbook**, not a high-volume video archive.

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

Tests cover the actual API handlers and PostgreSQL-compatible SQL through PGlite, plus desktop/mobile browser flows using the same cloud API. All browser suites replace only the Neon transport with an in-process database; they do **not** claim to verify a live Neon account. Coverage includes authentication/CSRF/rate limits, binary uploads and ranges, persistence, cross-device reads, complete backups, session-expiry draft recovery, failures, rejection of HTML/missing/non-Neon APIs, independence from IndexedDB, accessibility checks, and hero non-overlap at eleven widths from 320 to 1440 pixels. Dedicated motion-enabled tests also cover heart effects, persisted opt-in audio, video/background silence, live reduced-motion changes, blocked audio/preferences, and failure-safe celebrations.

## Layout

```text
src/components/   Screens, polaroids, media previews, unlock/backup dialogs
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
