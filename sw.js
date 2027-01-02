'use strict';

const assetVersion=14;
importScripts('assets/web-pack/manifest.js?v='+assetVersion);
const cacheName='crimson-fury-web-v1';
const base=new URL(self.registration.scope);
const url=path=>new URL(path,base).href;
const offlineMark=url('assets/web-pack/offline-ready-'+assetVersion);
const art=new Set([
  ...Object.values(CrimsonAssets.fighters).flatMap(pack =>
    [pack,...Object.values(pack).filter(value=>value?.pages)]
      .flatMap(style=>[style.portrait,...style.pages.map(page=>page.url)])),
  ...Object.values(CrimsonAssets.stages).flatMap(Object.values),
  ...Object.values(CrimsonAssets.remains?.atlases||{}).map(atlas=>atlas.url)
].map(url));

self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

function checkedFetch(request) {
  return fetch(request).then(response=>{
    if(!response.ok)throw Error('HTTP '+response.status+' '+response.url);
    return response;
  });
}

async function serve(request,key,immutable) {
  const cache=await caches.open(cacheName);
  const saved=await cache.match(key);
  if(saved&&immutable)return saved;
  try {
    const response=await fetch(request);
    if(response.ok) {
      // If storage is full, the network response is still playable.
      try { await cache.put(key,response.clone()); } catch {}
    }
    return response;
  } catch(error) {
    if(saved)return saved;
    throw error;
  }
}

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.headers.has('Range'))return;
  const u=new URL(request.url);
  if(u.origin!==base.origin||!u.pathname.startsWith(base.pathname))return;
  const path=u.pathname.slice(base.pathname.length);
  const shell=path===''||path==='index.html';
  const immutable=art.has(u.href);
  if(shell&&request.mode==='navigate')event.respondWith(serve(request,url('index.html'),false));
  else if(immutable||/^(js\/|assets\/|scenes\/catalog\.js$|manifest\.webmanifest$|icon\.png$)/.test(path))
    event.respondWith(serve(request,request.url,immutable));
});

let job=null;
const listeners=new Set();
function progress(data) {
  for(const port of listeners)port.postMessage(data);
}

async function download() {
  const cache=await caches.open(cacheName);
  const index=await checkedFetch(url('index.html'));
  const markup=await index.clone().text();
  const scripts=[...markup.matchAll(/<script\s+[^>]*\bsrc="([^"]+)"/g)].map(m=>m[1]);
  const dependencies=[
    ...scripts,'assets/audio/bank.js?v=2.4.0','icon.png?v=cf1','icon.png',
    'assets/brand/icon-192.png','assets/brand/title.png','manifest.webmanifest'
  ].map(url);
  const files=[...new Set([...dependencies,...art])];
  let next=0,done=0,failure;
  progress({done,total:files.length});
  async function worker() {
    while(!failure&&next<files.length) {
      const file=files[next++];
      try {
        if(!await cache.match(file))await cache.put(file,await checkedFetch(file));
        progress({done:++done,total:files.length});
      } catch(error) {
        failure=error;
      }
    }
  }
  await Promise.all(Array.from({length:3},worker));
  if(failure)throw failure;
  await cache.put(url('index.html'),index);
  await cache.put(offlineMark,new Response('ready'));
}

self.addEventListener('message',event=>{
  const port=event.ports[0];
  if(!port)return;
  if(event.data==='offline-status') {
    event.waitUntil(caches.open(cacheName).then(cache=>cache.match(offlineMark))
      .then(saved=>port.postMessage({ready:!!saved})).catch(()=>port.postMessage({ready:false})));
  }
  if(event.data==='offline-download') {
    listeners.add(port);
    if(!job)job=download().then(()=>progress({ready:true})).catch(error=>{
      console.warn('Crimson Fury: offline pack',error);
      progress({error:true});
    }).finally(()=>{job=null;listeners.clear();});
    event.waitUntil(job);
  }
});
