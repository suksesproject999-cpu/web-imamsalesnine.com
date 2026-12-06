(()=>{
 'use strict';
 const API='https://store.imamsales.com/.netlify/functions/store-appearance';
 const trigger=document.getElementById('imamStoreAppearanceOpen');if(!trigger)return;
 const dialog=document.createElement('dialog');dialog.id='imamStoreAppearance';dialog.setAttribute('aria-labelledby','isaTitle');
 dialog.innerHTML=`<div class="isa-head"><div><small>IMAMSTORE · SELLER CENTER</small><h2 id="isaTitle">Tampilan Header Toko</h2></div><button type="button" data-close aria-label="Tutup">✕</button></div>
 <p>Ganti foto untuk semua pengunjung tanpa mengubah kode atau deploy ulang.</p>
 <div class="isa-preview" aria-label="Contoh pratinjau header di ponsel"><div><strong>store.imamsales.com</strong><small>IMAMSTORE · PUSAT BELANJA</small></div></div>
 <p class="isa-note">Pratinjau ilustratif. Foto dipotong mengikuti ukuran layar; letakkan objek utama di tengah. Lapisan gelap menjaga teks tetap terbaca.</p>
 <label class="isa-label">Foto baru (JPG, PNG, WebP · maks. 12 MB)<input type="file" accept="image/jpeg,image/png,image/webp" data-file></label>
 <div class="isa-actions"><button type="button" data-save disabled>Publikasikan foto</button><button type="button" data-reset disabled>Kembalikan default</button></div>
 <p role="status" aria-live="polite" data-status></p>`;
 document.body.append(dialog);
 const $=s=>dialog.querySelector(s), file=$('[data-file]'), save=$('[data-save]'), reset=$('[data-reset]'), status=$('[data-status]'), preview=$('.isa-preview');
 let published=null,draft=null,busy=false,loaded=false;
 const msg=(text,error=false)=>{status.textContent=text;status.dataset.error=String(error)};
 function controls(){file.disabled=busy||!loaded;save.disabled=busy||!loaded||!draft;reset.disabled=busy||!loaded||!published;$('[data-close]').disabled=busy}
 function render(photo){
  if(photo&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))
   preview.style.backgroundImage='linear-gradient(125deg,rgba(6,14,9,.76),rgba(8,17,11,.62)),url("'+photo+'")';
  else preview.style.removeProperty('background-image');
 }
 async function api(payload){
  const user=window.firebase?.auth?.()?.currentUser;if(!user||user.isAnonymous)throw new Error('AUTH_REQUIRED');
  const token=await user.getIdToken();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
   const headers={Authorization:'Bearer '+token};if(payload)headers['Content-Type']='application/json';
   const res=await fetch(payload?API:API+'?admin=1',{method:payload?'POST':'GET',headers,body:payload?JSON.stringify(payload):undefined,cache:'no-store',signal:controller.signal});
   const result=await res.json();if(!res.ok||!result.success)throw new Error(result.code||'REQUEST_FAILED');return result;
  }finally{clearTimeout(timer)}
 }
 const errors={AUTH_REQUIRED:'Masuk ke Admin V5 dahulu.',ADMIN_REQUIRED:'Hanya admin terverifikasi yang dapat mengubah header.',SESSION_INVALID:'Sesi admin berakhir. Masuk kembali.',IMAGE_INVALID:'Foto tidak valid atau terlalu besar. Pilih foto lain.'};
 const errorMessage=e=>errors[e.message]||'Operasi belum terkonfirmasi. Buka kembali pengaturan untuk memeriksa foto yang tersimpan.';
 async function open(){
  if(dialog.open)return;
  document.getElementById('site-menu-dropdown')?.classList.remove('is-open');
  dialog.showModal();loaded=false;busy=true;draft=null;published=null;file.value='';render(null);controls();msg('Memuat foto aktif…');
  try{published=(await api()).photo;render(published);loaded=true;msg(published?'Foto aktif sedang ditampilkan.':'Header menggunakan warna bawaan.')}
  catch(e){msg(errorMessage(e),true)}finally{busy=false;controls()}
 }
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
  if(busy||!loaded||(action==='save'&&!draft)||(action==='reset'&&!published))return;
  if(action==='reset'&&!window.confirm('Kembalikan header ke tampilan bawaan?'))return;
  busy=true;controls();msg('Menyimpan perubahan…');
  try{
   const result=await api(action==='save'?{action,photo:draft}:{action});
   published=result.photo;draft=null;file.value='';render(published);msg('Header berhasil dipublikasikan. Buka ulang atau refresh ImamStore untuk melihat hasil.');
  }catch(e){msg(errorMessage(e),true)}finally{busy=false;controls()}
 }
 trigger.addEventListener('click',open);
 save.addEventListener('click',()=>publish('save'));
 reset.addEventListener('click',()=>publish('reset'));
 $('[data-close]').addEventListener('click',()=>{if(!busy)dialog.close()});
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 dialog.addEventListener('close',()=>trigger.focus({preventScroll:true}));
})();
