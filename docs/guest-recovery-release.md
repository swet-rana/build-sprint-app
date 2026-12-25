# Guest recovery release — local only, not deployed

## Historical storage review

Reviewed tracked application source, not user records or report files.

| History | Original and online records | Browser records | Recovery |
| --- | --- | --- | --- |
| `71b2f80` | Static fictional demonstration only; real uploading did not exist | No saved user uploads | No real guest uploads to migrate |
| `459cc0d` | Convex storage original + `reports` row: sessionKey, storageId, name, contentType, size, uploadId | `health-history-upload-session`, 64 hexadecimal characters; no persistent original cache | Explicit same-browser attachment, authenticated original open |
| `7a43fa6` and later report-list changes | Same originals/key, added serial, details, contentHash, optional deleted flag and later pageCount | Selection IDs under `health-history-analysis-reports`; until the cache change, results held in tab memory | Same attachment; optional fields can be absent; intentionally deleted reports stay excluded |
| `43a8121`, `c95064f` | `evaluationRuns`, scan/output files associated by report IDs/sessionKey | IndexedDB `healthstats-evaluation-retries` version 1 / `pending`: jobs without ownerId, completed outputJson drafts awaiting save | Safely attach related online rows only when every source report is owned; export unfinished browser drafts without erasing them |
| `235494c` | Online originals unchanged | IndexedDB `healthstats-report-cache` version 1 / `reports`; scope JSON `[site, sessionKey]`; separate `original` Blob and `reading` entries; identity JSON `[id, contentHash-or-null, name, size, contentType, uploadedAt-or-null]` | Original download + reading/draft export; stale reading versions do not need to parse to preserve a backup |
| `843341d`, `79c7188`, `c62ca14` | `visionReadings` and later scheduled `visionJobs`, keyed to report IDs/sessionKey | Pending reading reference `healthstats-pending-vision:<cloud URL>:<sessionKey>`; selection IDs | Attach related owned-only rows and preserve/export pending references; no fresh AI reading during recovery |
| `c1c4b38`, `14bb3fa` | ownerId introduced; automatic browser claim ran on login | Owner-scoped cache JSON `[site, sessionKey, ownerId]`; older unowned cache still possible | Current owner's reports remain available; never reassign another account's reports; replace automatic claims with explicit review |
| `600fa98`, `d44f639` | Original storage IDs rotated; filePrivacyCopies maps old IDs to replacements | Older cache identity may remain | Verify/open through existing currentFile/privateBlob resolution; no new rotation |

## Limits: do not promise recovery when bytes or access are missing

- The original browser, browser profile, site address, and browser key are needed for automatic discovery of unowned online records. If the key was cleared, the account cannot safely guess who owns those records.
- Files that exist only in a matching browser cache are offered as downloads, not claimed to be saved online. Download and upload them to the signed-in account; keep the browser copy until checked.
- If the browser key was cleared but old caches remain under another key, this release does not search or claim that old scope. This needs a separately approved recovery flow.
- Files held only in tab memory, never successfully uploaded/cached, cannot survive a closed tab. Prior versions could remove obsolete cache entries; missing bytes cannot be reconstructed.
- Other accounts' records and intentionally deleted reports stay excluded. Shared-device selection is explicit; no silent transfer.
- Browser-only drafts/readings are downloadable backups, not automatically imported into the summary or replayed as a new AI request.
- A record with a missing/invalid online file cannot receive successful attachment confirmation. Existing browser bytes are preserved.

## Exact new production behavior if approved later

1. Guest recovery prompt at the old site; explicit report selection and permission after sign-up/sign-in.
2. Ownership attachment of selected legacy reports and safe related evaluation/scan rows. Prior automatic browser claims become a no-op for older clients.
3. Authenticated original download and actual PDF/image opening before a successful attachment message; byte comparison where a browser original is available.
4. Original, reading and summary-draft downloads from matching browser backups; stop automatic cache deletion on account/list changes.
5. Prepared `healthstats.in` note linking back to the old address. No redirect/address changes.
6. Correct PDF worker URL handling in the original-report viewer, preserving its rendering/highlight behavior.
7. Reports sign-in reminders hidden while signed in.

The demo button/module/sample files are excluded from the production frontend build. The local-only fixture functions refuse cloud deployment URLs even if the demo flag is set. They cannot create production samples.

No new font/package upgrades (those are already live), account deletion, manifest/service worker/install changes, reading logic, caps, AI changes, Cloudflare/Google settings, file migration or DNS change is part of this release.

## Rollback, only if separately authorized

Redeploy the previous frontend artifact and revert guest recovery endpoints/UI/cache/footer/viewer changes. Keep the compatibility `ownership.claimBrowser` endpoint as a signed-in no-op rather than restoring silent shared-device claiming. Existing signed-in uploads and already confirmed attachments remain owned and accessible. Never erase browser copies, detach records, delete files, or reverse existing ownership/private-file protections as part of rollback. No schema or bulk data migration needs undoing. Do not restore an older unsafe authentication/privacy implementation. Deployment still requires a separate explicit approval; nothing has been deployed by this work.

## Verification for this local release

- `npm test`: 325 tests passed, 0 failed; includes fresh production-build scanning and the signed-in Reports reminder check.
- `npm run check` and `npm run build`: passed. Existing large-chunk warning remains; no new build failure.
- Chrome browser checks: 12 passed, 0 failed across historical, isolation, failed-save and recovery-limit cases. Six historical storage scenarios, each sign-up → explicit attachment → refresh → open both originals; online PDF bytes match generated originals. Images decode and render. Scheduled derived records are owned after confirmation; existing caches/drafts remain.
- Chrome: forced opening failure does not claim success; retry succeeds; another fictional account receives Not found for both files.
- Chrome: browser-only original downloads byte-for-byte, manual signed-in upload survives refresh and opens, and the cached original remains. Lost browser key does not cause a guessed transfer or delete the hidden online files.
- Historical browser tests use the old-site recovery branch at localhost with local Convex. A fully intercepted old-domain browser simulation was blocked by Chrome's local-network protection; it was stopped. No claim is made of a live old-domain recovery test, and production user data was not accessed.

## Files in the guest-only change

Runtime: `convex/guestRecovery.ts`, compatibility change in `convex/ownership.ts`, generated `convex/_generated/api.d.ts`; `src/guest-recovery.jsx`, `src/guest-recovery-data.js`, `src/guest-file-check.js`, `src/guest-recovery.css`, `src/pdf-library.js`; changes in `src/profile.jsx`, `src/main.js`, `src/report-cache.js`, `src/report-viewer.js`, `src/uploads.js`, `src/analysis.js` (local HTTP endpoint override, production default unchanged).

Local-only tooling: `convex/guestRecoveryLocal.ts`, `src/guest-recovery-demo.js` (excluded from production frontend, backend functions fail closed outside a loopback server).

Checks/documentation: `tests/guest-recovery.test.mjs`, `tests/guest-production-build.test.mjs`, `tests/guest-recovery.browser.mjs`, `tests/guest-history.browser.mjs`, `tests/guest-history-limits.browser.mjs`, updated ownership/cache/Reports tests, and this note. No test PDF fixture is copied into public assets.

Do not include generated local configuration, local database/storage, node_modules symlink, temporary diagnostic output, root workspace account-delete/PWA work, or tooling-generated AGENTS/CLAUDE files. Package/font differences against the older git base merely reproduce the version already live; they are not additional release changes.

The current `dist` is a local verification build pointing at the loopback test backend; it is not a deployable production artifact. An approved release must be rebuilt with production addresses from the guest-only source change. Local auth/backend settings must not be copied into production.

## Approved production release / rollback reference

Pre-release source: `c1b80f9` on `release/before-guest-protection`. Rebuilding it with the production backend reproduced the live entry files exactly: `/assets/index-9b6a28639761f56d.js` and `/assets/index-c25c4c1258fb14b1.css`.

`healthstats.in` returned HTTP 301 to `https://zealous-kiwi-423.convex.site/` before release. The recovery-link note renders only when the final page hostname is `healthstats.in`, so it remains hidden during this redirect. No switch flag, DNS, Google, or Cloudflare change is included.

Exact frontend undo, only when separately requested:

```sh
cd /Users/swetrana/build-sprint-app/.release-worktrees/guest-protection
git switch release/before-guest-protection
npm run deploy -- --skip-convex
```

This rebuilds the matching previous frontend using the normal hosting command. `--skip-convex` preserves the ownership/privacy backend and the compatibility no-op, so rollback does not restore silent guest claiming or move/delete any report. Already attached records stay owned. Use the release branch again before a later guest-protection redeploy.
