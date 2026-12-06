(()=>{
 'use strict';
 const API='https://store.imamsales.com/.netlify/functions/store-appearance';
 const trigger=document.getElementById('imamStoreAppearanceOpen');if(!trigger)return;
 const dialog=document.createElement('dialog');dialog.id='imamStoreAppearance';dialog.setAttribute('aria-labelledby','isaTitle');
 dialog.innerHTML=`<div class="isa-head"><div><small>IMAMSTORE · SELLER CENTER</small><h2 id="isaTitle">Tampilan ImamStore</h2></div><button type="button" data-close aria-label="Tutup">✕</button></div>
 <p>Pilih lokasi banner, unggah foto, lalu publikasikan. Perubahan berlaku untuk semua pengunjung.</p>
 <label class="isa-label">Lokasi tampilan<select data-placement disabled><option value="header">Header toko</option><option value="main">Banner utama</option></select></label>
 <div class="isa-preview" aria-label="Pratinjau tampilan ImamStore"><img class="isa-artwork" alt="Pratinjau foto banner" hidden><div><strong>store.imamsales.com</strong><small>IMAMSTORE · PUSAT BELANJA</small></div></div>
 <p class="isa-note">Pratinjau ilustratif. Hanya foto header menggunakan lapisan gelap agar teks terbaca.</p>
 <label class="isa-label">Foto baru (JPG, PNG, WebP · maks. 12 MB)<input type="file" accept="image/jpeg,image/png,image/webp" data-file></label>
 <div class="isa-actions"><button type="button" data-save disabled>Publikasikan foto</button><button type="button" data-toggle disabled hidden>Sembunyikan banner</button><button type="button" data-reset disabled>Kembalikan default</button></div>
 <p role="status" aria-live="polite" data-status></p>`;
 document.body.append(dialog);
 const $=s=>dialog.querySelector(s), file=$('[data-file]'), save=$('[data-save]'), reset=$('[data-reset]'), toggle=$('[data-toggle]'), select=$('[data-placement]'), status=$('[data-status]'), preview=$('.isa-preview'), note=$('.isa-note');
 let published=null,draft=null,busy=false,loaded=false,ready=false,enabled=true;
 const msg=(text,error=false)=>{status.textContent=text;status.dataset.error=String(error)};
 const choice=()=>select.value.startsWith('category:')?{slot:'category',id:select.value.slice(9)}:{slot:select.value,id:''};
 function controls(){
  const {slot}=choice();
  select.disabled=busy||!ready;file.disabled=busy||!loaded;save.disabled=busy||!loaded||!draft;
  reset.disabled=busy||!loaded||(!published&&enabled);
  reset.textContent=slot==='category'?'Hapus foto banner':'Kembalikan default';
  toggle.hidden=slot==='header';toggle.disabled=busy||!loaded||(!published&&slot==='category');toggle.textContent=enabled?'Sembunyikan banner':'Tampilkan banner';
  $('[data-close]').disabled=busy;
 }
 function render(photo){
  const {slot}=choice(), category=slot==='category', validPhoto=!!photo&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo);
  const artwork=preview.querySelector('.isa-artwork'), standalone=slot!=='header'&&validPhoto;
  preview.dataset.slot=slot;preview.dataset.photo=standalone?'true':'false';
  preview.querySelector('strong').textContent=slot==='header'?'store.imamsales.com':slot==='main'?'Pilihan Produk Otomotif':'';
  preview.querySelector('small').textContent=slot==='header'?'IMAMSTORE · PUSAT BELANJA':slot==='main'?'IMAM SALES SELECTION':'';
  note.textContent=category?'Saran ukuran 1200 × 400 px (3:1). Banner mengikuti kategori, tanpa teks tambahan.':slot==='main'?'Banner utama tampil utuh sesuai proporsi foto, tanpa teks atau lapisan gelap tambahan. Saran ukuran 1200 × 400 px (3:1). Pastikan seluruh teks sudah ada pada desain foto.':'Pratinjau ilustratif. Foto dipotong mengikuti layar; letakkan objek utama di tengah. Lapisan gelap menjaga teks terbaca.';
  artwork.hidden=!standalone;
  if(standalone){artwork.src=photo;preview.style.removeProperty('background-image')}
  else{artwork.removeAttribute('src');
   if(validPhoto)preview.style.backgroundImage='linear-gradient(125deg,rgba(6,14,9,.76),rgba(8,17,11,.62)),url("'+photo+'")';
   else preview.style.removeProperty('background-image');
  }
 }
 async function api(payload,target=choice()){
  const user=window.firebase?.auth?.()?.currentUser;if(!user||user.isAnonymous)throw new Error('AUTH_REQUIRED');
  const token=await user.getIdToken();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const headers={Authorization:'Bearer '+token};if(payload)headers['Content-Type']='application/json';
   const query=new URLSearchParams({admin:'1',slot:target.slot});if(target.id)query.set('id',target.id);
   const res=await fetch(API+'?'+query,{method:payload?'POST':'GET',headers,body:payload?JSON.stringify({...payload,version:65}):undefined,cache:'no-store',signal:controller.signal});
   const result=await res.json();if(!res.ok||!result.success)throw new Error(result.code||'REQUEST_FAILED');
   if(result.version!==65||(target.slot!=='list'&&(result.slot!==target.slot||result.id!==target.id)))throw new Error('VERSION_MISMATCH');
   return result;
  }finally{clearTimeout(timer)}
 }
 const errors={AUTH_REQUIRED:'Masuk ke Admin V5 dahulu.',ADMIN_REQUIRED:'Hanya admin terverifikasi yang dapat mengubah tampilan.',SESSION_INVALID:'Sesi admin berakhir. Masuk kembali.',IMAGE_INVALID:'Foto tidak valid atau terlalu besar. Pilih foto lain.',VERSION_MISMATCH:'Layanan ImamStore belum versi R65. Deploy project ImamStore terlebih dahulu.',CATEGORY_NOT_FOUND:'Kategori sudah tidak tersedia. Buka ulang pengaturan.'};
 const errorMessage=e=>errors[e.message]||'Operasi belum terkonfirmasi. Buka kembali pengaturan untuk memeriksa foto yang tersimpan.';
 async function loadPlacement(){
  loaded=false;busy=true;draft=null;published=null;enabled=true;file.value='';render(null);controls();msg('Memuat foto aktif…');
  try{const data=await api();published=data.photo;enabled=data.enabled;render(published);loaded=true;msg(!enabled?'Banner disembunyikan. Foto yang tersimpan tetap tersedia.':published?'Foto aktif sedang ditampilkan.':choice().slot==='category'?'Belum ada banner kategori.':'Tampilan menggunakan desain bawaan.')}
  catch(e){msg(errorMessage(e),true)}finally{busy=false;controls()}
 }
 async function open(){
  if(dialog.open)return;
  document.getElementById('site-menu-dropdown')?.classList.remove('is-open');
  dialog.showModal();ready=false;loaded=false;busy=true;draft=null;published=null;enabled=true;file.value='';
  select.dataset.previous="header";
  select.replaceChildren(new Option('Header toko','header'),new Option('Banner utama','main'));
  render(null);controls();msg('Memuat daftar kategori…');
  try{
   const data=await api(null,{slot:'list',id:''});
   if(!Array.isArray(data.categories))throw new Error('VERSION_MISMATCH');
   for(const c of data.categories)select.add(new Option('Kategori · '+c.name+(c.active?'':' (nonaktif)'),'category:'+c.id));
   ready=true;await loadPlacement();
  }catch(e){busy=false;controls();msg(errorMessage(e),true)}
 }
 select.addEventListener('change',()=>{
  if(busy)return;
  if(draft&&!window.confirm('Foto belum dipublikasikan. Pindah lokasi dan buang perubahan?')){select.value=select.dataset.previous;return}
  select.dataset.previous=select.value;loadPlacement();
 });
 async function compress(f){
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>12*1024*1024)throw new Error('IMAGE_INVALID');
  const url=URL.createObjectURL(f),img=new Image();
  try{
   img.src=url;await img.decode();
   if(img.naturalWidth<64||img.naturalHeight<64||img.naturalWidth*img.naturalHeight>48_000_000)throw new Error('IMAGE_INVALID');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
   const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
   let w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
   for(let i=0;i<4;i++){
    if(w<64||h<64)throw new Error('IMAGE_INVALID');
    canvas.width=w;canvas.height=h;ctx.fillStyle='#151c14';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
    for(const q of [.86,.75,.64,.52]){
     const data=canvas.toDataURL('image/jpeg',q);
     if(data.length<=360000&&data.startsWith('data:image/jpeg;base64,'))return data;
    }
    w=Math.round(w*.8);h=Math.round(h*.8);
   }
   throw new Error('IMAGE_INVALID');
  }finally{URL.revokeObjectURL(url)}
 }
 file.addEventListener('change',async()=>{
  const f=file.files?.[0];if(!f||busy)return;
  busy=true;draft=null;controls();msg('Menyiapkan foto…');
  try{draft=await compress(f);render(draft);msg('Foto siap. Tekan Publikasikan foto untuk menerapkan.')}
  catch(e){file.value='';render(published);msg(errors[e.message]||'Foto tidak dapat dibaca. Pilih foto lain.',true)}
  finally{busy=false;controls()}
 });
 async function publish(action){
  if(busy||!loaded||(action==='save'&&!draft)||(action==='reset'&&!published&&enabled))return;
  if(action==='reset'&&!window.confirm('Hapus foto dan kembalikan lokasi ini ke tampilan bawaan?'))return;
  if(action==='visibility'&&draft&&!window.confirm('Foto baru belum dipublikasikan. Buang perubahan foto?'))return;
  busy=true;controls();msg('Menyimpan perubahan…');
  try{
   const result=await api(action==='save'?{action,photo:draft}:action==='visibility'?{action,enabled:!enabled}:{action});
   published=result.photo;enabled=result.enabled;draft=null;file.value='';render(published);msg('Tampilan berhasil disimpan. Refresh ImamStore untuk melihat hasil.');
  }catch(e){msg(errorMessage(e),true)}finally{busy=false;controls()}
 }
 trigger.addEventListener('click',open);
 save.addEventListener('click',()=>publish('save'));
 reset.addEventListener('click',()=>publish('reset'));
 toggle.addEventListener('click',()=>publish('visibility'));
 $('[data-close]').addEventListener('click',()=>{if(!busy)dialog.close()});
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 dialog.addEventListener('close',()=>trigger.focus({preventScroll:true}));
})();
