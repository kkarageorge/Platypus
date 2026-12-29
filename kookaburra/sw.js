/* Kookaburra moved to /Kookaburra/. This worker removes itself and its cache. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith("kookaburra-")).map(k=>caches.delete(k)))).then(()=>self.registration.unregister()))});
