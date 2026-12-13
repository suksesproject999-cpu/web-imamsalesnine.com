/* ImamStore R70. Safety: only the static offline document is cached.
   All catalog, account, Firebase, checkout, functions and cross-origin
   requests keep their original network behavior. No background writes. */
'use strict';
const PREFIX='imamstore-pwa-offline-';
const CACHE=PREFIX+'r70-v1';
const OFFLINE='/pwa/offline.html';
const MARKER='id="imamstore-pwa-manifest"';
const home=url=>url.origin===self.location.origin&&['/','/index.html'].includes(url.pathname);
async function removeOwnedCaches(keep){
 for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==keep)await caches.delete(name);
}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const request=new Request(new URL(OFFLINE,self.location.origin),{cache:'reload',credentials:'omit',redirect:'error'});
  const response=await fetch(request);
  if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw new Error('Offline document unavailable');
  const html=await response.clone().text();
  if(!html.includes('id="imamstore-offline-r70"'))throw new Error('Unexpected offline document');
  await (await caches.open(CACHE)).put(request,response);
 })());
 // Do not skipWaiting: let open shopping/checkout sessions finish naturally.
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{await removeOwnedCaches(CACHE);await self.clients.claim()})());
});
async function storefront(request,url){
 let response;
 try{
  // Always load real current HTML; never serve a cached commerce page.
  response=await fetch(request,{cache:'no-store'});
 }catch{
  const offline=await caches.match(OFFLINE,{cacheName:CACHE}).catch(()=>undefined);
  const html=offline?await offline.text():'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ImamStore</title><h1>Koneksi terputus</h1><p>Periksa koneksi internet dan coba lagi.</p><a href="">Coba lagi</a>';
  return {response:new Response(html,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}})};
 }
 // A rollback may remove /sw.js while old installations remain registered.
 // On a successful plain home response without our marker, retire only this
 // worker and its own offline cache. Never inspect product or account HTML.
 let cleanup;
 if(!url.search&&response.ok&&response.type!=='opaque'&&response.headers.get('content-type')?.includes('text/html')){
  cleanup=response.clone().text().then(async html=>{
   if(!html.includes(MARKER)&&html.includes('ImamStore')&&html.includes('imamstoreMenuDrawer')){
    await self.registration.unregister();
    await removeOwnedCaches();
   }
  }).catch(()=>{/* Never block the real online page if cleanup fails. */});
 }
 return {response,cleanup};
}
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.mode!=='navigate')return;
 const url=new URL(request.url);
 if(!home(url))return;
 const pending=storefront(request,url);
 event.respondWith(pending.then(result=>result.response));
 event.waitUntil(pending.then(result=>result.cleanup).catch(()=>{}));
});
