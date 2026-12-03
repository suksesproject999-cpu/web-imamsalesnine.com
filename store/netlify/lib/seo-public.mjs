const ORIGIN='https://store.imamsales.com';
function rawPhotoCandidates(product) {
  if (!product) return [];
  return [product.gambar,product.image,product.thumbnail,product.foto,product.fotoUtama,
    product.mainImage,product.photo,product.imageUrl,
    ...(Array.isArray(product.gallery)?product.gallery:[]),
    ...(Array.isArray(product.galeri)?product.galeri:[]),
    ...(Array.isArray(product.images)?product.images:[]),
    ...(Array.isArray(product.fotoProduk)?product.fotoProduk:[])];
}
export function photoSource(product) {
  for (const candidate of rawPhotoCandidates(product)) {
    const value = typeof candidate === 'string' ? candidate : (candidate?.url || candidate?.src || candidate?.gambar || candidate?.image);
    if (typeof value !== 'string') continue;
    const raw = value.trim();
    if (!raw || /(?:no-image\.|placeholder\.)/i.test(raw)) continue;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) return {kind:'inline',source:raw};
    try {
      const url = new URL(raw, ORIGIN + '/');
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const host = url.hostname.toLowerCase();
      if (host==='localhost'||host.endsWith('.local')||host==='0.0.0.0'||host==='::1'||/^127\./.test(host)||/^10\./.test(host)||/^192\.168\./.test(host)||/^169\.254\./.test(host)||/^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) continue;
      return {kind:'url',source:url.href};
    } catch { /* Try next photo */ }
  }
  return null;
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
export function variantPhoto(v){
 // Same candidate order as purchaseVariantPhotos; never substitute another SKU.
 const first=[v.gambar,v.image,v.foto,v.thumbnail,...['gallery','galeri','images','fotoTambahan'].flatMap(k=>Array.isArray(v[k])?v[k]:[])].map(x=>typeof x==='string'?x:x?.url||x?.src||x?.gambar||x?.image||x?.foto).find(x=>typeof x==='string'&&x.trim());
 if(!first)return null;
 const photo=photoSource({gambar:first});return photo?.kind==='url'&&photo.source.length<=4096?photo.source:null;
}
export function projectVariants(product,offers,id){
 if(!Array.isArray(product.varian)||product.varian.length<2||product.varian.length!==offers.length||product.varian.length>60)return [];
 const rows=[],names=new Set(),ids=new Set();
 for(const o of offers){
  if(!stableVariantId(o.variantId)||ids.has(o.variantId)||![0,1].includes(o.quantity===null?null:Number(o.quantity>0)))return [];
  const v=product.varian.find(v=>v?.variantId===o.variantId);if(!v||!visible(v))return [];
  const name=text(v.nama??v.name??v.label??v.warna,150);if(!name||names.has(norm(name)))return [];
  // Browser treats an explicitly supplied stock object without quantity as unknown.
  const own=v.stok??v.stock;
  if(own!=null&&own!==''&&typeof own==='object'&&(own.jumlah??own.qty??own.stock??own.quantity)==null)return [];
  const image=variantPhoto(v);if(!image)return [];
  const attrs={};for(const key of ['color','size','material','pattern']){const a=text(v[key]??(key==='color'?v.warna:undefined),100);if(a)attrs[key]=a;}
  names.add(norm(name));ids.add(o.variantId);rows.push({variantId:o.variantId,name,image,price:o.price,quantity:o.quantity>0?1:0,attrs});
 }
 const dims=['color','size','material','pattern'].filter(k=>rows.every(o=>o.attrs[k])&&new Set(rows.map(o=>o.attrs[k])).size>1);
 if(!dims.length||new Set(rows.map(o=>JSON.stringify(dims.map(k=>o.attrs[k])))).size!==rows.length)return [];
 return rows;
}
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
