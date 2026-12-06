(()=>{
 'use strict';
 const API='https://store.imamsales.com/.netlify/functions/store-appearance';
 const trigger=document.getElementById('imamStoreAppearanceOpen');if(!trigger)return;
 const dialog=document.createElement('dialog');dialog.id='imamStoreAppearance';dialog.setAttribute('aria-labelledby','isaTitle');
 dialog.innerHTML=`<div class="isa-head"><div><small>IMAMSTORE · SELLER CENTER</small><h2 id="isaTitle">Tampilan ImamStore</h2></div><button type="button" data-close aria-label="Tutup">✕</button></div>
 <div class="isa-tabs" role="group" aria-label="Pengaturan tampilan"><button type="button" aria-pressed="true" data-tab="banner">Banner & Foto</button><button type="button" aria-pressed="false" data-tab="theme">Tema Toko</button></div>
 <section data-isa-banners>
 <p>Pilih lokasi banner, unggah foto, lalu publikasikan. Perubahan berlaku untuk semua pengunjung.</p>
 <label class="isa-label">Lokasi tampilan<select data-placement disabled><option value="header">Header toko</option><option value="main">Banner utama</option></select></label>
 <div class="isa-preview" aria-label="Pratinjau tampilan ImamStore"><img class="isa-artwork" alt="Pratinjau foto banner" hidden><div><strong>store.imamsales.com</strong><small>IMAMSTORE · PUSAT BELANJA</small></div></div>
 <p class="isa-note">Pratinjau ilustratif. Hanya foto header menggunakan lapisan gelap agar teks terbaca.</p>
 <label class="isa-label">Foto baru (JPG, PNG, WebP · maks. 12 MB)<input type="file" accept="image/jpeg,image/png,image/webp" data-file></label>
 <div class="isa-actions"><button type="button" data-save disabled>Publikasikan foto</button><button type="button" data-toggle disabled hidden>Sembunyikan banner</button><button type="button" data-reset disabled>Kembalikan default</button></div>
 <p role="status" aria-live="polite" data-status></p></section>
 <section data-isa-theme hidden>
  <p class="ist-active" data-theme-active>Tema resmi ImamStore</p>
  <div class="ist-editor-layout"><div class="ist-settings"><h3>Tema siap pakai</h3><p class="isa-note">Pilih satu palet untuk melihatnya di toko. Tekan Publikasikan tema saat sudah cocok.</p><div data-theme-base></div>
  <label class="ist-schedule-toggle"><input type="checkbox" data-schedule-enabled> Aktifkan tema secara terjadwal</label>
  <div data-schedule-box hidden><p>Periode otomatis · zona waktu WIB. Setelah berakhir, kembali ke tema dasar.</p><div data-theme-scheduled></div><label class="isa-label">Mulai (WIB)<input type="datetime-local" data-schedule-start></label><label class="isa-label">Berakhir (WIB)<input type="datetime-local" data-schedule-end></label></div>
  <details class="ist-library"><summary>Koleksi tema</summary>
   <p class="isa-note">Simpan rancangan untuk digunakan kembali. Koleksi hanya terlihat oleh admin.</p>
   <label class="isa-label">Rancangan yang disimpan<select data-library-target><option value="base">Tema dasar</option><option value="schedule">Tema jadwal</option></select></label>
   <button type="button" data-library-save>Simpan sebagai koleksi baru</button><div data-library-list></div><p role="status" data-library-status></p>
   <details><summary>Cadangan konfigurasi &amp; koleksi</summary><p class="isa-note">Unduh tema dasar, jadwal, dan koleksi yang sudah tersimpan. Pemulihan mengganti ketiganya dalam satu revisi.</p>
   <button type="button" data-theme-export>Unduh cadangan JSON</button><label class="isa-label">Pulihkan cadangan<input type="file" data-theme-import accept="application/json,.json"></label><p role="status" data-backup-status></p></details>
  </details>
  </div><div class="ist-preview-pane"><h3>Pratinjau toko</h3><p class="isa-note">Contoh komponen memakai stylesheet toko dan banner aktif. Bandingkan mode pelanggan dan ukuran layar sebelum publikasi.</p>
  <div class="ist-tools"><label class="isa-label">Halaman<select data-preview-scene><option value="home">Beranda &amp; harga</option><option value="detail">Detail produk</option><option value="promo">Voucher &amp; Flash Sale</option><option value="sheet">Pembelian &amp; varian</option><option value="specs">Spesifikasi produk</option><option value="cart">Keranjang</option><option value="checkout">Checkout</option><option value="breakdown">Rincian pesanan</option><option value="popup">Popup masuk akun</option><option value="notice">Notifikasi</option><option value="account">Menu akun</option></select></label>
  <label class="isa-label">Mode pelanggan<select data-preview-mode><option value="auto">Otomatis</option><option value="light">Terang</option><option value="dark">Gelap</option></select></label></div>
  <div class="isa-actions ist-preview-controls"><button type="button" data-preview-base>Tema dasar</button><button type="button" data-preview-schedule>Tema jadwal</button><button type="button" data-preview-device>Lihat desktop</button></div>
  <button type="button" data-preview-expand aria-expanded="false">Perbesar pratinjau</button><p class="isa-note" data-preview-caption></p><div class="ist-frame-stage" data-frame-stage><iframe data-theme-preview title="Pratinjau halaman ImamStore" sandbox="allow-scripts allow-same-origin" referrerpolicy="strict-origin"></iframe></div>
  <p class="isa-note" role="status" data-frame-status></p><details class="ist-contrast"><summary>Smart Contrast</summary><p>Warna teks dan latar disesuaikan otomatis agar tetap terbaca pada mode terang dan gelap. Nilai 4,5:1 menjadi batas minimum untuk pasangan di bawah.</p><dl data-contrast></dl></details>
  </div></div><div class="isa-actions"><button type="button" data-theme-save disabled>Publikasikan tema</button><button type="button" data-theme-reload>Muat ulang</button></div>
  <p role="status" aria-live="polite" data-theme-status></p>
  <details class="ist-history"><summary>Riwayat & pemulihan (8 terakhir)</summary><div data-theme-history></div></details>
 </section>`;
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
  $('[data-close]').disabled=busy||themeBusy;
  tabBanner.disabled=busy||themeBusy;tabTheme.disabled=busy||themeBusy||!M;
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
  dialog.showModal();themeMode='banner';themeDirty=false;themeState=null;$('[data-isa-banners]').hidden=false;themePanel.hidden=true;tabBanner.setAttribute('aria-pressed','true');tabTheme.setAttribute('aria-pressed','false');ready=false;loaded=false;busy=true;draft=null;published=null;enabled=true;file.value='';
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
 const M=window.ImamStoreThemeModel;
 const themePanel=$('[data-isa-theme]'),tabBanner=$('[data-tab="banner"]'),tabTheme=$('[data-tab="theme"]');
 const themeStatus=$('[data-theme-status]'),themeSave=$('[data-theme-save]'),themeReload=$('[data-theme-reload]'),themeHistory=$('[data-theme-history]');
 const themeFields={};let themeBusy=false,themeState=null,themeMode='banner',themeDirty=false,themeValid=true,previewSchedule=false,previewDesktop=false;
 const thMsg=(message,error=false)=>{themeStatus.textContent=message;themeStatus.dataset.error=String(error)};
 const themeErrors={...errors,VERSION_MISMATCH:'Layanan tema R67 belum tersedia. Periksa deployment ImamStore.',THEME_CONFLICT:'Tema berubah dari sesi admin lain. Muat ulang sebelum menyimpan.',THEME_INVALID:'Pilihan tema tidak valid.',THEME_LIBRARY_FULL:'Koleksi penuh. Hapus salah satu tema untuk menyimpan rancangan baru.',THEME_LIBRARY_MISSING:'Tema sudah dihapus dari koleksi.',SCHEDULE_INVALID:'Periksa periode jadwal (maksimal 366 hari).',THEME_REVISION_MISSING:'Versi ini tidak lagi tersedia.',THEME_DATA_INVALID:'Konfigurasi tema server tidak dapat dibaca. Hubungi pengelola.'};
 const fmtWib=ms=>new Date(ms+7*3600000).toISOString().slice(0,16);
 const timeWib=value=>value?Date.parse(value+':00+07:00'):NaN;
 const showWib=ms=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(ms)+' WIB';
 function themeControls(){
  tabBanner.disabled=themeBusy||busy;tabTheme.disabled=themeBusy||busy||!M;
  themePanel.querySelectorAll('input,select,button').forEach(el=>{
   if(!el.classList.contains('imam-r3-status-trigger')) el.disabled=themeBusy||(!themeState&&el!==themeReload);
  });
  for(const editor of Object.values(themeFields)) editor.syncDisabled(themeBusy||!themeState);
  $('[data-preview-schedule]').disabled=themeBusy||!themeState||!scheduleEnabled.checked;
  $('[data-library-save]').disabled=themeBusy||!themeState||(!scheduleEnabled.checked&&$('[data-library-target]').value==='schedule');
  themePanel.querySelectorAll('[data-use-schedule]').forEach(b=>b.disabled=themeBusy||!themeState||!scheduleEnabled.checked);
  themeSave.disabled=themeBusy||!themeState||!themeDirty||!themeValid;
  $('[data-close]').disabled=busy||themeBusy;
  themePanel.setAttribute('aria-busy',String(themeBusy));
 }
 function setupThemeEditor(target,key){
  target.innerHTML=`<div class="ist-collection-tabs" data-groups role="group" aria-label="Kelompok tema"></div>
   <div class="ist-choices" data-choices role="group" aria-label="Tema siap pakai"></div>
   <button type="button" class="ist-jump" data-show-preview>Lihat pratinjau</button>
   <details class="ist-advanced" data-advanced><summary>Pengaturan lanjutan</summary><label class="isa-label">Tema dan rancangan<select data-preset></select></label>
   <button type="button" data-customize>Sesuaikan preset</button><fieldset data-custom hidden><legend>Rancangan tema</legend>
   <label class="isa-label">Nama tema<input data-name maxlength="48"></label>
   <div class="ist-tools"><label class="isa-label">Aksen<input type="color" data-accent></label><label class="isa-label">Header<input type="color" data-header></label>
   <label class="isa-label">Mode dasar<select data-mode><option value="light">Terang</option><option value="dark">Gelap</option></select></label>
   <label class="isa-label">Ornamen<select data-ornament><option value="none">Tanpa ornamen</option><option value="spark">Kilau perayaan</option><option value="crescent">Bulan &amp; bintang</option></select></label></div>
   <details><summary>Warna komponen</summary><p class="isa-note">Centang warna yang ingin dipilih sendiri. Lepaskan centang untuk mengikuti palet tema.</p><div class="ist-role-grid" data-colors></div></details>
   <details><summary>Huruf, sudut, bayangan &amp; gerak</summary><div class="ist-tools">
   <label class="isa-label">Jenis huruf<select data-font><option value="system">Sistem perangkat</option><option value="humanist">Humanis</option><option value="classic">Serif klasik</option><option value="mono">Monospace</option></select></label>
   <label class="isa-label">Bayangan<select data-shadow><option value="none">Tanpa bayangan</option><option value="soft">Ringan</option><option value="standard">Standar</option><option value="deep">Tegas</option></select></label>
   <label class="isa-label">Ukuran huruf <output data-scale-label></output><input type="range" min="85" max="125" step="1" data-scale></label>
   <label class="isa-label">Kelengkungan sudut <output data-radius-label></output><input type="range" min="0" max="160" step="1" data-radius></label>
   <label class="isa-label">Transisi warna<select data-motion><option value="none">Langsung</option><option value="soft">Lembut</option><option value="calm">Perlahan</option></select></label></div></details></fieldset></details>`;
  const q=s=>target.querySelector(s),preset=q('[data-preset]'),custom=q('[data-custom]');
  const fields=Object.fromEntries(['name','accent','header','mode','ornament','font','shadow','scale','radius','motion'].map(k=>[k,q('[data-'+k+']')]));
  const colors={},container=q('[data-colors]');
  for(const [role,label] of Object.entries(M.colors)){
   const row=document.createElement('div'),wrap=document.createElement('label');
   const enabled=document.createElement('input'),picker=document.createElement('input');
   row.className='ist-role';enabled.type='checkbox';enabled.dataset.roleEnabled=role;picker.type='color';picker.dataset.roleColor=role;picker.setAttribute('aria-label',label);
   wrap.append(enabled,document.createTextNode(label));row.append(wrap,picker);container.append(row);colors[role]={enabled,picker};
  }
  const cards=new Map(),groups=new Map();
  const byKey=new Map(M.catalogue.map(entry=>[entry.key,entry]));
  const byTheme=new Map(M.catalogue.map(entry=>[JSON.stringify(M.normalize(entry.theme)),entry.key]));
  let activeGroup='Harian';
  function displayGroup(group){
   activeGroup=group;
   for(const [name,button] of groups)button.setAttribute('aria-pressed',String(name===group));
   for(const [id,button] of cards)button.hidden=byKey.get(id).group!==group;
  }
  function markChoice(id){
   for(const [key,button] of cards)button.setAttribute('aria-pressed',String(key===id));
  }
  for(const item of M.catalogue){
   if(!groups.has(item.group)){
    const button=document.createElement('button');button.type='button';button.textContent=item.group;
    button.addEventListener('click',()=>displayGroup(item.group));
    groups.set(item.group,button);q('[data-groups]').append(button);
   }
   const swatch=document.createElement('span'),label=document.createElement('span'),button=document.createElement('button');
   const palette=M.palette(item.theme);button.type='button';button.className='ist-choice';button.dataset.choice=item.key;
   swatch.className='ist-swatch';swatch.setAttribute('aria-hidden','true');
   for(const color of [palette.header,palette.accent,palette.page,palette.price]){
    const chip=document.createElement('i');chip.style.backgroundColor=color;swatch.append(chip);
   }
   label.textContent=item.theme.name;button.append(swatch,label);button.setAttribute('aria-pressed','false');
   button.addEventListener('click',()=>{set(item.theme);previewSchedule=key==='schedule';themeChanged();});
   cards.set(item.key,button);q('[data-choices]').append(button);
  }
  displayGroup(activeGroup);
  q('[data-show-preview]').addEventListener('click',()=>{
   previewSchedule=key==='schedule';previewTheme();
   const control=$('[data-preview-scene]'),trigger=control.nextElementSibling;
   const focus=trigger?.classList.contains('imam-r3-status-trigger')?trigger:control;
   focus.focus({preventScroll:true});focus.scrollIntoView({block:'center'});
  });
  let source, reuse=[];
  const customName=t=>t.name.length>39?t.name:t.name+' Kustom';
  function read(){
   if(byKey.has(preset.value))return M.normalize(byKey.get(preset.value).theme);
   const d={colors:{}};
   for(const k of Object.keys(M.settings))d[k]=['scale','radius'].includes(k)?Number(fields[k].value):fields[k].value;
   for(const [role,{enabled,picker}] of Object.entries(colors))if(enabled.checked)d.colors[role]=picker.value;
   return M.normalize({id:'custom',name:fields.name.value,accent:fields.accent.value,header:fields.header.value,mode:fields.mode.value,ornament:fields.ornament.value,...(source?{source}:{}),design:d});
  }
  function syncAppearance(){
   custom.hidden=preset.value!=='custom';q('[data-customize]').hidden=!custom.hidden;
   q('[data-scale-label]').value=fields.scale.value+'%';q('[data-radius-label]').value=fields.radius.value+'%';
   if(custom.hidden)return;
   let palette;try{palette=M.palette(read());}catch{return;}
   for(const [role,{enabled,picker}] of Object.entries(colors))if(!enabled.checked)picker.value=palette[role+'Fill']||palette[role];
  }
  function setSelect(el,value){
   el.value=value;
   const trigger=el.nextElementSibling;
   if(trigger?.classList.contains('imam-r3-status-trigger'))trigger.textContent=el.selectedOptions[0]?.textContent||'Pilih';
  }
  function set(t,editing=false){
   const id=editing?'custom':byTheme.get(JSON.stringify(M.normalize(t)))||'custom';
   if(byKey.has(id))displayGroup(byKey.get(id).group);
   markChoice(id);
   source=t.source || (t.id==='custom'?undefined:t.id);
   setSelect(preset,id);fields.name.value=t.id==='custom'?t.name:customName(t);
   for(const k of ['accent','header'])fields[k].value=t[k];
   for(const k of ['mode','ornament'])setSelect(fields[k],t[k]);
   const d={...M.settings,...t.design};
   for(const k of Object.keys(M.settings))setSelect(fields[k],d[k]);
   for(const [role,{enabled,picker}] of Object.entries(colors)){
    enabled.checked=Object.hasOwn(d.colors||{},role);if(enabled.checked)picker.value=d.colors[role];
   }
   syncAppearance();
  }
  function options(){
   reuse=[];
   for(const c of [themeState.config,...themeState.history.map(h=>h.config)])for(const t of [c.base,c.schedule?.theme]){
    if(t?.id==='custom'&&!byTheme.has(JSON.stringify(M.normalize(t)))&&!reuse.some(x=>JSON.stringify(x)===JSON.stringify(t)))reuse.push(t);
   }
   preset.replaceChildren(...M.catalogue.map(item=>new Option(item.theme.name,item.key)),new Option('Buat tema kustom','custom'),...reuse.map((t,i)=>new Option('Dari riwayat · '+t.name,'reuse:'+i)));
  }
  function editPreset(){
   const t=byKey.get(preset.value)?.theme;
   if(t)set(t.id==='custom'?{...t,name:customName(t)}:{...t,id:'custom',source:t.id,name:customName(t)},true);
   themeChanged();
  }
  q('[data-customize]').addEventListener('click',editPreset);
  preset.addEventListener('change',()=>{
   if(preset.value.startsWith('reuse:'))set(reuse[Number(preset.value.slice(6))]);
   else if(byKey.has(preset.value))set(byKey.get(preset.value).theme);
   else markChoice('custom');
   syncAppearance();themeChanged();
  });
  const edited=e=>{if(e.target!==preset){syncAppearance();themeChanged();}};
  target.addEventListener('input',edited);target.addEventListener('change',edited);
  themeFields[key]={get:read,set,options,syncDisabled(locked){for(const {enabled,picker} of Object.values(colors))picker.disabled=locked||!enabled.checked;}};
 }
 const scheduleEnabled=$('[data-schedule-enabled]'),scheduleBox=$('[data-schedule-box]'),start=$('[data-schedule-start]'),end=$('[data-schedule-end]'),previewHost=$('[data-theme-preview]');
 function draftConfig(){
  const base=themeFields.base.get();
  const previous=themeState?.config.schedule;
  const boundary=(field,node)=>previous&&fmtWib(previous[field])===node.value?previous[field]:timeWib(node.value);
  return M.config({base,schedule:scheduleEnabled.checked?{theme:themeFields.schedule.get(),start:boundary('start',start),end:boundary('end',end)}:null});
 }
 const frameURL=new URL('/assets/theme-preview.html?v=R67.1',API);
 const frameStage=$('[data-frame-stage]'),frameStatus=$('[data-frame-status]');
 let frameReady=false,message=null,frameTimeout,previewKey='';
 function fitFrame(){
  if(!frameStage.clientWidth)return;
  const width=previewDesktop?1024:390, height=previewDesktop?670:640;
  const scale=Math.min(1,frameStage.clientWidth/width);
  previewHost.style.width=width+'px';previewHost.style.height=height+'px';
  previewHost.style.transform='scale('+scale+')';frameStage.style.height=Math.ceil(scale*height)+'px';
 }
 if(window.ResizeObserver)new ResizeObserver(fitFrame).observe(frameStage);
 window.addEventListener('resize',fitFrame);
 function postPreview(){if(frameReady&&message)previewHost.contentWindow?.postMessage(message,frameURL.origin);}
 window.addEventListener('message',e=>{
  if(e.source!==previewHost.contentWindow||e.origin!==frameURL.origin||e.data?.type!=='imamstore:preview-ready')return;
  frameReady=true;clearTimeout(frameTimeout);frameStatus.textContent='';postPreview();
 });
 function previewTheme(){
  try{
   const scheduled=previewSchedule&&scheduleEnabled.checked, t=themeFields[scheduled?'schedule':'base'].get(),mode=$('[data-preview-mode]').value;
   const scene=$('[data-preview-scene]').value,p=M.palette(t,mode);
   message={type:'imamstore:preview-theme',theme:t,mode,scene};
   if(!previewHost.hasAttribute('src')){
    previewHost.src=frameURL.href;frameStatus.textContent='Memuat pratinjau toko…';
    frameTimeout=setTimeout(()=>{if(!frameReady)frameStatus.textContent='Pratinjau belum termuat. Periksa koneksi dan deployment aset Store R67.';},9000);
   }
   postPreview();fitFrame();
   $('[data-preview-caption]').textContent=t.name+' · '+(scheduled?'Jadwal':'Dasar')+' · '+(previewDesktop?'Desktop':'Ponsel');
   $('[data-preview-base]').setAttribute('aria-pressed',String(!scheduled));$('[data-preview-schedule]').setAttribute('aria-pressed',String(scheduled));
   const reportKey=JSON.stringify([t,mode]);
   if(reportKey!==previewKey){
    previewKey=reportKey;const dl=$('[data-contrast]');dl.replaceChildren();
    for(const [label,fg,bg] of [['Teks kartu','text','surface'],['Harga','price','surface'],['Harga coret','oldPrice','surface'],['Diskon','discount','discountSoft'],['Voucher','voucher','voucherSoft'],['Flash Sale','flashInk','flashFill'],['Tombol','ink','accent'],['Header','headerInk','header'],['Bottom sheet','text','sheet'],['Popup','text','popup'],['Keranjang','price','cart'],['Checkout','price','checkout']]){
     const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=M.contrast(p[fg],p[bg]).toFixed(2).replace('.',',')+':1';dl.append(dt,dd);
    }
   }
   return true;
  }catch(e){thMsg(themeErrors[e.message]||'Periksa rancangan tema.',true);return false;}
 }
 function themeChanged(){
  if(!themeState||themeBusy)return;
  scheduleBox.hidden=!scheduleEnabled.checked;
  if(!scheduleEnabled.checked)previewSchedule=false;
  $('[data-preview-schedule]').disabled=!themeState||!scheduleEnabled.checked;
  previewTheme();
  try{themeValid=true;themeDirty=JSON.stringify(draftConfig())!==JSON.stringify(themeState.config);thMsg(themeDirty?'Perubahan belum dipublikasikan.':'Konfigurasi sesuai tema tersimpan.')}
  catch(e){themeValid=false;themeDirty=true;thMsg(themeErrors[e.message]||'Periksa pengaturan tema.',true)}
  themeControls();if(!scheduleEnabled.checked)$('[data-preview-schedule]').disabled=true;
 }
 async function themeApi(payload){
  const user=window.firebase?.auth?.()?.currentUser;if(!user||user.isAnonymous)throw Error('AUTH_REQUIRED');
  const token=await user.getIdToken(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const headers={Authorization:'Bearer '+token};if(payload)headers['Content-Type']='application/json';
   const r=await fetch(API+'?slot=theme&admin=1&v=67',{method:payload?'POST':'GET',cache:'no-store',headers,body:payload?JSON.stringify({...payload,version:67}):undefined,signal:controller.signal});
   const data=await r.json();if(!r.ok||!data.success)throw Error(data.code||'REQUEST_FAILED');
   if(data.version!==67||!Number.isSafeInteger(data.revision)||!Array.isArray(data.history)||!Array.isArray(data.library))throw Error('VERSION_MISMATCH');
   return {...data,config:M.config(data.config),history:data.history.map(h=>({...h,config:M.config(h.config)})),library:M.library(data.library)};
  }finally{clearTimeout(timer)}
 }
 function installThemeState(state){
  themeState=state;themeDirty=false;themeValid=true;
  themeFields.base.options();themeFields.schedule.options();
  themeFields.base.set(state.config.base);themeFields.schedule.set(state.config.schedule?.theme||M.presets[2]);
  scheduleEnabled.checked=!!state.config.schedule;scheduleBox.hidden=!scheduleEnabled.checked;
  start.value=fmtWib(state.config.schedule?.start||Date.now()+3600000);
  end.value=fmtWib(state.config.schedule?.end||Date.now()+25*3600000);
  previewSchedule=false;renderLibrary();previewTheme();
  const active=M.effective(state.config);
  $('[data-theme-active]').textContent='Aktif sekarang: '+active.name+' · Revisi '+state.revision+(state.config.schedule?' · Jadwal '+showWib(state.config.schedule.start)+' – '+showWib(state.config.schedule.end):'');
  themeHistory.replaceChildren();
  if(!state.history.length){const p=document.createElement('p');p.textContent='Belum ada riwayat tema.';themeHistory.append(p)}
  for(const h of state.history){
   const row=document.createElement('div');row.className='ist-history-row';const copy=document.createElement('span'),btn=document.createElement('button');
   copy.textContent='Revisi '+h.revision+' · '+h.config.base.name+' · '+showWib(h.at)+(h.config.schedule?' · Termasuk jadwal':'');
   btn.type='button';btn.textContent='Pulihkan';btn.addEventListener('click',()=>publishTheme('rollback',h.revision));row.append(copy,btn);themeHistory.append(row);
  }
 }
 async function loadTheme(){
  if(themeBusy||!M)return;
  themeBusy=true;themeControls();thMsg('Memuat konfigurasi tema…');
  try{installThemeState(await themeApi());thMsg('Tema siap disunting. Perubahan hanya berlaku setelah dipublikasikan.')}
  catch(e){thMsg(themeErrors[e.message]||'Konfigurasi belum tersedia. Periksa layanan tampilan ImamStore.',true)}
  finally{themeBusy=false;themeControls();$('[data-preview-schedule]').disabled=!themeState||!scheduleEnabled.checked}
 }
 async function publishTheme(action,rev){
  if(themeBusy||!themeState)return;
  let payload;
  try{payload=action==='publish'?{action,expectedRevision:themeState.revision,config:draftConfig()}:{action,expectedRevision:themeState.revision,revision:rev}}
  catch(e){thMsg(themeErrors[e.message]||'Periksa pengaturan tema.',true);return}
  if(!window.confirm(action==='rollback'?'Pulihkan konfigurasi tema ini untuk semua pengunjung?':'Publikasikan tema dan jadwal untuk seluruh pengunjung ImamStore?'))return;
  themeBusy=true;themeControls();thMsg('Menyimpan tema…');
  try{installThemeState(await themeApi(payload));thMsg('Tema berhasil dipublikasikan. Pengunjung menerima pembaruan dalam waktu sekitar 1–2 menit.')}
  catch(e){thMsg(themeErrors[e.message]||'Penyimpanan belum terkonfirmasi. Muat ulang sebelum mencoba lagi.',true)}
  finally{themeBusy=false;themeControls();$('[data-preview-schedule]').disabled=!themeState||!scheduleEnabled.checked}
 }
  function renderLibrary(){
  const list=$('[data-library-list]');list.replaceChildren();
  if(!themeState.library.length){list.textContent='Belum ada tema di koleksi.';return;}
  for(const item of themeState.library){
   const row=document.createElement('div'),title=document.createElement('strong');row.className='ist-library-row';title.textContent=item.theme.name;row.append(title);
   function action(text,fn,scheduled=false){const b=document.createElement('button');b.type='button';b.textContent=text;if(scheduled)b.dataset.useSchedule='';b.addEventListener('click',fn);row.append(b);}
   const use=target=>{themeFields[target].set(item.theme);previewSchedule=target==='schedule';themeChanged();};
   action('Pakai di dasar',()=>use('base'));action('Pakai di jadwal',()=>use('schedule'),true);
   action('Ganti isi',()=>changeLibrary('saveTheme',item.key));action('Hapus',()=>changeLibrary('deleteTheme',item.key));list.append(row);
  }
 }
 async function changeLibrary(action,key){
  if(!themeState||themeBusy)return;
  const status=$('[data-library-status]');
  if(key&&!window.confirm(action==='deleteTheme'?'Hapus tema ini dari koleksi?':'Ganti tema koleksi dengan rancangan yang dipilih?'))return;
  let payload;
  try{
   payload={action,expectedRevision:themeState.revision,key:key||crypto.randomUUID()};
   if(action==='saveTheme')payload.theme=themeFields[$('[data-library-target]').value].get();
  }catch(e){status.textContent=themeErrors[e.message]||'Periksa rancangan tema.';return;}
  themeBusy=true;themeControls();
  try{
   themeState=await themeApi(payload);renderLibrary();status.textContent=action==='saveTheme'?'Rancangan tersimpan di koleksi.':'Tema dihapus dari koleksi.';
   $('[data-theme-active]').textContent='Aktif sekarang: '+M.effective(themeState.config).name+' · Revisi '+themeState.revision;
  }catch(e){status.textContent=themeErrors[e.message]||'Perubahan koleksi belum terkonfirmasi. Muat ulang untuk memeriksa.';}
  finally{themeBusy=false;themeControls();}
 }

 if(M){
  setupThemeEditor($('[data-theme-base]'),'base');setupThemeEditor($('[data-theme-scheduled]'),'schedule');
  scheduleEnabled.addEventListener('change',themeChanged);start.addEventListener('input',themeChanged);end.addEventListener('input',themeChanged);
  $('[data-preview-base]').addEventListener('click',()=>{previewSchedule=false;previewTheme()});
  $('[data-preview-schedule]').addEventListener('click',()=>{previewSchedule=true;previewTheme()});
  $('[data-preview-device]').addEventListener('click',()=>{previewDesktop=!previewDesktop;$('[data-preview-device]').textContent=previewDesktop?'Lihat ponsel':'Lihat desktop';previewTheme()});
  $('[data-preview-expand]').addEventListener('click',e=>{
   const expanded=themePanel.classList.toggle('ist-expanded');
   e.currentTarget.setAttribute('aria-expanded',String(expanded));e.currentTarget.textContent=expanded?'Kembali ke editor':'Perbesar pratinjau';fitFrame();
  });
  $('[data-preview-mode]').addEventListener('change',previewTheme);
  $('[data-preview-scene]').addEventListener('change',previewTheme);
  $('[data-library-target]').addEventListener('change',themeControls);
  $('[data-library-save]').addEventListener('click',()=>changeLibrary('saveTheme'));
  $('[data-theme-export]').addEventListener('click',()=>{
   if(!themeState||themeBusy)return;
   const backup={format:'imamstore-theme-67',config:themeState.config,library:themeState.library};
   const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='ImamStore-Tema-R67-rev-'+themeState.revision+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  });
  $('[data-theme-import]').addEventListener('change',async e=>{
   const file=e.target.files[0];e.target.value='';if(!file||!themeState||themeBusy)return;
   const status=$('[data-backup-status]'),expectedRevision=themeState.revision;
   themeBusy=true;themeControls();
   try{
    if(file.size>65536)throw Error('THEME_INVALID');
    const raw=JSON.parse(await file.text());
    if(raw?.format!=='imamstore-theme-67')throw Error('THEME_INVALID');
    const config=M.config(raw.config),library=M.library(raw.library);
    if(!window.confirm('Pulihkan tema “'+config.base.name+'”, jadwal, dan '+library.length+' tema koleksi? Rancangan yang sedang disunting juga akan diganti.'))return;
    installThemeState(await themeApi({action:'restoreBackup',expectedRevision,config,library}));
    status.textContent='Cadangan berhasil dipulihkan.';thMsg('Konfigurasi cadangan sudah dipublikasikan.');
   }catch(error){status.textContent=themeErrors[error.message]||'Cadangan belum dapat dipulihkan. Periksa file atau muat ulang.';}
   finally{themeBusy=false;themeControls();}
  });
  themeSave.addEventListener('click',()=>publishTheme('publish'));
  themeReload.addEventListener('click',()=>{if(!themeDirty||window.confirm('Buang perubahan tema yang belum dipublikasikan?'))loadTheme()});
 }
 function selectTab(next){
  if(busy||themeBusy||next===themeMode)return;
  if(themeMode==='banner'&&draft&&!window.confirm('Foto belum dipublikasikan. Buang perubahan foto?'))return;
  if(themeMode==='theme'&&themeDirty&&!window.confirm('Tema belum dipublikasikan. Buang perubahan tema?'))return;
  if(themeMode==='banner'&&draft){draft=null;file.value='';render(published);controls()}
  themeMode=next;
  $('[data-isa-banners]').hidden=next!=='banner';themePanel.hidden=next!=='theme';
  tabBanner.setAttribute('aria-pressed',String(next==='banner'));tabTheme.setAttribute('aria-pressed',String(next==='theme'));
  if(next==='theme')loadTheme();else{themeDirty=false;controls()}
 }
 tabBanner.addEventListener('click',()=>selectTab('banner'));tabTheme.addEventListener('click',()=>selectTab('theme'));

 trigger.addEventListener('click',open);
 save.addEventListener('click',()=>publish('save'));
 reset.addEventListener('click',()=>publish('reset'));
 toggle.addEventListener('click',()=>publish('visibility'));
 $('[data-close]').addEventListener('click',()=>{if(!busy&&!themeBusy&&(!themeDirty||window.confirm('Buang perubahan tema yang belum dipublikasikan?')))dialog.close()});
 dialog.addEventListener('cancel',e=>{if(busy||themeBusy||(themeDirty&&!window.confirm('Buang perubahan tema yang belum dipublikasikan?')))e.preventDefault()});
 dialog.addEventListener('close',()=>trigger.focus({preventScroll:true}));
})();
