# Installable HealthStats: prepared release, not deployed

## Scope

Branch `prepare/installable-app` starts at live release `5e83cc9`.
Only installation metadata, logo icons, service worker, update notice, build plugin,
checks and these notes are added. Account deletion is excluded. Existing guest
protection, authentication, private files, report reading and summaries are unchanged.
No Cloudflare, Google, hosted Convex settings or real user data were changed.

Installation metadata and worker registration are enabled only when the secure
page origin is exactly `https://healthstats.in`. The old
`https://zealous-kiwi-423.convex.site` stays a normal working guest website; it
neither redirects nor registers this service worker. Shared HTML has no manifest
or Apple standalone tags. Those are inserted only on the primary address.

Browsers control their own menus: Safari 26 can save ANY website as a Home Screen
web app. We can withhold HealthStats's branded install metadata on the old site,
but cannot disable Safari's manual Add to Home Screen option.

## Installation and updates

Manifest uses `standalone`, root scope, root start URL, and root app id. The clock
and battery remain visible on phones. Icons are made from the existing logo:
192px, 512px, maskable 512px, Apple touch 180px and favicon 32px. The original
brand artwork is unchanged.

On iPhone: open https://healthstats.in in Safari, Share, Add to Home Screen, Add.
On Android: open that address in Chrome, menu, Install app (or Add to Home screen),
Install. On desktop Chrome: open that address, use its install button/menu.
Do not install from the old address. Internet access is required to use reports.

The build inserts an exact allowlist of the application's own JavaScript, CSS
and fonts. No HTML/navigation, images, PDFs, report/summary endpoints, sign-in,
query-string URLs or cross-origin Convex traffic can enter this worker cache.
Credentials and extra request headers are stripped from public-asset fetches.
Only successful public code/style/font responses are stored, never private,
no-store, redirected, JSON or error responses. Existing app-managed report
backups and authentication storage are unchanged; those are separate from this
service worker's Cache Storage.

Worker registration uses updateViaCache=none. It checks on start, foregrounding
and hourly while visible. Every changed code/style/font/manifest/template build
gets a new worker version. A waiting release offers “Reload update”; no forced
refresh interrupts an upload or reading. Accepting loads the new release. A
fresh online launch also receives current HTML because no HTML is cached. The
Cloudflare Worker already marks the manifest and sw.js no-store; no proxy change
is necessary.

## Verification and limitations

The unchanged Cloudflare proxy source was run locally with an isolated local
Convex runtime and fictional data only. The production static-hosting MIME map
includes .webmanifest and JavaScript; local proxy responses were checked for
correct MIME types and no-store on sw.js.

`tests/install-app.browser.mjs` exports `checkInstallApp(browser,{origin,setRelease})`
for a local fixture server. The fixture serves compiled release A, changed release
B and rollback R through the same proxy. It also serves a bundled installer test
entry under /__test/, which is NOT in public/ or the production build. A location
facade activates the exact main-host installer on loopback; actual production
origin gating is separately tested. A persistent Chrome profile is required:
incognito profiles cannot install apps. Browser checks cover manifest/icons,
Chrome installability, fictional signup/upload/private file opening and byte
identity, code-only Cache Storage, an accepted update, and retirement rollback
while preserving sign-in and the report. The fixture aborts non-loopback browser
requests. No local Google provider is configured or simulated.

Google's existing return helper still returns the starting origin's /#profile;
healthstats.in/#profile lies within installed scope. The manifest requests
navigate-existing on browsers that support it. This is not proof that a phone OS
will reopen an installed window. The full Google redirect/cookie/session handoff
on a real iPhone and Android phone can only be checked after the prepared files
are served securely on the actual origin. No real-phone installed Google check
has been claimed. iPhone installed apps can have storage separate from Safari;
a person may need to sign in inside the installed app. Online account-owned
reports remain available; browser-only guest copies remain at their original
address/browser and should be protected before switching apps.

Before broad release, on each real phone: install from healthstats.in, launch the
icon, start Google sign-in there, finish it, verify return to the app, open a
fictional saved report, close/reopen the icon and open it again. Confirm that a
waiting update is offered and that accepting it preserves sign-in. Existing
browser sign-in alone is not this device test.

## Undo, including installed users

Prepared rollback branch `rollback/installable-app`, commit `63e37c2`, is live
base 5e83cc9 PLUS a retirement worker at /sw.js. It contains no account deletion
or installer UI/metadata. Do not deploy a plain base checkout alone: a missing
worker URL could leave previously installed workers running.

If a release is later approved and an undo becomes necessary, use the existing
production-configured release checkout (not this local-test checkout), then:

    git switch --detach 63e37c2
    npm run deploy

Confirm any production prompt names zealous-kiwi-423. Leave Cloudflare, Google and
Convex settings as they are. Keep the retirement /sw.js reachable and no-store.
On the next online worker update it takes control, removes ONLY healthstats-code-
Cache Storage caches and unregisters itself. Offline/closed apps cannot receive
an instant update; reopen online/refresh to receive it. Existing desktop/phone
icons can remain and open the current online site. The OS may keep its installed
window/icon presentation until the user removes it manually.

Never clear website data, IndexedDB, localStorage or auth tokens as a rollback
step. The tested rollback leaves sign-in, report backups and guest copies intact.
Uninstalling is optional and should wait until any browser-only reports are
backed up or confirmed saved online.

## Local checks recorded

- Full unit suite: 343 passed, 0 failed.
- Type check passed; production dependency audit: 0 vulnerabilities.
- Full dependency audit: FAIL, one high-severity parse5 8.0.1 finding in the
  jsdom development-test dependency (GHSA-wp8c-jm64-5g84). Package versions were
  not changed as part of installation preparation. This finding remains open.
- Browser/proxy checks: 4 passed, 0 failed (manifest/installability, fictional
  report/privacy, update, rollback).
- App and rollback builds passed. Existing large-chunk warning remains.
- No deployment performed. Physical iPhone/Android Google return remains untested.

## Browser references

- https://developer.apple.com/videos/play/wwdc2023/10120/
- https://webkit.org/blog/17333/
- https://developer.chrome.com/docs/web-platform/launch-handler
- https://web.dev/articles/service-worker-lifecycle
