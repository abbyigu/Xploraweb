# Christmas 2026 gift — "Postcards to Future Memories"

Two private collections of 12 mystery date adventures (M01–M12 *The Art of Us*,
T01–T12 *Off the Slopes*). Each printed card has a QR code that opens a sealed
envelope, then the activity page. Couples share a private collection, a memory
journal with photos, and a memory book that unlocks at 12/12.

## What lives where

| Piece | Location |
|---|---|
| Canonical catalog (source of truth, verbatim from the handoff) | `gift-data/private/GoXplora_24_Adventures.json` — **git-ignored**: this repo is public and the catalog would spoil every surprise. Keep your own copy safe. |
| Tables, RLS, functions, private photo bucket | `supabase/gift/001_gift_schema.sql` |
| Seed (generated — `npm run gift:seed`) | `gift-data/private/002_gift_seed.sql` (git-ignored) |
| Admin queries (QR export, invites, resets) | `supabase/gift/003_gift_admin_queries.sql` |
| Rollback (destructive) | `supabase/gift/004_gift_rollback.sql` |
| Gift pages | `src/app/gift/` (routes `/g/:token`, `/gift`, `/gift/join/:invite`, `/gift/:collection`, `…/a/:id`, `…/journal/:id`, `…/book`) |
| QR generator | `scripts/gift/export-qr.mjs` (`npm run gift:qr`) |
| Security test | `npm run test:gift-sql` (44 checks, in-process Postgres; needs the private seed) |
| Local preview with sample data | `VITE_GIFT_DEMO=1 npm run dev`, then open `/g/M01` or `/gift/demo-art-of-us` (needs the private catalog; never in production builds) |
| Card photos | `gift-data/private/art/*.webp` + `gift-data/private/art-manifest.json` (git-ignored). Uploaded to the public `gift-art` bucket under unguessable names; the private seed links each to its adventure. Adventures without a photo show a drawn vignette. |

No new Vercel functions (the project is at the Hobby 12-function cap); no new
environment variables; no secrets in the repo.

## Security model (summary)

- A QR token (32 random hex) reveals **one** adventure, signed-out. It never
  grants journals or photos. A printed ID like `M07` alone does nothing.
- Collections/journals/photos need a signed-in member. Members join once via a
  private invite link; max 2 per collection.
- Editorial content is never readable directly — only via `gift_*` functions,
  and unopened envelopes expose only number + clue.
- Photos: private bucket `gift-photos`, member-only RLS, 1-hour signed URLs,
  JPEG/PNG/WebP ≤ 8 MB (the browser resizes to ≤ 2000 px first).
- Scans by an admin (`profiles.is_admin`) are **not counted** as opened.
- Gift paths are `noindex`, disallowed in robots.txt, excluded from GA, and
  redacted in Vercel Analytics/Speed Insights. The cookie banner is hidden there
  (GA never loads on gift pages).

## Go-live checklist

1. **Back up** — `./scripts/backup.sh` (see `docs/BACKUP_AND_ROLLBACK.md`).
2. **Merge the PR**, wait for the Vercel production deploy, and confirm
   `https://www.goxplora.ca/` and a few existing pages still work.
3. **Supabase → SQL editor**: run `supabase/gift/001_gift_schema.sql`, then `gift-data/private/002_gift_seed.sql`.
   The seed aborts if the result isn't exactly 24 adventures / 2 collections.
4. **Upload card photos**: Supabase → Storage → `gift-art` → upload every file in
   `gift-data/private/art/` (keep the file names exactly). Never put these in
   `public/` or the repo — each photo would spoil its outing.
   To change a photo later, replace it in the art folder and manifest, run
   `npm run gift:seed`, re-run the seed, and upload the file.
5. Make sure your own profile has `is_admin = true` so your test scans don't count.
6. **Supabase → Authentication → URL configuration**: Site URL should be
   `https://www.goxplora.ca`. If email confirmation is on, recipients confirm once
   and then reopen their invite link (the page tells them this).
7. **Export QR data**: run query 1 in `003_gift_admin_queries.sql`, download CSV
   as `gift-data/private/cards-export.csv` (git-ignored), then `npm run gift:qr`.
   It refuses to run unless all 24 IDs map to production `www.goxplora.ca/g/…` URLs.
8. **Test before printing**: open `gift-data/private/qr/cross-check.html`, scan
   every QR with a phone (signed in as admin → "Admin preview" banner), check the
   right adventure/theme appears. Then do one full test as a non-admin with a
   throwaway account, and afterwards run reset query 3.
9. **Print** with the QR PNG/SVG at ≥ 0.8 in (2 cm) square, black on white,
   keep the white quiet zone. Scan a printed proof.
10. **Invites**: run query 2 and send each couple its link (both partners use
   the same link). Optionally close invites (query 4) once both have joined.

## Adding the parents' collection (third collection, G01–G12)

The first 24 cards stay in `GoXplora_24_Adventures.json` (never edited). A second private file,
`gift-data/private/GoXplora_Good_Life.json`, holds the third collection; `npm run gift:seed` and
`npm run gift:qr` merge it automatically. Order in Supabase: run **`007_gift_third_collection.sql`** first
(widens the card-ID and theme checks, adds the optional `reveal_text` column), then the regenerated
`002_gift_seed.sql` (safe to re-run; existing tokens and invites never change). Then export the cards CSV
(query 1 in `003_gift_admin_queries.sql`) and run `node scripts/gift/export-qr.mjs --only G` to write just the
12 new QR codes to `gift-data/private/qr-G/` without touching the printed cards' files.

## Rollback

- **Code**: Vercel → Deployments → previous production deploy → *Instant
  Rollback*, or revert the merge commit. The gift is isolated to `/g` and
  `/gift`; other routes only gained analytics redaction and robots rules.
- **Data**: the gift tables are separate from all GoXplora tables. Re-running
  001/002 is safe. `004_gift_rollback.sql` removes everything (including the
  couples' journals and photos) — only for a full uninstall.

## Not included / known limits

- No map (no verified coordinates in the catalog); source links are shown instead.
- Memory book is a print-styled page — "Save as PDF" from the browser print dialog.
- Optional paper sound and French copy were left out of this MVP.
- Venue hours, prices and events are not live; the pages say so.
