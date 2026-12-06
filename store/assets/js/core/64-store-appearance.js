// One storefront appearance controller, shared by header, main and category banners.
(()=>{
 'use strict';
 const api='/.netlify/functions/store-appearance',hero=document.querySelector('.hero'),main=document.querySelector('[data-store-main-banner]'),shelves=document.getElementById('storeCategoryShelves');
 const ttl=60000,cache=new Map(),pending=new Map(),observed=new Set();
 const valid=photo=>typeof photo==='string'&&photo.length<=360000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo);
 const overlay='linear-gradient(125deg,rgba(6,14,9,.76),rgba(8,17,11,.62)),';
 const background=photo=>overlay+'url("'+photo+'")';
 const key=(slot,id='')=>JSON.stringify([slot,id]);
 async function load(slot,id='',force=false){
  const k=key(slot,id),old=cache.get(k);
  if(!force&&old&&Date.now()-old.at<ttl)return old;
  if(pending.has(k))return pending.get(k);
  const job=(async()=>{
   const query=new URLSearchParams({slot});if(id)query.set('id',id);
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
   try{
    const res=await fetch(api+'?'+query,{cache:'no-store',signal:controller.signal});
    if(!res.ok)throw Error('appearance unavailable');
    const result=await res.json();
    // R64 header remains readable during a staged deployment; non-header must match its slot.
    if(!result.success||(slot!=='header'&&(result.version!==65||result.slot!==slot||result.id!==id)))throw Error('appearance version');
    if(result.photo!==null&&!valid(result.photo))throw Error('appearance photo');
    const photo=result.enabled===false?null:result.photo;
    if(photo){const img=new Image();img.src=photo;await img.decode()}
    const record={photo,enabled:result.enabled!==false,at:Date.now()};cache.set(k,record);return record;
   }finally{clearTimeout(timer)}
  })().catch(()=>old||null).finally(()=>pending.delete(k));
  pending.set(k,job);return job;
 }
 async function refreshHeader(force=false){
  if(!hero)return;const data=await load('header','',force);if(!data)return;
  if(data.photo){hero.style.setProperty('--imamstore-hero-background',background(data.photo));hero.style.setProperty('--imamstore-hero-wordmark','none')}
  else{hero.style.removeProperty('--imamstore-hero-background');hero.style.removeProperty('--imamstore-hero-wordmark')}
 }
 async function refreshMain(force=false){
  if(!main)return;const data=await load('main','',force);if(!data)return;
  main.hidden=!data.enabled;
  if(data.photo){main.style.setProperty('--imamstore-banner-background',background(data.photo));main.style.setProperty('--imamstore-banner-wordmark','none')}
  else{main.style.removeProperty('--imamstore-banner-background');main.style.removeProperty('--imamstore-banner-wordmark')}
 }
 function paint(section,data){
  if(!section.isConnected||!data)return;
  const host=section.querySelector('[data-store-category-banner]');if(!host)return;
  if(!data.photo){host.hidden=true;host.replaceChildren();return}
  let img=host.querySelector('img');
  if(!img){img=document.createElement('img');img.alt='';img.decoding='async';host.append(img)}
  if(img.getAttribute('src')!==data.photo)img.src=data.photo;
  host.hidden=false;
 }
 async function refreshCategory(section,force=false){
  const id=section.dataset.appearanceCategory;if(!id||!section.isConnected)return;
  const data=await load('category',id,force);
  if(section.dataset.appearanceCategory===id)paint(section,data);
 }
 const io=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting&&entry.target.isConnected)refreshCategory(entry.target);
 },{rootMargin:'320px 0px'}):null;
 function syncShelves(){
  if(!shelves)return;
  for(const section of observed)if(!section.isConnected||!shelves.contains(section)){io?.unobserve(section);observed.delete(section)}
  for(const section of shelves.querySelectorAll('[data-appearance-category]')){
   const previous=cache.get(key('category',section.dataset.appearanceCategory));if(previous)paint(section,previous);
   if(observed.has(section))continue;
   observed.add(section);if(io)io.observe(section);else refreshCategory(section);
  }
 }
 function resume(){
  refreshHeader();refreshMain();
  for(const section of observed){
   if(!section.isConnected)continue;
   const r=section.getBoundingClientRect();
   if(r.height>0&&r.bottom>=-320&&r.top<=window.innerHeight+320)refreshCategory(section);
  }
 }
 refreshHeader();refreshMain();syncShelves();
 document.addEventListener('imamstore:appearance-shelves',syncShelves);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
 window.addEventListener('pageshow',event=>{if(event.persisted)resume()});
})();
