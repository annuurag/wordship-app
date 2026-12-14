// Manual release revision. Refresh the asset digest using scripts/revision.js.
const REVISION = '6c2a85e6d9c4';
const scope = self.registration?.scope || self.location.origin + '/';
const prefix = 'wordship:' + scope + ':';
const CACHE_NAME = prefix + REVISION;
const optional = ['./manifest.json','./icon-192.png','./icon-512.png','./drive.js'];

self.addEventListener('install', event => event.waitUntil((async()=>{
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(['./index.html']);
  await Promise.all(optional.map(async asset=>{
    try { await cache.addAll([asset]); }
    catch { console.warn('WORDSHIP offline asset missing',asset); }
  }));
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys = await caches.keys();
  await Promise.all(keys.filter(key=>key!==CACHE_NAME &&
    (key.startsWith(prefix) || key==='wordship-v2.1-1' || key==='wordship-old-cache'))
    .map(key=>caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('message',event=>{
  if(event.data?.type==='SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event=>{
  const req=event.request;
  if(!req || req.method!=='GET' || !req.url.startsWith(scope)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const url=new URL(req.url);
    const page=req.mode==='navigate' &&
      [new URL(scope).pathname,new URL('index.html',scope).pathname].includes(url.pathname);
    const hit=await cache.match(page?'./index.html':req);
    if(hit) return hit;
    try {
      const response=await fetch(req);
      if(response.ok && response.type==='basic' && optional.some(path=>new URL(path,scope).href===req.url)
         && !response.headers.get('content-type')?.includes('text/html'))
        await cache.put(req,response.clone()).catch(()=>{});
      return response;
    } catch { return Response.error(); }
  })());
});
