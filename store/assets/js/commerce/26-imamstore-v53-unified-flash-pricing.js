
(()=>{'use strict';
/* Harga produk & varian dari katalog; tidak pernah membaca harga snapshot keranjang sebagai sumber. */
const KEY='imamstore_cart_stage5',fmt=n=>'Rp '+Math.round(Number(n)||0).toLocaleString('id-ID');
const amount=x=>{
 if(x==null||x==='')return 0;
 if(typeof x==='number')return Number.isFinite(x)&&x>0?x:0;
 const v=String(x).replace(/[^\d,.-]/g,'').trim();
 if(!v)return 0;
 let normalized=v;
 if(v.includes(',')&&v.includes('.'))normalized=v.lastIndexOf(',')>v.lastIndexOf('.')?v.replace(/\./g,'').replace(',','.'):v.replace(/,/g,'');
 else if(v.includes(','))normalized=/,\d{1,2}$/.test(v)?v.replace(',','.'):v.replace(/,/g,'');
 else if(v.includes('.'))normalized=/\.\d{3}(?:\.\d{3})*$/.test(v)?v.replace(/\./g,''):v;
 const n=Number(normalized);return Number.isFinite(n)&&n>0?n:0;
};
const label=v=>typeof v==='string'?v:(v?.nama??v?.name??v?.label??v?.warna??'');
const norm=x=>String(x??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
function active(p,now=Date.now()){
 const f=p?.flashSale,start=Date.parse(f?.startAt||''),end=Date.parse(f?.endAt||'');
 return f?.enabled===true&&Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&amount(f?.price)>0;
}
function quote(p,now=Date.now()){
 const normal=amount(p?.harga?.normal??p?.harga),promo=amount(p?.harga?.promo??p?.hargaPromo);
 const regular=window.imamstorePromoPricing.promotionalRegular(normal,promo,p?.promoRule,now);
 const flash=active(p,now)&&amount(p.flashSale.price)<regular;
 const price=flash?amount(p.flashSale.price):regular;
 return {normal:Math.max(normal,price),price,flash,percent:normal>price?Math.round((normal-price)/normal*100):0,saving:Math.max(0,normal-price),endAt:flash?Date.parse(p.flashSale.endAt):null,verified:price>0};
}
function variantQuote(p,name,now=Date.now()){
 const base=quote(p,now),entries=Array.isArray(p?.varian)?p.varian:[];
 const canonical=window.imamstoreVariantIdentity?.resolve(p,typeof name==='object'?name:String(name??''));
 const found=canonical?.record;
 if(!canonical||entries.length&&!found)return {...base,price:0,verified:false,variantFound:false};
 const obj=found&&typeof found==='object'?found:null;
 let normal=base.normal,regular=base.price;
 if(obj){
  const explicitNormal=amount(obj?.harga?.normal??obj.hargaNormal??obj.normal??obj.priceNormal);
  const flat=amount(obj?.price??obj.hargaJual??obj.harga_jual??(typeof obj.harga!=='object'?obj.harga:null));
  const promo=amount(obj?.harga?.promo??obj.hargaPromo??obj.promo??obj.harga_diskon);
  if(explicitNormal||flat||promo){
   normal=explicitNormal||flat||base.normal||promo;
   regular=promo>0&&promo<normal?promo:flat||explicitNormal||promo;
   if(flat&&normal<flat)normal=flat;
  }
  regular=window.imamstorePromoPricing.promotionalRegular(normal,regular,obj?.promoRule??p?.promoRule,now);
 }
 // Variant-specific pricing has priority. A global flash price must not flatten
 // different SKU prices. Optionally a SKU can define its own flash price, using
 // the product flash schedule (only when product flash is enabled and active).
 const explicit=!!obj&&(amount(obj?.harga?.normal??obj.hargaNormal??obj.normal??obj.priceNormal)>0||amount(obj?.price??obj.hargaJual??obj.harga_jual??(typeof obj.harga!=='object'?obj.harga:null))>0||amount(obj?.harga?.promo??obj.hargaPromo??obj.promo??obj.harga_diskon)>0);
 const variantFlash=amount(obj?.flashSale?.price??obj?.harga?.flash??obj?.flashPrice);
 const useFlash=active(p,now);
 const flashPrice=useFlash?(variantFlash||(!explicit?amount(p.flashSale.price):0)):0;
 const flash=flashPrice>0&&flashPrice<regular;
 const price=flash?flashPrice:regular;
 normal=Math.max(normal,price);
 return {normal,price,flash,percent:normal>price?Math.round((normal-price)/normal*100):0,saving:Math.max(0,normal-price),endAt:flash?Date.parse(p.flashSale.endAt):null,verified:Number.isFinite(price)&&price>0,variantFound:!!found||!entries.length};
}
window.nineFlashActive=active;window.nineEffectivePromo=p=>quote(p).price;
// R81: one canonical reconciliation in the existing price engine.
const catalog=()=>{try{return window.imamstoreV29?.products?.()||[]}catch{return []}};
const find=id=>catalog().find(p=>String(p.id)===String(id));
const confirmed=()=>{const c=window.imamstoreDeepLinkCatalogState;return c?.phase==='cms'&&c.fromCache===false};
const stableData=v=>Array.isArray(v)?v.map(stableData):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stableData(v[k])])):v;
// Only customer-visible/fulfilment fields; not view counts, timestamps, or surplus stock.
function productRevision(p,record){
 const fields=['nama','name','title','brand','kategori','category','storeCategories','deskripsi','description','spesifikasi','specifications','aplikasi','garansi','gambar','gallery','galeri','images','foto','image','thumbnail','fotoTambahan','label','warna','hargaNormal','hargaJual','price','priceNormal','harga_diskon','flashPrice','berat','weight','weightGrams','weightGram','beratGram','dimensi','dimensions','panjang','lebar','tinggi','length','width','height','shipping','shippingWeight','package','warehouse','warehouseId','warehouses','warehouseIds','weight_grams','weightKg','beratKg','volume','packageWeight','packageDimensions','shippingDimensions','delivery','harga','hargaPromo','promoRule','flashSale'];
 const pick=o=>Object.fromEntries(fields.filter(k=>o&&o[k]!==undefined).map(k=>[k,o[k]]));
 const variant=record&&typeof record==='object'?{...pick(record),variantId:record.variantId,sku:record.sku}:record;
 const data=JSON.stringify(stableData([pick(p),variant]));
 // Compact UI change detector; NOT a security token or price authority.
 let a=2166136261,b=5381;for(let i=0;i<data.length;i++){const c=data.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c}
 return (a>>>0).toString(36)+'-'+(b>>>0).toString(36)+'-'+data.length;
}
function inspectLine(line,lines){
 const p=find(line.id),identity=window.imamstoreVariantIdentity;
 if(!p)return {issue:'Produk tidak tersedia lagi.'};
 const v=identity?.forLine(p,line);
 if(!v||v.variantId.startsWith('legacy-'))return {issue:'Varian tidak tersedia. Pilih varian kembali.'};
 const q=variantQuote(p,{variantId:v.variantId});
 if(!q.verified)return {issue:'Harga belum tersedia.'};
 const info=identity.stockInfo(p,{variantId:v.variantId},lines);
 const issue=!info.known?'Stok belum dapat dipastikan.':info.stock<info.inCart?'Stok tidak mencukupi jumlah pilihan.':'';
 const image=window.imamstorePurchaseVariantPhotos?.(p,v.name)?.[0]||p.gambar;
 const photo=typeof image==='string'?image:image?.url||image?.src||image?.gambar||'';
 return {issue,revision:productRevision(p,v.record),name:String(p.nama??p.name??p.title??'').trim(),variant:v.name,variantId:v.variantId,price:q.price,photo,key:v.key};
}
function reconcileLines(lines){
 if(!confirmed()||!Array.isArray(lines))return {lines,changed:false,material:false};
 let changed=false,material=false;const materialKeys=[];
 const next=lines.map(line=>{
  const current=inspectLine(line,lines);
  const updated={...line,catalogIssue:current.issue};
  if(current.revision){
   Object.assign(updated,{nama:current.name||line.nama,varian:current.variant,variantId:current.variantId,harga:current.price,gambar:current.photo||'/images/no-image.png',catalogRevision:current.revision});
   // Cart identity migration only by its existing bridge. Checkout IDs/keys remain linked.
  }
  if(JSON.stringify(updated)!==JSON.stringify(line)){
   changed=true;
   if(String(line.catalogIssue||'')!==current.issue||line.nama!==updated.nama||line.varian!==updated.varian||Number(line.harga)!==updated.harga||line.gambar!==updated.gambar||(line.catalogRevision&&line.catalogRevision!==updated.catalogRevision)){material=true;materialKeys.push(line.key)}
  }
  return updated;
 });
 return {lines:next,changed,material,materialKeys};
}
let syncing=false;
function syncProductLines(){
 if(syncing||!confirmed())return false;
 syncing=true;
 try{
  let cart;try{cart=window.imamstoreCartBridge?.getLines?.()||JSON.parse(localStorage.getItem(KEY)||'[]')}catch{return false}
  const cartResult=reconcileLines(cart);
  if(cartResult.changed){try{localStorage.setItem(KEY,JSON.stringify(cartResult.lines))}catch{return false}}
  const draft=document.getElementById('s5Draft');
  const open=draft?.classList.contains('open')&&!window.imamstoreCheckoutCatalogLocked?.()&&Array.isArray(window.__nexaiCheckoutLines);
  const checkout=open?reconcileLines(window.__nexaiCheckoutLines):{changed:false,material:false};
  if(checkout.changed)window.__nexaiCheckoutLines=checkout.lines;
  const selectedCartChanged=cartResult.material&&cartResult.materialKeys.some(key=>window.imamstoreV43?.isSelected?.(key)!==false);
  if(selectedCartChanged||checkout.material){
   document.dispatchEvent(new CustomEvent('imamstore:product-lines-reconciled',{detail:{cart:selectedCartChanged,checkout:checkout.material}}));
  }
  if(cartResult.changed){
   window.__nexaiCoreRenderCart?.();window.imamstoreV43?.sync?.();window.imamstoreRefreshCartBadge?.();
   document.dispatchEvent(new CustomEvent('imamstore:prices-updated'));
  }
  if(checkout.material) {
   document.dispatchEvent(new CustomEvent('imamstore:checkout-variant-updated',{detail:{items:checkout.lines,source:'catalog'}}));
   window.dispatchEvent(new CustomEvent('imamstore:checkout-variant-updated',{detail:{items:checkout.lines,source:'catalog'}}));
  }
  return cartResult.changed||checkout.changed;
 }finally{syncing=false}
}
window.imamstoreUnifiedPrice=Object.freeze({quote,variantQuote,active,syncProductLines,productRevision,inspectLine,confirmed,version:'R81-canonical'});
function updateCart(){return syncProductLines()}
function setText(el,value){if(el&&el.textContent!==value)el.textContent=value}
/* Badge Flash Sale adalah status kampanye katalog, BUKAN indikasi bahwa
 * flash price memberi diskon tambahan terhadap promo/varian yang dipilih.
 * Samakan kelayakan kampanye dengan flashIsActive di core 02 (harga flash
 * < harga normal). Sinkronkan sebelum pemeriksaan quote varian agar saat
 * pilihan varian belum valid sekalipun badge/countdown tidak menghilang. */
function syncDetailFlashCampaign(root,p,now=Date.now()){
 const badge=root.querySelector('.nine-detail-flash-badge');
 if(!badge)return;
 const live=active(p,now)&&amount(p?.flashSale?.price)<amount(p?.harga?.normal??p?.harga);
 badge.hidden=!live;
 const timer=badge.querySelector('[data-nine-flash-end]');
 if(!timer)return;
 const end=live?Date.parse(p.flashSale.endAt):0;
 timer.setAttribute('data-nine-flash-end',live?String(p.flashSale.endAt):'');
 if(!live||!Number.isFinite(end)||end<=now){setText(timer,'Berakhir --:--:--');return}
 const sec=Math.max(0,Math.ceil((end-now)/1000));
 const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60;
 setText(timer,`Berakhir ${[h,m,s].map(x=>String(x).padStart(2,'0')).join(':')}`);
}
function updateDetail(){const root=document.getElementById('imamstoreLiveOriginalDetail');if(!root?.classList.contains('open'))return;
 const current=window.imamstoreActiveProduct,p=current&&(find(current.id)||current);if(!p)return;
 syncDetailFlashCampaign(root,p);
 const selected=root.querySelector('#varian')?.value||'';const q=(Array.isArray(p.varian)&&p.varian.length)?variantQuote(p,selected):quote(p);if(!q.verified){setText(root.querySelector('.nine-price-row .price'),'Pilih varian');setText(root.querySelector('#stickyPrice'),'—');return;}const info=root.querySelector('.product-info');if(!info)return;
 setText(info.querySelector('.nine-price-row .price'),fmt(q.price));
 const old=info.querySelector('.nine-old-price');if(old){const html=q.percent?`<del>${fmt(q.normal)}</del><span class="nine-discount-percent">-${q.percent}%</span>`:'';if(old.innerHTML!==html)old.innerHTML=html}
 const priceRow=info.querySelector('.nine-price-row');let saving=priceRow?.querySelector('.nine-saving');
 if(q.saving>0&&priceRow&&!saving){saving=document.createElement('span');saving.className='nine-saving';priceRow.append(saving)}
 if(saving){if(q.saving>0)setText(saving,'Hemat '+fmt(q.saving));else saving.remove()}
 setText(root.querySelector('#stickyPrice'),fmt(q.price));setText(root.querySelector('#stickyNormalPrice'),q.percent?fmt(q.normal):'');
 const qty=Number(root.querySelector('#stickyQty')?.textContent)||1;setText(root.querySelector('#stickyTotal'),fmt(q.price*qty));
}
let lastState='';function tick(){const now=Date.now(),data=catalog();
 const flashSignature=data.map(p=>String(p.id)+':'+Number(active(p,now))+':'+quote(p,now).price+':'+(p?.promoRule?.enabled?'1':'0')).join('|');
 const sheet=window.imamstoreCommerceSheet?.getState?.();
 const sheetProduct=sheet?.kind&&find(sheet.productId),sheetQuote=sheetProduct?variantQuote(sheetProduct,sheet.variant,now):null;
 const sheetSignature=sheetProduct?String(sheet.productId)+':'+String(sheet.variant)+':'+String(sheetQuote?.price)+':'+JSON.stringify(sheetProduct.varian)+':'+JSON.stringify(sheetProduct.stok):'';
 const state=flashSignature+'|'+sheetSignature;
 const priceChanged=updateCart();
 if(state!==lastState||priceChanged){lastState=state;document.dispatchEvent(new CustomEvent('imamstore:flash-price-change'));window.imamstoreReferenceV38?.refresh?.()}
 updateDetail();
}
document.addEventListener('click',e=>{if(e.target.closest('#refPlaceOrder,#s5Checkout')){updateCart();updateDetail()}},true);
document.addEventListener('imamstore:variant-detail-updated',updateDetail);document.addEventListener('imamstore:open-product',()=>setTimeout(tick,0));document.addEventListener('imamstore:open-cart',()=>setTimeout(tick,0));
window.addEventListener('storage',()=>setTimeout(updateDetail,0));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{tick();setInterval(tick,1000)},{once:true});else{tick();setInterval(tick,1000)}
})();

