// Keep the same picture URL in initial Open Graph HTML and the storefront.
// Netlify's contain fit scales within bounds while preserving the source ratio.
(() => {
 const origin='https://store.imamsales.com';
 function preview(source){
  if(!source)return {url:'',jpeg:false};
  try{
   const photo=new URL(source,origin);
   if(photo.origin!==origin||photo.username||photo.password||
      !/^\/images\/.+\.(?:jpe?g|png|webp|gif|avif)$/i.test(photo.pathname))
    return {url:source,jpeg:false};
   if(/^\/images\/share\/[^/]+\.jpg$/i.test(photo.pathname))
    return {url:photo.href,jpeg:true};
   const cdn=new URL('/.netlify/images',origin);
   cdn.search=new URLSearchParams({url:photo.pathname+photo.search,w:'1200',h:'1200',fit:'contain',fm:'jpg',q:'80'}).toString();
   return {url:cdn.href,jpeg:true};
  }catch{return {url:'',jpeg:false};}
 }
 globalThis.ImamStoreShareImage=Object.freeze({preview});
})();
