
/* One direct-link controller: reuse the existing renderer; never block on a product image. */
(()=>{'use strict';
 const root=document.documentElement;
 if(!root.classList.contains('imamstore-deeplink-boot'))return;
 const gate=document.getElementById('imamstoreDeepLinkGate');
 const target=new URL(location.href).searchParams.get('product');
 const skuRequested=new URL(location.href).searchParams.has('variant');
 if(!gate||!target)return;
 let finished=false,opened=false,seedTimer=0,limit=0;
 const clear=()=>{
  clearTimeout(seedTimer);clearTimeout(limit);
  document.removeEventListener('imamstore:catalog-updated',onCatalog);
  window.removeEventListener('popstate',onPopState);
  root.classList.remove('imamstore-deeplink-boot');gate.remove();
 };
 function showError(reason='connection'){
  if(finished)return;
  const preview=gate.hasAttribute('data-product-entry')&&reason==='connection';
  gate.classList.toggle('dl-preview',preview);
  gate.classList.add('dl-failed');
  gate.setAttribute('aria-label','Detail produk ImamStore');
  const missing=reason==='missing',variant=reason==='variant';
  gate.querySelector('.dl-error h2').textContent=missing?'Produk tidak tersedia':variant?'Varian tidak tersedia':preview?'Detail belanja belum siap':'Produk belum bisa ditampilkan';
  gate.querySelector('.dl-error p').textContent=missing?'Lihat pilihan produk lainnya di ImamStore.':variant?'Lihat produk untuk memilih varian yang tersedia.':'Coba muat ulang untuk melihat harga, stok, dan pilihan pembelian terbaru.';
  const base=gate.querySelector('.dl-base');
  base.hidden=!variant;base.href='/?product='+encodeURIComponent(target);
  document.getElementById('imamstoreDeepLinkRetry').hidden=missing||variant;
 }
 const reveal=()=>{
  if(finished)return;
  finished=true;
  gate.classList.add('dl-revealing');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(clear,reduced?0:205);
 };
 function open(){
  if(finished||opened||new URL(location.href).searchParams.get('product')!==target)return;
  opened=true;clearTimeout(seedTimer);
  // The existing detail renderer opens synchronously; use one frame for paint.
  try{
   document.dispatchEvent(new CustomEvent('imamstore:open-product',{detail:{id:target,fromDeepLink:true}}));
  }catch(error){
   console.error('[ImamStore deeplink] Unable to open product:',error);
   opened=false;showError();return;
  }
  requestAnimationFrame(()=>{
   if(finished)return;
   const detail=document.getElementById('imamstoreLiveOriginalDetail');
   if(String(window.imamstoreActiveProduct?.id)!==target||!detail?.classList.contains('open')||!detail.querySelector('.product-detail')){
    const params=new URL(location.href).searchParams.getAll('variant');
    const product=window.imamstoreProductSharePreview?.forProduct(target);
    const invalid=skuRequested&&(params.length!==1||!window.imamstoreResolveUrlVariant?.(product,params[0]));
    opened=false;showError(invalid?'variant':'connection');return;
   }
   detail.scrollTop=0;
   const shell=detail.querySelector('.nine-detail-shell');if(shell)shell.scrollTop=0;
   // Only the image request is prioritized; it must never keep the entire page hidden.
   const img=detail.querySelector('#mainProductImage');
   if(img){img.loading='eager';img.decoding='async';try{img.fetchPriority='high'}catch(_){}}
   if(new URL(location.href).searchParams.get('product')===target)reveal();
   else{finished=true;clear()}
  });
 }
 function onCatalog(){
  if(finished||opened)return;
  clearTimeout(seedTimer);
  if(gate.hasAttribute('data-entry-absent')){showError('missing');return;}
  const state=window.imamstoreDeepLinkCatalogState;
  if(!state)return;
  const found=state.ids?.includes(target);
  const waitForLive=gate.hasAttribute('data-product-entry')||gate.hasAttribute('data-entry-unverified');
  // A complete server preview stays read-only until the live catalogue is ready.
  if(waitForLive&&(state.phase!=='cms'||state.fromCache!==false)){
   if(state.phase==='cms-error')showError();
   return;
  }
  if(state.phase==='cms'){
   if(skuRequested&&state.fromCache!==false)return;
   if(found&&window.imamstoreProductSharePreview?.forProduct(target))open();
   else if(!state.fromCache)showError('missing');
  }else if(state.phase==='seed'){
   // Prefer the full Firestore catalog on direct entry; offline/slow CMS still falls back to seed.
   if(found&&!skuRequested){clearTimeout(seedTimer);seedTimer=setTimeout(open,2200)}
  }else if(state.phase==='cms-error'){
   if(found&&!skuRequested)open();else showError();
  }
 }
 function onPopState(){
  if(!finished&&new URL(location.href).searchParams.get('product')!==target){
   finished=true;clear();
  }
 }
 document.addEventListener('imamstore:catalog-updated',onCatalog);
 window.addEventListener('popstate',onPopState);
 onCatalog();
 // If network/catalog initialization stalls, reveal useful retry controls.
 limit=setTimeout(()=>{if(!finished&&!gate.classList.contains('dl-failed'))showError()},10000);
 document.getElementById('imamstoreDeepLinkRetry')?.addEventListener('click',()=>location.reload());
 document.getElementById('imamstoreDeepLinkHome')?.addEventListener('click',()=>{
  const url=new URL(location.href);url.searchParams.delete('product');url.searchParams.delete('variant');
  history.replaceState(history.state,'',url.pathname+url.search+url.hash);
  finished=true;clear();window.imamstoreSyncCatalogRoute?.();window.imamstoreProductSharePreview?.refresh();
 });
})();
