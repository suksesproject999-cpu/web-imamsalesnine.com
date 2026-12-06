// One storefront appearance controller, shared by header, main and category banners.
(()=>{
 'use strict';
 const api='/.netlify/functions/store-appearance',hero=document.querySelector('.hero'),main=document.querySelector('[data-store-main-banner]'),shelves=document.getElementById('storeCategoryShelves');
 const ttl=60000,cache=new Map(),pending=new Map(),observed=new Set();
 const valid=photo=>typeof photo==='string'&&photo.length<=360000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo);
 const overlay='linear-gradient(125deg,rgba(6,14,9,.76),rgba(8,17,11,.62)),';
 const photoUrl=photo=>'url("'+photo+'")';
 const background=photo=>overlay+photoUrl(photo);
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
    let ratio='3 / 1';
    if(photo){const img=new Image();img.src=photo;await img.decode();
     if(img.naturalWidth>0&&img.naturalHeight>0)ratio=img.naturalWidth+' / '+img.naturalHeight;
    }
    const record={photo,ratio,enabled:result.enabled!==false,at:Date.now()};cache.set(k,record);return record;
   }finally{clearTimeout(timer)}
  })().catch(()=>old||null).finally(()=>pending.delete(k));
  pending.set(k,job);return job;
 }
 async function refreshHeader(force=false){
  if(!hero)return;const data=await load('header','',force);if(!data)return;
  hero.toggleAttribute('data-appearance-photo',!!data.photo);
  if(data.photo){hero.style.setProperty('--imamstore-hero-background',background(data.photo));hero.style.setProperty('--imamstore-hero-wordmark','none')}
  else{hero.style.removeProperty('--imamstore-hero-background');hero.style.removeProperty('--imamstore-hero-wordmark')}
 }
 async function refreshMain(force=false){
  if(!main)return;const data=await load('main','',force);if(!data)return;
  main.hidden=!data.enabled;
  main.toggleAttribute('data-appearance-photo',!!data.photo);
  if(data.photo){
   main.style.setProperty('--imamstore-banner-photo',photoUrl(data.photo));
   main.style.setProperty('--imamstore-banner-ratio',data.ratio);
   main.setAttribute('role','img');
   main.setAttribute('aria-label',main.querySelector('h2')?.textContent||'Banner utama ImamStore');
  }else{
   main.style.removeProperty('--imamstore-banner-photo');
   main.style.removeProperty('--imamstore-banner-ratio');
   main.removeAttribute('role');main.removeAttribute('aria-label');
  }
 }
 function paint(section,data){
  if(!section.isConnected||!data)return;
  const host=section.querySelector('[data-store-category-banner]');if(!host)return;
  if(!data.photo){host.hidden=true;host.style.removeProperty('--imamstore-category-photo');host.removeAttribute('data-appearance-photo');return}
  host.style.setProperty('--imamstore-category-photo',photoUrl(data.photo));
  host.setAttribute('data-appearance-photo','');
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
 // Obstruct casual saving of promotional artwork only. No touchstart/touchmove
 // cancellation, global keyboard interception, or changes to product images.
 function protectArtwork(event){
  const target=event.target;
  const artwork=target?.closest?.('[data-store-main-banner][data-appearance-photo],[data-store-category-banner][data-appearance-photo],.hero[data-appearance-photo]');
  if(!artwork||target.closest('a,button,input,textarea,select,[role="button"],[contenteditable]'))return;
  if(event.cancelable)event.preventDefault();
 }
 document.addEventListener('contextmenu',protectArtwork,true);
 document.addEventListener('dragstart',protectArtwork,true);
 refreshHeader();refreshMain();syncShelves();
 document.addEventListener('imamstore:appearance-shelves',syncShelves);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume()});
 window.addEventListener('pageshow',event=>{if(event.persisted)resume()});
})();
