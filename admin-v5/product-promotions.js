/** ImamStore R41 — CMS-backed product/variant picker, no manual IDs.
 * Internal stable IDs still travel to the R40 pricing endpoint. Admin auth is server-verified.
 * No product write until a separate preview and explicit save/disable.
 */
(()=>{'use strict';
 const API='https://store.imamsales.com/.netlify/functions/product-promotions';
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
 const money=n=>'Rp'+Math.round(Number(n)||0).toLocaleString('id-ID');
 const root=make('div','ipr-backdrop');root.id='imamPromotionCenter';root.hidden=true;
 const panel=make('section','ipr-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','iprTitle');root.append(panel);
 panel.innerHTML=`<header class="ipr-head"><div><h2 id="iprTitle">Diskon Produk</h2><p>Pilih produk langsung dari katalog CMS ImamStore</p></div><button type="button" id="iprClose" aria-label="Tutup">✕</button></header>
 <div class="ipr-body"><div id="iprNotice" hidden role="status"></div>
 <section class="ipr-picker"><label for="iprSearch">Cari produk berdasarkan nama</label>
 <input type="search" id="iprSearch" placeholder="Contoh: Lampu, aki, shroud..." autocomplete="off">
 <p class="ipr-summary" id="iprCatalogInfo" role="status">Katalog dimuat ketika menu dibuka.</p>
 <div id="iprProducts" class="ipr-products" aria-label="Daftar produk untuk promo"></div>
 <button type="button" id="iprMore" hidden>Muat produk berikutnya</button>
 <p class="ipr-selected" id="iprSelected">Belum ada produk dipilih.</p></section>
 <form id="iprForm"><div class="ipr-label">Jenis diskon</div><div class="ipr-types"><button type="button" data-type="percent" aria-pressed="true">Persentase (%)</button><button type="button" data-type="fixed" aria-pressed="false">Nominal (Rp)</button></div>
 <div class="ipr-fields"><label>Nilai diskon<input type="number" min="1" id="iprAmount" value="10" required></label><label>Batas potongan (opsional)<input type="number" min="1" id="iprCap" placeholder="Tanpa batas"></label><label>Mulai promo<input type="datetime-local" id="iprStart" required></label><label>Berakhir<input type="datetime-local" id="iprEnd" required></label></div>
 <p class="ipr-hint">Pilih seluruh produk atau varian tertentu. Harga normal, stok dan Flash Sale tidak diubah. Harga promo hanya berlaku selama jadwal yang dipilih.</p></form>
 <section id="iprPreview" aria-live="polite"></section></div>
 <footer class="ipr-foot"><button type="button" id="iprDisable">Nonaktifkan Promo</button><button type="button" id="iprCheck">Tinjau Harga</button><button type="button" id="iprSave" disabled>Terapkan Diskon</button></footer>`;
 const $=id=>root.querySelector('#'+id);const form=$('iprForm');
 const pad=n=>String(n).padStart(2,'0');const localTime=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
 const now=new Date();$('iprStart').value=localTime(new Date(now.getTime()+5*60000));$('iprEnd').value=localTime(new Date(now.getTime()+7*86400000));
 let type='percent',busy=false,previewReady=false,signature='',priorFocus=null,catalog=[],nextCursor=null,loadedAt=0,loadingCatalog=false;
 const selected=new Map();const idPattern=/^[A-Za-z0-9_-]{1,120}$/;
 const notice=(message='',kind='info')=>{const box=$('iprNotice');box.textContent=message;box.hidden=!message;box.dataset.kind=kind};
 const invalidate=()=>{previewReady=false;signature='';$('iprSave').disabled=true;$('iprPreview').replaceChildren()};
 const setBusy=value=>{busy=value;for(const b of root.querySelectorAll('button'))b.disabled=value;if(!value){$('iprSave').disabled=!previewReady;$('iprMore').disabled=loadingCatalog}};
 const keys=()=>[...selected.entries()].map(([productId,variantIds])=>({productId,variantIds:[...variantIds].sort()}));
 function payload(action){
  const targets=keys();if(!targets.length||targets.length>20)throw Error('Pilih 1–20 produk dari daftar.');
  if(targets.some(x=>!idPattern.test(x.productId)||x.variantIds.some(v=>!idPattern.test(v)))||targets.reduce((n,x)=>n+x.variantIds.length,0)>100)throw Error('Jumlah varian melebihi batas.');
  if(action==='disable')return {action,targets};
  const amount=Number($('iprAmount').value),cap=$('iprCap').value.trim()?Number($('iprCap').value):null;
  const start=Date.parse($('iprStart').value),end=Date.parse($('iprEnd').value);
  if(!Number.isSafeInteger(amount)||amount<1||type==='percent'&&amount>100||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=Date.now())throw Error('Periksa nilai diskon dan jadwal promo.');
  if(cap!==null&&(!Number.isSafeInteger(cap)||cap<1))throw Error('Batas potongan harus bilangan bulat positif.');
  return {action,targets,rule:{enabled:true,type,value:amount,cap,startsAt:new Date(start).toISOString(),endsAt:new Date(end).toISOString()}};
 }
 const signatureOf=body=>JSON.stringify({...body,action:'preview'});
 async function api(body){
  const auth=window.firebase?.auth?.(),user=auth?.currentUser;if(!user||user.isAnonymous)throw Error('Masuk ke akun admin terlebih dahulu.');
  const token=await user.getIdToken();const ac=new AbortController();const tm=setTimeout(()=>ac.abort(),16000);
  try{
   const reply=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store',signal:ac.signal});
   const result=await reply.json();
   if(!reply.ok||result?.success!==true){
    const messages={ADMIN_REQUIRED:'Akun tidak mempunyai izin admin.',PRODUCT_NOT_IN_CMS:'Produk tidak tersedia di CMS.',PRODUCT_UNAVAILABLE:'Produk nonaktif atau dihapus.',PRODUCT_VARIANTS_UNAVAILABLE:'Produk tidak mempunyai varian tersebut.',VARIANT_ID_NOT_FOUND:'Varian tidak ditemukan; muat ulang katalog.',PRODUCT_PRICE_INVALID:'Harga produk belum valid.',VARIANT_PRICE_INVALID:'Harga varian belum valid.',PROMO_RULE_INVALID:'Nilai atau jadwal diskon tidak valid.',PROMO_DISCOUNT_INVALID:'Nilai diskon membuat harga tidak valid.',CATALOG_CURSOR_INVALID:'Daftar produk berubah. Muat ulang katalog.',PROMO_NOT_FOUND:'Promo untuk pilihan tersebut belum ada.'};
    throw Error(messages[result?.code]||'Layanan promosi sedang terganggu. Silakan coba lagi.');
   }
   if(window.firebase?.auth?.()?.currentUser?.uid!==user.uid)throw Error('Sesi akun berubah. Buka kembali menu Diskon Produk.');
   return result;
  }finally{clearTimeout(tm)}
 }
 function refreshSummary(){
  const n=keys().length,count=keys().reduce((a,x)=>a+x.variantIds.length,0);
  $('iprSelected').textContent=n?`${n} produk dipilih${count?' · '+count+' varian khusus':''} · Tinjau sebelum menerapkan`:'Belum ada produk dipilih.';
 }
 function selectProduct(id,on){if(on){if(selected.size>=20&&!selected.has(id)){notice('Maksimal 20 produk dalam satu promo.','error');return}selected.set(id,[])}else selected.delete(id);invalidate();refreshSummary();renderProducts()}
 function selectVariant(productId,variantId,on){
  const product=catalog.find(x=>x.id===productId);if(!product)return;
  if(!selected.has(productId)){if(selected.size>=20){notice('Maksimal 20 produk.','error');return}selected.set(productId,[])}
  const old=selected.get(productId);const next=new Set(old);
  if(on)next.add(variantId);else next.delete(variantId);
  if(!next.size)selected.delete(productId);else selected.set(productId,[...next]);
  invalidate();refreshSummary();renderProducts();
 }
 function renderProducts(){
  const text=$('iprSearch').value.trim().toLocaleLowerCase('id-ID');const rows=catalog.filter(p=>(p.name+' '+p.id+' '+p.variants.map(v=>v.name).join(' ')).toLocaleLowerCase('id-ID').includes(text));
  const list=$('iprProducts');list.replaceChildren();
  for(const product of rows.slice(0,120)){
   const card=make('article','ipr-product');const header=make('label','ipr-product-head');const box=make('input');box.type='checkbox';box.checked=selected.has(product.id);box.addEventListener('change',()=>selectProduct(product.id,box.checked));
   const info=make('span');info.append(make('b','',product.name),make('small','',`${money(product.normal)} · ${product.variants.length} varian`));header.append(box,info);card.append(header);
   if(selected.has(product.id)&&product.variants.length){
    const sub=make('div','ipr-variants');sub.append(make('p','',selected.get(product.id).length?'Diskon hanya untuk varian yang dicentang':'Diskon untuk seluruh varian produk'));
    if(selected.get(product.id).length){const all=make('button','ipr-all','Gunakan semua varian');all.type='button';all.addEventListener('click',()=>{selected.set(product.id,[]);invalidate();refreshSummary();renderProducts()});sub.append(all)}
    for(const variant of product.variants){const label=make('label','ipr-variant');const check=make('input');check.type='checkbox';check.checked=selected.get(product.id).includes(variant.id);check.addEventListener('change',()=>selectVariant(product.id,variant.id,check.checked));label.append(check,make('span','',`${variant.name} · ${money(variant.normal)}`));sub.append(label)}
    card.append(sub);
   }
   list.append(card);
  }
  if(!rows.length)list.append(make('p','ipr-empty',catalog.length?'Produk tidak ditemukan dalam katalog yang sudah dimuat.':'Belum ada produk CMS yang dapat ditampilkan.'));
  $('iprCatalogInfo').textContent=`${catalog.length} produk CMS termuat${rows.length!==catalog.length?' · '+rows.length+' cocok pencarian':''}${nextCursor?' · ada halaman berikutnya':''}`;
  $('iprMore').hidden=!nextCursor;
 }
 async function loadPage(){
  if(loadingCatalog||busy||catalog.length>600)return;loadingCatalog=true;$('iprMore').disabled=true;
  try{
   const res=await api(nextCursor?{action:'catalog',cursor:nextCursor}:{action:'catalog'});
   if(!Array.isArray(res.products))throw Error('Format katalog tidak sesuai.');
   const seen=new Set(catalog.map(p=>p.id));
   for(const p of res.products)if(p&&idPattern.test(p.id||'')&&!seen.has(p.id)){
    catalog.push({id:p.id,name:String(p.name||p.id),normal:Number(p.normal)||0,variants:Array.isArray(p.variants)?p.variants.filter(v=>idPattern.test(v.id||'')):[]});seen.add(p.id);
   }
   nextCursor=typeof res.nextCursor==='string'?res.nextCursor:null;loadedAt=Date.now();renderProducts();
  }catch(ex){notice(ex.message||'Daftar produk gagal dimuat.','error')}
  finally{loadingCatalog=false;$('iprMore').disabled=false}
 }
 async function loadCatalog(){
  if(catalog.length&&Date.now()-loadedAt<180000){renderProducts();return}
  catalog=[];nextCursor=null;renderProducts();
  // Bounded, no live Firestore listener. Up to 300 CMS documents, then explicit "Muat".
  for(let i=0;i<5;i++){await loadPage();if(!nextCursor)break}
 }
 $('iprSearch').addEventListener('input',renderProducts);$('iprMore').addEventListener('click',loadPage);
 form.addEventListener('input',invalidate);
 root.querySelectorAll('[data-type]').forEach(b=>b.addEventListener('click',()=>{type=b.dataset.type;root.querySelectorAll('[data-type]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));invalidate()}));
 $('iprCheck').addEventListener('click',async()=>{
  if(busy)return;let body;try{body=payload('preview')}catch(ex){notice(ex.message,'error');return}
  try{setBusy(true);const result=await api(body);const list=$('iprPreview');list.replaceChildren();list.append(make('h3','',result.products.length+' produk siap dipromosikan'));
   for(const x of result.products){const row=make('div','ipr-row');row.append(make('b','',x.name),make('small','',`Harga referensi ${money(x.normal)} → ${money(x.proposed)}`));for(const v of x.variants||[])row.append(make('small','',`Varian ${v.variantId}: ${money(v.normal)} → ${money(v.proposed)}`));list.append(row)}
   signature=signatureOf(body);previewReady=true;notice('Tinjauan berhasil. Pastikan pilihan dan harga benar.','success');
  }catch(ex){invalidate();notice(ex.message,'error')}finally{setBusy(false)}
 });
 $('iprSave').addEventListener('click',async()=>{
  if(busy||!previewReady)return;let body;try{body=payload('save');if(signatureOf(body)!==signature)throw Error('Pilihan berubah. Klik Tinjau Harga lagi.')}catch(ex){invalidate();notice(ex.message,'error');return}
  try{setBusy(true);const res=await api(body);invalidate();notice(`Diskon diterapkan pada ${res.updated} produk.`, 'success')}
  catch(ex){notice(ex.message,'error')}finally{setBusy(false)}
 });
 $('iprDisable').addEventListener('click',async()=>{
  if(busy)return;let body;try{body=payload('disable')}catch(ex){notice(ex.message,'error');return}
  try{setBusy(true);const res=await api(body);invalidate();notice(`Diskon dinonaktifkan pada ${res.updated} produk.`, 'success')}
  catch(ex){notice(ex.message,'error')}finally{setBusy(false)}
 });
 const close=()=>{if(busy)return;root.hidden=true;document.body.classList.remove('ipr-open');priorFocus?.focus?.()};
 $('iprClose').addEventListener('click',close);root.addEventListener('click',e=>{if(e.target===root)close()});root.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 const open=()=>{if(!root.isConnected)document.body.append(root);priorFocus=document.activeElement;root.hidden=false;document.body.classList.add('ipr-open');$('iprClose').focus({preventScroll:true});void loadCatalog()};
 document.addEventListener('DOMContentLoaded',()=>{
  const anchor=document.getElementById('imamVoucherOpen');if(!anchor)return;
  const btn=make('button','site-menu-item');btn.id='imamPromoAdminOpen';btn.type='button';btn.innerHTML='<i class="fa-solid fa-percent" aria-hidden="true"></i><span><b>Diskon Produk</b><small>Pilih dari katalog CMS · varian · jadwal</small></span>';anchor.after(btn);btn.addEventListener('click',open);
 });
})();
