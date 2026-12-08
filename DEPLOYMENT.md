# Deploy to Cloudflare Pages with Neon

The production app consists of **Vite static assets + Cloudflare Pages Functions + Neon PostgreSQL**. Uploads, not just their captions, are stored in Neon. No R2 bucket, separate API server, or public database endpoint in browser code is needed.

## 1. Create the Neon database

1. Create a Neon project/database. Choose a region close to your users/edge traffic.
2. Copy its PostgreSQL connection string. Use the pooled endpoint for the runtime and keep `sslmode=require`. A direct connection also works for the migration.
3. In your local checkout:

   ```sh
   npm ci
   cp .env.example .env
   ```

4. Set `DATABASE_URL` in that **local, Git-ignored** `.env` file. Never paste credentials into source code, chat, `wrangler.toml`, or a `VITE_*` variable.
5. Run:

   ```sh
   npm run db:migrate
   ```

The migration creates the shared scrapbook, media/chunk tables, and login-attempt limiter. It starts with an **empty** scrapbook and does not insert sample pages or copy any browser data. The migration runner is transactional, locks concurrent migration runs, tracks applied migrations, and can safely be rerun. Back up your database before future schema changes.

## 2. Configure a Cloudflare Pages project

Use **Pages**, not a static-only file upload or a Workers-only project.

For Git integration, connect this repository in the Cloudflare dashboard and choose the branch you intend to deploy. Use:

| Setting                | Value                               |
| ---------------------- | ----------------------------------- |
| Framework preset       | Vite                                |
| Root directory         | Repository root                     |
| Build command          | `npm run build`                     |
| Build output directory | `dist`                              |
| Node version           | `22.22.3` (also pinned in `.nvmrc`) |

The repository’s `functions/` directory must be present at deployment time. Cloudflare compiles it automatically. The checked-in `wrangler.toml` supplies the Pages output path and `nodejs_compat` flag. `public/_routes.json` routes `/api/*` to Functions while keeping images, fonts, and the frontend on the static CDN.

The default Wrangler project name is `gelo-ayan-scrapbook`. If your Pages project has another name, update `name` in `wrangler.toml`, or pass `--project-name` when using the deployment command.

### Required runtime secrets

In the Pages project’s **Settings → Variables and Secrets**, add these as **encrypted secrets**, then deploy/redeploy:

| Secret               | What to enter                                                    |
| -------------------- | ---------------------------------------------------------------- |
| `DATABASE_URL`       | Your Neon PostgreSQL connection string, including TLS settings   |
| `SCRAPBOOK_PASSWORD` | A strong shared password, **at least 12 characters**             |
| `SESSION_SECRET`     | An independent random signing secret, **at least 32 characters** |

Generate a signing secret locally, for example:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Store that value in the dashboard, not in a tracked file. Use a password manager to create/store the shared password. Share it with Gelo/Ayan privately.

Alternatively, from your own authenticated terminal, Wrangler can prompt for each secret without putting its value in shell history:

```sh
npx wrangler pages secret put DATABASE_URL --project-name gelo-ayan-scrapbook
npx wrangler pages secret put SCRAPBOOK_PASSWORD --project-name gelo-ayan-scrapbook
npx wrangler pages secret put SESSION_SECRET --project-name gelo-ayan-scrapbook
```

Set runtime secrets for **Production and Preview separately**. Use a separate Neon branch/database and different passwords for previews so test uploads, deletions, and backup restores cannot modify the production scrapbook. Run the migration against each database you actually use. Do not assume changing secrets updates an existing deployment; redeploy afterward.

There are **no required `VITE_*` secrets**. Everything the browser needs goes through relative `/api/…` URLs.

## 3. Build and deploy

With Git integration, push the changes to your configured deployment branch through your normal review process. Pages runs the build and deploys both static assets and Functions.

For a manual CLI deployment, from the **repository root** on your own authenticated machine:

```sh
npx wrangler login
npm run pages:build  # checks TypeScript, Vite assets, and the Functions bundle
npm run deploy
```

You can pass a project override with `npm run deploy -- --project-name your-pages-project`.

`npm run deploy` invokes `wrangler pages deploy dist`, which includes the root `functions/` directory. **Do not deploy only `dist/` using the dashboard’s static drag-and-drop uploader**: that does not supply this API. Deploying just the static files to another host will correctly show a setup error rather than pretending to save locally.

## 4. Verify the live site

1. Open the HTTPS Pages URL. It should show **Unlock our scrapbook**. There is no local/demo storage mode.
2. Before unlocking, `/api/session` should return JSON with `storage: "neon"` and `authenticated: false`. `/api/scrapbook` and all `/api/media/*` endpoints should refuse unauthenticated access.
3. Unlock with the shared password. The footer should say **Saved to Neon**.
4. Upload a small photo and a short MP4; open both and seek within the video.
5. Write today’s story. Open the same URL in another browser/device, unlock, and confirm the saved pages appear there. The open site refreshes when a clean tab regains focus and every 30 seconds while visible; it is not a realtime collaborative editor.
6. Download a backup and keep it somewhere safe. It should embed uploaded files as data URLs, not merely contain temporary browser links.
7. Use the header’s lock icon when finished on a shared device.

## Move existing browser memories to Neon

Only an explicitly imported backup is uploaded. The app no longer reads or writes the old browser scrapbook, and it never automatically publishes or erases existing browser data.

1. If you still have an earlier browser-only version open, download its JSON backup through **Backups & storage before updating it**. Alternatively, use a backup you already exported. The new app deliberately does not open the legacy browser database.
2. Open the deployed site and unlock it.
3. Open **Backups & storage → Restore from a backup** and choose that file.
4. Confirm carefully: a restore **replaces the shared scrapbook for both people**, not just the current browser. Download a fresh cloud backup first if it already contains pages you want to keep.

Uploaded media is copied into Neon before the shared page update is committed. If any upload fails, the existing shared pages are not replaced. A concurrent change detected during restore also stops the replacement. Unfinished uploads expire after 24 hours and are removed when another upload starts. Completed media is retained even if its page is removed, so an operator can recover it; see retention below.

## Local development

Development and production both use **Pages Functions + Neon**. There is no local database adapter, sample-page seeding, or fallback to a browser-only scrapbook.

```sh
npm ci
cp .env.example .env
cp .dev.vars.example .dev.vars
# Edit the ignored files locally. Use a DEVELOPMENT Neon database, not production.
# .env: DATABASE_URL for migrations.
# .dev.vars: the same DATABASE_URL, SCRAPBOOK_PASSWORD, and SESSION_SECRET.
npm run db:migrate
npm run dev
```

`npm run dev` is an alias for `npm run pages:dev`: it builds the production frontend and runs it with Pages Functions on **0.0.0.0:5173**. Restart after source changes to rebuild. Use the development password to unlock. Local HTTP uses a host-only HttpOnly, SameSite cookie; the deployed HTTPS cookie also has `Secure`.

Missing runtime secrets, an unapplied migration, or an unavailable database produce a visible error. The app never silently switches storage. Only sound/animation preferences are saved locally; scrapbook pages and uploaded bytes require the authenticated cloud API.

`npm run preview` and Vite alone serve only static frontend assets; they do not run Pages Functions and will show a setup error without the API. The browser tests use Vite to deliver the frontend and intercept API requests **inside test browser contexts only**, with the real API handlers backed by PGlite. This test harness is not shipped as a runtime or exposed as a demo server.

## Storage, security, cost, and retention

- **All uploaded photos/videos are actual PostgreSQL binary data**, stored as 1 MiB `BYTEA` chunks. Metadata references private `/api/media/<id>` endpoints. Range/HEAD support enables video seeking without loading an entire video into a single function response.
- Maximum **50 MiB per file**, enforced server-side as well as in the UI. Preview/codec support depends on the browser; MP4/H.264 or WebM is recommended. A public direct HTTPS media link remains external and is not copied into Neon or made private by this site.
- This is a **small, personal scrapbook**, not an unlimited video-hosting service. Neon storage, compute, data transfer, and Cloudflare Functions quotas apply. Video bytes count toward your database storage and PostgreSQL write-ahead logging. Review your plans/usage; large or frequent videos may require paid capacity. Chunking avoids giant per-request payloads; it does not remove provider quotas.
- The current shared metadata document is limited to **2 MiB per save and 10,000 combined pages**, whichever is reached first. Media bytes are stored separately and do not count toward that JSON limit. Export an archive before exceeding it.
- The server uses parameterized SQL, validates payloads, denies foreign-origin writes, and rate-limits password attempts in PostgreSQL. Session cookies are signed, HttpOnly, SameSite=Strict, and last seven days. Changing either password/signing secret and redeploying revokes prior sessions.
- One shared password gives both people equal read/write/delete access. There are no individual accounts or per-person permissions. This is access-controlled storage, **not end-to-end encryption**; the database owner and deployment administrator can access the data.
- The API and media responses use `private, no-store`. No personal media is deployed as a static Pages asset. Keep the database and Pages runtime secrets private.
- Removing a page removes it from the shared scrapbook but does **not** immediately erase its completed media bytes from Neon or from downloaded/database backups. Completed media is intentionally retained. For permanent removal, an operator must remove unreferenced media from the database and manage backup retention too. Do not run a blanket media-table deletion: referenced files would be lost. Unfinished uploads older than 24 hours are automatically cleaned on the next upload; old login-limiter records can be pruned by the database owner.
- Backups contain private memories and can be large because they embed uploads. Store them securely. Prefer your own regular database backups/PITR options too; a browser JSON export is an extra safety copy, not a replacement for database backups.

## Troubleshooting

| Symptom                                         | Check                                                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “Cloud storage isn’t configured yet”            | Set all three runtime secrets with the required lengths, then redeploy.                                                                                                                           |
| “Database tables are missing”                   | Run `npm run db:migrate` against the exact database in the Pages runtime secret.                                                                                                                  |
| API returns HTML or the site asks for Functions | The deployment is static-only or `/api/*` is being redirected. Deploy from the repository root, with `functions/` and `_routes.json`. Do not add a wildcard SPA redirect that overrides `/api/*`. |
| Database unavailable                            | Check Neon project status, quotas, TLS connection string, and runtime bindings. The app keeps unsaved drafts and will not claim success.                                                          |
| Too many password attempts                      | Wait 15 minutes; the limiter is scoped to the trusted Cloudflare client IP and stores only an HMAC of it.                                                                                         |
| Saved pages not on another device               | Open the same deployment URL/database, unlock, and refresh. Check that you are using the intended Neon database; browser-only scrapbook storage is not supported.                                 |
| Large video fails                               | Try a smaller MP4/WebM and check Neon/Functions quotas. The server does not bypass platform limits.                                                                                               |

The repository has been designed and tested without production credentials. A live Neon connection and a live Cloudflare deployment still need to be verified after you supply your own secrets.
