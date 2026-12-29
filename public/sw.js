/* Network-only in development. The build inserts an exact public-file allowlist. */
const STATIC_ASSETS = /* BUILD_ASSETS */ [];
const CACHE_NAME = 'healthstats-code-BUILD_VERSION';
const ALLOWED = new Set(STATIC_ASSETS.map(path => new URL(path, self.location.origin).href));
self.addEventListener('install', event => event.waitUntil(Promise.resolve()));
self.addEventListener('message', event => {if(event.data?.type==='HEALTHSTATS_ACTIVATE_UPDATE')void self.skipWaiting();});
self.addEventListener('activate', event => event.waitUntil((async () => {
 try {
  for (const key of await caches.keys()) if (key.startsWith('healthstats-code-') && key !== CACHE_NAME) await caches.delete(key);
 } catch { /* Cache restrictions must not prevent online use. */ }
 await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
 const request = event.request, url = new URL(request.url);
 // No navigation, API, report, auth, query-string, cross-origin or arbitrary
 // file requests are intercepted. There is no runtime health-data cache.
 if (request.method !== 'GET' || request.mode === 'navigate' || (request.headers.has('authorization') || request.headers.has('cookie')) || url.origin !== self.location.origin || url.search || !ALLOWED.has(url.href)) return;
 event.respondWith((async () => {
  let cache;
  try { cache = await caches.open(CACHE_NAME); } catch { /* Storage may be unavailable. */ }
  try {
   const response = await fetch(new Request(request.url, {method:'GET',credentials:'omit',cache:'no-cache'}));
   const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
   const expected = url.pathname.endsWith('.js') ? ['text/javascript', 'application/javascript'] : url.pathname.endsWith('.css') ? ['text/css'] : ['font/woff2', 'font/woff', 'application/font-woff'];
   if (cache && response.status===200 && !response.redirected && expected.includes(type) && !/private|no-store/i.test(response.headers.get('cache-control') || '')) {
    // Cache failure must never turn a successful network response into an error.
    await cache.put(request.url, response.clone()).catch(() => {});
   }
   return response;
  } catch (error) {
   const saved = cache ? await cache.match(request.url).catch(() => undefined) : undefined;
   if (saved) return saved;
   throw error;
  }
 })());
});
