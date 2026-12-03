/* V5.5: online-first only; retire legacy offline shell caches. */
'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('nclex-practice-')).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const r=event.request;if(r.method==='GET'&&new URL(r.url).origin===self.location.origin)event.respondWith(fetch(r,{cache:'no-store'}));});
