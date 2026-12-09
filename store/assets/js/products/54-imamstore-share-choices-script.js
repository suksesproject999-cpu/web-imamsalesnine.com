/* One share dialog. The same clean link and public CMS photo candidates for all products.
   Prepares the File before the tap, so native Web Share retains user activation. */
(function(){'use strict';
 if(window.imamstoreShareChoices)return;
 const engine=globalThis.ImamStoreShareImage;
 const el=document.createElement('div');el.id='imamstoreShareChoices';el.hidden=true;
 el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');
 el.setAttribute('aria-label','Bagikan produk');
 el.innerHTML='<button class="isc-backdrop" type="button" aria-label="Tutup"></button>'+
  '<div class="isc-panel"><div class="isc-head"><h2>Bagikan Produk</h2><button class="isc-close" type="button" aria-label="Tutup">×</button></div>'+
  '<p class="isc-product"></p>'+
  '<button class="isc-action isc-link" type="button"><span class="isc-icon"><i class="fa-solid fa-link"></i></span><span><strong>Bagikan Link</strong><small>Kirim tautan dengan pratinjau produk</small></span></button>'+
  '<button class="isc-action isc-photo" type="button" disabled><span class="isc-icon"><i class="fa-regular fa-image"></i></span><span><strong>Bagikan Foto</strong><small class="isc-photo-info">Menyiapkan foto produk…</small></span></button>'+
  '<button class="isc-action isc-copy" type="button"><span class="isc-icon"><i class="fa-regular fa-copy"></i></span><span><strong>Salin Link</strong><small>Salin tautan untuk dikirim kapan saja</small></span></button>'+
  '<p class="isc-status" role="status" aria-live="polite"></p>'+
  '<p class="isc-note">Aplikasi penerima mungkin hanya menyertakan foto. Gunakan Salin Link bila diperlukan.</p></div>';
 document.body.append(el);
 const q=s=>el.querySelector(s);
 let payload=null,photo=null,seq=0,lastFocus=null,work=null,busy=false;
 const info=s=>q('.isc-photo-info').textContent=s;
 const status=s=>q('.isc-status').textContent=s;
 const supported=file=>{try{return !!navigator.share&&!!navigator.canShare?.({files:[file]})}catch{return false}};
 function abortWork(){work?.abort();work=null}
 function close(){
  if(el.hidden)return;el.hidden=true;seq++;abortWork();payload=null;photo=null;busy=false;
  try{lastFocus?.focus({preventScroll:true})}catch{}lastFocus=null;
 }
 function setBusy(value){
  busy=value;
  q('.isc-link').disabled=value;q('.isc-copy').disabled=value;
  q('.isc-photo').disabled=value||!photo;
 }
 async function decode(blob){
  if(typeof createImageBitmap==='function'){try{return await createImageBitmap(blob)}catch{}}
  const u=URL.createObjectURL(blob);
  try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=u});return img}
  finally{URL.revokeObjectURL(u)}
 }
 async function asFile(blob,id){
  const bitmap=await decode(blob);
  try{
   const w=bitmap.width,h=bitmap.height;
   if(!w||!h||w*h>40_000_000)throw Error('invalid-photo');
   const ratio=Math.min(1200/w,1200/h,1);
   // Use original valid JPEG if already within the contract; no generation loss.
   let jpeg=blob;
   if(blob.type!=='image/jpeg'||ratio<1||blob.size>2_000_000){
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*ratio));c.height=Math.max(1,Math.round(h*ratio));
    const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw Error('canvas');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
    jpeg=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.8));
   }
   if(!jpeg||jpeg.type!=='image/jpeg'||jpeg.size>6*1024*1024)throw Error('invalid-jpeg');
   return new File([jpeg],'ImamStore-Produk-'+id+'.jpg',{type:'image/jpeg'});
  }finally{bitmap.close?.()}
 }
 async function makeFile(product,selected,signal){
  const deadline=Date.now()+9000;
  const tried=new Set();
  for(const candidate of engine.forProduct(product,selected)){
   const original=candidate.source;
   const urls=candidate.kind==='inline'?[original]:[engine.preview(original).url,original];
   for(const url of urls){
    if(!url||tried.has(url))continue;tried.add(url);
    if(signal.aborted||Date.now()>=deadline)return null;
    const controller=new AbortController(),cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const timeout=setTimeout(cancel,Math.min(2600,Math.max(1,deadline-Date.now())));
    try{
     const res=await fetch(url,{mode:'cors',credentials:'omit',signal:controller.signal});
     if(!res.ok)continue;
     const size=Number(res.headers.get('Content-Length'));
     if(size>12*1024*1024)continue;
     const blob=await res.blob();
     if(blob.size<50||blob.size>12*1024*1024||!/^image\/(jpeg|png|webp|gif|avif)$/i.test(blob.type))continue;
     const file=await asFile(blob,String(product.id));
     if(!signal.aborted)return file;
    }catch{/* Try the next candidate from the same product. */}
    finally{clearTimeout(timeout);signal.removeEventListener('abort',cancel)}
   }
  }
  return null;
 }
 function open(product,invoker){
  if(!product||!engine.link(product.id)||!window.imamstoreProductSharePreview?.isVisible(product))return;
  const params=new URLSearchParams(location.search),ids=params.getAll('variant');
  const selected=params.get('product')===String(product.id)&&ids.length===1?window.imamstoreResolveUrlVariant?.(product,ids[0]):null;
  const name=globalThis.ImamStoreProductCopy(product).heading+(selected?' — '+selected.name:'');
  abortWork();const token=++seq;
  payload={name,link:engine.link(product.id,selected?.variantId)};photo=null;
  lastFocus=invoker||document.activeElement;q('.isc-product').textContent=name;
  status('');info('Menyiapkan foto produk…');setBusy(false);
  el.hidden=false;q('.isc-close').focus({preventScroll:true});
  if(!navigator.share||!navigator.canShare){info('Berbagi foto tidak didukung di perangkat ini.');return}
  const controller=new AbortController();work=controller;
  makeFile(product,selected,controller.signal).then(file=>{
   if(token!==seq||el.hidden||controller.signal.aborted)return;
   if(file&&supported(file)){
    photo=file;q('.isc-photo').disabled=busy;
    info('Kirim foto produk utuh beserta tautan');
   }else info(file?'Browser ini tidak mendukung berbagi file foto.':'Foto belum dapat dimuat. Gunakan Bagikan Link.');
  }).catch(()=>{if(token===seq&&!el.hidden)info('Foto belum dapat dimuat. Gunakan Bagikan Link.')});
 }
 async function copy(){
  if(!payload||busy)return;
  const {link}=payload,token=seq;
  try{
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(link);if(token===seq)status('Link produk berhasil disalin.');return}
  }catch{/* Clipboard may be blocked by permissions. Allow manual copy. */}
  if(token===seq)prompt('Salin link produk',link);
 }
 async function linkShare(){
  if(!payload||busy)return;
  if(!navigator.share){await copy();return}
  const {name,link}=payload,token=seq;setBusy(true);
  try{await navigator.share({title:name,url:link});if(token===seq)close()}
  catch(e){if(token===seq&&e?.name!=='AbortError')status('Link belum berhasil dibagikan. Coba Salin Link.')}
  finally{if(token===seq)setBusy(false)}
 }
 async function photoShare(){
  if(!photo||!payload||busy||!supported(photo))return;
  const token=seq,input={files:[photo],title:payload.name,text:payload.name+'\n'+payload.link};
  // No asynchronous work before native share: the tap must remain active.
  setBusy(true);
  try{await navigator.share(input);if(token===seq)close()}
  catch(e){if(token===seq&&e?.name!=='AbortError')status('Foto belum berhasil dibagikan. Coba Bagikan Link.')}
  finally{if(token===seq)setBusy(false)}
 }
 q('.isc-backdrop').addEventListener('click',close);
 q('.isc-close').addEventListener('click',close);
 q('.isc-link').addEventListener('click',linkShare);
 q('.isc-photo').addEventListener('click',photoShare);
 q('.isc-copy').addEventListener('click',copy);
 document.addEventListener('keydown',e=>{if(!el.hidden&&e.key==='Escape'){e.preventDefault();close()}});
 window.imamstoreShareChoices=Object.freeze({open,close});
})();
