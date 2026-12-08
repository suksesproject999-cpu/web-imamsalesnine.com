// Used by the Edge renderer, the storefront metadata updater and the image function.
(() => {
 const origin='https://store.imamsales.com';
 const endpoint='/.netlify/functions/share-frame';
 function localPath(value) {
  if(typeof value!=='string'||!value||value.length>2200)return null;
  try {
   const u=new URL(value,origin);
   if(u.origin!==origin||u.username||u.password||u.hash||u.search)return null;
   const parts=decodeURIComponent(u.pathname).split('/');
   if(parts.some(p=>p==='.'||p==='..'||/[\\%?#\u0000-\u001f]/.test(p)))return null;
   if(!(/^\/images\/.+\.(?:jpe?g|png|webp|gif|avif)$/i.test(u.pathname)||
        /^\/_share-image\/[A-Za-z0-9_-]{1,120}$/.test(u.pathname)))return null;
   return u.pathname;
  }catch{return null;}
 }
 function url(source){
  const path=localPath(source);
  if(!path)return null;
  const u=new URL(endpoint,origin);u.searchParams.set('src',path);return u.href;
 }
 globalThis.ImamStoreShareFrame=Object.freeze({origin,width:960,height:504,inset:12,url,localPath});
})();
