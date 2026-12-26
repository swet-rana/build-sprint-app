# Prepared Cloudflare route — nothing switched

Branch: `prepare/cloudflare-proxy`, based on live guest release `1b4faaf`.

## What is built

`cloudflare/src/worker.js` is a small streaming forwarder, not a new database or a browser service worker. It requests app pages/assets and authenticated file endpoints from `https://zealous-kiwi-423.convex.site`. Convex still stores all records/files and handles password/Google sign-in, actions and realtime queries through its existing `.convex.cloud` connection. Uploaded PDFs and opened originals use the new site's same-origin file routes. No reading logic, models, counts, caps or report storage are changed.

Worker settings contain no secrets, account ID or live routes. The worker only serves `healthstats.in` (plus a strictly local test mode). It never redirects the old Convex site. HTTP upgrades to HTTPS on the same hostname. Authentication navigation is kept on the existing Convex callback host so OAuth state cookies aren't split between hosts.

`convex/auth.ts` now validates Google return destinations using exact origins. The frontend supplies its starting origin; both `https://healthstats.in` and the old Convex address are accepted. Legacy relative `/#profile` still returns to the unchanged `SITE_URL`, which remains the old address. Unknown sites, credential-bearing URLs, lookalike domains and protocol-relative URLs are rejected with a generic error. The old site's browser key/auth namespace and file endpoint remain unchanged.

The existing guest-recovery link is rendered only when the browser's hostname is `healthstats.in`. It stays absent on the old site. During today's 301, the app still runs at the old hostname, so the link is hidden until the address switch.

## Privacy / caches

- Worker `fetch` uses `cache: no-store` and never uses the Cache API, KV, R2, D1, Durable Objects or request-body logging.
- Worker caching and observability are disabled in the configuration. No Google, Convex or Cloudflare credentials are put in it.
- Reports, uploads, account/auth routes, summary outputs, errors and HTML receive `private, no-store` plus CDN no-store headers. Even an upstream public-cache header cannot make those responses cacheable.
- Only anonymous GET/HEAD requests for content-hashed public assets with a matching code/font/image content type may retain a browser cache. Requests with cookies, authorization, query strings, non-200 status or Set-Cookie do not qualify. Edge caching remains disabled for those assets too.
- Existing explicit per-account browser report backups remain unchanged; this is separate from Cloudflare caching. They are not uploaded or cleared by this change.
- Local tests use a new loopback-only Convex emulator, not hosted dev/prod. Local environment setup does not change any hosted Convex settings.

## Local checks and limits

The real Worker runs in Wrangler's local workerd runtime at `http://127.0.0.1:8787`. The frontend source server is `http://127.0.0.1:5191`; fake accounts/data use local Convex ports 3220/3221. Local-only settings live in ignored files; never copy them into production.

Browser checks: fictional sign-up; PDF upload; refresh; opening the original; exact file-byte comparison; sign-out refusal; fresh-browser password sign-in; second-account denial; no-store headers on upload/original/error responses; old-site local equivalent remains open with no redirect or migration notice. No real reports are used.

Google's real account-consent/callback flow has NOT been run. Tests cover the return-address function and its exact-host restrictions. Real Google account return behavior on both public origins, Safari/WhatsApp browser cookie handling, live Cloudflare route/certificate behavior and existing cached 301s require an approved public staging check or the final switch. Local work cannot prove those.

App installation/account deletion are excluded. No service worker or manifest is added. The new Wrangler dependency is isolated under `cloudflare/`, not the application runtime.

## Price and free limits

The Cloudflare Workers Free plan is $0/month, with 100,000 requests/day across the account and 10 ms CPU per invocation. The daily request counter resets at 00:00 UTC (05:30 IST). Network wait is not CPU time. If the free request cap is reached, a fail-closed route returns error 1027; the old Convex address remains available separately. Existing Convex costs and limits do not change. No paid plan is selected by this preparation.

Sources checked December 26, 2026:
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/configuration/routing/routes/
- https://developers.cloudflare.com/workers/cache/configuration/
- https://developers.cloudflare.com/workers/runtime-apis/request/
- https://labs.convex.dev/auth/api_reference/server
- https://labs.convex.dev/auth/config/oauth/google

## Future clicks, in order — DO NOT DO THESE UNTIL THE SWITCH IS APPROVED

I cannot see the account's dashboard, so the exact existing redirect rule name/type is not known. Do not disable a guessed rule. Cloudflare currently documents both a dedicated Domains tab and the older Settings > Domains & Routes controls; they refer to the same route controls.

### 1. Record today's setup (read-only)

1. Cloudflare dashboard > select **healthstats.in** > **DNS > Records**. Record BOTH the apex/root and www records: type, target and proxy state. Leave it unchanged. This plan uses a Worker Route over the existing proxied record, not a Custom Domain/DNS replacement. If it isn't proxied, stop and review rather than guessing.
2. Open **Rules > Overview / Redirect Rules**. Find the active 301 rule(s) sending healthstats.in AND www.healthstats.in to the old Convex site. Record whether one shared rule covers both names or whether they have separate rules. Open it and save its name, condition, target, query-string behavior and position. If absent, look in **Rules > Page Rules**, then the account's **Bulk Redirects**. Keep every existing redirect enabled during this app-only release. Do not alter unrelated HTTPS rules.
3. Open **Rules > Cache Rules** and record existing rules/order. No changes yet.
4. Google Cloud console > choose the existing HealthStats project > **Google Auth Platform > Clients** > select the existing Web application client. Record its allowed origins and redirect URIs, without revealing/copying the client secret.

Undo: none; these steps only inspect settings.

### 2. Publish the prepared compatible application first (separate future approval)

The developer must run the project's normal `npm run deploy` from THIS prepared branch before connecting the Worker. This publishes the return-origin allowlist and same-origin file selection while the 301 still sends everyone to the old site. Keep `SITE_URL`, `CONVEX_SITE_URL`, existing Google ID/secret and storage unchanged. No environment changes or record migration are required. Verify Google sign-in still returns an old-address visitor to that old address, with their existing guest browser key preserved.

Undo: restore guest release `1b4faaf` with the normal deployment workflow, only after routing new-domain traffic back to the old address. Do not detach/delete any reports or revert ownership/private-file protections. No application/data rollback is necessary merely to undo a Cloudflare route.

### 3. Add the new front-end origin in Google; preserve the callback

1. Google Cloud > existing project > **Google Auth Platform > Clients** > existing Web application client.
2. Under **Authorized JavaScript origins**, choose **Add URI** and enter `https://healthstats.in` if it is absent. Keep the existing `https://zealous-kiwi-423.convex.site` origin and any legitimate current entries. This is a front-end registration; the app's server-based flow still uses the existing backend callback.
3. Under **Authorized redirect URIs**, keep `https://zealous-kiwi-423.convex.site/api/auth/callback/google` exactly. Do NOT replace it with a healthstats.in callback, do not create a new client, and do not rotate credentials.
4. Click **Save**. If healthstats.in is already listed, nothing needs changing. If Google requests domain verification or a branding review, complete that before cutover; do not guess or change requested scopes.

Undo: remove ONLY the new origin if this step added it and click Save. Preserve the old callback/client. After any rollback, check old-address Google sign-in again.

### 4. Create the unbound Worker

1. Cloudflare account > **Workers & Pages > Create application > Start with Hello World > Get started**.
2. Name it **healthstats-origin-proxy**, select **Deploy**. Do not attach healthstats.in yet. This creates an unused Worker, not a change to the live site.
3. Open **Edit code**. Replace the template with the complete `cloudflare/src/worker.js` from this branch. Click **Deploy**.
4. Open **Settings > Variables and Secrets > Add**: type **Text**, name **UPSTREAM_ORIGIN**, value `https://zealous-kiwi-423.convex.site`; save/deploy. Do NOT add `LOCAL_TEST` or `LOCAL_HTTP_ORIGIN`. No secrets are needed.
5. In **Settings > Observability**, keep **Workers Logs** and **Traces** disabled. Do not enable Workers Caching; the prepared config has it disabled. The checked-in `cloudflare/wrangler.jsonc` explicitly sets these off if the developer later deploys that config instead of using the editor.
6. Open **Domains** (or **Settings > Domains & Routes**). Disable the worker's **workers.dev** endpoint and **Preview URLs**. No domain route is attached yet.

Undo: because it is still unbound, delete the unused Worker from **Settings > Delete Worker**. No app, DNS or user data is affected. Do not create a Pages project or add databases/storage/bindings.

### 5. Add the privacy bypass rule

1. Website **healthstats.in > Rules > Cache Rules > Create rule**.
2. Name: **HealthStats privacy bypass**.
3. **Custom filter expression > Edit expression**: `(http.host eq "healthstats.in")`.
4. Under **Cache eligibility**, select **Bypass cache**. Do not select Eligible for cache, Cache Everything, a custom cache key or an override that ignores origin headers.
5. Under **Place at**, choose **Last**, then **Deploy**. Last is important because the last matching cache setting wins. Leave other rule order intact.

Undo: disable/delete only **HealthStats privacy bypass**. Preserve it while any Worker-based medical traffic is active; normally remove it only after traffic has been routed back to the old address.

### 6. Attach the Worker route, with the old redirect still enabled

1. **Workers & Pages > healthstats-origin-proxy > Settings > Domains & Routes > Add > Route** (or the dedicated **Domains > Add > Route** screen).
2. Zone: **healthstats.in**. Route pattern: **healthstats.in/** followed by `*` — exactly `healthstats.in/*`.
3. Select **Fail closed** when asked about failure behavior. Select **Add route**. Do not choose a route on the old Convex address, a wildcard zone, or a Custom Domain that replaces DNS.
4. Confirm the existing 301 is still on. It continues to win until the final cutover. Do not assume a workers.dev test proves healthstats.in routing.

Undo: remove just `healthstats.in/*` in the same Domains/Routes screen. The still-enabled original 301 continues working. Do not touch DNS.

### 7a. Future cutover only: make www canonical, preserving the rest of the link

Today both `healthstats.in` and `www.healthstats.in` send visitors to the old Convex address. This app-only publication does NOT change either redirect. At the later approved switch, www must redirect to `https://healthstats.in`, retaining its path and query. Do not attach the Worker to www.

Exact future clicks:

1. Cloudflare dashboard > **healthstats.in > Rules > Redirect Rules > Create rule** (or **Rules > Overview > Create rule > Redirect Rule**).
2. Rule name: **HealthStats www to main address**.
3. Under **When incoming requests match**, choose **Custom filter expression > Edit expression** and enter `(http.host eq "www.healthstats.in")`. This covers HTTP and HTTPS for www, not the main hostname.
4. Under **Then**, choose **Dynamic** for the target URL. Enter `concat("https://healthstats.in", raw.http.request.uri.path)`. The raw path keeps the original encoded path rather than a rewritten path. Set **Status code: 301** and **Preserve query string: Enabled**. Do not add a query string or fragment to the target expression.
5. Set **Place at: First**, ahead of any broad/shared old redirect that also matches www. Redirect rules use the first matching action. Click **Deploy** only during the separately approved switch. If an existing www-only rule is edited instead, record its old action first and keep an exact restoration copy; creating this distinct named rule is the preferred reversible approach.
6. Leave the original www/shared rule saved, not deleted. If the old rule is shared between www and the apex, the new www rule must be active first before disabling that shared rule in step 7b. If the old www rule is separate, it may remain enabled below the new rule so it is immediately available for undo.
7. Confirm `https://www.healthstats.in/reports?tab=pdf` produces a 301 whose Location is `https://healthstats.in/reports?tab=pdf`. Also test `/a%2Fb?x=%2B&x=2`. The browser carries a fragment such as `#profile` itself; fragments never reach Cloudflare, and a Location without a replacement fragment preserves it. Once the main redirect is off, www must end on the main app rather than the old address.

Undo clicks: **Rules > Redirect Rules** > re-enable the saved original apex/www rule(s), including the shared rule if applicable; then toggle ONLY **HealthStats www to main address** **Off** (or remove that new rule). This restores today's www-to-old-address behavior. If you edited an existing rule rather than creating the new one, restore its recorded original target, condition, query behavior and position instead. Preserve DNS, reports, accounts and browser data. Browser-cached 301s may persist; use a fresh private window/query for verification, not a site-data wipe.

Reference: https://developers.cloudflare.com/fundamentals/manage-domains/redirect-domain/ and the raw-field reference https://developers.cloudflare.com/ruleset-engine/rules-language/fields/reference/raw.http.request.uri.path/

### 7b. Final cutover: disable only the recorded main-address 301

1. Return to the main-address redirect rule recorded in step 1, after the new www-specific rule is active. If it is shared with www, verify the new www rule is above it first.
2. Toggle that one rule **Off** (or Disable). Save/apply if requested. Do not delete it.
3. Open `https://healthstats.in/?switch-check=1` in a fresh private browser. The address must remain healthstats.in and the app must render. The old Convex address must still open directly without redirect. Confirm www now forwards to the main address, preserving the path and query, without ending on the old site.
4. Test Google sign-in starting separately from each address; each must return to the SAME starting address. Test email sign-in, a fictional upload, refresh, open original and sign-out on healthstats.in. Confirm private responses use no-store. Confirm the migration note is present only on healthstats.in. Repeat on iPhone Safari/WhatsApp browser.
5. Check Worker Requests/CPU analytics against the Free plan. Do not enable payload logging or paste real medical data to diagnose a failure.

Undo immediately if any acceptance check fails: turn the saved apex/www 301 rule(s) back **On**, disable the new www-to-main rule, then remove `healthstats.in/*` from the Worker's routes. Keep the old address running and leave account ownership/files/browser data intact. Remove the new cache rule and Google origin only after traffic is safely back on the old address. No report migration/reversal is part of undo.

## Browsers that remember the 301

A saved browser redirect can send someone to the old address before the Worker receives a request; no Worker can undo a request it never receives. That is why the old address remains open.

- Guests must use the SAME original browser at the old address, explicitly attach their reports, and wait for verified saved/opened confirmation. Download any browser-only files/drafts first. Do not clear site data, cookies or localStorage to fix a redirect.
- Then try a fresh query URL such as `https://healthstats.in/?open=new-address-1` or a private window. A different query may avoid the cached redirect, but is not guaranteed across browsers.
- A private window has none of the original guest browser keys; sign in only after the old browser has attached the files. Existing signed-in users may need to sign in again on the new address because browser storage is separate by address; their account-owned online reports remain available.
- If it still redirects, keep using the old address and ask for a browser-specific CACHE-ONLY check. Never clear Safari Website Data as a shortcut. There is no forced transfer of browser-only files or automatic deletion of the old copy.

## Final local verification result

- Application suite: 333 passed, 0 failed; type check passed; application dependency audit: 0 vulnerabilities.
- Wrangler local runtime and four end-to-end browser checks passed. Worker tool dependency audit: 0 vulnerabilities.
- Application build passed; its existing large-chunk warning remains.
- No hosted deployment, Cloudflare account setting, Google setting or hosted Convex setting was changed. No real medical records were opened or modified.
- Source changes: Worker/config/tooling, strict sign-in return helper and callback, same-origin file-endpoint selection, production-origin CORS allowance, tests and this plan. No database/schema, report-reading, account-delete or installation changes.

## Approved app-only publication scope

Only the compatible application code is approved for publication at this stage. Both existing 301s stay on; no Worker is deployed or bound, and no Google/Cloudflare settings are changed. Source rollback for this app-only publication is guest release `1b4faaf`, with its ownership, private-file and guest-protection code intact. The future switch steps above remain unapproved.
