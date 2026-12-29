/* Rollback at /sw.js: retire only the installer and its public-code caches. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim();
 try{for(const key of await caches.keys())if(key.startsWith('healthstats-code-'))await caches.delete(key);}catch{}
 await self.registration.unregister();
})()));
