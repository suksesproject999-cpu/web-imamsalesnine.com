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
  <h3>Tema dasar</h3><div data-theme-base></div>
  <label class="ist-schedule-toggle"><input type="checkbox" data-schedule-enabled> Aktifkan tema secara terjadwal</label>
  <div data-schedule-box hidden><p>Periode otomatis · zona waktu WIB. Setelah berakhir, kembali ke tema dasar.</p><div data-theme-scheduled></div><label class="isa-label">Mulai (WIB)<input type="datetime-local" data-schedule-start></label><label class="isa-label">Berakhir (WIB)<input type="datetime-local" data-schedule-end></label></div>
  <h3>Pratinjau warna</h3><p class="isa-note">Simulasi komponen, bukan halaman live. Foto banner asli tetap dipertahankan.</p>
  <div class="isa-actions ist-preview-controls"><button type="button" data-preview-base>Dasar</button><button type="button" data-preview-schedule>Jadwal</button><button type="button" data-preview-device>Pratinjau desktop</button></div>
  <div class="ist-preview" data-theme-preview><header><i class="ist-preview-ornament" data-preview-ornament></i><strong>ImamStore</strong><small data-preview-name></small><div class="ist-preview-search">Cari produk otomotif</div></header><nav><b>Toko</b><span>Produk</span><span>Kategori</span><span>Favorit</span></nav><div class="ist-preview-body"><div class="ist-preview-banner"><small data-preview-target></small><strong>Pilihan Produk Otomotif</strong></div><div class="ist-preview-voucher">Voucher Toko <b>Simpan</b></div><div class="ist-preview-grid"><article><div>LED</div><strong>Lampu Motor</strong><small>Rp 150.000</small></article><article><div>AKI</div><strong>Aksesori Motor</strong><small>Rp 250.000</small></article></div><div class="ist-preview-cta">Keranjang · Checkout</div></div></div>
  <div class="isa-actions"><button type="button" data-theme-save disabled>Publikasikan tema</button><button type="button" data-theme-reload>Muat ulang</button></div>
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
  dialog.showModal();themeMode='banner';themeDirty=false;$('[data-isa-banners]').hidden=false;themePanel.hidden=true;tabBanner.setAttribute('aria-pressed','true');tabTheme.setAttribute('aria-pressed','false');ready=false;loaded=false;busy=true;draft=null;published=null;enabled=true;file.value='';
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
 const themeErrors={...errors,VERSION_MISMATCH:'Layanan tema belum versi R66. Deploy project ImamStore dahulu.',THEME_CONFLICT:'Tema berubah dari sesi admin lain. Muat ulang sebelum menyimpan.',THEME_INVALID:'Pilihan tema tidak valid.',THEME_CONTRAST:'Warna aksen harus cukup terang dan warna header cukup gelap agar teks terbaca.',SCHEDULE_INVALID:'Periksa periode jadwal (maksimal 366 hari).',THEME_REVISION_MISSING:'Versi ini tidak lagi tersedia.',THEME_DATA_INVALID:'Konfigurasi tema server tidak dapat dibaca. Hubungi pengelola.'};
 const fmtWib=ms=>new Date(ms+7*3600000).toISOString().slice(0,16);
 const timeWib=value=>value?Date.parse(value+':00+07:00'):NaN;
 const showWib=ms=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(ms)+' WIB';
 function themeControls(){
  tabBanner.disabled=themeBusy||busy;tabTheme.disabled=themeBusy||busy||!M;
  themePanel.querySelectorAll('input,select,button').forEach(el=>{el.disabled=themeBusy||(!themeState&&el!==themeReload)});
  themeSave.disabled=themeBusy||!themeState||!themeDirty||!themeValid;
  $('[data-close]').disabled=busy||themeBusy;
  themePanel.setAttribute('aria-busy',String(themeBusy));
 }
 function setupThemeEditor(target,key){
  target.innerHTML='<label class="isa-label">Pilih tema<select data-preset></select></label><fieldset data-custom hidden><legend>Pengaturan custom</legend><label class="isa-label">Nama tema<input data-name maxlength="48" value="Tema Custom"></label><div class="ist-colors"><label>Warna aksen<input type="color" data-accent value="#8cc63f"></label><label>Warna header<input type="color" data-header value="#253c1d"></label></div><label class="isa-label">Mode dasar<select data-mode><option value="light">Terang</option><option value="dark">Gelap</option></select></label><label class="isa-label">Ornamen header<select data-ornament><option value="none">Tanpa ornamen</option><option value="spark">Kilau perayaan</option><option value="crescent">Bulan & bintang</option></select></label></fieldset>';
  const q=s=>target.querySelector(s),preset=q('[data-preset]');
  const editor={target,preset,custom:q('[data-custom]'),name:q('[data-name]'),accent:q('[data-accent]'),header:q('[data-header]'),mode:q('[data-mode]'),ornament:q('[data-ornament]'),reuse:[]};
  function syncCustom(){editor.custom.hidden=preset.value!=='custom'}
  function selectTheme(t){
   if(t.id==='custom'){preset.value='custom';editor.name.value=t.name;editor.accent.value=t.accent;editor.header.value=t.header;editor.mode.value=t.mode;editor.ornament.value=t.ornament}
   else preset.value=t.id;
   syncCustom();
  }
  editor.set=selectTheme;
  editor.options=()=>{
   const list=[...M.presets];editor.reuse=[];
   for(const c of [themeState.config,...themeState.history.map(h=>h.config)])for(const t of [c.base,c.schedule?.theme]){
    if(t?.id==='custom'&&!editor.reuse.some(x=>JSON.stringify(x)===JSON.stringify(t)))editor.reuse.push(t);
   }
   preset.replaceChildren(...list.map(t=>new Option(t.name,t.id)),new Option('Buat tema custom','custom'),...editor.reuse.map((t,i)=>new Option('Gunakan kembali · '+t.name,'reuse:'+i)));
  };
  editor.get=()=>M.normalize(preset.value==='custom'?{id:'custom',name:editor.name.value,accent:editor.accent.value,header:editor.header.value,mode:editor.mode.value,ornament:editor.ornament.value}:M.presets.find(t=>t.id===preset.value));
  preset.addEventListener('change',()=>{if(preset.value.startsWith('reuse:'))selectTheme(editor.reuse[Number(preset.value.slice(6))]);syncCustom();themeChanged()});
  target.addEventListener('input',e=>{if(e.target!==preset)themeChanged()});target.addEventListener('change',e=>{if(e.target!==preset)themeChanged()});
  themeFields[key]=editor;
 }
 const scheduleEnabled=$('[data-schedule-enabled]'),scheduleBox=$('[data-schedule-box]'),start=$('[data-schedule-start]'),end=$('[data-schedule-end]'),previewHost=$('[data-theme-preview]');
 function draftConfig(){
  const base=themeFields.base.get();
  return M.config({base,schedule:scheduleEnabled.checked?{theme:themeFields.schedule.get(),start:timeWib(start.value),end:timeWib(end.value)}:null});
 }
 function previewTheme(){
  try{
   const t=previewSchedule&&scheduleEnabled.checked?themeFields.schedule.get():themeFields.base.get(),p=M.palette(t);
   for(const [k,v] of Object.entries(p))if(k!=='mode'&&k!=='ornament')previewHost.style.setProperty('--preview-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),v);
   previewHost.dataset.ornament=p.ornament;previewHost.dataset.desktop=String(previewDesktop);
   $('[data-preview-name]').textContent=t.name;
   $('[data-preview-target]').textContent=previewSchedule&&scheduleEnabled.checked?'Tema jadwal':'Tema dasar';
   $('[data-preview-ornament]').textContent=p.ornament==='spark'?'✦ ✧ ✦':p.ornament==='crescent'?'☾ ✧':'';
   return true;
  }catch(e){thMsg(themeErrors[e.message]||'Tema belum valid.',true);return false}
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
   const r=await fetch(API+'?slot=theme&admin=1',{method:payload?'POST':'GET',cache:'no-store',headers,body:payload?JSON.stringify({...payload,version:66}):undefined,signal:controller.signal});
   const data=await r.json();if(!r.ok||!data.success)throw Error(data.code||'REQUEST_FAILED');
   if(data.version!==66||!Number.isSafeInteger(data.revision)||!Array.isArray(data.history))throw Error('VERSION_MISMATCH');
   return {...data,config:M.config(data.config),history:data.history.map(h=>({...h,config:M.config(h.config)}))};
  }finally{clearTimeout(timer)}
 }
 function installThemeState(state){
  themeState=state;themeDirty=false;themeValid=true;
  themeFields.base.options();themeFields.schedule.options();
  themeFields.base.set(state.config.base);themeFields.schedule.set(state.config.schedule?.theme||M.presets[2]);
  scheduleEnabled.checked=!!state.config.schedule;scheduleBox.hidden=!scheduleEnabled.checked;
  start.value=fmtWib(state.config.schedule?.start||Date.now()+3600000);
  end.value=fmtWib(state.config.schedule?.end||Date.now()+25*3600000);
  previewSchedule=false;previewTheme();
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
  themeBusy=true;themeDirty=false;themeControls();thMsg('Memuat konfigurasi tema…');
  try{installThemeState(await themeApi());thMsg('Tema siap disunting. Perubahan hanya berlaku setelah dipublikasikan.')}
  catch(e){themeState=null;thMsg(themeErrors[e.message]||'Konfigurasi belum tersedia. Deploy ImamStore R66 terlebih dahulu.',true)}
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
 if(M){
  setupThemeEditor($('[data-theme-base]'),'base');setupThemeEditor($('[data-theme-scheduled]'),'schedule');
  scheduleEnabled.addEventListener('change',themeChanged);start.addEventListener('input',themeChanged);end.addEventListener('input',themeChanged);
  $('[data-preview-base]').addEventListener('click',()=>{previewSchedule=false;previewTheme()});
  $('[data-preview-schedule]').addEventListener('click',()=>{previewSchedule=true;previewTheme()});
  $('[data-preview-device]').addEventListener('click',()=>{previewDesktop=!previewDesktop;$('[data-preview-device]').textContent=previewDesktop?'Pratinjau HP':'Pratinjau desktop';previewTheme()});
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
