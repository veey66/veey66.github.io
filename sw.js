/* DuitMate service worker: offline shell + runtime cache */
const CACHE="duitmate-v114";
const SHELL=["/","/pay.html","/changelog.html","/promo.html","/academy.html","/manifest.json","/icon-192.png","/icon-512.png"];
self.addEventListener("install",e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:"reload"})))).catch(()=>{}));
  self.skipWaiting();
});
self.addEventListener("activate",e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  const url=new URL(e.request.url);
  if(url.origin!==location.origin)return;                 // Supabase & API: jangan di-cache
  if(e.request.headers.has("pragma")||e.request.headers.get("cache-control")==="no-cache")return;
  if(e.request.mode==="navigate"){
    e.respondWith(fetch(e.request).then(res=>{const cl=res.clone();caches.open(CACHE).then(c=>c.put("/",cl));return res}).catch(()=>caches.match("/")));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(hit=>{
      const net=fetch(e.request).then(res=>{
        if(res&&res.status===200&&res.type==="basic"){
          const cl=res.clone();caches.open(CACHE).then(c=>c.put(e.request,cl));
        }
        return res;
      }).catch(()=>hit);
      return hit||net;
    })
  );
});
self.addEventListener("message",e=>{if(e.data==="skipWaiting")self.skipWaiting()});
