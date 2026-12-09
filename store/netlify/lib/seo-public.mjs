const ORIGIN='https://store.imamsales.com';
function rawPhotoCandidates(product) {
  if (!product) return [];
  return [product.gambar,product.image,product.thumbnail,product.foto,product.fotoUtama,
    product.mainImage,product.photo,product.imageUrl,
    ...(Array.isArray(product.gallery)?product.gallery:[]),
    ...(Array.isArray(product.galeri)?product.galeri:[]),
    ...(Array.isArray(product.images)?product.images:[]),
    ...(Array.isArray(product.fotoProduk)?product.fotoProduk:[]),
    ...(Array.isArray(product.fotoTambahan)?product.fotoTambahan:[])];
}
function normalizePhoto(candidate) {
    const value = typeof candidate === 'string' ? candidate : (candidate?.url || candidate?.src || candidate?.gambar || candidate?.image || candidate?.foto || candidate?.thumbnail);
    if (typeof value !== 'string') return null;
    const raw = value.trim();
    if (!raw || /(?:no-image\.|placeholder\.)/i.test(raw)) return null;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) return {kind:'inline',source:raw};
    try {
      const url = new URL(raw, ORIGIN + '/');
      if (url.protocol !== 'https:' || url.username || url.password) return null;
      const host = url.hostname.toLowerCase();
      if (host==='localhost'||host.endsWith('.local')||host==='0.0.0.0'||host==='::1'||/^127\./.test(host)||/^10\./.test(host)||/^192\.168\./.test(host)||/^169\.254\./.test(host)||/^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) return null;
      return {kind:'url',source:url.href};
    } catch { return null; }
}
export function photoSource(product) {
  for(const candidate of rawPhotoCandidates(product)){const photo=normalizePhoto(candidate);if(photo)return photo;}
  return null;
}
// Bounded public photo alternatives; no private fields and no duplicate inline payloads.
export function sharePhotos(product,variant=false){
  const raw=variant?[product?.gambar,product?.image,product?.foto,product?.thumbnail,...['gallery','galeri','images','fotoTambahan'].flatMap(k=>Array.isArray(product?.[k])?product[k]:[])]:rawPhotoCandidates(product);
  const result=[];
  for(const candidate of raw){
    const p=normalizePhoto(candidate);
    if(!p||p.source.length>(p.kind==='inline'?4_000_000:4096)||result.some(x=>x.source===p.source))continue;
    // Inline transport is limited to one primary photo; URL alternatives are cheap.
    if(p.kind==='inline'&&result.length)continue;
    result.push(p);if(result.length===4)break;
  }
  return result;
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
 if(!Array.isArray(entries)||entries.length<2||entries.length>60){add('VARIANT_COUNT');return result([]);}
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
  if(!Object.keys(attrs).length)fail('ATTRIBUTE_REQUIRED');
  if(good)rows.push({variantId:vid,name,image,price:o.price,quantity:o.quantity>0?1:0,attrs});
 }
 if(issues.length)return result([]);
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
