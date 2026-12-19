
(()=>{'use strict';
/* Checkout menyimpan orders sekali. Statistik terjual dihitung setelah admin memverifikasi pesanan (R14), bukan dari klaim pembeli. */
const $=id=>document.getElementById(id),button=$('refPlaceOrder'),note=$('refCheckoutWarning');if(!button)return;
const KEY='imamstore_cart_stage5';let busy=false,committed=false,pendingOrderId=null,lastAttemptMeta=null,pendingSecureCreate=null;
let voucherSyncBusy=false;
window.imamstoreCheckoutCatalogLocked=()=>Boolean(pendingSecureCreate||committed);
const money=n=>'Rp '+Math.round(Number(n)||0).toLocaleString('id-ID');
const read=(key,def)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??def}catch{return def}};
const popup=(icon,title,text)=>window.Swal?.fire?window.Swal.fire({icon,title,text,confirmButtonColor:'var(--ist-accent,#8cc63f)',width:'min(90vw,410px)'}):Promise.resolve((note.textContent=title+' — '+text));
const selected=()=>{
 const draft=$('s5Draft');
 if(draft?.classList.contains('open')){
  const lines=window.__nexaiCheckoutLines;
  return Array.isArray(lines)?lines.filter(x=>x&&Number(x.qty)>0):[];
 }
 const cart=window.imamstoreCartBridge?.getLines?.()||read(KEY,[]);
 return (Array.isArray(cart)?cart:[]).filter(x=>x&&Number(x.qty)>0&&window.imamstoreV43?.isSelected?.(x.key)!==false);
};
const termsReady=()=>!!$('refTermsBody')?.checked&&!!$('refTermsFooter')?.checked;
const shippingStageActive=()=>true; // R25: never expose legacy shipping in production checkout
/* IMAMSTORE_R36_UX_CLEAN: guests may tap to open the existing login sheet. */
const loginRequired=()=>{const u=window.firebase?.auth?.()?.currentUser;return !u||u.isAnonymous;};
const ready=()=>!busy&&!voucherSyncBusy&&!committed&&(loginRequired()||(selected().length>0&&shippingOfferReady()&&termsReady()));
function refresh(){
 if(!$('s5Draft')?.classList.contains('open')){
   // The cart owns its subtotal and checkout button. No shipping UI work here.
   if(!busy&&!committed)button.disabled=true;
   return;
 }
 if(shippingUi.option&&(!shippingOfferReady()||shippingUi.signature!==shippingSignature()))clearShipping('Alamat, produk, atau voucher berubah. Periksa ongkir kembali.');
 button.disabled=!ready();button.setAttribute('aria-disabled',String(button.disabled));
 const select=$('refShipping');const parent=select?.closest('section');
 if(parent)parent.classList.toggle('imam-shipping-final-mode',shippingStageActive());
 if(shippingStageActive())updateOfficialTotals();
 syncSheetSummary();
}

function address(){const a=read('imamstore_ref_addresses_v38',[]),list=Array.isArray(a)?a:[],summary=$('refAddressSummary')?.textContent?.trim()||'';return list.find(x=>x.full&&(x.full===summary||summary.includes(x.full)))||list.find(x=>x.primary===true||x.selected===true)||(list.length===1?list[0]:null)}
function db(){try{return firebase.firestore()}catch{return null}}
function name(x){return String(x.nama||x.name||x.title||'Produk')}
function price(x){return Number(x.harga??x.price??x.unitPrice??0)||0}
function orderId(){if(pendingOrderId)return pendingOrderId;try{pendingOrderId=crypto.randomUUID()}catch{pendingOrderId='ORD-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,8)}return pendingOrderId}
/* R25: Secure checkout is server-only and fail-closed. The old HTML transport
 * attribute is optional and must never silently switch orders to browser writes.
 * Netlify order service + Firebase Rules are the actual security boundaries. */
const secureTransport=()=>true;
const SECURE_API='/.netlify/functions/checkout-security';
const SHIPPING_API='/.netlify/functions/shipping-rates';
const SHIPPING_MULTI_FINAL_API='/.netlify/functions/shipping-multi-final';
const WAREHOUSE_API='/.netlify/functions/shipping-warehouses';
const WAREHOUSE_STORAGE='imamstore_dispatch_origin_r23';
const WAREHOUSE_LEGACY_STORAGE='imamstore_checkout_warehouse_r22';
const secureTexts={
 ORDER_WRITE_NOT_ACTIVATED:'Pemesanan sedang tidak tersedia. Silakan coba lagi nanti.',
 QUOTE_CHANGED:'Harga, varian, atau voucher telah berubah. Perbarui keranjang dan periksa total kembali.',
 QUOTE_HASH_REQUIRED:'Konfirmasi harga resmi belum tersedia. Buka kembali checkout.',
 VOUCHER_UNAVAILABLE:'Voucher ini tidak tersedia. Pilih voucher lain atau lanjutkan tanpa voucher.',
 VOUCHER_EXPIRED:'Masa berlaku voucher telah berakhir. Pilih voucher lain.',
 VOUCHER_MINIMUM_NOT_MET:'Total belanja belum memenuhi syarat voucher.',
 VOUCHER_COMBINATION_FORBIDDEN:'Voucher yang dipilih tidak dapat digunakan bersamaan.',
 VOUCHER_LIMIT_REACHED:'Kuota voucher telah habis. Pilih voucher lain.',
 VOUCHER_FOLLOW_REQUIRED:'Ikuti ImamStore untuk menggunakan voucher ini.',
 VOUCHER_MEMBER_REQUIRED:'Voucher ini khusus Member ImamStore aktif.',
 PRICE_UNAVAILABLE:'Harga produk belum tersedia. Periksa kembali keranjang.',
 PRODUCT_UNAVAILABLE:'Produk tidak tersedia. Periksa kembali keranjang.',
 VOUCHER_USAGE_UNVERIFIED:'Hak voucher belum dapat diverifikasi. Buka kembali pilihan voucher.',
 VOUCHER_LEDGER_NOT_READY:'Voucher belum dapat digunakan saat ini. Silakan pilih voucher lain.',
 VOUCHER_HISTORY_UNAVAILABLE:'Riwayat voucher sedang tidak tersedia. Coba kembali.',
 VOUCHER_HISTORY_TOO_LARGE:'Voucher belum dapat digunakan saat ini. Silakan pilih voucher lain.',
 VOUCHER_ALREADY_USED:'Voucher sudah pernah digunakan akun ini. Pilih voucher lain.',
 VOUCHER_RESERVED:'Voucher sedang dipakai pada pesanan akun ini. Pilih voucher lain.',
 STOCK_UNVERIFIED:'Stok produk sedang diperiksa. Silakan hubungi toko.',
 STOCK_INSUFFICIENT:'Stok tidak cukup. Kurangi jumlah dan coba kembali.',
 VARIANT_NOT_FOUND:'Varian berubah. Pilih varian lagi.',
 VARIANT_ID_REQUIRED:'Pilihan variasi produk belum tersedia. Silakan hubungi toko.',
 SESSION_INVALID:'Sesi login berakhir. Silakan masuk kembali.',
 AUTH_REQUIRED:'Silakan login ulang sebelum membuat pesanan.',
 ORDER_RATE_LIMITED:'Terlalu banyak pesanan. Silakan coba lagi nanti.',
 ORDER_ALREADY_CLOSED:'Pesanan sebelumnya sudah dibatalkan atau kedaluwarsa. Buka keranjang lalu buat pesanan baru.',
 QUOTE_RATE_LIMITED:'Terlalu banyak permintaan. Silakan coba lagi nanti.',
 CHECKOUT_UNAVAILABLE:'Pesanan belum dapat diproses. Silakan coba kembali beberapa saat lagi.',
 SHIPPING_QUOTE_REQUIRED:'Pilih kurir dan pastikan biaya pengiriman sudah dihitung.',
 SHIPPING_QUOTE_EXPIRED:'Tarif pengiriman sudah kedaluwarsa. Pilih kurir lagi.',
 SHIPPING_QUOTE_INVALID:'Pilihan pengiriman belum valid. Pilih kurir lagi.',
 SHIPPING_QUOTE_MISMATCH:'Harga atau pilihan pengiriman berubah. Periksa kembali.',
 SHIPPING_COURIER_MISMATCH:'Ekspedisi berubah. Silakan pilih kembali.',
 SHIPPING_PARCEL_CHANGED:'Berat atau ukuran produk berubah. Periksa kembali pilihan pengiriman.',
 SHIPPING_INSURANCE_MISMATCH:'Biaya pengiriman berubah. Pilih kurir kembali.',
 SHIPPING_FINAL_NOT_ENABLED:'Pengiriman belum siap. Silakan hubungi toko.',
 SHIPPING_WAREHOUSE_REQUIRED:'Pengiriman produk ini belum tersedia. Silakan hubungi toko.',
 SHIPPING_WAREHOUSE_UNAVAILABLE:'Pengiriman produk ini sedang tidak tersedia. Silakan hubungi toko.',
 SHIPPING_GROUPS_INVALID:'Ada produk yang belum dapat dikirim. Silakan hubungi toko.',
 SHIPPING_NO_SERVICE:'JNE dan J&T Express belum tersedia untuk seluruh pesanan. Silakan hubungi toko.',
 SHIPPING_RATE_LIMITED:'Ongkir sedang sibuk. Silakan coba kembali.',
 SHIPPING_PROVIDER_RATE_LIMITED:'Ekspedisi sedang sibuk. Silakan coba kembali.',
 SHIPPING_COURIER_NOT_ACTIVATED:'Ekspedisi belum dapat digunakan saat ini.',
 SHIPPING_ROUTE_UNAVAILABLE:'Layanan ini belum tersedia untuk alamat tujuan.',
 SHIPPING_PROVIDER_UNAVAILABLE:'Tarif ekspedisi sedang tidak tersedia. Coba lagi atau hubungi toko.',
  SHIPPING_PROVIDER_QUOTA_EXHAUSTED:'Layanan ongkir belum tersedia. Coba lagi nanti.',
 SHIPPING_PROVIDER_QUOTA_EXHAUSTED:'Ongkir sedang tidak tersedia. Hubungi toko sebelum melakukan pembayaran.',
 SHIPPING_CART_NOT_READY:'Biaya pengiriman belum tersedia untuk seluruh pesanan. Silakan hubungi toko.',
 PRODUCT_WEIGHT_UNAVAILABLE:'Pengiriman produk ini belum dapat dihitung. Silakan hubungi toko.',
 SHIPPING_SERVICE_NOT_ALLOWED:'Layanan pengiriman berubah. Pilih kurir kembali.',
 SHIPPING_UNAVAILABLE:'Tarif pengiriman belum tersedia. Silakan coba lagi.'
};
function secureError(code,status=0){
 const c=String(code||'CHECKOUT_UNAVAILABLE').slice(0,80);
 const e=new Error(c);e.code='checkout/'+c.toLowerCase();e.apiCode=c;e.status=status;
 e.publicMessage=secureTexts[c]||'Checkout belum dapat diproses. Silakan coba kembali.';
 return e;
}
async function secureCall(user,body,signal){
 const token=await user.getIdToken();
 if(!token)throw secureError('SESSION_INVALID',401);
 let response;
 try{response=await fetch(SECURE_API,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
  body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',signal})}
 catch(e){if(e?.name==='AbortError')throw e;throw secureError('CHECKOUT_UNAVAILABLE')}
 let data;
 try{data=await response.json()}catch(_){throw secureError('CHECKOUT_UNAVAILABLE',response.status)}
 if(!response.ok||data?.success!==true)throw secureError(data?.code||'CHECKOUT_UNAVAILABLE',response.status);
 return data;
}
async function shippingRatesCall(user,body,multiWarehouse=false,signal){
 const token=await user.getIdToken();if(!token)throw secureError('SESSION_INVALID',401);
 let response;try{response=await fetch(multiWarehouse?SHIPPING_MULTI_FINAL_API:SHIPPING_API,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
  body:JSON.stringify(body),cache:'no-store',credentials:'same-origin',signal});}catch(e){if(e?.name==='AbortError')throw e;throw secureError('CHECKOUT_UNAVAILABLE')}
 let data;try{data=await response.json()}catch{throw secureError('CHECKOUT_UNAVAILABLE',response.status)}
 if(!response.ok||!data?.success)throw secureError(data?.code||'CHECKOUT_UNAVAILABLE',response.status);
 return data;
}
/* R19: optional pre-order shipping selector, owned by the existing checkout controller.
 * Existing order path stays available ONLY when backend declares final shipping disabled.
 * When backend declares final required, no order can be created without a signed quote. */
const shippingUi={option:null,quoteHash:'',signature:'',loading:false,pendingAuto:false,mode:'required',serial:0,preview:null,offers:[],warehouses:[],warehouseId:'',warehouseLoaded:false,inflight:null,requestSignature:''};
// Short-lived, memory-only signed quote cache. Never cache guessed or unsigned prices.
const signedRateCache=new Map();
/* IMAMSTORE_R34_SICEPAT_REG: one frontend registry for premium picker + validation. */
const COURIER_CHOICES=Object.freeze([
 Object.freeze({code:'jne',name:'JNE',service:'reg',label:'JNE REG'}),
 Object.freeze({code:'jnt',name:'J&T Express',service:'ez',label:'J&T Express EZ'}),
 Object.freeze({code:'sicepat',name:'SiCepat',service:'reg',label:'SiCepat REG'})
]);
const COURIER_NAMES=Object.freeze(Object.fromEntries(COURIER_CHOICES.map(x=>[x.code,x.label])));
const COURIER_SERVICES=Object.freeze(Object.fromEntries(COURIER_CHOICES.map(x=>[x.code,x.service])));
const courierSelected=()=>$('imamShippingCourier')?.value||'';
const warehouseSelected=()=>shippingUi.warehouseId;
const warehouseName=()=>shippingUi.warehouses.find(x=>x.id===shippingUi.warehouseId)?.name||'';
function cleanWarehouseChoice(id){return /^[A-Za-z0-9_-]{2,40}$/.test(String(id||''))&&shippingUi.warehouses.some(w=>w.id===id)?id:'';}
function setWarehouseChoice(id){
 const next=cleanWarehouseChoice(id);
 if(next===shippingUi.warehouseId)return;
 shippingUi.warehouseId=next;
 try{if(next)localStorage.setItem(WAREHOUSE_STORAGE,next);else localStorage.removeItem(WAREHOUSE_STORAGE);}catch{}
 // Invalidate the old origin first; a signed rate from another city can never be reused.
 clearShipping('');
 const restored=restoreSignedRateCache();
 syncHeaderWarehouse();
 syncSheetSummary();
 document.dispatchEvent(new CustomEvent('imamstore:dispatch-changed',{detail:{warehouseId:next}}));
 if(!restored)scheduleAutomaticQuote(true,0);
}
function warehousePublicLabel(){const w=shippingUi.warehouses.find(x=>x.id===warehouseSelected());return w?String(w.city||w.name).trim():'';}
function syncHeaderWarehouse(){
 const caption=warehousePublicLabel()||'Pilih Gudang';
 const storeLabel=$('whOriginValue');if(storeLabel&&storeLabel.textContent!==caption)storeLabel.textContent=caption;
 const headerText=$('imamR23CheckoutOriginName');if(headerText&&headerText.textContent!==caption)headerText.textContent=caption;
 const storeButton=$('whOriginToggle');if(storeButton)storeButton.setAttribute('aria-label','Asal pengiriman: '+caption);
}
function mountOriginEntrypoints(){
 const home=$('whOriginToggle');
 if(home&&!home.dataset.imamR23){
  home.dataset.imamR23='yes';home.setAttribute('aria-haspopup','dialog');home.removeAttribute('aria-controls');
  const old=$('whOriginDropdown');if(old){old.hidden=true;old.setAttribute('aria-hidden','true');}
  home.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();openPremiumSheet('warehouse')},true);
 }
 const head=$('s5Draft')?.querySelector('.ref-checkout-header');
 if(head&&!$('imamR23CheckoutOrigin')){
  const btn=document.createElement('button');btn.type='button';btn.id='imamR23CheckoutOrigin';btn.className='imam-r23-header-origin';
  btn.setAttribute('aria-label','Ganti gudang pengiriman');btn.setAttribute('aria-haspopup','dialog');
  btn.innerHTML='<i class="fa-solid fa-location-dot" aria-hidden="true"></i><span id="imamR23CheckoutOriginName">Pilih Gudang</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
  btn.addEventListener('click',()=>openPremiumSheet('warehouse'));
  head.append(btn);
 }
 syncHeaderWarehouse();
}
async function loadWarehouses(){
 try{
  const response=await fetch(WAREHOUSE_API,{credentials:'same-origin',cache:'no-store'});
  const data=await response.json();
  if(!response.ok||!data?.success||!Array.isArray(data.warehouses))throw Error('NO_WAREHOUSE');
  shippingUi.warehouses=data.warehouses.filter(w=>/^[A-Za-z0-9_-]{2,40}$/.test(String(w.id||''))&&typeof w.name==='string');
  shippingUi.warehouseLoaded=true;
  let previous='';try{previous=localStorage.getItem(WAREHOUSE_STORAGE)||sessionStorage.getItem(WAREHOUSE_LEGACY_STORAGE)||''}catch{}
  shippingUi.warehouseId=cleanWarehouseChoice(previous);
  if(shippingUi.warehouseId){try{localStorage.setItem(WAREHOUSE_STORAGE,shippingUi.warehouseId)}catch{}}
  mountOriginEntrypoints();syncSheetSummary();if(!restoreSignedRateCache())scheduleAutomaticQuote();
 }catch{
  shippingUi.warehouseLoaded=false;shippingUi.warehouses=[];shippingUi.warehouseId='';
  mountOriginEntrypoints();syncSheetSummary();
 }
}
function saveSignedRateCache(signature,quoteHash,offers){
 const expiry=Math.min(...offers.map(o=>Number(o.expiresAt)||0));
 if(!signature||!/^[a-f0-9]{64}$/.test(String(quoteHash))||!offers.length||expiry<Date.now()+5000)return;
 signedRateCache.delete(signature);signedRateCache.set(signature,{quoteHash,offers,expiry});
 while(signedRateCache.size>6)signedRateCache.delete(signedRateCache.keys().next().value);
}
function restoreSignedRateCache(){
 const signature=shippingSignature(),cached=signedRateCache.get(signature);
 if(!cached||cached.expiry<Date.now()+5000){signedRateCache.delete(signature);return false;}
 shippingUi.quoteHash=cached.quoteHash;shippingUi.signature=signature;
 shippingUi.offers=cached.offers;shippingUi.mode='official';
 showCourierOffer();
 // A valid cached tariff may exist for JNE but not for J&T. Do not substitute providers.
 return true;
}
const premiumDialog={overlay:null};
function closePremiumSheet(){
 const root=premiumDialog.overlay;if(!root)return;
 root.remove();premiumDialog.overlay=null;document.body.classList.remove('imam-r23-modal-open');
}
function openPremiumSheet(kind,field=null){
 mountOriginEntrypoints();closePremiumSheet();
 const root=document.createElement('div');root.className='imam-r23-overlay';root.setAttribute('role','presentation');
 const panel=document.createElement('section');panel.className='imam-r23-sheet';panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
 const sheetName=kind==='warehouse'?'Pilih Gudang':kind==='courier'?'Pilih Ekspedisi':'Pilih Label Alamat';
 panel.setAttribute('aria-label',sheetName);
 const bar=document.createElement('div');bar.className='imam-r23-handle';bar.setAttribute('aria-hidden','true');
 const header=document.createElement('header');header.className='imam-r23-sheet-head';
 const title=document.createElement('h2');title.textContent=sheetName;
 const close=document.createElement('button');close.type='button';close.className='imam-r23-close';close.textContent='×';close.setAttribute('aria-label','Tutup');close.addEventListener('click',closePremiumSheet);
 header.append(title,close);const body=document.createElement('div');body.className='imam-r23-sheet-body';
 const options=kind==='warehouse'?shippingUi.warehouses.map(w=>({id:w.id,name:w.name,sub:w.city&&w.name!==w.city?w.city:''})):
  kind==='courier'?COURIER_CHOICES.map(c=>({id:c.code,name:c.name,sub:c.service.toUpperCase()})):
  [...(field?.options||[])].filter(o=>!o.disabled).map(o=>({id:o.value,name:o.textContent?.trim()||o.value,sub:''}));
 if(!options.length){const empty=document.createElement('p');empty.className='imam-r23-empty';empty.textContent='Lokasi pengiriman belum tersedia.';body.append(empty);
  const retry=document.createElement('button');retry.type='button';retry.className='imam-r23-retry';retry.textContent='Coba Lagi';retry.onclick=async()=>{closePremiumSheet();await loadWarehouses();openPremiumSheet('warehouse')};body.append(retry);
 }else for(const item of options){
  const button=document.createElement('button');button.type='button';button.className='imam-r23-choice';
  const isSelected=(kind==='warehouse'?warehouseSelected():kind==='courier'?courierSelected():field?.value)===item.id;
  if(isSelected)button.classList.add('is-selected');button.setAttribute('aria-pressed',String(isSelected));
  const label=document.createElement('span');label.className='imam-r23-choice-copy';const name=document.createElement('b');name.textContent=item.name;label.append(name);
  if(item.sub){const sub=document.createElement('small');sub.textContent=item.sub;label.append(sub)}
  const checked=document.createElement('i');checked.className=isSelected?'fa-solid fa-circle-check':'fa-regular fa-circle';checked.setAttribute('aria-hidden','true');
  button.append(label,checked);
  button.addEventListener('click',()=>{
   if(kind==='warehouse')setWarehouseChoice(item.id);
   else if(kind==='courier'){const select=$('imamShippingCourier');if(select){select.value=item.id;select.dispatchEvent(new Event('change',{bubbles:true}));}}
   else if(field){field.value=item.id;field.dispatchEvent(new Event('change',{bubbles:true}));
    const btn=field.parentElement?.querySelector('.imam-r23-field-button');if(btn)btn.textContent=field.selectedOptions?.[0]?.textContent||item.name;}
   closePremiumSheet();
  });body.append(button);
 }
 panel.append(bar,header,body);root.append(panel);root.addEventListener('click',e=>{if(e.target===root)closePremiumSheet()});
 document.body.append(root);premiumDialog.overlay=root;document.body.classList.add('imam-r23-modal-open');
 // Gestures are owned by the same shared v42 engine as the other store sheets.
 close.focus();
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&premiumDialog.overlay)closePremiumSheet()});
function enhanceAddressSelect(){
 for(const sel of document.querySelectorAll('#refModalContent select[name="label"]')){
  if(sel.dataset.imamR23Enhanced)return;
  sel.dataset.imamR23Enhanced='yes';sel.hidden=true;
  const btn=document.createElement('button');btn.type='button';btn.className='imam-r23-field-button';
  btn.textContent=sel.selectedOptions?.[0]?.textContent||'Pilih';btn.setAttribute('aria-label','Pilih label alamat');
  btn.addEventListener('click',()=>openPremiumSheet('field',sel));sel.after(btn);
 }
}


const offerCourier=o=>{const legs=o?.parcels; if(!Array.isArray(legs)||!legs.length)return '';const code=legs[0]?.code;if(!COURIER_NAMES[code]||legs.some(p=>p.code!==code||p.service!==COURIER_SERVICES[code]))return '';return o.courierCode===code&&o.label===COURIER_NAMES[code]+(legs.length>1?' · '+legs.length+' paket':'')?code:'';};
const shippingSignature=()=>stableJson({
 userUid:firebase?.auth?.()?.currentUser?.uid||'',
 warehouseId:warehouseSelected(),
 lines:selected().map(x=>({key:String(x.key||''),id:String(x.id||''),variantId:String(x.variantId||''),variant:String(x.varian||''),qty:Number(x.qty),price:Number(x.harga),catalog:(()=>{const d=window.imamstoreUnifiedPrice?.inspectLine?.(x,selected());return d?[d.revision||'',d.issue||'',d.price||0,d.variantId||'']:[]})()})),
 address:(()=>{const a=address();return a?{postal:String(a.postal||a.kodepos||''),full:String(a.full||''),phone:String(a.phone||a.wa||'')}:null})(),
 vouchers:(()=>{const v=window.imamstoreV43?.getVouchers?.()||{};return {product:v.product||null,store:v.store||null,shipping:v.shipping||null};})(),
 pricing:(()=>{const p=$('s5Draft')?.classList.contains('open')?window.imamstoreV43?.checkoutTotals?.():window.imamstoreV43?.cartTotals?.();return {subtotal:p?.subtotal,productDiscount:p?.productDiscount,productVoucherDiscount:p?.productVoucherDiscount,storeVoucherDiscount:p?.storeVoucherDiscount,shippingPotential:p?.shippingPotential};})()
});
const shippingOfferReady=()=>window.imamstoreUnifiedPrice?.confirmed?.()!==false&&secureTransport()&&shippingUi.mode==='official'&&
 !!shippingUi.option&&!!warehouseSelected()&&shippingUi.option.parcels?.length===1&&
 shippingUi.option.parcels[0]?.warehouseId===warehouseSelected()&&offerCourier(shippingUi.option)===courierSelected()&&!!shippingUi.quoteHash&&
 shippingUi.signature===shippingSignature()&&shippingUi.option.expiresAt>Date.now()+1000;
function shippingMessage(message,state='info'){
 const status=$('imamShippingStatus');
 if(status){status.textContent=state==='warning'?message:state==='loading'?'Menghitung ongkir…':'';
  status.dataset.state=state;status.hidden=!status.textContent;}
 const retry=$('imamShippingCheck');if(retry)retry.hidden=state!=='warning';
}
function updateVoucherMessage(){
 const root=$('s5Draft');if(!root||!shippingStageActive())return;
 for(const el of root.querySelectorAll('p,small,span,div,li')){
  if(el.children.length===0&&el.textContent?.includes('Voucher ongkir dipilih. Potongan aktual dihitung setelah admin')){
   el.textContent='Voucher ongkir akan otomatis mengurangi biaya pengiriman yang dipilih.';
  }
  if(el.children.length===0&&el.textContent?.includes('harga akhir akan dikonfirmasi admin setelah pengecekan')){
   el.textContent='Saya memahami bahwa pembayaran dilakukan sesuai jumlah akhir pada rincian pesanan.';
  }
 }
}
/* R27: total keranjang sepenuhnya dimiliki modul keranjang/V43.
   Checkout tidak mengubah sticky keranjang atau menghitung ongkir saat masih belanja. */
function updateOfficialTotals(){
 if(!shippingStageActive())return;
 if(!$('imamShippingDiscountValue')){
  const fee=$('imamShippingFeeValue'),feeRow=fee?.parentElement;
  if(feeRow){const row=document.createElement('div'),label=document.createElement('span'),value=document.createElement('b');
   label.textContent='Diskon ongkir';value.id='imamShippingDiscountValue';row.append(label,value);feeRow.after(row);}
 }
 const o=shippingOfferReady()?shippingUi.option:null;
 const fee=$('imamShippingFeeValue'),discount=$('imamShippingDiscountValue');
 const due=$('s5DraftTotal'),footer=$('refCheckoutFooterTotal');
 const base=window.imamstoreV43?.checkoutTotals?.();
 const productOnly=Number(base?.subtotal)-Number(base?.productDiscount||0);
 if(fee)fee.textContent=o?money(o.price):'—';
 if(discount)discount.textContent=o?'− '+money(o.shippingDiscount):'—';
 if(due)due.textContent=o?money(o.total):Number.isFinite(productOnly)?money(productOnly):money(0);
 if(footer){const label=o?money(o.total):shippingUi.loading?'Menghitung…':'Menunggu ongkir';
  if(footer.textContent!==label)footer.textContent=label;footer.dataset.shippingReady=String(Boolean(o));}
 const label=$('imamShippingTotalHint');if(label)label.textContent=o?'Total pembayaran':'Total produk';
 if(!busy&&!committed)button.textContent='Buat Pesanan';
 const notice=$('refCheckoutWarning');if(notice&&!busy&&!committed)notice.textContent='';
 updateVoucherMessage();syncSheetSummary();
}
function clearShipping(message='Pilih ekspedisi untuk melihat ongkos kirim.'){
 if(shippingUi.inflight){try{shippingUi.inflight.abort()}catch{}shippingUi.inflight=null;}
 shippingUi.requestSignature='';
 shippingUi.option=null;shippingUi.quoteHash='';shippingUi.signature='';shippingUi.preview=null;shippingUi.offers=[];
 // Any previous in-flight response belongs to an obsolete origin/cart.
 shippingUi.serial++;shippingUi.loading=false;shippingUi.pendingAuto=false;
 const list=$('imamShippingOptions');if(list)list.replaceChildren();
 const trigger=$('imamShippingCheck');if(trigger){trigger.disabled=false;trigger.innerHTML='<i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i> Coba Lagi';}
 shippingMessage(message,message?'warning':'info');updateOfficialTotals();syncSheetSummary();
 if(shippingStageActive()){button.disabled=!loginRequired();button.setAttribute('aria-disabled',String(button.disabled));}
}
function syncLegacyCourier(code){
 const original=$('refShipping');if(original)original.value=COURIER_CHOICES.find(c=>c.code===code)?.name||'';
}
function showCourierOffer(){
 const code=courierSelected(),target=$('imamShippingOptions');if(!target)return;
 target.replaceChildren();shippingUi.option=null;
 if(!code){shippingMessage('');updateOfficialTotals();refresh();return;}
 if(shippingUi.signature!==shippingSignature()||!shippingUi.quoteHash){
  shippingMessage('');updateOfficialTotals();refresh();return;
 }
 const o=shippingUi.offers.find(item=>offerCourier(item)===code&&item.expiresAt>Date.now()+3000);
 if(!o){shippingMessage('Tarif '+(COURIER_CHOICES.find(c=>c.code===code)?.name||'ekspedisi')+' belum tersedia. Coba pilihan lain.','warning');updateOfficialTotals();refresh();return;}
 shippingUi.option=o;shippingUi.mode='official';
 const card=document.createElement('div');card.className='imam-shipping-option imam-shipping-option-selected';
 const heading=document.createElement('strong');heading.textContent=COURIER_NAMES[code];
 const right=document.createElement('b');right.textContent=money(o.price);
 card.append(heading,right);target.append(card);
 shippingMessage('', 'ready');updateOfficialTotals();refresh();
}

/* R45: one read-only display adapter. It NEVER changes the amount charged, coupon selection,
 * signed shipping token, or the original bottom-sheet engine. */
function voucherBreakdownView(quote){
 const total=Number(quote?.productDiscount||0);
 const product=Number(quote?.productVoucherDiscount||0);
 const store=Number(quote?.storeVoucherDiscount||0);
 // Defensive: no fictitious amounts when an old/unknown quote lacks a split.
 const split=[total,product,store].every(Number.isSafeInteger)&&product>=0&&store>=0&&product+store===total;
 const lines=[];
 if(split){
  if(quote?.productVoucher)lines.push({name:String(quote.productVoucher.name||'Voucher Produk'),amount:product});
  if(quote?.storeVoucher)lines.push({name:String(quote.storeVoucher.name||'Voucher Belanja'),amount:store});
 }else if(total>0)lines.push({name:'Total diskon voucher Produk & Belanja',amount:total});
 return lines;
}
function updateCheckoutVoucherRows(quote){
 const existing=$('refCheckoutDiscount')?.parentElement;
 if(!existing||!$('s5Draft')?.classList.contains('open'))return;
 // One real row per voucher. Keep aggregate productDiscount in quote for server compatibility.
 const amount=$('refCheckoutDiscount');
 const parent=existing.parentElement;
 for(const node of parent.querySelectorAll('[data-r45-inline-voucher],[data-r49-checkout-voucher]'))node.remove();
 const lines=voucherBreakdownView(quote),split=Number.isSafeInteger(Number(quote?.productDiscount))&&
  Number(quote?.productVoucherDiscount||0)+Number(quote?.storeVoucherDiscount||0)===Number(quote?.productDiscount||0);
 if(split&&lines.length){
  existing.firstElementChild.textContent=lines[0].name;
  amount.textContent='− '+money(lines[0].amount);
  let after=existing;
  for(const detail of lines.slice(1)){
   const row=document.createElement('div');row.dataset.r49CheckoutVoucher='';
   const label=document.createElement('span');label.textContent=detail.name;
   const value=document.createElement('b');value.textContent='− '+money(detail.amount);
   row.append(label,value);after.after(row);after=row;
  }
 }else{
  existing.firstElementChild.textContent='Total diskon voucher Produk & Belanja';
  amount.textContent='− '+money(Number(quote?.productDiscount||0));
 }
 // Other legacy modules may add name-only rows beside the same real discounts.
 // Hide ONLY redundant names; do not remove prices or any official shipping amount.
 for(const row of parent.children){
  if(row===existing||row.hasAttribute('data-r49-checkout-voucher'))continue;
  const label=row.firstElementChild?.textContent?.trim().toLowerCase()||'';
  if(['voucher produk','voucher belanja','voucher ongkir'].includes(label)){
   row.hidden=true;row.style.display='none';
  }
 }
 const shippingDiscount=$('imamShippingDiscountValue');
 const shippingLabel=shippingDiscount?.parentElement?.firstElementChild;
 if(shippingLabel&&shippingLabel!==shippingDiscount)
  shippingLabel.textContent=quote?.shippingVoucher?.name||'Diskon ongkir';
}
function syncCheckoutVoucherCount(quote){
 if(!$('s5Draft')?.classList.contains('open')||!quote)return;
 const n=Number(!!quote.productVoucher)+Number(!!quote.storeVoucher)+Number(!!quote.shippingVoucher);
 const label=$('refCheckoutVoucherValue');
 if(label){
  const text=n?n+' voucher dipilih ›':'Pilih voucher ›';
  if(label.textContent!==text)label.textContent=text;
 }
 const openCount=$('v43SelectionCount');
 if(openCount){const text=n?n+' voucher dipilih':'Belum ada voucher dipilih';if(openCount.textContent!==text)openCount.textContent=text;}
}
/* IMAMSTORE_R50_REFERENCE_BREAKDOWN_SYNC */
function updateRincianVoucherRows(root,quote,offer){
 if(!quote||!root)return;
 // R49 missed the actual V39 modal: rows are plain DIV children of #refBreakdownLines.
 // Also support earlier .nf-line and future native summary classes, without a global observer.
 for(const node of root.querySelectorAll('[data-r45-voucher-line],[data-r49-voucher-line],[data-r50-voucher-line]'))node.remove();
 const rows=[...root.querySelectorAll('#refBreakdownLines > div,.nf-line,.summary-row,.ref-summary-row')];
 const firstText=row=>row?.firstElementChild?.textContent?.trim()||'';
 const shipRow=rows.find(row=>/^Ongkos?\s+Kirim$/i.test(firstText(row)));
 const totalRow=rows.find(row=>/^(?:Total sementara|Total pembayaran|Total Belanja|Total produk|Subtotal produk)/i.test(firstText(row)));
 const pivot=shipRow||totalRow;
 // Fail closed on unknown modal markup: never remove the legacy lines blindly.
 if(!pivot)return;
 const obsolete=/^(?:Voucher produk|Voucher belanja|Diskon voucher produk|Diskon produk|Voucher ongkir|Potensi (?:diskon|potongan) ongkir|Diskon ongkir)$/i;
 for(const row of rows)if(obsolete.test(firstText(row)))row.remove();
 const makeRow=(name,value)=>{
  const row=document.createElement('div');row.className='r50-voucher-line';row.dataset.r50VoucherLine='';
  // Match the existing Rincian row spacing, instead of adding another stylesheet.
  row.style.cssText=pivot.style.cssText;
  const label=document.createElement('span');label.textContent=name;
  const price=document.createElement('strong');price.textContent=value;
  row.append(label,price);return row;
 };
 for(const item of voucherBreakdownView(quote))pivot.before(makeRow(item.name,'− '+money(item.amount)));
 const signedDiscount=offer?Number(offer.shippingDiscount||0):null;
 if(quote.shippingVoucher||signedDiscount>0){
  // Never invent a shipping discount while the official rate is unavailable.
  const name=String(quote.shippingVoucher?.name||'Diskon ongkir');
  const row=makeRow(name,signedDiscount===null?'Menunggu tarif':'− '+money(signedDiscount));
  if(shipRow)shipRow.after(row);else pivot.before(row);
 }
}
/* R23: Rincian Pesanan is display-only. The original sheet dimensions
 * and swipe engine are untouched. No warehouse/expedition controls in sheets. */
function safeSheetRoot(heading){
 return heading.closest('.nf-sheet,.ref-modal,[role="dialog"],.v38-sheet,.ref-breakdown-sheet')||
  heading.parentElement?.parentElement||null;
}
function syncSheetSummary(){
 const cartOffer=$('s5Cart')?.classList.contains('open')&&!$('s5Draft')?.classList.contains('open');
 const offer=!cartOffer&&shippingOfferReady()?shippingUi.option:null;
 const pricing=cartOffer?window.imamstoreV43?.cartTotals?.():window.imamstoreV43?.checkoutTotals?.();
 const productOnly=Math.max(0,Number(pricing?.subtotal||0)-Number(pricing?.productDiscount||0));
 updateCheckoutVoucherRows(pricing);syncCheckoutVoucherCount(pricing);
 for(const h of document.querySelectorAll('h2,h3,h4,strong')){
  if(h.textContent?.trim()!=='Rincian Pesanan')continue;
  const root=safeSheetRoot(h);if(!root)continue;
  root.querySelectorAll('.imam-warehouse-sheet-preview').forEach(x=>x.remove());
  for(const row of root.querySelectorAll('.nf-line,.summary-row,.ref-summary-row,li,div')){
   const els=[...row.children];if(els.length!==2)continue;
   const left=els[0],right=els[1];if(left.children.length>1||right.children.length>1)continue;
   const text=left.textContent?.trim()||'';
   if(/^Ongkos?\s*[Kk]irim$/.test(text)){if(right.textContent!==(offer?money(offer.price):'—'))right.textContent=offer?money(offer.price):'—';}
   else if(/^Diskon ongkir$/i.test(text)){const value=offer?'− '+money(offer.shippingDiscount):'—';if(right.textContent!==value)right.textContent=value;}
   else if(/^Potensi (?:diskon|potongan) ongkir$/i.test(text)){row.hidden=true;}
   else if(/^(?:Total sementara \(belum ongkir\)|Total pembayaran|Total Belanja|Total produk)$/i.test(text)){
    const label=offer?'Total pembayaran':'Subtotal produk';if(left.textContent!==label)left.textContent=label;
    const value=offer?money(offer.total):money(productOnly);if(right.textContent!==value)right.textContent=value;
   }
  }
  updateRincianVoucherRows(root,pricing,offer);
  root.querySelectorAll('.nf-shipping-note').forEach(el=>{el.hidden=true});
  for(const p of root.querySelectorAll('p'))if(/ongkir dikonfirmasi admin|belum termasuk ongkos kirim|menunggu admin/i.test(p.textContent||''))p.hidden=true;
  for(const el of root.querySelectorAll('p,small,span,div,b,strong')){
   if(el.children.length||el.closest('.nf-shipping-note'))continue;
   const value=el.textContent?.trim()||'';
   if(value==='Dihitung Admin'||value==='Menunggu admin'||value==='Ongkir dikonfirmasi admin.')el.textContent='—';
  }
 }
 syncHeaderWarehouse();
}

function setupShippingUi(){
 if($('imamShippingPanel'))return;
 if(!$('imamShippingR19Style')){const link=document.createElement('link');link.id='imamShippingR19Style';link.rel='stylesheet';link.href='/assets/css/checkout/36-imamstore-safe-shipping-r19.css?v=r25';document.head.append(link);}
 const hidden=$('refShipping');if(!hidden||hidden.tagName!=='SELECT')return;
 const section=hidden.closest('section')||hidden.parentElement;
 if(!section||typeof section.append!=='function')return;
 hidden.replaceChildren(...COURIER_CHOICES.map(c=>new Option(c.name,c.name)));
 hidden.value='JNE';
 const panel=document.createElement('div');panel.id='imamShippingPanel';panel.className='imam-shipping-panel';
 panel.innerHTML='<div class="imam-r23-courier-row"><button type="button" id="imamShippingCourierButton" class="imam-r23-courier-button" aria-haspopup="dialog" aria-label="Pilih ekspedisi"><span><i class="fa-solid fa-truck-fast" aria-hidden="true"></i> <b id="imamR23CourierName">JNE REG</b></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button><select id="imamShippingCourier" hidden aria-hidden="true"><option value="jne">JNE</option><option value="jnt">J&T Express</option><option value="sicepat">SiCepat</option></select></div>'+
  '<button type="button" id="imamShippingCheck" class="imam-shipping-check" hidden>Coba Lagi</button>'+
  '<div id="imamShippingStatus" class="imam-shipping-status" role="status" aria-live="polite" hidden></div>'+
  '<div id="imamShippingOptions" class="imam-shipping-options" aria-label="Tarif pengiriman"></div>';
 section.append(panel);
 const control=$('imamShippingCourier');control.value='jne';
 $('imamShippingCourierButton')?.addEventListener('click',()=>openPremiumSheet('courier'));
 control.addEventListener('change',()=>{
  syncLegacyCourier(courierSelected());const name=$('imamR23CourierName');if(name)name.textContent=COURIER_NAMES[courierSelected()]||'Pilih Ekspedisi';
  if(shippingUi.loading){shippingUi.option=null;updateOfficialTotals();return;}
  if(shippingUi.offers.length&&shippingUi.signature===shippingSignature()&&shippingUi.quoteHash)showCourierOffer();
  else{shippingUi.option=null;updateOfficialTotals();scheduleAutomaticQuote(true);}
 });
 $('imamShippingCheck')?.addEventListener('click',()=>{lastAutoAttempt='';void checkShipping(true)});
 const bodyTerms=$('refTermsBody'),footerTerms=$('refTermsFooter');
 if(bodyTerms&&footerTerms){
  const row=bodyTerms.closest('label')||bodyTerms.parentElement;
  if(row&&/saya telah membaca/i.test(String(row.textContent||''))){row.hidden=true;bodyTerms.checked=footerTerms.checked;
   footerTerms.addEventListener('change',()=>{bodyTerms.checked=footerTerms.checked;refresh()});}
 }
 const breakdown=$('s5DraftItems')?.closest('.ref-order')?.querySelector('.ref-order-breakdown');
 if(breakdown){const shipRow=[...breakdown.children].find(x=>x.textContent?.includes('Ongkos Kirim'));
  if(shipRow){const b=shipRow.querySelector('b');if(b)b.id='imamShippingFeeValue'}
  const total=breakdown.querySelector('.ref-total');if(total){const b=total.querySelector('b');if(b)b.id='imamShippingTotalHint';}}
 const terms=$('s5Draft')?.querySelector('.ref-original-terms li');
 const termsList=$('s5Draft')?.querySelectorAll('.ref-original-terms li')||[];
 for(const term of termsList)if(/harga akhir akan dikonfirmasi oleh admin/i.test(term.textContent||'')){
  term.textContent='Saya akan memeriksa total pembayaran sebelum menyelesaikan pesanan.';
 }
 mountOriginEntrypoints();void loadWarehouses();
}
function collectCheckoutLines(lines){
 const catalog=window.imamstoreV29?.products?.();
 if(!Array.isArray(catalog)||!catalog.length)return {items:[],serverLines:[],problems:['Katalog produk belum tersedia. Muat ulang halaman.']};
 const items=[],serverLines=[],problems=[];
 for(const x of lines){
  const p=catalog.find(p=>String(p.id)===String(x.id));
  const qty=Number(x.qty),variant=String(x.varian||'');
  if(!p||p.active===false||p.aktif===false||p.deleted===true||p.status==='nonaktif'){problems.push(name(x)+': produk tidak tersedia');continue}
  if(!Number.isSafeInteger(qty)||qty<1||qty>999){problems.push(name(x)+': jumlah tidak valid');continue}
  const variants=Array.isArray(p.varian)?p.varian:[];
  const identity=window.imamstoreVariantIdentity?.forLine(p,x),match=identity?.record;
  if(!identity||variants.length&&!match){problems.push(name(x)+': varian berubah');continue}
  const live=window.imamstoreUnifiedPrice?.inspectLine?.(x,lines);
  if(live?.issue){problems.push(name(x)+': '+live.issue);continue}
  const rawStock=(match&&typeof match==='object'?(match.stok??match.stock):null)??p.stok??p.stock;
  const parsedStock=typeof rawStock==='object'&&rawStock!==null?(rawStock.jumlah??rawStock.qty??rawStock.stock??rawStock.quantity):rawStock;
  const stock=parsedStock==null?NaN:Number(parsedStock);
  if(Number.isFinite(stock)&&stock>=0&&qty>stock){problems.push(name(x)+': stok tidak cukup');continue}
  const officialName=identity?.name||variant;
  const q=window.imamstoreUnifiedPrice?.variantQuote?.(p,officialName),current=Number(q?.price);
  if(!q?.verified||!Number.isFinite(current)||current<=0||Math.abs(current-price(x))>0.001){problems.push(name(x)+': harga berubah, periksa kembali keranjang');continue}
  const serverLine={productId:String(p.id),qty};
  if(variants.length){const vid=String(identity?.variantId||'');
   if(!/^[A-Za-z0-9_-]{1,120}$/.test(vid)||vid.startsWith('legacy-')){problems.push(name(x)+': pilihan variasi perlu diperbarui. Silakan pilih variasi kembali.');continue}
   serverLine.variantId=vid;}
  // Same canonical label as checkout-quote.mjs; retain the original identity for pricing.
  const displayName=String(p.nama??p.name??p.title??'').trim();
  if(!displayName||displayName.length>200){problems.push(name(x)+': nama produk belum valid');continue;}
  const displayVariant=variants.length?String(officialName).trim():'';
  if(variants.length&&(!displayVariant||displayVariant.length>150)){problems.push(name(x)+': nama varian belum valid');continue;}
  serverLines.push(serverLine);items.push({productId:String(p.id),nama:displayName,varian:displayVariant,qty,harga:current});
 }
 return {items,serverLines,problems};
}
function renderShippingOffers(rates,signature,quote){
 const rows=(rates.options||[]).filter(o=>Number.isSafeInteger(o?.price)&&o.price>=0&&
  Number.isSafeInteger(o?.shippingDiscount)&&o.shippingDiscount>=0&&o.shippingDiscount<=o.price&&
  Number.isSafeInteger(o?.productTotal)&&o.productTotal===quote.totals.totalBayar&&
  Number.isSafeInteger(o?.total)&&o.total>=0&&o.total===o.productTotal+o.price-o.shippingDiscount&&
  typeof o.quoteToken==='string'&&o.quoteToken.length>20&&o.expiresAt>Date.now()+3000&&offerCourier(o));
 const seen=new Set();shippingUi.offers=rows.filter(o=>{const code=offerCourier(o);if(o.parcels?.length!==1||o.parcels[0]?.warehouseId!==warehouseSelected()||seen.has(code))return false;seen.add(code);return true;});
 if(!shippingUi.offers.length)throw secureError('SHIPPING_NO_SERVICE');
 shippingUi.signature=signature;shippingUi.quoteHash=quote.quoteHash;
 saveSignedRateCache(signature,quote.quoteHash,shippingUi.offers);
 showCourierOffer();
}
/* R28 SINGLE FLIGHT */
// One verified quote + one rates request, launched concurrently. No polling or
// automatic retries on failure: this prevents rate-limit storms. Only signed,
// non-expired offers may reach the payable total.
/* CLEAN_R28_NO_CUSTOMER_COOLDOWN */
let lastAutoAttempt='';let autoTimer=0;
async function checkShipping(forceRefresh=false){
 if(shippingUi.loading||busy||voucherSyncBusy||committed)return;
 if(!pendingSecureCreate){window.imamstoreUnifiedPrice?.syncProductLines?.();if(window.imamstoreUnifiedPrice?.confirmed?.()===false){shippingMessage('Katalog belum tersinkron. Periksa koneksi.','warning');return}}
 if(!pendingSecureCreate){
  const fresh=await refreshCheckoutVouchers();
  if(!fresh.ok){shippingMessage('Voucher belum dapat diperiksa. Coba lagi.','warning');return}
 }
 if(shippingUi.loading||busy||committed||!$('s5Draft')?.classList.contains('open'))return;
 if(!forceRefresh&&restoreSignedRateCache())return;
 if(!warehouseSelected()){shippingMessage('Pilih lokasi pengiriman.','warning');return;}
 if(!courierSelected()){shippingMessage('Pilih JNE, J&T Express, atau SiCepat.','warning');return;}
 const lines=selected(),a=address();
 if(!lines.length||lines.length>10){shippingMessage('Pilih 1–10 jenis produk.','warning');return;}
 const issues=window.imamstoreCustomerCheckoutR7?.validateSavedAddress(a)||[];
 if(issues.length){shippingMessage('Lengkapi alamat pengiriman.','warning');return;}
 const user=firebase?.auth?.()?.currentUser;
 if(!user||user.isAnonymous){shippingMessage('Masuk ke akun untuk melihat ongkir.','warning');return;}
 const {items,serverLines,problems}=collectCheckoutLines(lines);
 if(problems.length){shippingMessage(problems.slice(0,2).join(' · '),'warning');return;}
 const voucher=window.imamstoreV43?.getVouchers?.()||{};
 const voucherCodes={product:String(voucher.product?.id||''),store:String(voucher.store?.id||''),shipping:String(voucher.shipping?.id||'')};
 const signature=shippingSignature(),serial=++shippingUi.serial;
 const inflight=new AbortController();shippingUi.inflight=inflight;shippingUi.requestSignature=signature;
 const deadline=setTimeout(()=>inflight.abort(),15000);
 shippingUi.loading=true;shippingUi.pendingAuto=false;shippingUi.option=null;shippingUi.quoteHash='';shippingUi.signature='';shippingUi.offers=[];
 refresh();
 const trigger=$('imamShippingCheck');if(trigger){trigger.disabled=true;trigger.textContent='Menghitung…';}
 shippingMessage('Menghitung ongkir…','loading');
 try{
  const body={items:serverLines,voucherCodes,destinationPostal:String(a.postal||a.kodepos||''),warehouseId:warehouseSelected()};
  /* R33 VERIFIED QUOTE SINGLE REQUEST */
  // shipping-multi-final validates cart, vouchers, origin, destination and provider
  // before signing the two courier offers. No redundant checkout-security quote call.
  const rates=await shippingRatesCall(user,body,true,inflight.signal);
  const quote=rates?.verifiedQuote;
  if(!quote||quote.quoteHash!==rates.quoteHash)throw secureError('SHIPPING_QUOTE_INVALID');
  if(serial!==shippingUi.serial)return;
  if(signature!==shippingSignature()){clearShipping('Pesanan berubah. Pilih pengiriman kembali.');return;}
  const pricing=($('s5Draft')?.classList.contains('open')?window.imamstoreV43?.checkoutTotals?.():window.imamstoreV43?.cartTotals?.())||{};
  const expectation=localQuoteExpectation(items,pricing,voucher);
  const quoteIssues=checkoutQuoteIssues(quote,serverLines,items,expectation,false);
  if(quoteIssues.length){
   recordQuoteMismatch('shipping-quote',quoteIssues);
   invalidateQuoteRates(checkoutMismatchMessage(quoteIssues).text);
   if(await recoverVoucherPolicy())scheduleAutomaticQuote(true);
   return;
  }
  if(!quote.finalShippingRequired||!quote.multiWarehouseFinal)throw secureError('SHIPPING_FINAL_NOT_ENABLED');
  if(!rates?.finalPaymentReady||rates.quoteHash!==quote.quoteHash)throw secureError('SHIPPING_QUOTE_INVALID');
  shippingUi.mode='required';
  renderShippingOffers(rates,signature,quote);
 }catch(err){
  if(serial===shippingUi.serial){
   const code=String(err?.apiCode||'');
   const message=err?.name==='AbortError'?'Ongkir belum tersedia. Coba lagi.':
    code==='SHIPPING_PROVIDER_QUOTA_EXHAUSTED'?'Layanan ongkir sedang tidak tersedia. Silakan coba lagi nanti.':
    err?.publicMessage||'Tarif belum tersedia. Coba lagi nanti.';
   if(confirmedQuoteRejection(err)||['QUOTE_CHANGED','SHIPPING_QUOTE_INVALID','SHIPPING_NO_SERVICE','SHIPPING_FINAL_NOT_ENABLED'].includes(code)){
    recordQuoteMismatch('shipping-quote',[{field:'quote.rejected',reason:code}]);
    invalidateQuoteRates(message);
    if(await recoverVoucherPolicy())scheduleAutomaticQuote(true);
   }else clearShipping(message);
  }
 }finally{
  clearTimeout(deadline);
  if(shippingUi.inflight===inflight)shippingUi.inflight=null;
  if(serial===shippingUi.serial){
   shippingUi.loading=false;
   if(trigger){trigger.disabled=false;trigger.innerHTML='<i class="fa-solid fa-arrows-rotate" aria-hidden="true"></i> Coba Lagi';}
   refresh();
  }
 }
}
function scheduleAutomaticQuote(force=false,delay=80){
 clearTimeout(autoTimer);
 autoTimer=setTimeout(()=>{
  const active=$('s5Draft')?.classList.contains('open');
  if(!active||!warehouseSelected()||!courierSelected()||!address()||busy||voucherSyncBusy||committed)return;
  const user=firebase?.auth?.()?.currentUser;if(!user||user.isAnonymous)return;
  if(shippingOfferReady())return;
  if(shippingUi.loading){
   if(shippingUi.requestSignature===shippingSignature())return;
   clearShipping('');
  }
  if(restoreSignedRateCache())return;
  const signature=shippingSignature(); // one provider request serves all configured couriers together
  if(!force&&lastAutoAttempt===signature)return;
  lastAutoAttempt=signature;void checkShipping(false);
 },delay);
}
/* IMAMSTORE_R78_CHECKOUT_INTEGRITY
 * One local expectation and one comparison for the signed shipping quote and
 * the final merchandise quote. Only cosmetic outer whitespace is normalized
 * for catalog labels. IDs, quantity, prices, voucher names/codes, and money
 * are strict. Backend quote hashing and transactional validation are unchanged.
 */
function localQuoteExpectation(items,pricing,vouchers){
 if(!Array.isArray(items)||!items.length||!pricing||!vouchers)return null;
 const subtotal=items.reduce((n,x)=>n+x.harga*x.qty,0),totalItem=items.reduce((n,x)=>n+x.qty,0);
 const productVoucherDiscount=pricing.productVoucherDiscount,storeVoucherDiscount=pricing.storeVoucherDiscount;
 const productDiscount=pricing.productDiscount,shippingPotential=pricing.shippingPotential;
 if(![subtotal,totalItem,productDiscount,productVoucherDiscount,storeVoucherDiscount,shippingPotential].every(Number.isSafeInteger)||
  subtotal<=0||totalItem<=0||productDiscount<0||productVoucherDiscount<0||storeVoucherDiscount<0||
  productDiscount>subtotal||productVoucherDiscount+storeVoucherDiscount!==productDiscount||
  shippingPotential<0||shippingPotential>100000000||pricing.subtotal!==subtotal||pricing.count!==totalItem||
  pricing.shippingDiscount!==0||pricing.totalBayar!==subtotal-productDiscount||pricing.total!==subtotal-productDiscount)return null;
 for(const slot of ['product','store','shipping']){
  const a=vouchers[slot]||null,b=pricing[slot+'Voucher']||null;
  if(Boolean(a)!==Boolean(b)||(a&&(typeof a.id!=='string'||!a.id||typeof a.name!=='string'||!a.name.trim()||
   a.id!==b.id||a.name!==b.name)))return null;
 }
 if((!vouchers.product&&productVoucherDiscount!==0)||(!vouchers.store&&storeVoucherDiscount!==0)||
    (!vouchers.shipping&&shippingPotential!==0))return null;
 const summary={totalItem,subtotal,productDiscount,shippingDiscount:0,totalBayar:subtotal-productDiscount,
  productVoucherName:vouchers.product?.name||null,shippingVoucherName:vouchers.shipping?.name||null};
 const shipping=vouchers.shipping?{name:vouchers.shipping.name,code:vouchers.shipping.id,potentialDiscount:shippingPotential}:null;
 return {summary,vouchers:{product:summary.productVoucherName,shipping},
  storeVoucherName:vouchers.store?.name||null,productVoucherDiscount,storeVoucherDiscount,shippingPotential};
}
function checkoutQuoteIssues(q,requested,localItems,expected,fullSnapshot){
 const issues=[];
 // Diagnostics contain only fixed field names, line indices and integer amounts.
 // Never include labels, voucher codes, credentials, hashes, or customer details.
 const add=(field,line=null,local,server)=>{
  const row={field};if(line!==null)row.line=line;
  if(Number.isSafeInteger(local))row.local=local;
  if(Number.isSafeInteger(server))row.server=server;
  issues.push(row);
 };
 if(!expected){add('local.snapshot');return issues;}
 if(!q||typeof q.quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(q.quoteHash)){add('quote.hash');return issues;}
 if(!Array.isArray(q.items)||!Array.isArray(requested)||!Array.isArray(localItems)||
  q.items.length!==localItems.length||requested.length!==localItems.length){add('items.count');return issues;}
 const totals=q.totals;
 if(!totals||typeof totals!=='object'){add('quote.totals');return issues;}
 for(const k of ['totalItem','subtotal','productDiscount','shippingDiscount','totalBayar']){
  const local=expected.summary[k],server=totals[k];
  if(!Number.isSafeInteger(server)||server!==local)add('totals.'+k,null,local,server);
 }
 for(const k of ['productVoucherDiscount','storeVoucherDiscount']){
  const local=expected[k],server=totals[k];
  if(!Number.isSafeInteger(server)||server!==local)add('totals.'+k,null,local,server);
 }
 for(const k of ['productVoucherName','shippingVoucherName']){
  if(totals[k]!==expected.summary[k])add('totals.'+k);
 }
 if((totals.storeVoucherName??null)!==expected.storeVoucherName)add('totals.storeVoucherName');
 for(let i=0;i<requested.length;i++){
  const r=requested[i],x=q.items[i],y=localItems[i],line=i+1;
  if(!r||!x||!y){add('items.shape',line);continue;}
  if(x.productId!==r.productId||x.productId!==y.productId)add('items.productId',line);
  if(x.variantId!==(r.variantId||'default'))add('items.variantId',line);
  if(!Number.isSafeInteger(x.qty)||x.qty!==r.qty||x.qty!==y.qty)add('items.qty',line,y.qty,x.qty);
  if(!Number.isSafeInteger(x.harga)||x.harga!==y.harga)add('items.harga',line,y.harga,x.harga);
  if(typeof x.nama!=='string'||typeof y.nama!=='string'||!x.nama.trim()||x.nama.trim()!==y.nama.trim())add('items.nama',line);
  if(r.variantId?(typeof x.varian!=='string'||typeof y.varian!=='string'||!x.varian.trim()||x.varian.trim()!==y.varian.trim()):x.varian!=='')add('items.varian',line);
 }
 // The existing shipping endpoint intentionally exposes only totals/items/hash.
 // Keep strict voucher snapshot verification at final checkout-security quote.
 if(fullSnapshot){
  if(!q.vouchers||typeof q.vouchers!=='object')add('vouchers.snapshot');
  else {
   if(q.vouchers.product!==expected.vouchers.product)add('vouchers.product');
   if(stableJson(q.vouchers.shipping??null)!==stableJson(expected.vouchers.shipping))add('vouchers.shipping');
   if((q.vouchers.store??null)!==expected.storeVoucherName)add('vouchers.store');
  }
  if(!Number.isSafeInteger(q.shippingPotential)||q.shippingPotential!==expected.shippingPotential)
   add('vouchers.shippingPotential',null,expected.shippingPotential,q.shippingPotential);
 }
 return issues;
}
function checkoutMismatchMessage(issues){
 const fields=issues.map(x=>x.field);
 if(fields.some(k=>k.startsWith('quote.')))return {title:'Rincian belum dapat diperiksa',text:'Kami belum dapat memeriksa rincian pesanan. Silakan coba lagi.'};
 if(fields.some(k=>k==='items.harga'||k==='totals.subtotal'))return {title:'Harga produk diperbarui',text:'Periksa harga terbaru di keranjang sebelum melanjutkan pesanan.'};
 if(fields.some(k=>k.startsWith('vouchers.')||/Discount|VoucherName/.test(k)))return {title:'Periksa kembali voucher',text:'Pilihan atau potongan voucher perlu diperiksa. Buka Voucher & Promo, lalu periksa total pesanan kembali.'};
 if(fields.some(k=>k.startsWith('items.')||k==='totals.totalItem'))return {title:'Informasi produk diperbarui',text:'Periksa produk, varian dan jumlah di keranjang sebelum melanjutkan.'};
 return {title:'Rincian pesanan belum sesuai',text:'Periksa kembali keranjang dan pilihan pengiriman sebelum melanjutkan.'};
}
function recordQuoteMismatch(stage,issues){
 const report=Object.freeze({version:'R78',stage,time:new Date().toISOString(),
  issues:Object.freeze(issues.map(x=>Object.freeze({...x})))});
 window.imamstoreCheckoutLastQuoteMismatch=report;
 console.warn('[ImamStore checkout] Quote belum sesuai',report);
}
function confirmedQuoteRejection(err){
 // These are explicit business failures in checkout-quote.mjs/order-service,
 // not timeouts or uncertain network errors. A Firestore transaction that
 // throws one of these before writes cannot create an order.
 return (err?.status===400||err?.status===409)&&[
  'QUOTE_CHANGED','PRICE_UNAVAILABLE','PRODUCT_UNAVAILABLE','VARIANT_NOT_FOUND','VARIANT_ID_REQUIRED',
  'STOCK_INSUFFICIENT','STOCK_UNVERIFIED','VOUCHER_UNAVAILABLE','VOUCHER_EXPIRED',
  'VOUCHER_MINIMUM_NOT_MET','VOUCHER_COMBINATION_FORBIDDEN','VOUCHER_LIMIT_REACHED',
  'VOUCHER_FOLLOW_REQUIRED','VOUCHER_MEMBER_REQUIRED','VOUCHER_ALREADY_USED','VOUCHER_RESERVED',
  'VOUCHER_USAGE_UNVERIFIED'
 ].includes(err.apiCode);
}
function invalidateQuoteRates(message){
 // No stale offer can be restored after a confirmed mismatch. No cart writes,
 // no automatic voucher replacement and no automatic order creation.
 signedRateCache.clear();clearTimeout(autoTimer);lastAutoAttempt='';
 shippingUi.mode='required';clearShipping(message);
}

/* R80 — re-read server policy before binding a new rate or creating an order.
   This is not a substitute for the authoritative server quote. */
const checkoutVoucherKey=()=>stableJson(window.imamstoreV43?.getVouchers?.()||{});
function checkoutHasVoucher(){return Object.values(window.imamstoreV43?.getVouchers?.()||{}).some(Boolean)}
function clearVoucherConsent(){
 for(const id of ['refTermsBody','refTermsFooter']){const el=$(id);if(el)el.checked=false}
}
async function refreshCheckoutVouchers(force=false){
 if(!force&&!checkoutHasVoucher())return {ok:true,changed:false};
 if(voucherSyncBusy)return {ok:false,changed:false};
 const before=checkoutVoucherKey();
 voucherSyncBusy=true;refresh();
 try{
  const result=await window.imamstoreRefreshVoucherCatalog?.();
  const changed=before!==checkoutVoucherKey();
  if(changed){
   clearVoucherConsent();
   invalidateQuoteRates('Voucher diperbarui. Periksa kembali total dan ongkir.');
  }
  return {ok:result?.ok===true,changed};
 }catch{return {ok:false,changed:false}}
 finally{voucherSyncBusy=false;refresh()}
}
async function recoverVoucherPolicy(){
 if(!checkoutHasVoucher())return false;
 const result=await refreshCheckoutVouchers();
 return result.ok&&result.changed;
}
/* R6 — sesuaikan validasi permintaan pesanan dengan Firestore Rules R4.
   Ini pemeriksaan lokal untuk mendeteksi mismatch; bukan pengganti Rules/validasi backend. */
function auditOrderAgainstR4(o,authUser){
 const issues=[];
 const fail=(pass,detail)=>{if(!pass)issues.push(detail)};
 const str=(v,min,max)=>typeof v==='string'&&v.length>=min&&v.length<=max;
 const keys=(o,required)=>o&&typeof o==='object'&&!Array.isArray(o)
  &&Object.keys(o).length===required.length&&required.every(k=>Object.prototype.hasOwnProperty.call(o,k));
 const isNum=n=>typeof n==='number'&&Number.isFinite(n);
 const safeInt=n=>Number.isSafeInteger(n);
 const idValid=x=>str(x,1,120)&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
 const rootKeys=['orderId','uid','customer','ekspedisi','catatan','items','totals','vouchers','status','channel','createdAt','updatedAt'];
 fail(keys(o,rootKeys),'Struktur field pesanan tidak sama dengan R4');
 fail(!!authUser&&!authUser.isAnonymous,'Akun bukan login pelanggan permanen (Google/email)');
 fail(o?.uid===authUser?.uid,'UID pesanan berbeda dari sesi login');
 fail(str(o?.orderId,1,100),'Nomor pesanan tidak valid');
 fail(o?.status==='checkout_created','Status awal bukan checkout_created');
 fail(o?.channel==='whatsapp','Channel harus whatsapp');
 fail(str(o?.ekspedisi,1,100),'Metode ekspedisi tidak valid (maksimal 100 karakter)');
 fail(str(o?.catatan,0,500),'Catatan melebihi 500 karakter');
 const c=o?.customer,cKeys=['nama','wa','email','provinsi','kota','kodepos','alamat'];
 fail(keys(c,cKeys),'Struktur alamat tidak cocok dengan R4');
 if(c){
  fail(str(c.nama,1,160),'Nama penerima harus 1–160 karakter');
  fail(str(c.wa,8,30),'Nomor WhatsApp harus 8–30 karakter');
  fail(str(c.email,0,160),'Email maksimal 160 karakter');
  fail(str(c.provinsi,1,150),'Nama provinsi harus 1–150 karakter');
  fail(str(c.kota,1,150),'Nama kota harus 1–150 karakter');
  fail(typeof c.kodepos==='string'&&/^[0-9]{5}$/.test(c.kodepos),'Kode pos harus 5 digit');
  fail(str(c.alamat,1,1600),'Alamat lengkap harus 1–1600 karakter');
 }
 const lines=o?.items;
 fail(Array.isArray(lines)&&lines.length>=1&&lines.length<=30,'Jumlah jenis produk harus 1–30 baris');
 if(Array.isArray(lines))for(const [i,x] of lines.entries()){
  const p=`Produk baris ${i+1}: `;
  fail(keys(x,['productId','nama','varian','qty','harga']),p+'struktur item tidak sesuai');
  fail(idValid(x?.productId),p+'ID produk hanya boleh huruf, angka, _ atau - (maksimal 120)');
  fail(str(x?.nama,1,200),p+'nama produk harus 1–200 karakter');
  fail(str(x?.varian,0,150),p+'nama varian maksimal 150 karakter');
  fail(safeInt(x?.qty)&&x.qty>=1&&x.qty<=999,p+'jumlah harus bilangan bulat 1–999');
  fail(isNum(x?.harga)&&x.harga>0&&x.harga<=1000000000,p+'harga tidak valid');
 }
 const t=o?.totals;
 fail(keys(t,['totalItem','subtotal','productDiscount','shippingDiscount','totalBayar','productVoucherName','shippingVoucherName']),'Struktur total pesanan tidak sesuai R4');
 if(t&&Array.isArray(lines)){
  const qty=lines.reduce((v,x)=>v+(isNum(x?.qty)?x.qty:0),0);
  const sub=lines.reduce((v,x)=>v+(isNum(x?.qty)&&isNum(x?.harga)?x.qty*x.harga:0),0);
  fail(safeInt(t.totalItem)&&t.totalItem===qty,'Total jumlah item tidak sesuai rincian');
  fail(isNum(t.subtotal)&&t.subtotal>0&&t.subtotal===sub,'Subtotal tidak sama dengan penjumlahan harga × jumlah');
  fail(isNum(t.productDiscount)&&t.productDiscount>=0&&t.productDiscount<=sub,'Diskon produk tidak valid');
  fail(t.shippingDiscount===0,'Diskon ongkir harus 0 sebelum admin menghitung ongkir');
  fail(isNum(t.totalBayar)&&t.totalBayar===t.subtotal-t.productDiscount,'Total bayar tidak sesuai subtotal dikurangi diskon');
  fail(t.productVoucherName==null||str(t.productVoucherName,1,180),'Nama voucher produk lebih dari 180 karakter');
  fail(t.shippingVoucherName==null||str(t.shippingVoucherName,1,180),'Nama voucher ongkir lebih dari 180 karakter');
 }
 const v=o?.vouchers;
 fail(keys(v,['product','shipping']),'Struktur voucher tidak cocok R4');
 if(v&&t){
  fail(v.product===t.productVoucherName,'Nama voucher produk berbeda dari ringkasan');
  // R19: snapshot voucher ongkir pada nilai existing vouchers.shipping.
  // Firestore Rules R15 membatasi keys vouchers, bukan tipe nilai shipping.
  const shippingName=(v.shipping && typeof v.shipping==='object')?v.shipping.name:v.shipping;
  fail(shippingName===t.shippingVoucherName,'Nama voucher ongkir berbeda dari ringkasan');
  if(v.shipping && typeof v.shipping==='object'){
   fail(Object.keys(v.shipping).length===3 &&
    ['name','code','potentialDiscount'].every(k=>Object.prototype.hasOwnProperty.call(v.shipping,k)),
    'Struktur snapshot voucher ongkir tidak valid');
   fail(typeof v.shipping.name==='string' && v.shipping.name.length<=180,'Nama voucher ongkir tidak valid');
   fail(typeof v.shipping.code==='string' && v.shipping.code.length<=80,'Kode voucher ongkir tidak valid');
   fail(Number.isSafeInteger(v.shipping.potentialDiscount) && v.shipping.potentialDiscount>=0 &&
    v.shipping.potentialDiscount<=100000000,'Potensi potongan ongkir tidak valid');
  }
 }
 return [...new Set(issues)];
}
window.imamstoreCheckoutR4Audit=Object.freeze({version:'R6',check:auditOrderAgainstR4});
/* R10 — reconcile a possibly committed order after a lost acknowledgement.
   A customer cannot re-create/update an existing order under R4. Do not claim
   success unless the server returns an identical order owned by this session. */
function stableJson(v){
 if(Array.isArray(v))return '['+v.map(stableJson).join(',')+']';
 if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stableJson(v[k])).join(',')+'}';
 return JSON.stringify(v);
}
async function findIdenticalCommittedOrder(ref,requestOrder){
 try{
  const snapshot=await ref.get({source:'server'});
  if(!snapshot?.exists)return false;
  const previous=snapshot.data();
  return previous?.uid===requestOrder.uid
   && previous?.orderId===requestOrder.orderId
   && previous?.channel===requestOrder.channel
   && previous?.ekspedisi===requestOrder.ekspedisi
   && previous?.catatan===requestOrder.catatan
   && stableJson(previous?.customer)===stableJson(requestOrder.customer)
   && stableJson(previous?.items)===stableJson(requestOrder.items)
   && stableJson(previous?.totals)===stableJson(requestOrder.totals)
   && stableJson(previous?.vouchers)===stableJson(requestOrder.vouchers)
   && typeof previous?.status==='string';
 }catch(e){
  // R4 intentionally denies get() on a missing or non-owned order.
  return false;
 }
}
/* Safe developer report: never includes address, phone, email, UID or auth token. */
window.imamstoreCheckoutSafeReport=()=>{
 const err=window.imamstoreCheckoutLastError||{};
 const attempt=window.imamstoreCheckoutLastAttempt||{};
 return Object.freeze({
  version:'R10',project:String(err.project||attempt.project||'unknown'),
  stage:String(err.stage||attempt.stage||'unknown'),
  errorCode:String(err.code||'unknown'),
  provider:String(err.provider||attempt.provider||'unknown'),
  preflight:String(err.preflight||attempt.preflight||'unknown'),
  numberOfLines:Number(err.items??attempt.items??0),
  isAuthenticated:typeof err.authenticated==='boolean'?err.authenticated:!!firebase?.auth?.()?.currentUser,
  isAnonymous:typeof err.isAnonymous==='boolean'?err.isAnonymous:!!firebase?.auth?.()?.currentUser?.isAnonymous,
  existingOrderVerified:!!attempt.existingOrderVerified,
  tokenRefreshAttempted:!!attempt.tokenRefreshAttempted,
  quoteMismatch:window.imamstoreCheckoutLastQuoteMismatch||null,
  time:new Date().toISOString()
 });
};


/* R13 — satu formatter untuk WhatsApp checkout dan riwayat pesanan.
   Tanggal toko memakai WIB; total dan item berasal dari transaksi tersimpan. */
function orderTimeWIB(value){
 let date=value;
 if(value&&typeof value.toDate==='function')date=value.toDate();
 else if(value&&typeof value.seconds==='number')date=new Date(value.seconds*1000);
 else if(value&&typeof value.toMillis==='function')date=new Date(value.toMillis());
 else if(!(value instanceof Date))date=new Date(value||Date.now());
 if(!(date instanceof Date)||!Number.isFinite(date.getTime()))date=new Date();
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit',year:'numeric',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
 }).formatToParts(date).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return `${parts.day}/${parts.month}/${parts.year}, ${parts.hour}.${parts.minute}.${parts.second}`;
}
function message(d,items,s,storedVouchers){
 const safe=v=>v==null||String(v).trim()===''?'-':String(v).trim();
 const qty=items.reduce((n,x)=>n+(Number(x.qty)||0),0);
 const sum=items.reduce((n,x)=>n+(Number(x.harga)||0)*(Number(x.qty)||0),0);
 const subtotal=Number.isFinite(Number(s.subtotal))?Number(s.subtotal):sum;
 const pDiscount=Number(s.productDiscount)||0;
 const pAmount=s.productVoucherDiscount,storeAmount=s.storeVoucherDiscount;
 const split=Number.isSafeInteger(pAmount)&&Number.isSafeInteger(storeAmount)&&
  pAmount>=0&&storeAmount>=0&&pAmount+storeAmount===pDiscount;
 const sDiscount=Number(s.shippingDiscount)||0;
 const shippingMeta=storedVouchers?.shipping;
 const shippingSelected=!!String(s.shippingVoucherName||'').trim();
 const shippingPotential=shippingMeta && typeof shippingMeta==='object' &&
   Number.isSafeInteger(Number(shippingMeta.potentialDiscount)) && Number(shippingMeta.potentialDiscount)>=0
   ? Number(shippingMeta.potentialDiscount):null;
 const shippingPotentialLine=!shippingSelected?null:shippingPotential===null?
   'Voucher Ongkir      : Menunggu konfirmasi toko':
   'Voucher Ongkir      : Hingga '+money(shippingPotential)+' (menunggu konfirmasi toko)';
 const paid=Number.isFinite(Number(s.totalBayar))?Number(s.totalBayar):subtotal-pDiscount;
 const finalShipping=Number.isSafeInteger(s.shippingFee)&&s.shippingFee>=0;
 const goods=items.map((x,i)=>[
  `${i+1}. ${safe(x.nama)}`,
  '',
  `    Varian  : ${safe(x.varian)}`,
  `    Qty     : ${Number(x.qty)||0}`,
  `    Harga   : ${money(x.harga)}`,
  `    Subtotal: ${money((Number(x.qty)||0)*(Number(x.harga)||0))}`
 ].join('\n')).join('\n\n');
 return [
  'Halo store.imamsales.com 👋',
  '',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━',
  '',
  '◆ FORM PEMESANAN',
  '',
  `Tanggal Order : ${orderTimeWIB(d.createdAt)}`,
  `Order ID      : ${safe(d.orderId)}`,
  '',
  '──────────────────────────',
  '',
  '◉ DATA PEMBELI',
  '',
  `Nama      : ${safe(d.nama)}`,
  `No. WA    : ${safe(d.wa)}`,
  `Email     : ${safe(d.email)}`,
  '',
  '⌖ ALAMAT PENGIRIMAN',
  '',
  `Provinsi  : ${safe(d.provinsi)}`,
  `Kota      : ${safe(d.kota)}`,
  `Kode Pos  : ${safe(d.kodepos)}`,
  '',
  'Alamat :',
  safe(d.alamat),
  '',
  '⇢ PENGIRIMAN',
  '',
  ...(d.warehouseName?[`Dikirim dari : ${safe(d.warehouseName)}`]:[]),
  `Ekspedisi : ${safe(d.ekspedisi)}`,
  '',
  '──────────────────────────',
  '',
  '▣ DETAIL PESANAN',
  '',
  goods,
  '',
  '──────────────────────────',
  '',
  '⌁ RINGKASAN PEMBAYARAN',
  '',
  `Total Jenis Produk : ${items.length}`,
  `Total Item         : ${Number.isFinite(Number(s.totalItem))?Number(s.totalItem):qty}`,
  '',
  `Subtotal Produk    : ${money(subtotal)}`,
  '',
  ...(split?[
   ...(s.productVoucherName?[`${safe(s.productVoucherName)} [Produk] : - ${money(pAmount)}`]:[]),
   ...((s.storeVoucherName||storedVouchers?.store)?[`${safe(s.storeVoucherName||storedVouchers?.store)} [Belanja] : - ${money(storeAmount)}`]:[])
  ]:[
   `Voucher Produk    : ${safe(s.productVoucherName)}`,
   `Voucher Belanja   : ${safe(s.storeVoucherName||storedVouchers?.store||null)}`,
   `Total diskon voucher Produk & Belanja : - ${money(pDiscount)}`
  ]),
  '',
  `Voucher Ongkir     : ${safe(s.shippingVoucherName)}`,
  `Diskon Ongkir      : ${finalShipping?'- '+money(sDiscount):(shippingSelected?'Belum dihitung':'Tidak digunakan')}`,
  ...(!finalShipping&&shippingPotentialLine?[shippingPotentialLine]:[]),
  '',
  `Ongkos Kirim       : ${finalShipping?money(s.shippingFee):'Dikonfirmasi penjual'}`,
  '',
  `${finalShipping?'TOTAL SATU KALI BAYAR':'Total Produk (belum termasuk ongkir)'} : ${money(paid)}`,
  ...(!finalShipping?['','PENTING: Jangan transfer jumlah produk ini. Tunggu konfirmasi total akhir termasuk ongkir dari toko agar cukup satu kali pembayaran.']:[]),
  '',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━',
  '',
  '📜 PERSETUJUAN',
  '',
  '✓ Saya telah membaca dan menyetujui seluruh syarat & ketentuan pemesanan.',
  '',
  '━━━━━━━━━━━━━━━━━━━━━━━━━━',
  '',
  '✎ CATATAN',
  '',
  safe(d.catatan),
  '',
  '──────────────────────────',
  '',
  '✓ Total Harga',
  '✓ Ongkos Kirim',
  '✓ Metode Pembayaran',
  '',
  'Terima kasih.'
 ].join('\n');
}
window.imamstoreOrderWhatsAppURL=function(order){
 const c=order?.customer||{}, lines=Array.isArray(order?.items)?order.items:[];
 if(!order?.orderId||!lines.length)return '';
 const d={orderId:String(order.orderId),createdAt:order.createdAt,nama:String(c.nama||''),
  wa:String(c.wa||''),email:String(c.email||''),provinsi:String(c.provinsi||''),
  kota:String(c.kota||''),kodepos:String(c.kodepos||''),alamat:String(c.alamat||''),
  ekspedisi:String(order.ekspedisi||''),warehouseName:String(order.shipping?.warehouseName||''),catatan:String(order.catatan||'')};
 return 'https://imamsales.com/hubungi/#wa='+encodeURIComponent(message(d,lines,order.totals||{},order.vouchers||{}));
};
/* Untuk tes regresi format, tidak untuk dipakai sebagai klaim pesan sudah terkirim. */
window.imamstoreWhatsAppFormatR13=message;
/* Dialog WA wajib: tidak ditutup lewat luar, Escape, atau Back saat checkout masih terbuka.
   Tombol hanya MEMBUKA chat; pengiriman pesan tetap perlu ditekan di WhatsApp. */
function lockWaDialog(orderId){
 let enabled=true;
 try{history.pushState({imamstoreWAConfirmation:orderId},'',location.href)}catch(_){ }
 const onBack=()=>{
  if(!enabled)return;
  try{history.pushState({imamstoreWAConfirmation:orderId},'',location.href)}catch(_){ }
 };
 window.addEventListener('popstate',onBack);
 return ()=>{
  enabled=false;window.removeEventListener('popstate',onBack);
  try{if(history.state?.imamstoreWAConfirmation===orderId)
   history.replaceState({...history.state,imamstoreWAConfirmation:null},'',location.href)}catch(_){ }
 };
}
function openWhatsAppFromClick(url){
 try{
  const tab=window.open(url,'_blank');
  if(tab){try{tab.opener=null}catch(_){ }return true}
 }catch(_){ }
 // Android/webview dapat memblokir pop-up. Navigasi langsung berasal dari klik.
 window.location.assign(url);
 return true;
}
async function confirmWhatsAppRequired(id,url,paymentDueAt=null,checkoutAccount=null,orderNumber=null,finalShippingConfirmed=false){
 // Scoped styles for new secondary action; no old rule overrides or !important.
 if(!document.getElementById('imamR3OrderUxStyle')){
  const style=document.createElement('style');style.id='imamR3OrderUxStyle';
  style.textContent='.imam-r3-order-link,.imam-r13-wa-popup .swal2-cancel{background:var(--ist-surface,#fff);border:1px solid var(--ist-line,#aecf88);color:var(--ist-strong,#426f20);border-radius:calc(12px * var(--ist-radius-scale,1));padding:13px 18px;font:inherit;font-weight:700;min-height:48px;cursor:pointer}.imam-r3-order-link:focus-visible,.imam-r13-wa-popup .swal2-cancel:focus-visible{outline:3px solid var(--ist-line,#8cc63f);outline-offset:2px}.imam-r3-due{padding:12px 14px;border-radius:calc(12px * var(--ist-radius-scale,1));background:var(--ist-surface,#f5f9ee);color:var(--ist-strong,#4b5c3c);text-align:left;line-height:1.5}';
  document.head.append(style);
 }

 const clean=str=>String(str).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const dueMs=Date.parse(paymentDueAt||'');
 const hasDue=Number.isFinite(dueMs)&&secureTransport()&&finalShippingConfirmed;
 const dueText=hasDue?new Date(dueMs).toLocaleString('id-ID',{
  timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
 const dueInfo=hasDue?`<div class="imam-r13-footnote imam-r3-due">Selesaikan pembayaran sebelum <b>${clean(dueText)} WIB</b>.<br>
  Pesanan yang belum dikonfirmasi hingga batas waktu dapat dibatalkan otomatis.</div>`:'';
 const html=`<div class="imam-r13-success-content">
  <div class="imam-r13-check-mark" aria-hidden="true"><svg viewBox="0 0 72 72" width="72" height="72"><circle cx="36" cy="36" r="32" fill="var(--ist-success-soft,#eff8e5)" stroke="var(--ist-success-line,#a4d56b)" stroke-width="2"/><path d="m21 37 10 10 21-23" fill="none" stroke="var(--ist-success,#6cab2e)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
  <h2 id="imamR13ModalTitle">Pesanan berhasil dibuat</h2>
  <p class="imam-r13-lead">${finalShippingConfirmed?'Pesananmu tercatat dengan total pembayaran termasuk ongkir. Lanjutkan ke WhatsApp untuk konfirmasi.':'Pesananmu tercatat. Ongkir belum ditetapkan. Jangan transfer subtotal produk; tunggu konfirmasi total akhir dari toko agar cukup sekali bayar.'}</p>
  <div class="imam-r13-receipt"><span>Nomor pesanan</span><strong>${clean(orderNumber||id)}</strong><small>Simpan nomor ini untuk memeriksa pesananmu.</small></div>
  ${dueInfo}
  <p class="imam-r13-footnote">${finalShippingConfirmed?'Setelah membayar, buka <b>Pesanan Saya</b> untuk melaporkan pembayaran dan memantau statusnya.':'Lanjutkan ke WhatsApp untuk konfirmasi ongkir. Bayar hanya setelah menerima total akhir yang disepakati. Riwayat tersedia di <b>Pesanan Saya</b>.'}</p>
 </div>`;
 const openOrders=()=>{if(typeof window.nexaiOpenOrders==='function'){window.nexaiOpenOrders();return true;}return false;};
 const release=lockWaDialog(id);
 try{
  if(window.Swal?.fire){
   const result=await Swal.fire({
    html,icon:undefined,showConfirmButton:true,showDenyButton:false,showCancelButton:true,
    showCloseButton:false,allowOutsideClick:false,allowEscapeKey:false,
    returnFocus:false,focusConfirm:true,buttonsStyling:false,
    confirmButtonText:'<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Lanjutkan via WhatsApp',
    cancelButtonText:'Lihat Pesanan Saya',
    customClass:{popup:'imam-r13-wa-popup',confirmButton:'imam-r13-wa-confirm',cancelButton:'imam-r3-order-link',actions:'imam-r13-wa-actions'},
    width:'min(94vw,470px)',padding:0,
    preConfirm:()=>{openWhatsAppFromClick(url);return true}
   });
   if(result?.isConfirmed)return true;
   if(result?.dismiss===window.Swal.DismissReason.cancel){if(openOrders())return true;}
   return await confirmWhatsAppFallback(html,url,openOrders);
  }
  return await confirmWhatsAppFallback(html,url,openOrders);
 }finally{release()}
}
function confirmWhatsAppFallback(html,url,openOrders){
 return new Promise(resolve=>{
  const shade=document.createElement('div');shade.className='imam-r13-fallback-shade';
  shade.setAttribute('role','presentation');
  shade.innerHTML='<section class="imam-r13-wa-popup imam-r13-fallback" role="dialog" aria-modal="true" aria-labelledby="imamR13ModalTitle">'+html
   +'<div class="imam-r13-wa-actions"><button type="button" class="imam-r13-wa-confirm"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Lanjutkan via WhatsApp</button><button type="button" class="imam-r3-order-link">Lihat Pesanan Saya</button></div></section>';
  const btn=shade.querySelector('.imam-r13-wa-confirm'),orders=shade.querySelector('.imam-r3-order-link');
  const stop=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation()}};
  document.addEventListener('keydown',stop,true);document.body.appendChild(shade);
  function done(){document.removeEventListener('keydown',stop,true);shade.remove();resolve(true)}
  btn.focus();btn.addEventListener('click',()=>{openWhatsAppFromClick(url);done()},{once:true});
  orders.addEventListener('click',()=>{done();openOrders()},{once:true});
 });
}
async function ranking(ids){try{if(typeof window.updateTopSellingRanking==='function')return void window.updateTopSellingRanking(ids);const store=db();if(!store)return;const snaps=await Promise.all(ids.map(async id=>{const s=await store.collection('statistik_produk').doc(id).get();return {id,sold:Number(s.data()?.terjual)||0}}));snaps.sort((a,b)=>b.sold-a.sold);await store.collection('marketplace_config').doc('top_selling').set({productIds:snaps.slice(0,15).map(x=>Number.isNaN(Number(x.id))?x.id:Number(x.id)),limit:15,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true})}catch(e){console.warn('Ranking best effort',e)}}
async function submit(){if(busy||voucherSyncBusy||committed)return;
 if(!pendingSecureCreate){
  window.imamstoreUnifiedPrice?.syncProductLines?.();
  if(window.imamstoreUnifiedPrice?.confirmed?.()===false){await popup('warning','Katalog belum tersinkron','Periksa koneksi, lalu coba kembali. Pesanan belum dibuat.');return}
 }
 // Login before checking shipping, terms or payment. Do not auto-create an order after login.
 if(loginRequired()){
  if(typeof window.nexaiRequireCustomerLogin!=='function'){
   await popup('warning','Login belum tersedia','Muat ulang halaman untuk masuk ke akun ImamStore.');return;
  }
  await window.nexaiRequireCustomerLogin();refresh();return;
 }
 // Do not alter an uncertain in-flight create; it must retain its original request ID.
 if(!pendingSecureCreate&&checkoutHasVoucher()){
  const fresh=await refreshCheckoutVouchers();
  if(!fresh.ok){await popup('warning','Voucher belum dapat diperiksa','Coba lagi setelah koneksi tersedia. Pesanan belum dibuat.');return}
  if(fresh.changed){
   scheduleAutomaticQuote(true);
   await popup('info','Voucher diperbarui','Total belanja sedang disesuaikan dengan promo terbaru. Periksa rincian dan setujui kembali sebelum memesan.');return;
  }
  if(busy||committed||loginRequired()||!$('s5Draft')?.classList.contains('open'))return;
 }
 if(!shippingOfferReady()){
  await popup('warning','Pengiriman belum siap','Pilih gudang dan ekspedisi, lalu periksa ongkos kirim sebelum membuat pesanan.');return;
 }
 const lines=selected();if(!lines.length){await popup('warning','Keranjang kosong','Pilih setidaknya satu produk untuk melanjutkan.');return}if(lines.length>10){await popup('warning','Terlalu banyak jenis produk','Maksimal 10 jenis produk per pesanan. Kurangi pilihan produk terlebih dahulu.');return}const a=address();const addressIssues=window.imamstoreCustomerCheckoutR7?.validateSavedAddress(a)||[];if(addressIssues.length){await window.imamstoreCustomerCheckoutR7.promptAddress(addressIssues);return}if(!$('refTermsBody')?.checked||!$('refTermsFooter')?.checked){await popup('warning','Syarat & Ketentuan belum disetujui','Centang persetujuan Syarat & Ketentuan sebelum membuat pesanan.');return}const store=db();if(!store){await popup('error','Layanan pemesanan belum tersedia','Kami belum dapat memproses pesanan saat ini. Silakan coba lagi beberapa saat.');return}
// Sinkronisasi final bersama Periksa Ongkir: satu fungsi validasi katalog dan varian.
 const {items,serverLines,problems}=collectCheckoutLines(lines);
 if(problems.length){await popup('warning','Data checkout berubah',problems.join('; ').slice(0,900));return}
if(!items.length||items.some(x=>!x.productId||x.qty<1||x.qty>9999||x.harga<=0)){await popup('warning','Data keranjang belum valid','Periksa produk, varian, harga, dan jumlah.');return}
const pricing=window.imamstoreV43?.checkoutTotals?.(),vouchers=window.imamstoreV43?.getVouchers?.()||{};
const directBuy=window.__nexaiCheckoutMode==='detail'&&$('s5Draft')?.classList.contains('open');
const expectation=localQuoteExpectation(items,pricing,vouchers);
if(!expectation){
 const issues=[{field:'local.snapshot'}];
 recordQuoteMismatch('local-checkout',issues);
 invalidateQuoteRates('Periksa kembali produk dan voucher sebelum memesan.');
 await popup('warning','Rincian pesanan belum sesuai','Periksa kembali produk dan voucher di keranjang sebelum melanjutkan.');return;
}
const summary=expectation.summary,shippingSnapshot=expectation.vouchers.shipping;
const checkoutUser=firebase.auth().currentUser;if(!checkoutUser||checkoutUser.isAnonymous){await popup('warning','Sesi login diperlukan','Silakan masuk kembali dengan Google atau email.');return}const uid=checkoutUser.uid;
// R19: alamat buku tidak memiliki field email; gunakan email akun login bila kosong.
const d={orderId:orderId(),nama:String(a.name||a.nama||''),wa:String(a.phone||a.wa||''),
 email:String(a.email||checkoutUser.email||''),
 provinsi:String(a.province||a.provinsi||''),kota:String(a.city||a.kota||''),
 kodepos:String(a.postal||a.kodepos||''),alamat:String(a.full||''),
 ekspedisi:String($('refShipping')?.value||''),catatan:String($('refOrderNote')?.value||'').slice(0,500)};
const finalAddressIssues=window.imamstoreCustomerCheckoutR7?.validateSavedAddress({name:d.nama,phone:d.wa,province:d.provinsi,city:d.kota,postal:d.kodepos,full:d.alamat,email:d.email})||[];if(finalAddressIssues.length){await window.imamstoreCustomerCheckoutR7.promptAddress(finalAddressIssues);return}
window.imamstoreCheckoutLastQuoteMismatch=null;
let refreshRateAfterSubmit=false;
busy=true;refresh();button.textContent='Memproses…';if(note)note.textContent='Memproses pesanan Anda…';
try{const FV=firebase.firestore.FieldValue,grouped=new Map();items.forEach(x=>grouped.set(x.productId,(grouped.get(x.productId)||0)+x.qty));
const order={orderId:d.orderId,uid,customer:{nama:d.nama,wa:d.wa,email:d.email,provinsi:d.provinsi,kota:d.kota,kodepos:d.kodepos,alamat:d.alamat},ekspedisi:d.ekspedisi,catatan:d.catatan,items,totals:summary,vouchers:{product:summary.productVoucherName,shipping:shippingSnapshot},status:'checkout_created',channel:'whatsapp',createdAt:FV.serverTimestamp(),updatedAt:FV.serverTimestamp()};
/* R6: jangan kirim payload yang sudah pasti ditolak oleh skema Rules R4. */
const mismatches=auditOrderAgainstR4(order,checkoutUser);
if(mismatches.length){
 console.warn('[ImamStore R6] Validasi lokal tidak cocok dengan Rules R4:',mismatches);
 const friendly=window.imamstoreCustomerCheckoutR7.describeOrderIssues(mismatches);
 if(mismatches.some(x=>/nama penerima|nomor WhatsApp|email|provinsi|kota|kode pos|alamat lengkap|Struktur alamat/i.test(x))){await window.imamstoreCustomerCheckoutR7.promptAddress(friendly);return;}
 await popup('warning','Periksa kembali pesanan',friendly.slice(0,4).join(' ').slice(0,950));
 return;
}
/* R9: App Check SDK tidak boleh menjadi gerbang buatan ketika enforcement
   dinonaktifkan. SDK akan mengirim token secara otomatis bila tersedia.
   Izin sebenarnya tetap dievaluasi server melalui Auth + Firestore Rules. */
let token, provider='unknown';
try{
 token=await checkoutUser.getIdTokenResult(); // tanpa force-refresh setiap order
 provider=token?.signInProvider||token?.claims?.firebase?.sign_in_provider||'unknown';
}catch(authError){
 console.warn('[ImamStore R9 developer] Sesi login tidak siap',{code:String(authError?.code||'unknown')});
 throw authError;
}
if(provider==='anonymous'||checkoutUser.isAnonymous){
 await popup('warning','Silakan masuk kembali','Untuk melanjutkan pesanan, masuk kembali menggunakan akun Google atau email.');
 return;
}
/* Tidak ada await appCheck().getToken() dalam submit.
   Token App Check tetap dikelola Firebase SDK jika provider terpasang. */
const securityStatus=imamstoreR8Security.appCheckReady?'managed-by-sdk':'not-initialized';
lastAttemptMeta={stage:'orders-create',orderId:d.orderId,project:firebase?.app?.()?.options?.projectId||'unavailable',provider:provider||'unknown',appCheck:securityStatus,items:items.length,preflight:'passed',timestamp:new Date().toISOString()};
window.imamstoreCheckoutLastAttempt=Object.freeze({...lastAttemptMeta});

/* Tahap 5C.2: pesanan saja. Statistik penjualan dan ranking tidak boleh dinaikkan
   dari checkout browser yang belum diverifikasi admin. */
let serverReceipt=null;
{
 /* Quote-read and create-write share the SAME server catalogue/price engine.
  * No fallback to browser writes on network/auth/error. */
 const voucherCodes={product:String(vouchers.product?.id||''),store:String(vouchers.store?.id||''),shipping:String(vouchers.shipping?.id||'')};
 const localSnapshot={items,serverLines,summary,voucherCodes,customer:order.customer,ekspedisi:d.ekspedisi,catatan:d.catatan,warehouseId:warehouseSelected()};
 let secureBody=pendingSecureCreate?.body;
 if(pendingSecureCreate&&pendingSecureCreate.snapshot!==stableJson(localSnapshot)){
  await popup('warning','Pesanan sebelumnya belum dipastikan','Ada permintaan sebelumnya yang mungkin sudah tercatat. Periksa riwayat pesanan sebelum mengubah isi checkout.');return;
 }
 if(!secureBody){
  lastAttemptMeta.stage='server-quote';
  window.imamstoreCheckoutLastAttempt=Object.freeze({...lastAttemptMeta});
  const quote=await secureCall(checkoutUser,{action:'quote',items:serverLines,voucherCodes});
  const quoteIssues=checkoutQuoteIssues(quote,serverLines,items,expectation,true);
  if(quoteIssues.length){
   recordQuoteMismatch('server-quote',quoteIssues);
   const feedback=checkoutMismatchMessage(quoteIssues);
   invalidateQuoteRates(feedback.text);
   if(await recoverVoucherPolicy()){
    refreshRateAfterSubmit=true;
    await popup('info','Voucher diperbarui','Periksa total terbaru dan pilih kembali pengiriman sebelum memesan.');return;
   }
   await popup('warning',feedback.title,feedback.text);return;
  }
  if(!quote.finalShippingRequired||!quote.multiWarehouseFinal){
   invalidateQuoteRates('Pengiriman belum siap. Coba lagi atau hubungi toko.');
   throw secureError('SHIPPING_FINAL_NOT_ENABLED');
  }
  if(!shippingOfferReady()||shippingUi.quoteHash!==quote.quoteHash||offerCourier(shippingUi.option)!==courierSelected()||shippingUi.option.parcels[0]?.warehouseId!==warehouseSelected()){
   recordQuoteMismatch('server-quote',[{field:'shipping.quoteBinding'}]);
   invalidateQuoteRates('Biaya pengiriman perlu diperiksa kembali.');
   await popup('warning','Periksa kembali ongkir','Pilih tarif pengiriman terbaru dan periksa kembali total pembayaran.');return;
  }
  if(firebase.auth().currentUser?.uid!==checkoutUser.uid||!termsReady()||!$('s5Draft')?.classList.contains('open')){
   await popup('warning','Periksa kembali pesanan','Sesi atau persetujuan pesanan berubah. Periksa kembali sebelum memesan.');return;
  }
  const officialRate=shippingUi.option;
  secureBody={action:'create',requestId:d.orderId,items:serverLines,voucherCodes,
   customer:order.customer,ekspedisi:officialRate.label,catatan:d.catatan,quoteHash:quote.quoteHash,
   warehouseId:warehouseSelected(),shippingQuoteToken:officialRate.quoteToken};
  pendingSecureCreate={body:secureBody,snapshot:stableJson(localSnapshot),expectedTotal:officialRate.total};
 }
 lastAttemptMeta.stage='server-create';
 window.imamstoreCheckoutLastAttempt=Object.freeze({...lastAttemptMeta});
 serverReceipt=await secureCall(checkoutUser,secureBody);
 if(typeof serverReceipt.orderId!=='string'||!/^ORD-[A-Za-z0-9_-]{16,100}$/.test(serverReceipt.orderId)||
  !Array.isArray(serverReceipt.items)||serverReceipt.items.length!==items.length||
  !serverReceipt.totals||!serverReceipt.vouchers||
  !Number.isSafeInteger(serverReceipt.totals.totalBayar)||
  serverReceipt.totals.totalBayar!==pendingSecureCreate?.expectedTotal||
  (secureBody?.shippingQuoteToken&&(!serverReceipt.shipping||
   !Number.isSafeInteger(serverReceipt.totals.shippingFee)||
   !Number.isSafeInteger(serverReceipt.totals.shippingDiscount)||
   serverReceipt.totals.totalBayar!==serverReceipt.totals.subtotal-
    serverReceipt.totals.productDiscount+serverReceipt.totals.shippingFee-
    serverReceipt.totals.shippingDiscount))){
  throw secureError('RECEIPT_INVALID');
 }
 d.orderId=serverReceipt.orderId;
 if(serverReceipt.shipping?.label)d.ekspedisi=serverReceipt.shipping.label;
}
committed=true; window.imamstoreCheckoutLastError=null;window.imamstoreCheckoutLastQuoteMismatch=null; /* Server mengonfirmasi commit: jangan izinkan submit ulang dari checkout yang sama. */
/* R5: order activity denotes a RECORDED REQUEST, not payment/verified purchase. */
try{document.dispatchEvent(new CustomEvent('nine:productactivity',{detail:{type:'order',ids:[...grouped.keys()]}}))}catch{};
if(note)note.textContent='Pesanan '+(serverReceipt?.orderNumber||d.orderId)+' berhasil tercatat.';/* Konfirmasi sukses ditampilkan melalui modal checkout, tanpa toast lintas halaman. */
button.textContent='Pesanan tercatat';
/* R13: proses aman = commit orders -> bersihkan item terpesan ->
   tampilkan dialog WA wajib -> buka chat hanya dari klik, tidak submit ulang. */
const waItems=serverReceipt?.items||items,waTotals=serverReceipt?.totals||summary,waVouchers=serverReceipt?.vouchers||order.vouchers;
const waUrl='https://imamsales.com/hubungi/#wa='+encodeURIComponent(message({...d,warehouseName:serverReceipt?.shipping?.warehouseName||'',orderId:serverReceipt?.orderNumber||d.orderId,createdAt:new Date()},waItems,waTotals,waVouchers));
/* Keranjang dikonsolidasikan segera setelah server mengonfirmasi commit.
   Menutup tab saat dialog WA aktif tidak mengembalikan item yang sudah dipesan. */
try{
 const cart=read(KEY,[]),counts=new Map();
 if(!directBuy)lines.forEach(x=>counts.set(String(x.key),(counts.get(String(x.key))||0)+Number(x.qty)));
 const remaining=cart.map(x=>{const n=counts.get(String(x.key))||0;
  return n?{...x,qty:Math.max(0,Number(x.qty)-n)}:x}).filter(x=>Number(x.qty)>0);
 localStorage.setItem(KEY,JSON.stringify(remaining));
 window.dispatchEvent(new Event('storage'));
 window.imamstoreV43?.sync?.();window.imamstoreReferenceV38?.refresh?.();
}catch(e){console.warn('[ImamStore developer] Sinkronisasi keranjang pasca-order',e)}
await confirmWhatsAppRequired(d.orderId,waUrl,serverReceipt?.paymentDueAt,checkoutUser,serverReceipt?.orderNumber,Boolean(serverReceipt?.shipping&&Number.isSafeInteger(serverReceipt?.totals?.shippingFee)));
/* Setelah dialog sukses selesai, tutup checkout dan hapus hanya state transaksi sementara. */
window.__nexaiCheckoutLines=null;window.__nexaiCheckoutMode=null;window.imamstoreV43?.endCheckout?.();
 syncHeaderWarehouse();
const draft=$('s5Draft');
if(draft){
 draft.classList.remove('open');
 const rows=$('s5DraftItems');if(rows)rows.replaceChildren();
}
document.body.classList.remove('stage4-detail-open');
for(const id of ['refCheckoutCount','refCheckoutSubtotal','refCheckoutDiscount','s5DraftTotal','refCheckoutFooterTotal']){
 const el=$(id);if(el)el.textContent=id==='refCheckoutCount'?'0':money(0);
}
for(const id of ['refTermsBody','refTermsFooter']){const el=$(id);if(el)el.checked=false}
if($('refOrderNote'))$('refOrderNote').value='';
if(note)note.textContent='';
try{window.imamstoreReferenceV38?.refresh?.();window.imamstoreV43?.sync?.()}catch(e){console.warn('Refresh setelah checkout',e)}
/* Pembukaan WhatsApp sudah dilakukan langsung dari klik tombol modal. */

}catch(err){console.error('[ImamStore R9 developer] Checkout request failed',err);if(committed){console.warn('[ImamStore R9 developer] Order committed; only post-checkout failed',err);return;}
// Only explicit prewrite business rejections may discard the pending request.
if(confirmedQuoteRejection(err)){
 recordQuoteMismatch(lastAttemptMeta?.stage||'server-create',[{field:'quote.rejected',reason:err.apiCode}]);
 pendingSecureCreate=null;pendingOrderId=null;
 invalidateQuoteRates(err.publicMessage||'Harga atau voucher perlu diperiksa kembali.');
 if(await recoverVoucherPolicy())refreshRateAfterSubmit=true;
}
if(['SHIPPING_QUOTE_EXPIRED','SHIPPING_QUOTE_INVALID','SHIPPING_QUOTE_MISMATCH','SHIPPING_COURIER_MISMATCH','SHIPPING_PARCEL_CHANGED','SHIPPING_INSURANCE_MISMATCH','SHIPPING_SERVICE_NOT_ALLOWED','SHIPPING_WAREHOUSE_UNAVAILABLE','SHIPPING_WAREHOUSE_REQUIRED','SHIPPING_GROUPS_INVALID'].includes(err?.apiCode)){
 pendingSecureCreate=null;pendingOrderId=null;
 invalidateQuoteRates('Biaya pengiriman berubah. Silakan cek kembali.');
}
const customerMessage=err?.apiCode?{title:'Checkout belum diproses',text:err.publicMessage}:window.imamstoreCustomerCheckoutR7.serviceError(err);
if(note)note.textContent=customerMessage.title+'. Pesanan belum dinyatakan berhasil.';
const technicalCode=String(err?.code||'unknown');
const failureStage=lastAttemptMeta?.stage||(technicalCode.startsWith('auth/')?'auth-session':'prewrite');
const diagnostic=Object.freeze({stage:failureStage,code:technicalCode,project:firebase?.app?.()?.options?.projectId||'unavailable',provider:lastAttemptMeta?.provider||'unknown',preflight:lastAttemptMeta?.preflight||'not-completed',items:lastAttemptMeta?.items??0,authenticated:!!firebase?.auth?.()?.currentUser,isAnonymous:!!firebase?.auth?.()?.currentUser?.isAnonymous});
window.imamstoreCheckoutLastError=diagnostic;
console.warn('[ImamStore R9 developer] Checkout diagnostic (tanpa alamat/nomor telepon):',diagnostic);
if(technicalCode==='permission-denied'&&diagnostic.preflight==='passed') console.warn('[ImamStore R9 developer] Lokal valid, permintaan ditolak server. Periksa Firestore Rules /orders/{orderId}, provider Auth, dan rules yang benar-benar terbit. App Check enforcement yang OFF tidak mematikan Security Rules.');
const assistanceCode=technicalCode==='permission-denied'?'IS-C02':technicalCode==='failed-precondition'?'IS-C03':technicalCode.startsWith('auth/')?'IS-C04':technicalCode.includes('network')||technicalCode==='unavailable'?'IS-C05':'IS-C01';
await popup('error',customerMessage.title,customerMessage.text+' Kode bantuan: '+assistanceCode+'.')}finally{busy=false;button.textContent=committed?'Pesanan tercatat':'Buat Pesanan';refresh();if(refreshRateAfterSubmit&&!committed)scheduleAutomaticQuote(true)}}
/* R27: lifecycle dan events punya satu pemilik. Semua pembaruan
   merupakan event-driven; tidak ada observer total, observer disabled, atau interval polling. */
const checkoutPanel=$('s5Draft');
let lastOpen=Boolean(checkoutPanel?.classList.contains('open'));
let uiTimer=0;
function queueCheckoutRefresh(quote=false){
 if(!checkoutPanel?.classList.contains('open'))return;
 clearTimeout(uiTimer);
 uiTimer=setTimeout(()=>{
  if(!checkoutPanel.classList.contains('open'))return;
  try{refresh();if(quote)scheduleAutomaticQuote();}
  catch(e){console.error('[ImamStore] Tampilan checkout gagal diperbarui',e);}
 },60);
}
if(checkoutPanel){
 new MutationObserver(()=>{
  const now=checkoutPanel.classList.contains('open');
  if(now===lastOpen)return;
  lastOpen=now;
  if(now){
   committed=false;pendingOrderId=null;lastAttemptMeta=null;pendingSecureCreate=null;
   window.imamstoreCheckoutLastError=null;window.imamstoreCheckoutLastAttempt=null;window.imamstoreCheckoutLastQuoteMismatch=null;
   if(!shippingOfferReady())clearShipping('');
   button.textContent='Buat Pesanan';if(note)note.textContent='';
   mountOriginEntrypoints();queueCheckoutRefresh(true);
  }else{
   clearTimeout(uiTimer);
   if(shippingUi.inflight){try{shippingUi.inflight.abort()}catch(_){}}
   shippingUi.inflight=null;shippingUi.loading=false;
  }
 }).observe(checkoutPanel,{attributes:true,attributeFilter:['class']});
 checkoutPanel.addEventListener('click',e=>{
   if(!committed||!e.target.closest('#refPlaceOrder'))return;
   e.preventDefault();e.stopImmediatePropagation();
 },true);
}
setupShippingUi();button.onclick=submit;
const quoteChanged=()=>{
 if(!checkoutPanel?.classList.contains('open'))return;
 if(shippingUi.option&&shippingUi.signature!==shippingSignature())clearShipping('');
 if(shippingUi.loading&&shippingUi.requestSignature!==shippingSignature())clearShipping('');
 queueCheckoutRefresh(true);
};
document.addEventListener('imamstore:product-lines-reconciled',e=>{
 if(!e.detail?.checkout||!checkoutPanel?.classList.contains('open')||committed||pendingSecureCreate)return;
 clearVoucherConsent();
 invalidateQuoteRates('Informasi produk diperbarui. Periksa pesanan dan ongkir kembali.');
 const note=$('nineVoucherReconcileNotice');
 if(note){note.textContent='Informasi produk telah diperbarui. Periksa kembali pilihan, jumlah, voucher dan total pesanan.';note.hidden=false}
 if(!busy&&!voucherSyncBusy)scheduleAutomaticQuote(true);
});
document.addEventListener('imamstore:catalog-updated',quoteChanged);
document.addEventListener('imamstore:quote-refresh',quoteChanged);
window.addEventListener('imamstore:quote-updated',quoteChanged);
window.addEventListener('imamstore:voucher-policy-changed',e=>{
 if(e.detail?.scope!=='checkout'||!checkoutPanel?.classList.contains('open')||committed||pendingSecureCreate)return;
 clearVoucherConsent();
 invalidateQuoteRates('Voucher diperbarui. Periksa kembali total dan ongkir.');
 const note=$('nineVoucherReconcileNotice');
 if(note){note.textContent='Promo telah diperbarui. Periksa kembali voucher dan total pesanan.';note.hidden=false}
 if(!busy&&!voucherSyncBusy)scheduleAutomaticQuote(true);
});
window.addEventListener('imamstore:customer-auth',()=>queueCheckoutRefresh(true));
document.addEventListener('imamstore:cart-line-updated',quoteChanged);
document.addEventListener('nine:cartchange',quoteChanged);
window.addEventListener('storage',quoteChanged);
for(const id of ['refTermsBody','refTermsFooter'])$(id)?.addEventListener('change',()=>queueCheckoutRefresh(false));
// The delivery address can change without a localStorage event in the same tab.
// This observer only READS the address node; it never modifies it.
const addressSummary=$('refAddressSummary');
if(addressSummary)new MutationObserver(()=>{
 if(!checkoutPanel?.classList.contains('open'))return;
 if(shippingUi.option&&shippingUi.signature!==shippingSignature())clearShipping('');
 queueCheckoutRefresh(true);
}).observe(addressSummary,{childList:true,characterData:true,subtree:true});
// IMAMSTORE_R31_PREPAINT_RINCIAN: one direct update while the original modal is still hidden.
document.addEventListener('imamstore:reference-modal-prepared',e=>{
 if(!$('s5Draft')?.classList.contains('open')&&!$('s5Cart')?.classList.contains('open'))return;
 try{
  if($('s5Draft')?.classList.contains('open'))enhanceAddressSelect();
  if(e.detail?.kind==='Rincian Pesanan')syncSheetSummary();
 }catch(err){console.warn('[ImamStore] Rincian belum tersinkron',err)}
});
/* IMAMSTORE_R49_TRANSPARENT_VOUCHER_RENDERER */
// R49: the legacy Rincian sheet is mounted synchronously by an independent click handler.
// Refresh in the same task after mount, before paint. Never change the sheet drag engine.
document.addEventListener('click',event=>{
 if(!event.target?.closest?.('#refOrderBreakdown,#refCartBreakdown'))return;
 queueMicrotask(()=>{try{syncSheetSummary()}catch(e){console.warn('[ImamStore R49] Rincian belum siap',e)}});
 requestAnimationFrame(()=>{try{syncSheetSummary()}catch(e){console.warn('[ImamStore R49] Rincian belum siap',e)}});
},true);
if(note)note.textContent='';
if(lastOpen)queueCheckoutRefresh(true);
window.imamstoreOriginalCheckout=Object.freeze({ready,submit,version:'R78-checkout-integrity'});
})();
