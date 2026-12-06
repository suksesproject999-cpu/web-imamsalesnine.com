// Store header appearance. Never blocks catalogue, navigation, or first paint.
(()=>{
 'use strict';
 const hero=document.querySelector('.hero');if(!hero)return;
 let generation=0;
 async function refresh(){
  const version=++generation;
  try{
   const response=await fetch('/.netlify/functions/store-appearance',{cache:'no-store'});
   if(!response.ok)return;
   const data=await response.json();
   if(version!==generation||!data.success)return;
   if(data.photo===null){hero.style.removeProperty('--imamstore-hero-background');hero.style.removeProperty('--imamstore-hero-wordmark');return}
   if(typeof data.photo!=='string'||data.photo.length>360000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.photo))return;
   const image=new Image();image.src=data.photo;
   await image.decode();
   if(version!==generation)return;
   hero.style.setProperty('--imamstore-hero-background','linear-gradient(125deg,rgba(6,14,9,.76),rgba(8,17,11,.62)),url("'+data.photo+'")');
   hero.style.setProperty('--imamstore-hero-wordmark','none');
  }catch{/* Keep the existing gradient or last good image. */}
 }
 refresh();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 window.addEventListener('pageshow',event=>{if(event.persisted)refresh()});
})();
