/** ImamStore R40 — admin-only product & variant promotion manager.
 * All writes are verified server-side. Does not edit direct CMS prices or Flash Sale.
 */
(()=>{'use strict';
 const API='https://store.imamsales.com/.netlify/functions/product-promotions';
 const e=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
 const money=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
 const view=e('div','ipr-backdrop');view.id='imamPromotionCenter';view.hidden=true;
 const panel=e('section','ipr-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','iprTitle');
 view.append(panel);
 panel.innerHTML='<header class="ipr-head"><div><h2 id="iprTitle">Diskon Produk</h2><p>Satu produk, beberapa produk, atau varian pilihan</p></div><button type="button" id="iprClose" aria-label="Tutup">✕</button></header><div class="ipr-body"><div id="iprNotice" hidden role="status"></div><form id="iprForm"><label>Produk target (pisahkan ID dengan koma)<textarea id="iprIds" rows="2" placeholder="Contoh: 183, 184" required maxlength="1300"></textarea></label><label>Varian tertentu (opsional; isi ID varian, bukan nama)<textarea id="iprVariants" rows="2" placeholder="Kosong = seluruh varian produk" maxlength="1200"></textarea></label><div class="ipr-label">Jenis diskon</div><div class="ipr-types"><button type="button" data-type="percent" aria-pressed="true">Persentase (%)</button><button type="button" data-type="fixed" aria-pressed="false">Nominal (Rp)</button></div><div class="ipr-fields"><label>Nilai diskon<input type="number" min="1" id="iprAmount" value="10" required></label><label>Batas potongan (opsional)<input type="number" min="1" id="iprCap" placeholder="Tanpa batas"></label><label>Mulai promo<input type="datetime-local" id="iprStart" required></label><label>Berakhir<input type="datetime-local" id="iprEnd" required></label></div><p class="ipr-hint">Diskon tidak mengubah harga normal, harga promo yang sudah ada, atau Flash Sale. Sistem menggunakan harga promo yang paling menguntungkan tanpa menumpuk potongan.</p></form><section id="iprPreview" aria-live="polite"></section></div><footer class="ipr-foot"><button type="button" id="iprDisable">Nonaktifkan Promo</button><button type="button" id="iprCheck">Tinjau Harga</button><button type="button" id="iprSave" disabled>Terapkan Diskon</button></footer>';
 const $=id=>view.querySelector('#'+id);
 const notice=(message='',kind='info')=>{const n=$('iprNotice');n.textContent=message;n.hidden=!message;n.dataset.kind=kind};
 const form=$('iprForm');let selectedType='percent',busy=false,verifiedSignature='',previewReady=false,priorFocus=null;
 const ids=value=>[...new Set(String(value||'').split(/[,\n;\s]+/).map(x=>x.trim()).filter(Boolean))];
 const localTime=date=>{const pad=n=>String(n).padStart(2,'0');return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`};
 const now=new Date();$('iprStart').value=localTime(new Date(now.getTime()+5*60_000));$('iprEnd').value=localTime(new Date(now.getTime()+7*86400000));
 function payload(action){
  const productIds=ids($('iprIds').value),variantIds=ids($('iprVariants').value);
  if(productIds.length<1||productIds.length>20||variantIds.length>60||[...productIds,...variantIds].some(v=>!/^[A-Za-z0-9_-]{1,120}$/.test(v)))throw new Error('Isi 1–20 ID produk dan maksimal 60 ID varian yang valid.');
  if(action==='disable')return {action,productIds,variantIds};
  const amount=Number($('iprAmount').value),cap=$('iprCap').value.trim()?Number($('iprCap').value):null;
  const start=Date.parse($('iprStart').value),end=Date.parse($('iprEnd').value);
  if(!Number.isSafeInteger(amount)||amount<1||selectedType==='percent'&&amount>100||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=Date.now())throw new Error('Periksa nilai diskon dan jadwal berakhir promo.');
  if(cap!==null&&(!Number.isSafeInteger(cap)||cap<1))throw new Error('Batas potongan harus bilangan bulat positif.');
  return {action,productIds,variantIds,rule:{enabled:true,type:selectedType,value:amount,cap,startsAt:new Date(start).toISOString(),endsAt:new Date(end).toISOString()}};
 }
 const signature=body=>JSON.stringify({...body,action:'preview'});
 async function call(body){
  const auth=window.firebase?.auth?.(),user=auth?.currentUser;if(!user||user.isAnonymous)throw new Error('Login admin diperlukan.');
  const token=await user.getIdToken();const ac=new AbortController();const timeout=setTimeout(()=>ac.abort(),15000);
  try{const reply=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),cache:'no-store',signal:ac.signal});const res=await reply.json();
   if(!reply.ok||res?.success!==true)throw new Error(({ADMIN_REQUIRED:'Akun tidak memiliki izin admin.',PRODUCT_NOT_IN_CMS:'Produk belum tersedia di CMS. Buka editor produk terlebih dahulu.',PRODUCT_VARIANTS_UNAVAILABLE:'Produk tidak memiliki varian tersebut.',VARIANT_ID_NOT_FOUND:'ID varian tidak ditemukan pada salah satu produk.',PROMO_RULE_INVALID:'Nilai atau jadwal diskon tidak valid.',PRODUCT_PRICE_INVALID:'Harga produk belum valid.',PROMO_NOT_FOUND:'Diskon belum tersedia untuk pilihan ini.'})[res?.code]||'Perubahan belum bisa diproses. Coba lagi.');
   return res;
  }finally{clearTimeout(timeout)}
 }
 function busyState(val){busy=val;for(const node of view.querySelectorAll('button,input,textarea'))node.disabled=val; if(!val){$('iprSave').disabled=!previewReady}}
 function invalidate(){verifiedSignature='';previewReady=false;$('iprSave').disabled=true;$('iprPreview').replaceChildren();notice('')}
 form.addEventListener('input',invalidate);
 view.querySelectorAll('[data-type]').forEach(button=>button.addEventListener('click',()=>{
  selectedType=button.dataset.type;for(const b of view.querySelectorAll('[data-type]'))b.setAttribute('aria-pressed',String(b===button));invalidate();
 }));
 $('iprCheck').onclick=async()=>{
  if(busy)return;
  let body;try{body=payload('preview')}catch(ex){notice(ex.message,'error');return}
  try{busyState(true);const result=await call(body);const list=$('iprPreview');list.replaceChildren();
   list.append(e('h3','',result.products.length+' produk siap dipromosikan'));
   for(const x of result.products){const row=e('div','ipr-row');row.append(e('b','',x.name+' · '+x.id),e('small','',`Harga referensi ${money(x.normal)} → ${money(x.proposed)}${x.variants.length?' · '+x.variants.length+' varian':''}`));list.append(row)}
   verifiedSignature=signature(body);previewReady=true;notice('Tinjauan berhasil. Pastikan produk dan diskonnya benar sebelum menerapkan.','success');
  }catch(ex){invalidate();notice(ex.message||'Gagal meninjau diskon.','error')}
  finally{busyState(false)}
 };
 $('iprSave').onclick=async()=>{
  if(busy||!previewReady)return;let body;
  try{body=payload('save');if(signature(body)!==verifiedSignature)throw new Error('Harga atau pilihan berubah. Klik Tinjau Harga lagi.')}catch(ex){invalidate();notice(ex.message,'error');return}
  try{busyState(true);const res=await call(body);invalidate();notice(`Promo berhasil diterapkan pada ${res.updated} produk. Harga otomatis mengikuti jadwal.`, 'success')}
  catch(ex){notice(ex.message||'Promo belum disimpan.','error')}finally{busyState(false)}
 };
 $('iprDisable').onclick=async()=>{
  if(busy)return;
  let body;try{body=payload('disable')}catch(ex){notice(ex.message,'error');return}
  try{busyState(true);const res=await call(body);invalidate();notice(`Promo dinonaktifkan pada ${res.updated} produk. Harga normal dan Flash Sale tetap aman.`,'success')}
  catch(ex){notice(ex.message||'Promo gagal dinonaktifkan.','error')}finally{busyState(false)}
 };
 function close(){view.hidden=true;document.body.classList.remove('ipr-open');priorFocus?.focus?.()}
 $('iprClose').onclick=close;view.addEventListener('click',ev=>{if(ev.target===view)close()});view.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!busy)close()});
 function open(){if(!view.isConnected)document.body.append(view);priorFocus=document.activeElement;view.hidden=false;document.body.classList.add('ipr-open');$('iprClose').focus({preventScroll:true})}
 document.addEventListener('DOMContentLoaded',()=>{
  const anchor=document.getElementById('imamVoucherOpen');if(!anchor)return;
  const openBtn=e('button','site-menu-item');openBtn.id='imamPromoAdminOpen';openBtn.type='button';
  openBtn.innerHTML='<i class="fa-solid fa-percent" aria-hidden="true"></i><span><b>Diskon Produk</b><small>Promo massal, terjadwal & per varian</small></span>';
  anchor.after(openBtn);openBtn.addEventListener('click',open);
 });
})();
