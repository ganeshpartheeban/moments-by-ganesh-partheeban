# Stories wall

`/stories` (and `/ta/stories`) is a photo wall of Instagram stories that fills itself.

> **Token type.** The token generated from the app dashboard's "API setup with Unified login" is a *system-user* token (starts with `EAA`). It never expires and works only on `graph.facebook.com`; the collector detects this and skips refresh. Tokens from the Instagram-login flow start with `IG`, use `graph.instagram.com` and are refreshed automatically. `IG_GRAPH_HOST` overrides the host if ever needed.

## How it works

```
Instagram (live stories, 24 h)
   | hourly cron "0 * * * *"  -> scheduled() in src/server.ts
   v
src/server/stories-collector.ts
   | copies media into R2 bucket `moments-stories`, appends to index.json
   v
R2: index.json | token.json | media/<id>.jpg | media/<id>.mp4 + media/<id>-poster.jpg
   v
/stories      (SSR, loader reads index.json via a server function)
/stories/media/<file>   (streams from R2, immutable cache)
/stories/admin?key=...  (hide/show, run collector now)
/sitemap.xml  (page in both locales + one image entry per visible story)
```

- `index.json` entries: `{id, ts, kind: "image"|"video", w, h, hidden, src: "ig"|"archive", caption?}`.
- Collector ids are `ig-<instagram id>`, archive ids `archive-<unix timestamp>`.
- Videos are stored with their Instagram thumbnail as the poster; the wall shows the poster with a play glyph and the lightbox plays the video.
- The collector writes `index.json` once, last, so a partial failure never corrupts it. Hidden flags are never reset by a merge.
- Code: `src/lib/stories-core.ts` (pure helpers, JPEG size parser, merge), `src/server/stories-store.ts` (R2 or dev mock), `src/server/stories-collector.ts`, `src/lib/stories.functions.ts` (server functions), routes `stories.tsx`, `stories_.admin.tsx`, `stories_.media.$file.tsx`.
- The `STORIES` binding is read with `import("cloudflare:workers")`. `npm run dev` runs in Node, where that import fails, so the store falls back to `.stories-mock/` (gitignored). Create it with `node scripts/make-stories-mock.mjs`. In dev the admin key is `dev-key`.

The wall groups stories by week (Monday to Sunday, Indian time; `weekKey`/`weekRange`), newest first, with the current week labelled "This week". Each tile shows the post date and, when known, the place; the viewer shows the note under the date and a dimmer line with the capture date, phone, place and a Google Maps link when GPS exists (the editing app is stored but not shown). `PublicStory` carries `rot` and `meta` for this; `AdminItem` only `rot` and `place` to stay compact.

## One-time setup

1. Create the bucket (needs `npx wrangler login`):
   `npx wrangler r2 bucket create moments-stories`
2. Secrets (run from the repo, paste the value when asked):
   ```
   npx wrangler secret put IG_USER_ID
   npx wrangler secret put IG_ACCESS_TOKEN
   npx wrangler secret put STORIES_ADMIN_KEY
   ```
   `STORIES_ADMIN_KEY` is any long random string you choose; it is the `key` in the admin URL.
3. GitHub Actions deploy: the Cloudflare API token used by `.github/workflows/deploy.yml` needs the permission **Workers R2 Storage: Edit** (Read is not enough to deploy a worker that has an R2 binding on a fresh account), plus the existing Workers permissions. Without it the deploy fails when it tries to attach the `STORIES` binding.
4. Deploy as usual. The cron trigger is created from `wrangler.jsonc`.

## Meta (Instagram) steps for the owner

1. Go to developers.facebook.com, log in, **Create app**.
2. Choose the use case **Instagram** (API setup with Instagram login).
3. Open **Instagram > API setup with Instagram login**.
4. Add `@ganeshpartheeban` as an **Instagram Tester** (App roles > Roles > Add People > Instagram Testers).
5. In the Instagram app: **Settings > Website permissions > Apps and websites > Tester invites** and accept the invite.
6. Back in the Meta dashboard, **Generate token** for the account. Permission needed: `instagram_business_basic`.
7. Copy the long-lived token and the Instagram user ID shown there. These are `IG_ACCESS_TOKEN` and `IG_USER_ID`.

The account must be a Professional (Business or Creator) account.

### Token life

Long-lived tokens last 60 days. On its first run the collector copies `IG_ACCESS_TOKEN` into `token.json`; when the token is 45 days old it refreshes itself through `refresh_access_token` and stores the new one. The secret is only a bootstrap. If the cron ever logs `TOKEN EXPIRED OR INVALID` (for example the worker was off for 60 days), generate a new token, run `npx wrangler secret put IG_ACCESS_TOKEN` and delete `token.json` from the bucket (`npx wrangler r2 object delete moments-stories/token.json --remote`).

## Importing old stories (archive)

Instagram only exposes live stories (24 h) through the API. Older ones come from the data export.

1. Instagram > Settings > Accounts Center > Your information and permissions > **Download your information**.
2. Choose the account, **Export to device**, select **Stories** under Your Instagram activity (or everything), date range **All time**, format **JSON**, media quality High.
3. Download and unzip when the email arrives.
4. Try it first: `node scripts/import-ig-archive.mjs /path/to/unzipped --dry-run`
5. Test against the local mock: `node scripts/import-ig-archive.mjs /path/to/unzipped --local`
6. Real import (logged in with wrangler): `node scripts/import-ig-archive.mjs /path/to/unzipped`
7. Then add metadata: `node scripts/import-ig-meta.mjs /path/to/unzipped --geocode --captions` (same storage rules). Instagram strips camera EXIF from the files, so this reads what the export JSON still has: capture time (`meta.shot`, shown as "Shot …" when it differs from the post day), the phone derived from the firmware string (`meta.cam`), the editing app (`meta.app`), GPS on the few stories that carry it (`meta.lat/lng`, reverse-geocoded to "City, State" via Nominatim into `meta.place`; non-Indian hits are sticker artefacts and dropped) and, with `--captions`, the story's text sticker as the caption. Photo capture times are IST; video capture times come as UTC (`20260822T015712.000Z`) and both are handled. A capture time is kept only when it is more than an hour before posting (a few device clocks were wrong). Re-running is idempotent and only fills blanks: anything already in the index, including edits made in the admin, wins.

Extra flags: `--hidden` (import as hidden, approve later in the admin), `--since YYYYMM` / `--until YYYYMM` (month range), `--videos` (also import mp4 with a poster from macOS `qlmanage`; off by default). HEIC/HEIF is converted with macOS `sips`. Uploads run 6 at a time, progress prints every 50 items, Ctrl-C saves the index with what was done, and re-running skips items already in the index.
   Options: `--limit N` (newest N), `--dry-run`, `--local`.

The script reads `stories.json` (it looks in `your_instagram_activity/content/`, `content/`, `media/` and then searches), uploads images as `media/archive-<timestamp>.jpg`, and merges them into `index.json` without touching existing entries. Videos are skipped and counted (a poster frame needs ffmpeg; not implemented). Needs Node 22.18+.

## Curation

`https://<site>/stories/admin?key=<STORIES_ADMIN_KEY>` shows the same week-grouped wall as the public page, but with every story: hidden ones are faded and badged, videos carry their rotation, notes show a ✎. Weeks load progressively as you scroll. Filters: month chips (with visible/hidden counts), All / Visible only / Hidden only.

**Click a story to open the editor** (full screen: media on the left, fields on the right; ← → move along the wall, Esc closes). It offers Show on wall / Hide from wall, ⟲ ⟳ rotation, Location (suggestions from places already used), Note, Device, Posted date-time (IST; changes the week on the wall and re-sorts the index) and an optional Shot date-time. Save writes only the changed fields through `updateStories` (one index write). The wrong or missing key returns 404.

**Select many** (in the filter row, and as a floating button in the bottom corner so a new batch can start from anywhere in the wall) switches tiles to checkboxes. Pick tiles one by one, shift-click to pick the whole run since the previous pick, or use **Select week** in a week header; **Select all** takes the current filter. A pill fixed to the bottom of the screen shows the count wherever you are in the wall; **Edit…** opens a panel (Esc or Close ×) with Show / Hide, and controls to set or clear the **Location** and **Device** (suggestions from values already used; the hint shows what the selection holds now) and to **rotate** everything 90° left or right. Text fields are one index write via `updateStories`; rotation turns videos with one write per resulting angle and re-encodes images one at a time, with progress in the status line (a failure stops the loop and says how many were done). The selection stays after a field edit so several fields can be set in a row. With a month chosen, **Show all / Hide all in <month>** act on that month.

Hidden items disappear from the page, JSON-LD and sitemap immediately (the page loader is not cached on the server; the browser may hold the older list for about a minute). A change racing with the hourly cron in the same second could be overwritten; just redo it.

## Bulk notes

`node scripts/apply-notes.mjs <notes.json> [--dry-run] [--local] [--replace]` sets the note (caption) of many stories from a JSON object of `id → note`. By default it only fills stories that have no note; `--replace` also overwrites existing ones, and an empty string clears a note. Notes are trimmed and capped at `MAX_NOTE_LEN`. Storage access is the same as the importers (S3 env, else wrangler, else `--local` mock). On 2026-11-02 every story received a short poetic note written from its frame; the files used are kept outside git in `.stories-notes/`.

## Rotating a frame

Instagram sometimes delivers a story whose pixels are turned a quarter turn with no EXIF tag. In the admin, open the story and use **⟲** / **⟳**. The browser fetches the image, rotates it on a canvas, re-encodes JPEG (quality 0.92) and uploads it (FormData: `key`, `id`, `dir`, `file`) to the `rotateStory` server function, which overwrites `media/<id>.jpg`, updates `w`/`h` and bumps the item's `v`. Media URLs carry `?v=<v>` so the immutable cache is bypassed. Re-encoding is lossy; rotate as few times as possible. Landscape results span two columns on the wall.

Videos cannot be re-encoded in the browser, so the same buttons on a video store a **visual rotation** (`rot`: 90/180/270) in the index instead (`updateStories` with `rot`). The wall, the admin card and the viewer apply it with CSS (`rotatedFillStyle` / `RotatedMedia`), swapping width and height for the layout; the mp4 and its poster are untouched. Press the button until the clip is upright (four presses come back to 0).

## Limits (Workers free plan)

- 50 subrequests and 10 ms CPU per invocation. The collector budgets 44 fetches (stories list, optional token refresh, 1 per image, 2 per video) and takes at most 20 new stories per run; the rest are picked up next hour while still live. R2 reads and writes are binding calls, not counted as external subrequests.
- No image resizing happens in the Worker (not possible within 10 ms CPU). Originals are served as-is (Instagram stories are 1080x1920, roughly 150 to 300 KB). If the wall gets heavy, enable Cloudflare Image Transformations on the zone and serve `/cdn-cgi/image/width=400,quality=75/stories/media/<id>.jpg` for the thumbnails.
- Only live stories are collectable. If the cron is down for more than 24 h, those stories are lost (the archive import can recover them later).

## Privacy

Stories show clients and guests. Get consent before publishing faces, hide anything that was not cleared in the admin view, and remember that hiding does not delete the file from R2 (delete `media/<id>.*` and the index entry for a hard removal).

### Fast uploads via the S3 API

Set `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_ENDPOINT` (`https://<account-id>.r2.cloudflarestorage.com`) in the environment and the importer uploads directly to R2 with 16 parallel PUTs instead of spawning wrangler per object (about 80 items/s on the dry run versus 0.3/s through wrangler). Create the token in the dashboard under R2 → Manage R2 API Tokens, as an Account API token with Object Read & Write scoped to `moments-stories`.

## TV feed and visit numbers

`/tv-feed.json` is a read-only feed for the home TV board: image stories that are shown on the wall (no videos, nothing hidden), plus the site's visit numbers.

The visit numbers come from Google Analytics. The hourly cron calls `refreshVisits` (`src/server/visits.ts`), which asks the Analytics Data API for the website stream's sessions, in total and today, and stores them in R2 as `meta/visits.json`. It needs these Worker secrets and does nothing without them:

- `GA_PROPERTY_ID`: the numeric Analytics property ID.
- `GA_STREAM_ID`: the website's data stream ID. The property also holds an Android app, so this keeps the count to the website.
- `GA_SA_EMAIL` and `GA_SA_KEY`: a Google service account's email and PEM private key. The account needs the Viewer role on the property, and its Google Cloud project needs the "Google Analytics Data API" enabled.

The site itself only reports to Analytics when the build has `VITE_GA4_ID` set (a GitHub Actions secret).
