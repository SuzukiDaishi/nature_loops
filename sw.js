// web.ps1 fills these values from the packaged static files, including the audio engine.
const revision='242AADF93E995FFB4A99';
const files=["index.html","style.css","app.js","engine.js","deck.js","effects.js","mark.svg","install.js","manifest.webmanifest","icon-192.png","icon-512.png","maskable-512.png","touch-180.png","nature.wasm","NOTICE.txt"];
const scope=self.registration.scope;
const prefix='nature-loops:'+scope+':';
const name=prefix+revision;
const urls=new Set(files.map(file=>new URL(file,scope).href));

self.addEventListener('install',event=>{
  // Activate a new release only after every file is available and the previous
  // app windows have closed. Never interrupt a session to install an update.
  event.waitUntil((async()=>{
    const cache=await caches.open(name);
    await cache.addAll([...urls].map(url=>new Request(url+'?build='+revision,{cache:'reload'})));
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const old=(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==name);
    await Promise.all(old.map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  url.search='';url.hash='';
  const target=url.href===scope?scope+'index.html':url.href;
  // No runtime cache. Imported audio, recordings and other GitHub Pages
  // projects sharing this origin are all outside this allowlist.
  if(!urls.has(target))return;
  event.respondWith((async()=>{
    const cache=await caches.open(name);
    return await cache.match(target,{ignoreSearch:true})||fetch(event.request);
  })());
});
