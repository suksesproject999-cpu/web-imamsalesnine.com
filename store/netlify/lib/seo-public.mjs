import '../../assets/js/products/share-image.js';
import '../../assets/js/products/product-copy.js';
import {describeCatalogOffers} from './checkout-quote.mjs';
const ORIGIN='https://store.imamsales.com';
export function photoSource(product){return sharePhotos(product)[0]??null;}
// Bounded public photo alternatives; no private fields and no duplicate inline payloads.
export function sharePhotos(product,variant=false){
  return globalThis.ImamStoreShareImage.candidates(product,variant);
}
export function visible(p) {
  return !!p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&
    !['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&
    !['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());
}

// R62B.3: public, bounded SKU identity and rating projection. No customer fields.
export const stableVariantId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)&&!/^__.*__$/.test(v)&&v!=='default'&&!v.startsWith('legacy-');
const text=(v,max)=>typeof v==='string'&&v.trim()&&v.trim().length<=max?v.trim():'';
const norm=v=>v.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
// A shared SKU can have a name and photo before it qualifies for a structured Offer.
export function sharedVariant(entries,requested){
 if(!stableVariantId(requested)||!Array.isArray(entries))return null;
 const matches=entries.filter(v=>v?.variantId===requested);
 if(matches.length!==1||!visible(matches[0]))return null;
 const label=v=>typeof v==='string'?v:v?.nama??v?.name??v?.label??v?.warna;
 const name=text(label(matches[0]),150);
 if(!name||entries.filter(v=>typeof label(v)==='string'&&norm(label(v))===norm(name)).length!==1)return null;
 const photos=sharePhotos(matches[0],true);
 return {variantId:requested,name,image:photos[0]?.source??null,photoCandidates:photos.slice(1).map(p=>p.source)};
}
export function variantPhoto(v){
 // Same candidate order as purchaseVariantPhotos; never substitute another SKU.
 const first=[v.gambar,v.image,v.foto,v.thumbnail,...['gallery','galeri','images','fotoTambahan'].flatMap(k=>Array.isArray(v[k])?v[k]:[])].map(x=>typeof x==='string'?x:x?.url||x?.src||x?.gambar||x?.image||x?.foto).find(x=>typeof x==='string'&&x.trim());
 if(!first)return null;
 const photo=photoSource({gambar:first});return photo?.kind==='url'&&photo.source.length<=4096?photo.source:null;
}
// R62B.3.2 — one resolver for public ProductGroup and read-only readiness diagnostics.
const SEO_ATTRS=['color','size','material','pattern'];
const seoAttr=v=>{const a=text(v,100);return a&&!/[<>\u0000-\u001f\u007f]/.test(a)?a:'';};
export function inspectVariants(product,offers,id){
 const entries=product.varian,issues=[],rows=[],names=new Set(),ids=new Set();
 const add=(code,index)=>issues.push(index===undefined?{code}:{code,index});
 const result=dimensions=>({offers:issues.length?[]:rows,issues,dimensions});
 if(!Array.isArray(entries)||entries.length<1||entries.length>60){add('VARIANT_COUNT');return result([]);}
 if(!Array.isArray(offers)||entries.length!==offers.length){add('OFFER_COUNT');return result([]);}
 for(const [index,v] of entries.entries()){
  const vid=v?.variantId;let good=true;
  const fail=code=>{add(code,index);good=false;};
  if(!stableVariantId(vid)||ids.has(vid))fail('VARIANT_ID');else ids.add(vid);
  if(!visible(v))fail('VARIANT_HIDDEN');
  const name=text(v?.nama??v?.name??v?.label??v?.warna,150);
  if(!name||names.has(norm(name)))fail('VARIANT_NAME');else names.add(norm(name));
  const o=offers.find(o=>o.variantId===vid);
  if(!o||!Number.isSafeInteger(o.price)||o.price<=0)fail('PRICE_UNKNOWN');
  const own=v?.stok??v?.stock;
  if(!o||!Number.isSafeInteger(o.quantity)||o.quantity<0||own!=null&&own!==''&&typeof own==='object'&&(own.jumlah??own.qty??own.stock??own.quantity)==null)fail('STOCK_UNKNOWN');
  const image=variantPhoto(v&&typeof v==='object'?v:{});if(!image)fail('PHOTO_REQUIRED');
  const attrs={};for(const k of SEO_ATTRS){const raw=v?.[k]??(k==='color'?v?.warna:undefined);const val=seoAttr(raw);if(val)attrs[k]=val;else if(raw!=null&&raw!=='')fail('ATTRIBUTE_INVALID');}
  if(entries.length>1&&!Object.keys(attrs).length)fail('ATTRIBUTE_REQUIRED');
  if(good)rows.push({variantId:vid,name,image,price:o.price,quantity:o.quantity>0?1:0,attrs});
 }
 if(issues.length||rows.length===1)return result([]);
 const dims=SEO_ATTRS.filter(k=>rows.every(o=>o.attrs[k])&&new Set(rows.map(o=>o.attrs[k])).size>1);
 if(!dims.length||dims.some(k=>new Set(rows.map(o=>norm(o.attrs[k]))).size<2)||new Set(rows.map(o=>JSON.stringify(dims.map(k=>norm(o.attrs[k]))))).size!==rows.length)add('ATTRIBUTES_NOT_DISTINCT');
 return result(dims);
}
export function projectVariants(product,offers,id){return inspectVariants(product,offers,id).offers;}
export function publicReviewScore(x){
 const status=String(x?.status??'').trim().toLowerCase();
 if(!x||x.deleted===true||x.active===false||x.public===false||x.hidden===true||['hidden','private','draft','pending','rejected','deleted','removed','spam'].includes(status))return 0;
 const raw=x.rating??x.bintang??x.stars;
 return (typeof raw==='number'||typeof raw==='string'&&/^[1-5]$/.test(raw.trim()))&&Number.isInteger(Number(raw))&&Number(raw)>=1&&Number(raw)<=5?Number(raw):0;
}
export function summarizeReviews(rows){
 const scores=rows.map(publicReviewScore).filter(Boolean);if(!scores.length)return null;
 return {ratingCount:scores.length,ratingValue:Number((scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1))};
}

export async function readPublicReviews(db,id){
 const fields=['rating','bintang','stars','status','deleted','active','public','hidden','verifiedPurchase','nama','displayName','name','userName','username','text','review','comment','ulasan','komentar','content','message','media','photos','createdAt'];
 const snap=await db.collection('ulasan_produk').where('productId','==',id).select(...fields).limit(501).get();
 if(snap.docs.length>500)throw Error('REVIEW_LIMIT');
 const rows=snap.docs.map(d=>d.data()).filter(x=>publicReviewScore(x)>0);
 const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
 const result=rows.map(x=>{
  const raw=clean(x.displayName||x.nama||x.name||x.userName||x.username,70);
  const first=raw.split(/\s+/)[0];
  const name=first&&!/[@\d]/.test(first)?first:'Pengguna ImamStore';
  const media=(Array.isArray(x.media)?x.media:Array.isArray(x.photos)?x.photos:[]).slice(0,12).map(m=>typeof m==='string'?m:m?.thumbUrl||m?.posterUrl||m?.url).filter(v=>typeof v==='string'&&v.length<=2048&&/^https:\/\//i.test(v)).filter(v=>{try{const u=new URL(v);return !u.username&&!u.password}catch{return false}});
  return {rating:publicReviewScore(x),nama:name,text:clean(x.text??x.review??x.comment??x.ulasan??x.komentar??x.content??x.message,1200),verifiedPurchase:x.verifiedPurchase===true,createdAt:{seconds:Number.isSafeInteger(x.createdAt?.seconds)?x.createdAt.seconds:0},media};
 }).sort((a,b)=>b.createdAt.seconds-a.createdAt.seconds);
 // Historical/unverified records can remain visible, but don't claim verified aggregate in SEO.
 return {reviews:result,rating:summarizeReviews(result),seoEligible:result.length>0&&result.every(x=>x.verifiedPurchase)};
}

// R69: one read-only projection used for product schema, sitemap diagnostics and Merchant feed.
export function catalogOffers(current,cms,id,now,{variants=false,diagnostics=false}={}){
 let projection=null;
 let variantSeo={status:'held',issues:[{code:'CATALOG_UNVERIFIED'}],dimensions:[],merchantIdCompatible:false};
 if(cms){try{
  const q=describeCatalogOffers({...current,stok:cms.stok??cms.stock??null,stock:cms.stock??null},now);
  projection={hasVariants:q.hasVariants,offers:q.hasVariants?[]:q.offers.map(o=>({price:o.price,quantity:o.quantity===null?null:o.quantity>0?1:0}))};
  if(!q.hasVariants)variantSeo={status:'not-applicable',issues:[],dimensions:[],merchantIdCompatible:id.length<=50};
  else if(!Array.isArray(cms.varian))variantSeo={status:'held',issues:[{code:'EXPLICIT_CMS_REQUIRED'}],dimensions:[],merchantIdCompatible:false};
  else if(variants||diagnostics){
   const checked=inspectVariants(current,q.offers,id);
   if(variants)projection.offers=checked.offers;
   variantSeo={status:variants&&checked.offers.length?'eligible':'held',issues:[...(!variants?[{code:'VARIANT_SEO_DISABLED'}]:[]),...checked.issues],dimensions:checked.dimensions,merchantIdCompatible:checked.offers.length>0&&checked.offers.every(o=>id.length<=50&&(id+'_'+o.variantId).length<=50)};
  }
 }catch{variantSeo.issues=[{code:'CATALOG_PRICE_OR_STOCK_INVALID'}];}}
 return {projection,variantSeo};
}
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(id)&&!/^__.*__$/.test(id);
const isPlain=p=>p&&typeof p==='object'&&!Array.isArray(p);
const xml=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const tag=(k,v)=>'<'+k+'>'+xml(v)+'</'+k+'>';
const productUrl=(id,variant)=>globalThis.ImamStoreShareImage.link(id,variant);
const plainText=(v,n)=>typeof v==='string'?v.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const publicPhoto=(photo,id,variant)=>globalThis.ImamStoreShareImage.publicSource(photo?{...photo,variantId:variant}:null,id);
// Read once per sitemap request rather than a Firestore lookup for every product.
// Bound the scan, fail on truncation and identity conflict rather than publishing a partial catalogue.
export async function readSeoCatalog(db,seedRows){
 if(!Array.isArray(seedRows))throw Error('SEED_INVALID');
 const snapshot=await db.collection('cms_products').limit(2001).get();
 if(!Array.isArray(snapshot.docs)||snapshot.docs.length>2000)throw Error('CMS_LIMIT');
 const map=new Map(), issues=[];
 for(const row of seedRows){
  const id=String(row?.id??'');
  if(!isPlain(row)||!validId(id))continue;
  if(map.has(id))throw Error('SEED_ID_CONFLICT');
  map.set(id,{id,product:row,cms:null,direct:false});
 }
 const records=new Map();
 for(const doc of snapshot.docs){
  const row=doc.data(),key=String(row?.id??doc.id);
  if(!isPlain(row)||!validId(key)||!validId(doc.id))throw Error('INVALID_CMS_ID');
  if(doc.id!==key&&map.has(doc.id))throw Error('CMS_ID_CONFLICT');
  if(records.has(key))throw Error('CMS_ID_CONFLICT');
  records.set(key,{docId:doc.id,row});
 }
 for(const [id,{docId,row}] of records){
  // Reject ambiguous direct-ID documents (the per-product endpoint would reject too).
  const direct=docId===id;
  if(!direct&&snapshot.docs.some(d=>d.id===id))throw Error('CMS_ID_CONFLICT');
  map.set(id,{id,product:{...(map.get(id)?.product||{}),...row,id},cms:row,direct});
 }
 const visibleRows=[...map.values()].filter(x=>visible(x.product)&&(!x.cms||visible(x.cms))).sort((a,b)=>a.id.localeCompare(b.id,'en'));
 if(!visibleRows.length)throw Error('CATALOG_EMPTY');
 return {rows:visibleRows,issues,cmsCount:snapshot.docs.length};
}
function seoImages(p,id){
 const base=sharePhotos(p).map(x=>publicPhoto(x,id));
 const variantImages=(Array.isArray(p.varian)?p.varian:[]).filter(v=>isPlain(v)&&visible(v)).flatMap(v=>
  sharePhotos(v,true).filter(x=>x.kind==='url'||stableVariantId(v.variantId)).map(x=>publicPhoto(x,id,v.variantId)));
 return [...new Set([...base,...variantImages].filter(Boolean))].slice(0,100);
}
function merchantRows(row,now,variants){
 const {id,product:p,cms,direct}=row;
 const {projection,variantSeo}=catalogOffers(p,direct?cms:null,id,now,{variants,diagnostics:true});
 const copy=globalThis.ImamStoreProductCopy(p);
 const description=plainText(p.deskripsi||p.description,5000),brand=plainText(p.brand||p.merek,70);
 const items=[];
 if(!direct||!description||!brand||!projection?.offers.length)return {items,variantSeo,code:!direct?'CMS_DIRECT_REQUIRED':!description?'DESCRIPTION_REQUIRED':!brand?'BRAND_REQUIRED':'OFFER_UNVERIFIED'};
 const candidates=projection.hasVariants?projection.offers:projection.offers.map(o=>({...o,image:publicPhoto(photoSource(p),id)}));
 for(const offer of candidates){
  const vid=projection.hasVariants?offer.variantId:null;
  const key=vid?id+'_'+vid:id;
  const image=offer.image;
  if(key.length>50||!image||![0,1].includes(offer.quantity)||!Number.isSafeInteger(offer.price)||offer.price<=0)continue;
  // Use the source's recorded manufacturer identifiers only. Never invent GTIN or identifier_exists.
  const source=vid?p.varian.find(v=>v.variantId===vid):p;
  const title=(vid?copy.heading+' — '+offer.name:copy.heading).slice(0,150);
  const fields={id:key,title,description,link:productUrl(id,vid),image_link:image,price:offer.price+' IDR',availability:offer.quantity?'in_stock':'out_of_stock',brand};
  if(vid){
   if(projection.offers.length>1)fields.item_group_id=id;
   for(const k of SEO_ATTRS)if(offer.attrs?.[k])fields[k]=offer.attrs[k];
  }
  const condition=plainText(source?.condition??p.condition,20).toLowerCase();
  if(['new','used','refurbished'].includes(condition))fields.condition=condition;
  const gtin=String(source?.gtin??'').trim();if(/^(?:\d{8}|\d{12,14})$/.test(gtin))fields.gtin=gtin;
  const mpn=plainText(source?.mpn,70);if(mpn)fields.mpn=mpn;
  const gallery=vid?sharePhotos(source,true):sharePhotos(p);
  const extra=gallery.map(x=>publicPhoto(x,id,vid)).filter(x=>x&&x!==image).slice(0,10);
  items.push({fields,extra});
 }
 return {items,variantSeo,code:items.length?'READY':'OFFER_OR_IMAGE_INVALID'};
}
export function renderSeoCatalog(catalog,mode,now,{variants=true}={}){
 if(mode==='sitemap'){
  const rows=catalog.rows.map(({id,product})=>'<url>'+tag('loc',productUrl(id))+seoImages(product,id).map(image=>'<image:image>'+tag('image:loc',image)+'</image:image>').join('')+'</url>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><loc>'+ORIGIN+'/</loc></url>'+rows.join('\n')+'</urlset>';
 }
 const rows=catalog.rows.map(row=>({id:row.id,name:plainText(row.product.nama||row.product.name,180),images:seoImages(row.product,row.id),...merchantRows(row,now,variants)}));
 const unique=new Set(),items=[];
 for(const row of rows)for(const item of row.items){
  if(unique.has(item.fields.id))throw Error('MERCHANT_ID_CONFLICT');unique.add(item.fields.id);items.push(item);
 }
 if(mode==='audit')return JSON.stringify({version:'R69',products:rows.length,withImage:rows.filter(r=>r.images.length).length,merchantItems:items.length,issues:catalog.issues,rows:rows.map(r=>({id:r.id,name:r.name,images:r.images.length,merchantItems:r.items.length,code:r.code,variantSeo:r.variantSeo}))});
 if(mode!=='merchant'||!items.length)throw Error('MERCHANT_EMPTY');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>ImamStore</title><link>'+ORIGIN+'/</link><description>Katalog produk ImamStore</description>'+items.map(({fields,extra})=>'<item>'+Object.entries(fields).map(([k,v])=>tag('g:'+k,v)).join('')+extra.map(v=>tag('g:additional_image_link',v)).join('')+'</item>').join('\n')+'</channel></rss>';
}
