# Deploy to Cloudflare Pages with Neon

The app consists of **Vite static assets + Cloudflare Pages Functions + Neon PostgreSQL**. Photos/videos, pages, and the website-managed login all live in Neon. The **only required runtime secret is `DATABASE_URL`**. No R2 bucket, separate API server, password environment variable, or manually supplied session key is needed.

## 1. Create the Neon database

1. Create a Neon project/database. Choose a region close to your users/edge traffic.
2. Copy its PostgreSQL connection string. Use the pooled endpoint for the runtime and keep `sslmode=require`.
3. Keep the connection string private. Never paste it into source code, chat, `wrangler.toml`, or a `VITE_*` variable.

The app initializes its tables automatically on the first API request. Initialization is transactional, takes a PostgreSQL advisory lock, and uses create-if-missing/insert-if-missing operations. It starts with an **empty** scrapbook, preserves existing pages/media, and does not read or publish old browser data. The database role needs permission to create the tables on first use and read/write them afterward.

An optional operator-managed migration runner is still available; see below. Neither method provisions a Neon account or database for you.

## 2. Configure a Cloudflare Pages project

Use **Pages**, not a static-only file upload or a Workers-only project.

For Git integration, connect this repository in the Cloudflare dashboard and choose the branch you intend to deploy. Use:

| Setting                | Value                                   |
| ---------------------- | --------------------------------------- |
| Framework preset       | Vite (or None with the command below)   |
| Root directory         | Repository root / leave the field blank |
| Build command          | `npm ci && npm run build`               |
| Build output directory | `dist`                                  |
| Node version           | `22.22.3` (also pinned in `.nvmrc`)     |

**Do not leave the build command empty.** A log that says “No build command specified” has not installed/built the application and can fail resolving `@neondatabase/serverless`. After saving the setting, the next log should show the command above. Do not mark the Neon driver as external.

The repository’s root `functions/` directory must be present at deployment time. Cloudflare compiles it automatically. The checked-in `wrangler.toml` supplies the Pages output path and `nodejs_compat` flag. `public/_routes.json` routes `/api/*` to Functions while keeping images, fonts, and the frontend on the static CDN.

The default Wrangler project name is `gelo-ayan-scrapbook`. If your Pages project has another name, update `name` in `wrangler.toml`, or pass `--project-name` to deployment commands.

### The single required runtime secret

In the Pages project’s **Settings → Variables and Secrets**, add:

| Name           | Type             | Value                                                       |
| -------------- | ---------------- | ----------------------------------------------------------- |
| `DATABASE_URL` | Secret/encrypted | Your Neon PostgreSQL connection URL, including TLS settings |

Save it for the environment you are deploying, then **redeploy**. Tapping “Try again” on an already-deployed website does not apply changes to deployment bindings.

Alternatively, from your own authenticated terminal, Wrangler can prompt for the value without putting it in shell history:

```sh
npx wrangler pages secret put DATABASE_URL --project-name gelo-ayan-scrapbook
```

Set **Production and Preview separately**. Use separate Neon branches/databases for development/previews so test uploads, password changes, deletions, and restores cannot modify the production scrapbook. Each separate database gets its own first-login setup.

There are **no required `VITE_*` secrets**. The browser uses relative `/api/…` URLs. The password and session key are stored server-side in Neon, not bundled into public frontend code.

## 3. Build and deploy

With Git integration, merge/push the changes to your configured deployment branch through your normal review process. Pages runs the build and deploys both static assets and Functions.

For a manual CLI deployment, from the **repository root** on your own authenticated machine:

```sh
npm ci
npx wrangler login
npm run pages:build  # checks TypeScript, Vite assets, and the Functions bundle
npm run deploy
```

You can pass a project override with `npm run deploy -- --project-name your-pages-project`.

`npm run deploy` invokes `wrangler pages deploy dist`, which includes the root `functions/` directory. **Do not deploy only `dist/` using the dashboard’s static drag-and-drop uploader**: that does not supply this API. A static-only deployment correctly shows a setup error instead of pretending to save locally.

## 4. First login: choose your private website password

1. Open the HTTPS Pages URL and enter the temporary starter password:

   ```text
   GeloAyan-FirstLogin!
   ```

2. The website shows **Choose our password**. Enter a new, private password of **at least 12 characters**, then confirm it.
3. Select **Save password & open scrapbook**. Your chosen password is salted/hashed before storage; no plaintext password is saved. The session-signing key is generated automatically using cryptographic randomness and kept in Neon.
4. Save the password in a password manager and share it only with each other. There is one shared login, not separate accounts or an email-based recovery service.

**Important: the starter password is public and predictable. Complete setup immediately, before sharing the URL or adding private content. Anyone who finds an unconfigured site could claim it first.** Knowing the starter only opens the password-change step; pages, backups, and all uploaded media remain inaccessible until a private password has been set. The starter stops working after that change and cannot be selected again.

### Change the password later

Open the website’s **Backups & storage → Change password**. Enter the current password and the new password twice. No Cloudflare variable changes or redeploy are needed. The current device receives a fresh session; all other sessions, including old starter sessions, become invalid. Other devices must sign in with the new password. Saved pages, media, and open drafts are not replaced by a password change.

### Upgrade an older deployment

- Existing pages and media are preserved. The app adds the login table automatically if it is missing.
- If a valid legacy `SCRAPBOOK_PASSWORD` variable is still present on the first upgraded request, that password is imported once as a hash **instead of** the starter. Sign in with it, then choose a website-managed password.
- After a login row exists, that variable is ignored. You may remove it; changing or re-adding it never resets the chosen database password.
- `SESSION_SECRET` is no longer used and can be removed. The signing key is now generated and stored in the database.
- Existing cookies from the older authentication implementation expire logically on upgrade; sign in again. Later redeploys preserve the database password and signing key.

## 5. Verify the live site

1. Before unlocking, `/api/session` should return JSON with `storage: "neon"`, `authenticated: false`, and `passwordChangeRequired: false`. `/api/scrapbook` and `/api/media/*` must refuse unauthenticated access.
2. On first login, the session should report `passwordChangeRequired: true`, and page/media APIs should return `403` until setup finishes. Reloading must not bypass this step.
3. After setup, the footer should say **Saved to Neon**. Upload a small photo and a short MP4; open both and seek within the video.
4. Write today’s story. Open the same URL in another browser/device and sign in with your new password. Confirm saved pages appear there. Clean tabs refresh on focus and every 30 seconds while visible; this is not a realtime collaborative editor.
5. Download a backup and keep it somewhere safe. It should embed uploaded bytes, not temporary browser links. Login credentials are not included in scrapbook exports.
6. Test **Change password**, confirm the other device needs the new password, and use the header’s lock icon when finished on a shared device.

## Move existing browser memories to Neon

Only an explicitly imported backup is uploaded. The app no longer reads or writes the old browser scrapbook and never automatically publishes or erases existing browser data.

1. If an earlier browser-only version is still open, download its JSON backup through **Backups & storage before updating it**. Alternatively, use a previously exported backup. The new app deliberately does not open the legacy browser database.
2. Open the deployed site, complete login setup, and unlock it.
3. Open **Backups & storage → Restore from a backup** and choose the file.
4. Confirm carefully: a restore **replaces the shared scrapbook for both people**, not just this browser. Download a fresh cloud backup first if it contains pages you want to keep.

Uploaded media is copied into Neon before the shared page update is committed. If an upload fails, existing shared pages are not replaced. A concurrent change detected during restore also stops replacement. Unfinished uploads expire after 24 hours and are cleaned on the next upload. Completed media is retained even if its page is removed; see retention below.

## Local development and optional migrations

Development and production both use **Pages Functions + Neon**. There is no local database adapter, sample-page seeding, or browser-only fallback.

```sh
npm ci
cp .dev.vars.example .dev.vars
# Set only DATABASE_URL in this ignored file; use a DEVELOPMENT Neon database.
npm run dev
```

`npm run dev` is an alias for `npm run pages:dev`: it builds the frontend and runs Pages Functions on **0.0.0.0:5173**. Restart after source changes to rebuild. A new development database uses the same starter/first-login flow. Local HTTP uses a host-only HttpOnly, SameSite cookie; deployed HTTPS cookies also have `Secure`.

If you want to apply the tracked migrations explicitly before startup:

```sh
cp .env.example .env # Set DATABASE_URL locally; never commit this file.
npm run db:migrate
```

The optional runner is transactional, uses the same advisory lock as runtime setup, and tracks applied SQL files. Automatic setup records the initial migrations too, so a later CLI run skips them. Neither path replaces existing pages. Back up production before schema changes.

Missing API/database configuration, unavailable storage, or insufficient database permissions produce a visible error. The app never switches storage. Only sound/animation preferences are saved in localStorage; saved scrapbook content and login state require the cloud API.

`npm run preview` and Vite alone serve static frontend assets, not Pages Functions. Browser tests use Vite and intercept API requests **inside test browser contexts only**, exercising actual handlers backed by PGlite. This test database is not shipped as a runtime or exposed as a demo. It does not verify live Neon transport or your Cloudflare account.

## Storage, security, cost, and retention

- Uploaded photos/videos are **actual PostgreSQL binary data**, stored as 1 MiB `BYTEA` chunks. Private `/api/media/<id>` endpoints support ranges/HEAD for video seeking.
- Maximum **50 MiB per file**, enforced on the server and UI. MP4/H.264 or WebM is recommended. Public HTTPS media links remain external; this app does not copy or privatize them.
- This is a **small, personal scrapbook**, not an unlimited video host. Neon storage, compute, transfer, write-ahead logging, and Cloudflare Functions quotas apply. Chunking does not bypass quotas.
- Shared metadata is limited to **2 MiB per save and 10,000 combined pages**. Uploaded bytes are separate. Export archives before reaching limits.
- The server uses parameterized SQL, payload validation, same-origin/header checks on writes, and database-backed password-attempt limits. Passwords use PBKDF2-SHA-256 with a random 256-bit salt and 100,000 iterations (the Workers WebCrypto iteration ceiling). Signed session cookies are HttpOnly, SameSite=Strict, Secure on HTTPS, and last seven days. Password rotation changes the signing context and invalidates prior sessions.
- One shared login gives both people equal read/write/delete access. There are no per-person permissions. This is access control, **not end-to-end encryption**; database/deployment administrators can access data. Keep the database URL, database backups, and chosen password private.
- API/media responses use `private, no-store`. No personal uploaded media is deployed as a public static asset.
- Removing a page does **not** immediately erase its completed media from Neon or downloaded/database backups. For permanent removal, an operator must safely remove only unreferenced media and manage backup retention. Never run a blanket media-table deletion. Old limiter records can be pruned by the database owner.
- Exports contain private memories and embedded media, but no login credentials. Store them securely. Use regular database backups/PITR too; JSON exports are an additional safety copy, not a replacement.

## Troubleshooting

| Symptom                                             | Check                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build cannot resolve `@neondatabase/serverless`     | Save the build command `npm ci && npm run build`, root repository, output `dist`, Node 22.22.3; start a new deployment. Do not externalize the driver.                                           |
| “Cloud storage isn’t configured yet”                | Set `DATABASE_URL` as a runtime secret in the correct environment and redeploy. No other secret is required.                                                                                     |
| Site still asks for three environment secrets       | It is running an older version. Deploy this updated code; editing variables alone cannot update the application.                                                                                 |
| Starter password rejected on upgrade                | If an old `SCRAPBOOK_PASSWORD` was configured when the database login was first created, use that existing password once. If setup has already finished, use the password chosen on the website. |
| API returns HTML / site asks for Functions          | Deploy from the repository root with `functions/` and `_routes.json`. Do not add a wildcard redirect over `/api/*`.                                                                              |
| Database unavailable / tables missing               | Check Neon status, quotas, URL/TLS settings, database permissions, and runtime bindings. A restricted runtime role may need the optional operator migration first.                               |
| Too many password attempts                          | Wait 15 minutes. The limiter uses the trusted Cloudflare client IP and stores only an HMAC of it, not the raw address.                                                                           |
| Other device asks to unlock after a password change | Expected: sign in with the newly chosen password. Existing drafts remain on open pages.                                                                                                          |
| Password-change result could not be confirmed       | A connection can fail after a database write. Keep both passwords; if asked to sign in, try the new password first, then the previous one. Do not reset or delete scrapbook data.                |
| Saved pages missing on another device               | Use the same deployment URL/database, unlock, and refresh. Different databases are different scrapbooks.                                                                                         |
| Large video fails                                   | Try a smaller MP4/WebM and check Neon/Functions quotas. Platform limits still apply.                                                                                                             |

The repository can be tested without production credentials. A live Neon connection and Cloudflare deployment still need to be verified using your own database URL; local/PGlite tests do not establish that your hosted setup is configured correctly.
