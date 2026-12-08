
/* Two explicit share options. Photos become File objects BEFORE the user taps share,
   preserving the transient user activation required by the native Web Share API.
   Only the public image is fetched; no login/account/cart code is involved. */
(function(){'use strict';
 if(window.imamstoreShareChoices)return;
 const ORIGIN='https://store.imamsales.com/';
 const el=document.createElement('div');el.id='imamstoreShareChoices';el.hidden=true;
 el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');
 el.setAttribute('aria-label','Bagikan produk');
 el.innerHTML='<button class="isc-backdrop" type="button" aria-label="Tutup"></button>'+
  '<div class="isc-panel"><div class="isc-head"><h2>Bagikan Produk</h2><button class="isc-close" type="button" aria-label="Tutup">×</button></div>'+
  '<p class="isc-product"></p>'+
  '<button class="isc-action isc-link" type="button"><span class="isc-icon"><i class="fa-solid fa-link"></i></span><span><strong>Bagikan Link</strong><small>Pratinjau produk di WhatsApp dan aplikasi lain</small></span></button>'+
  '<button class="isc-action isc-photo" type="button" disabled><span class="isc-icon"><i class="fa-regular fa-image"></i></span><span><strong class="isc-photo-label">Bagikan Foto + QR</strong><small class="isc-photo-info">Menyiapkan gambar Share...</small></span></button>'+
  '<button class="isc-action isc-copy" type="button"><span class="isc-icon"><i class="fa-regular fa-copy"></i></span><span><strong>Salin Link</strong><small>Simpan tautan untuk dikirim manual</small></span></button>'+
  '<p class="isc-status" role="status" aria-live="polite"></p>'+
  '<p class="isc-note">Beberapa aplikasi tidak menyertakan teks tautan saat menerima foto. Jika perlu, gunakan Salin Link.</p></div>';
 document.body.append(el);
 const q=s=>el.querySelector(s);
 let payload=null,photo=null,seq=0,lastFocus=null;
 const text=v=>String(v??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
 const idOk=v=>v!==null&&v!==undefined&&/^[A-Za-z0-9_-]{1,120}$/.test(String(v));
 function imageCandidates(p){return [p?.gambar,p?.image,p?.thumbnail,p?.foto,p?.fotoUtama,p?.mainImage,p?.photo,p?.imageUrl,
  ...(Array.isArray(p?.gallery)?p.gallery:[]),...(Array.isArray(p?.galeri)?p.galeri:[]),...(Array.isArray(p?.images)?p.images:[]),...(Array.isArray(p?.fotoProduk)?p.fotoProduk:[])];}
 function getImage(p){for(const v of imageCandidates(p)){
   const s=typeof v==='string'?v:(v?.url||v?.src||v?.gambar||v?.image||'');
   if(typeof s!=='string'||!s.trim()||/no-image|placeholder/i.test(s))continue;
   if(/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(s))return s;
   try{const url=new URL(s,ORIGIN);if(url.protocol==='https:' && !url.username&&!url.password)return url.href}catch{}
  }return '';
 }
 // Metadata kecil yang sudah disiapkan oleh generator, dengan fallback aman
 // untuk produk baru yang belum masuk snapshot GitHub berikutnya.
 async function preparedShare(id){
   try {
     const res=await fetch('/share-data/'+encodeURIComponent(id)+'.json',{
       credentials:'omit',cache:'default',signal:AbortSignal.timeout(2200)
     });
     if(!res.ok||!(res.headers.get('content-type')||'').includes('json'))return null;
     const item=await res.json();
     return item&&String(item.id)===String(id)&&item.sharePath==='/p/'+id+'/' ? item:null;
   }catch{return null}
 }
 async function fetchPhotoAsFile(src,p,isPoster){
   const sources=[src];
   if(!isPoster&&!src.startsWith('data:')){
     const original=new URL(src,ORIGIN);
     if(original.origin===location.origin&&original.pathname.startsWith('/images/')){
       const cdn=new URL('/.netlify/images',location.origin);
       cdn.search=new URLSearchParams({url:original.pathname+original.search,w:'1100',h:'1100',fit:'contain',fm:'jpg',q:'82'}).toString();
       sources.unshift(cdn.href);
     }
   }
   for(const source of sources){
     try{
       const res=await fetch(source,{mode:'cors',credentials:'omit',signal:AbortSignal.timeout(6500)});
       if(!res.ok)continue;
       const blob=await res.blob();
       if(blob.size<50||blob.size>6*1024*1024||!blob.type.startsWith('image/'))continue;
       return await asPhotoFile(blob,p,isPoster);
     }catch{/* Fall back to the product image displayed by the store. */}
   }
   return null;
 }
 async function asPhotoFile(blob,p,isPoster){
   if(blob.type==='image/jpeg')return {file:new File([blob],'ImamStore-Produk-'+p.id+(isPoster?'-QR':'')+'.jpg',{type:'image/jpeg'}),isPoster};
   const bitmap=await createImageBitmap(blob);
   try{
     const ratio=Math.min(1100/bitmap.width,1100/bitmap.height,1);
     const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*ratio));c.height=Math.max(1,Math.round(bitmap.height*ratio));
     c.getContext('2d',{alpha:false}).drawImage(bitmap,0,0,c.width,c.height);
     const jpeg=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.7));
     if(!jpeg||jpeg.size>6*1024*1024)throw Error('image-conversion-failed');
     return {file:new File([jpeg],'ImamStore-Produk-'+p.id+'.jpg',{type:'image/jpeg'}),isPoster};
   }finally{bitmap.close?.()}
 }
 async function makeFile(p,meta){
   const choices=[];
   const pricing=window.imamstoreUnifiedPrice;
   const variants=window.imamstoreVariantIdentity?.entries(p)||[];
   const quotes=variants.length?variants.map(v=>pricing?.variantQuote(p,window.imamstoreVariantIdentity.label(v))):[pricing?.quote(p)];
   const live=window.imamstoreDeepLinkCatalogState;
   if(live?.phase==='cms'&&live.fromCache===false&&quotes.every(q=>q?.verified&&q.price===meta?.harga)&&text(p.nama||p.name)===text(meta?.nama)&&typeof meta?.poster==='string'&&meta.poster.startsWith('/images/share-posters/')){
     choices.push({source:new URL(meta.poster,ORIGIN).href,isPoster:true});
   }
   const base=getImage(p);
   if(base)choices.push({source:base,isPoster:false});
   for(const choice of choices){
     const result=await fetchPhotoAsFile(choice.source,p,choice.isPoster);
     if(result)return result;
   }
   return null;
 }
 function close(){if(el.hidden)return;el.hidden=true;seq++;payload=null;photo=null;try{lastFocus?.focus({preventScroll:true})}catch{}lastFocus=null}
 function status(message){q('.isc-status').textContent=message}
 function open(p,invoker){
   if(!p||!idOk(p.id))return;
   const link=new URL(ORIGIN);link.searchParams.set('product',String(p.id));
   const params=new URLSearchParams(location.search),selected=params.getAll('variant');
   const sku=params.get('product')===String(p.id)&&selected.length===1&&window.imamstoreResolveUrlVariant?.(p,selected[0]);
   if(sku)link.searchParams.set('variant',sku.variantId);
   payload={id:String(p.id),name:text(p.nama||p.name||'Produk ImamStore')+(sku?' - '+sku.name:''),link:link.href};
   photo=null;const token=++seq;lastFocus=invoker||document.activeElement;
   q('.isc-product').textContent=payload.name;
   q('.isc-photo').disabled=true;
   q('.isc-photo-label').textContent='Bagikan Foto';
   q('.isc-photo-info').textContent='Menyiapkan gambar Share...';
   status('');el.hidden=false;q('.isc-close').focus({preventScroll:true});
   if(!navigator.share||!navigator.canShare){
     q('.isc-photo-info').textContent='Perangkat ini belum mendukung berbagi foto langsung';return;
   }
   const manifest=sku?Promise.resolve(null):preparedShare(String(p.id));
   manifest.then(meta=>sku?(async()=>{const src=window.imamstorePurchaseVariantPhotos?.(p,sku.name)?.[0];return src?fetchPhotoAsFile(src,p,false):null})():makeFile(p,meta)).then(result=>{
     if(token!==seq||el.hidden)return;
     if(result?.file&&navigator.canShare({files:[result.file]})){
       photo=result.file;
       q('.isc-photo').disabled=false;
       q('.isc-photo-label').textContent=result.isPoster?'Bagikan Foto + QR':'Bagikan Foto + Link';
       q('.isc-photo-info').textContent=result.isPoster
         ? 'Kartu produk dengan QR siap dibagikan'
         : 'Foto siap dibagikan bersama link';
     }else q('.isc-photo-info').textContent=result?.file
       ?'Browser ini tidak dapat membagikan file foto. Gunakan Bagikan Link.'
       :'Foto belum berhasil dimuat. Gunakan Bagikan Link.';
   }).catch(()=>{if(token===seq&&!el.hidden)q('.isc-photo-info').textContent='Foto belum tersedia. Gunakan Bagikan Link.'});
 }
 async function linkShare(){if(!payload)return;const {name,link}=payload;
  try{if(navigator.share){await navigator.share({title:name,text:name,url:link});close()}
  else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(link);status('Link produk berhasil disalin.')}
  else{prompt('Salin tautan produk',link)}}catch(e){if(e?.name!=='AbortError')status('Belum berhasil membagikan link. Coba Salin Link.')}}
 async function photoShare(){if(!photo||!payload||!navigator.canShare?.({files:[photo]}))return;
  // This call MUST be synchronous with the user's click: no await/fetch before share().
  const input={files:[photo],title:payload.name,text:payload.name+'\n'+payload.link};
  try{await navigator.share(input);close()}catch(e){if(e?.name!=='AbortError')status('Belum berhasil membagikan foto. Coba Bagikan Link.')}}
 async function copy(){if(!payload)return;try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(payload.link);status('Link produk berhasil disalin.')}
  else{prompt('Salin tautan produk',payload.link)}}catch{status('Belum bisa menyalin link. Coba Bagikan Link.')}}
 q('.isc-backdrop').addEventListener('click',close);
 q('.isc-close').addEventListener('click',close);
 q('.isc-link').addEventListener('click',linkShare);
 q('.isc-photo').addEventListener('click',photoShare);
 q('.isc-copy').addEventListener('click',copy);
 document.addEventListener('keydown',e=>{if(!el.hidden&&e.key==='Escape'){e.preventDefault();close()}});
 window.imamstoreShareChoices=Object.freeze({open,close});
})();
