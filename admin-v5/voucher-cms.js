/* ImamStore Admin Voucher Center R35: native, isolated UI; Firestore writes via protected server API only. */
(()=>{'use strict';
 const API='https://store.imamsales.com/.netlify/functions/voucher-cms';
 const $=id=>document.getElementById(id);
 const create=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
 const rupiah=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
 const errMsg={VOUCHER_IDENTITY_IMMUTABLE:'Jenis voucher tidak dapat diubah pada voucher yang sudah ada. Buat voucher baru untuk jenis berbeda.',AUTH_REQUIRED:'Masuk ke akun admin terlebih dahulu.',SESSION_INVALID:'Sesi berakhir. Masuk kembali.',ADMIN_REQUIRED:'Akses khusus admin.',VOUCHER_INVALID:'Periksa nilai, kode dan tanggal voucher.',VOUCHER_LIMIT_BELOW_USED:'Kuota tidak boleh kurang dari penggunaan sebelumnya.',VOUCHER_SERVICE_UNAVAILABLE:'Koneksi voucher belum tersedia. Coba kembali.'};
 let all=[],mode='list',editing='',type='product_fixed',busy=false,lastFocus=null;
 const frame=create('div','ivc-screen');frame.id='imamVoucherCenter';frame.hidden=true;
 frame.innerHTML='<div class="ivc-panel" role="dialog" aria-modal="true" aria-labelledby="ivcTitle"><div class="ivc-top"><div><h2 id="ivcTitle">Kelola Voucher</h2><p>Promo ImamStore • tersimpan otomatis</p></div><div class="ivc-actions"><button type="button" class="ivc-button ivc-button-primary" id="ivcNew">+ Voucher Baru</button><button type="button" class="ivc-button" id="ivcClose" aria-label="Tutup">✕</button></div></div><main class="ivc-body" id="ivcBody"><p>Menyiapkan voucher…</p></main><div class="ivc-footer" id="ivcFooter"></div></div>';
 const msg=(text,kind='info')=>{const e=$('ivcMessage');if(e){e.textContent=text;e.dataset.kind=kind;e.hidden=!text}};
 const btn=(text,fn,primary=false)=>{const b=create('button','ivc-button'+(primary?' ivc-button-primary':''),text);b.type='button';b.onclick=fn;return b};
 const current=()=>{try{return window.firebase?.auth?.()?.currentUser||null}catch{return null}};
 async function api(url,opt={}){
  const me=current();if(!me||me.isAnonymous)throw Object.assign(new Error('AUTH_REQUIRED'),{code:'AUTH_REQUIRED'});
  const token=await me.getIdToken();const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),12000);
  try{const res=await fetch(url,{...opt,signal:abort.signal,cache:'no-store',headers:{...(opt.headers||{}),Authorization:'Bearer '+token}});
   const data=await res.json();if(!res.ok||data.success!==true)throw Object.assign(new Error(data.code||'REQUEST_FAILED'),{code:data.code||'REQUEST_FAILED'});
   return data;
  }finally{clearTimeout(timer)}
 }
 function clear(parent){parent.replaceChildren()}
 function content(){return $('ivcBody')}
 function setBusy(v){busy=v;for(const b of frame.querySelectorAll('button'))b.disabled=v}
 async function send(data){return api(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})}
 const safeDate=v=>typeof v==='string'?v:'';
 function count(){const active=all.filter(v=>v.active&&v.expiresOn>=new Date().toISOString().slice(0,10)).length;return {active,inactive:all.length-active}}
 function renderList(message=''){
  mode='list';editing='';$('ivcTitle').textContent='Kelola Voucher';$('ivcNew').hidden=false;
  const body=content(),foot=$('ivcFooter');clear(body);clear(foot);
  const notice=create('div','ivc-message',message);notice.id='ivcMessage';notice.hidden=!message;body.append(notice);
  const summary=create('div','ivc-summary');const {active,inactive}=count();
  for(const [name,num] of [['Total voucher',all.length],['Aktif',active],['Tidak aktif',inactive]]){
   const el=create('div','ivc-stat');el.append(create('b','',String(num)),create('small','',name));summary.append(el);
  }body.append(summary);
  const list=create('div','ivc-list');body.append(list);
  for(const v of all){
   const card=create('article','ivc-card'),info=create('div');info.append(create('div','ivc-code',v.code),create('h3','',v.name));
   const detail=v.type.endsWith('_percent')?v.discount+'%'+(v.maxDiscount?' • Maks. '+rupiah(v.maxDiscount):''):rupiah(v.discount);
   info.append(create('p','',detail+' • Min. '+rupiah(v.minimumSubtotal)+' • Sampai '+v.expiresOn));
   const st=create('span','ivc-status'+(v.active?'':' off'),v.active?'Aktif':'Nonaktif');info.append(st);
   info.append(create('p','',v.audience==='member'?'Eksklusif Member ImamStore':v.audience==='follower'||v.requiresFollow?'Khusus Pengikut Toko':'Promo untuk Semua Pelanggan'));
   const actions=create('div','ivc-actions');actions.append(btn('Edit',()=>renderForm(v)));
   if(v.active)actions.append(btn('Nonaktifkan',()=>disable(v)));
   else actions.append(btn('Aktifkan',()=>renderForm(v)));
   card.append(info,actions);list.append(card);
  }
  if(!all.length)list.append(create('p','ivc-muted','Belum ada voucher. Tambahkan voucher pertama.'));
  foot.append(btn('Tutup',close));
 }
 const field=(form,label,name,defaultValue,{type='text',min,max,wide=false,required=true,placeholder=''}={})=>{
  const wrap=create('label','ivc-field'+(wide?' wide':''));wrap.append(create('span','',label));
  const input=create('input');input.name=name;input.type=type;input.value=defaultValue??'';input.required=required;
  if(min!=null)input.min=String(min);if(max!=null){if(type==='text')input.maxLength=Number(max);else input.max=String(max)}if(placeholder)input.placeholder=placeholder;
  input.autocomplete='off';wrap.append(input);form.append(wrap);return input;
 };
 // R57A: presentation only. The existing save payload and server rules remain authoritative.
 function previewVoucherTerms(v){
  const slot=v.type.startsWith('store_')?'Belanja Toko':v.type==='shipping_fixed'?'Ongkir':'Produk';
  const nominal=(x)=>/^\d+$/.test(String(x??''))&&Number.isSafeInteger(Number(x))&&Number(x)>=0?rupiah(Number(x)):'Belum diisi';
  const lines=[
   'Kategori: '+slot+' — maksimal satu voucher per kategori dalam satu pesanan.',
   'Potongan: '+(v.type.endsWith('_percent')?(v.discount?String(v.discount)+'%':'Belum diisi'):nominal(v.discount)),
   'Minimal belanja: '+nominal(v.minimumSubtotal),
   'Berlaku: '+(v.startsOn||'Sejak diaktifkan')+' sampai '+(v.expiresOn||'Belum diisi')+' (WIB).',
   'Batas penggunaan: '+(v.maxUsesPerAccount||'Belum diisi')+' kali per akun.',
   'Kuota total: '+(v.maxTotalUses||'Tidak dibatasi oleh kuota total')+'.',
   v.audience==='member'?'Khusus Member ImamStore aktif.':v.audience==='follower'?'Khusus pengikut ImamStore.':'Untuk semua pelanggan yang memenuhi syarat.',
  ];
  if(v.type.endsWith('_percent'))lines.push('Batas nominal potongan: '+(v.maxDiscount?nominal(v.maxDiscount):'Tidak ditetapkan')+'.');
  if(slot==='Produk')lines.push(v.allowOnDiscounted?'Dapat berlaku pada produk promo sesuai kebijakan.':'Hanya produk harga reguler yang memenuhi syarat.');
  if(slot==='Belanja Toko')lines.push(v.canCombineWithProductVoucher?'Dapat digabung dengan satu voucher Produk jika memenuhi syarat.':'Tidak dapat digabung dengan voucher Produk.');
  if(slot==='Ongkir')lines.push('Potongan tidak melebihi biaya pengiriman yang memenuhi syarat.');
  if(v.description)lines.push('Keterangan tambahan: '+v.description);
  return lines;
 }
 function renderForm(v=null){
  mode='edit';editing=v?.code||'';type=v?.type||'product_fixed';$('ivcTitle').textContent=v?'Edit Voucher':'Voucher Baru';$('ivcNew').hidden=true;
  const body=content(),foot=$('ivcFooter');clear(body);clear(foot);
  const notice=create('div','ivc-message');notice.id='ivcMessage';notice.hidden=true;body.append(notice);
  const form=create('form','ivc-form');form.id='ivcForm';body.append(form);
  const code=field(form,'Kode Voucher (ID permanen)','code',v?.code||'',{max:40,placeholder:'Contoh: HEMAT20'});code.readOnly=!!v;
  field(form,'Nama Voucher (boleh diubah)','name',v?.name||'',{max:100,placeholder:'Voucher Membership'});
  const typewrap=create('div','ivc-field wide');typewrap.append(create('span','','Jenis Promo'));
  const segments=create('div','ivc-segments');typewrap.append(segments);form.append(typewrap);
  const types=[['product_fixed','Voucher Produk (Rp)'],['product_percent','Voucher Produk (%)'],['shipping_fixed','Diskon Ongkir'],['store_fixed','Voucher Belanja (Rp)'],['store_percent','Voucher Belanja (%)']];
  let discountLabel=()=>{const label=form.querySelector('input[name=discount]')?.closest('label')?.querySelector('span');if(label)label.textContent=type.endsWith('_percent')?'Persentase diskon (%)':'Nominal potongan (Rp)';
   const maxdiscount=form.querySelector('input[name=maxDiscount]')?.closest('label');if(maxdiscount)maxdiscount.hidden=!type.endsWith('_percent')};
  function pick(which){if(v&&which!==v.type)return;type=which;for(const b of segments.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.type===type));discountLabel()}
  for(const [k,label] of types){const b=btn(label,()=>pick(k));b.dataset.type=k;segments.append(b)}
  field(form,'Minimal pembelian (Rp)','minimumSubtotal',v?.minimumSubtotal??0,{type:'number',min:0});
  field(form,'Potongan','discount',v?.discount??5000,{type:'number',min:1});
  field(form,'Maksimal diskon persen (Rp)','maxDiscount',v?.maxDiscount??'',{type:'number',min:1,required:false});
  field(form,'Batas pakai per akun','maxUsesPerAccount',v?.maxUsesPerAccount??5,{type:'number',min:1,max:100});
  field(form,'Kuota total (opsional)','maxTotalUses',v?.maxTotalUses??'',{type:'number',min:1,required:false,placeholder:'Kosong = tidak dibatasi'});
  field(form,'Mulai berlaku','startsOn',safeDate(v?.startsOn),{type:'date',required:false});
  field(form,'Berlaku sampai','expiresOn',v?.expiresOn||'2027-12-31',{type:'date'});
  const description=field(form,'Deskripsi promo / ketentuan tambahan','description',v?.description||'',{max:200,required:false,wide:true,placeholder:'Contoh: Promo apresiasi pelanggan ImamStore'});
  description.closest('label').append(create('small','ivc-muted','Maksimal 200 karakter. Teks publik; tidak mengubah aturan diskon, kuota atau kelayakan.'));
  const stackWrap=create('div','ivc-field wide');stackWrap.id='ivcStackWrap';
  const allowDiscount=btn('Tidak dapat digabung dengan produk yang sudah diskon',()=>{
   allowDiscount.dataset.active=String(allowDiscount.dataset.active!=='true');
   allowDiscount.setAttribute('aria-pressed',allowDiscount.dataset.active);
   allowDiscount.textContent=allowDiscount.dataset.active==='true'?'✓ Boleh dipakai pada produk yang sudah diskon':'Tidak dapat digabung dengan produk yang sudah diskon';
  });
  allowDiscount.dataset.active=String(v?.allowOnDiscounted===true);
  if(v?.allowOnDiscounted===true){allowDiscount.textContent='✓ Boleh dipakai pada produk yang sudah diskon';allowDiscount.setAttribute('aria-pressed','true')}
  stackWrap.append(create('span','','Aturan Penggabungan Diskon Produk'),allowDiscount);form.append(stackWrap);
  const comboWrap=create('div','ivc-field wide');comboWrap.id='ivcComboWrap';
  const combo=btn('Boleh digabung dengan voucher produk',()=>{
   combo.dataset.active=String(combo.dataset.active!=='true');
   combo.setAttribute('aria-pressed',combo.dataset.active);
   combo.textContent=combo.dataset.active==='true'?'✓ Boleh digabung dengan voucher produk':'Tidak boleh digabung dengan voucher produk';
  });combo.dataset.active=String(v?.canCombineWithProductVoucher!==false);
  comboWrap.append(create('span','','Kombinasi dengan Voucher Produk'),combo);form.append(comboWrap);
  // R44: audience is distinct from voucher slot. BELANJA50 stays follower-only.
  const audWrap=create('div','ivc-field wide');audWrap.id='ivcAudienceWrap';
  audWrap.append(create('span','','Syarat penerima voucher'));
  const audienceGroup=create('div','ivc-segments');audWrap.append(audienceGroup);form.append(audWrap);
  let audience=v?.audience||(type.startsWith('store_')?'follower':'public');
  const audienceItems=[['public','Semua Pelanggan'],['follower','Pengikut ImamStore'],['member','Member Aktif (Eksklusif)']];
  function audienceDraw(){for(const b of audienceGroup.querySelectorAll('button')){
    const notAllowed=(type.startsWith('store_')&&b.dataset.audience==='public')||(editing==='BELANJA50'&&b.dataset.audience!=='follower');
    b.disabled=notAllowed;b.setAttribute('aria-pressed',String(audience===b.dataset.audience))
  }}
  for(const [value,label] of audienceItems){const b=btn(label,()=>{audience=value;audienceDraw()});b.dataset.audience=value;audienceGroup.append(b)}
  const previousPick=pick;
  pick=function(which){previousPick(which);if(type.startsWith('store_')&&audience==='public')audience='follower';audienceDraw()};
  const priorDiscountLabel=discountLabel;
  discountLabel=()=>{priorDiscountLabel();comboWrap.hidden=!type.startsWith('store_');stackWrap.hidden=!type.startsWith('product_')};
  const statuswrap=create('div','ivc-field wide');const statusbtn=btn(v?.active===false?'Nonaktif — ketuk untuk mengaktifkan':'Aktif — ketuk untuk menonaktifkan',()=>{
   statusbtn.dataset.active=String(statusbtn.dataset.active!=='true');
   statusbtn.textContent=statusbtn.dataset.active==='true'?'Aktif — ketuk untuk menonaktifkan':'Nonaktif — ketuk untuk mengaktifkan';
  });statusbtn.dataset.active=String(v?.active!==false);statuswrap.append(create('span','','Status Voucher'),statusbtn);form.append(statuswrap);
  pick(type);
  const preview=create('section','ivc-field wide');
  preview.append(create('strong','','Pratinjau Syarat & Ketentuan'));
  const previewList=create('ul');preview.append(previewList,create('small','ivc-muted','Pratinjau informasi. Ketentuan dan kelayakan akhir mengikuti validasi server.'));form.append(preview);
  function updatePreview(){
   const data=Object.fromEntries(new FormData(form));
   previewList.replaceChildren(...previewVoucherTerms({...data,type,audience,allowOnDiscounted:allowDiscount.dataset.active==='true',canCombineWithProductVoucher:combo.dataset.active==='true'}).map(line=>create('li','',line)));
  }
  form.addEventListener('input',updatePreview);form.addEventListener('change',updatePreview);form.addEventListener('click',updatePreview);updatePreview();
  const cancel=btn('Batal',()=>renderList());const save=btn('Simpan Voucher',()=>form.requestSubmit(),true);
  foot.append(cancel,save);
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(busy||!form.reportValidity())return;
   const data=Object.fromEntries(new FormData(form));
   const voucher={code:String(data.code||'').trim().toUpperCase(),name:String(data.name||'').trim(),type,
    discount:Number(data.discount),minimumSubtotal:Number(data.minimumSubtotal),
    maxDiscount:type.endsWith('_percent')&&data.maxDiscount?Number(data.maxDiscount):null,
    maxUsesPerAccount:Number(data.maxUsesPerAccount),maxTotalUses:data.maxTotalUses?Number(data.maxTotalUses):null,
    startsOn:data.startsOn||null,expiresOn:data.expiresOn,description:String(data.description||'').trim(),
    active:statusbtn.dataset.active==='true',audience,
    ...(type.startsWith('store_')?{requiresFollow:audience==='follower',canCombineWithProductVoucher:combo.dataset.active==='true'}:{}),
    ...(type.startsWith('product_')?{allowOnDiscounted:allowDiscount.dataset.active==='true'}:{})};
   try{setBusy(true);await send({action:'save',voucher});await load('Voucher berhasil disimpan dan dipublikasikan.');}
   catch(e){msg(errMsg[e.code]||'Gagal menyimpan voucher. Coba kembali.','error')}
   finally{setBusy(false)}
  });
 }
 async function disable(v){
  if(busy)return;try{setBusy(true);await send({action:'disable',code:v.code});await load('Voucher dinonaktifkan.');}
  catch(e){msg(errMsg[e.code]||'Gagal memperbarui voucher.','error')}
  finally{setBusy(false)}
 }
 async function load(message=''){
  if(mode==='list')content().textContent='Memuat daftar voucher…';
  const result=await api(API+'?admin=1');all=result.vouchers||[];renderList(message);
 }
 async function open(){
  if(!frame.isConnected)document.body.append(frame);
  lastFocus=document.activeElement;frame.hidden=false;
  document.getElementById('site-menu-dropdown')?.classList.remove('is-open');
  $('ivcClose').focus();
  try{await load()}catch(e){content().textContent=errMsg[e.code]||'Tidak dapat memuat voucher. Silakan verifikasi sesi admin.'}
 }
 function close(){frame.hidden=true;lastFocus?.focus?.()}
 frame.addEventListener('click',e=>{if(e.target===frame)close()});
 frame.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 frame.querySelector('#ivcNew').addEventListener('click',()=>renderForm());
 frame.querySelector('#ivcClose').addEventListener('click',close);
 document.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('imamVoucherOpen')?.addEventListener('click',open);
 });
})();
