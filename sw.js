const C='ce-v2';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','index.html','manifest.json','icon-192.png','icon-512.png'])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
const put=x=>{if(x.ok||x.type==='opaque'){const k=x.clone();caches.open(C).then(c=>c.put(r,k))}return x};
if(new URL(r.url).origin===location.origin)e.respondWith(fetch(r).then(put).catch(()=>caches.match(r).then(h=>h||caches.match('index.html'))));
else e.respondWith(caches.match(r).then(h=>h||fetch(r).then(put)))});
