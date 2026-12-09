/** Public, read-only SEO projection. No user identity or private data is returned. */
import catalogSeed from '../../produk.json' with {type:'json'};
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {describeCatalogOffers} from '../lib/checkout-quote.mjs';
import {visible,photoSource,sharePhotos,sharedVariant,stableVariantId,inspectVariants,readPublicReviews} from '../lib/seo-public.mjs';
const ORIGIN='https://store.imamsales.com';
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const validId=id=>typeof id==='string'&&ID.test(id)&&!/^__.*__$/.test(id);
const plain=p=>p&&typeof p==='object'&&!Array.isArray(p)&&[Object.prototype,null].includes(Object.getPrototypeOf(p));
const unavailable=()=>({product:null,state:'unverified',projection:null});
function publicMetadata(p,id){
 const product={id};
 for(const [key,max] of Object.entries({nama:500,name:500,deskripsi:2000,description:2000,merek:100,brand:100,sku:100})){
  if(typeof p[key]==='string')product[key]=p[key].slice(0,max);
 }
 const photo=photoSource(p);
 // Bound the public projection; inline images exceeding this transport cap use the existing static share fallback.
 if(photo&&photo.source.length<= (photo.kind==='inline'?4_000_000:4096)) product.gambar=photo.source;
 const share=sharePhotos(p);
 product.photoCandidates=share.filter(x=>x.kind==='url'&&x.source!==product.gambar).map(x=>x.source);
 // For products with only SKU photos, the unselected product may use the
 // first visible SKU, just like the product gallery. Never use it for a selected SKU.
 if(!product.gambar&&Array.isArray(p.varian)){
  const first=p.varian.filter(visible).flatMap(v=>sharePhotos(v,true)).find(x=>x.kind==='url');
  if(first)product.galleryFallback=first.source;
 }
 for(const key of ['gambarWidth','gambarHeight'])if(Number.isSafeInteger(p[key])&&p[key]>0&&p[key]<=10000)product[key]=p[key];
 return product;
}
export async function loadCatalog(db,seedRows,id,now=Date.now(),{variants=false,reviews=false,diagnostics=false,variant=null}={}){
 if(!validId(id))throw Error('ID_INVALID');
 const col=db.collection('cms_products');
 const doc=await col.doc(id).get();
 let cms=null,direct=false;
 if(doc.exists){cms=doc.data();if(!plain(cms))throw Error('CMS_INVALID');direct=true;}
 else {
  const ids=[id];if(/^(0|[1-9]\d{0,14})$/.test(id))ids.push(Number(id));
  const result=await col.where('id','in',ids).limit(2).get();
  if(result.docs.length>1)throw Error('CMS_ID_CONFLICT');
  if(result.docs.length===1)cms=result.docs[0].data();
 }
 if(cms!==null&&(!plain(cms)||(cms.id!==undefined&&String(cms.id)!==id)||(!direct&&String(cms.id)!==id)))throw Error('CMS_ID_CONFLICT');
 if(cms&&!visible(cms))return {product:null,state:'hidden',projection:null};
 if(!Array.isArray(seedRows))return cms?{product:publicMetadata(cms,id),state:'unverified',projection:null}:unavailable();
 const matches=seedRows.filter(p=>p&&String(p.id)===id);
 if(matches.length>1)throw Error('SEED_ID_CONFLICT');
 const current=cms?{...(matches[0]||{}),...cms,id}:matches[0];
 if(!current)return {product:null,state:'missing',projection:null};
 if(!visible(current))return {product:null,state:'hidden',projection:null};
 let projection=null;
 let variantSeo={status:"held",issues:[{code:"CATALOG_UNVERIFIED"}],dimensions:[],merchantIdCompatible:false};
 if(direct){try{
  // The static catalogue may supply descriptive fields, never evidence of remaining stock.
  const q=describeCatalogOffers({...current,stok:cms.stok??cms.stock??null,stock:cms.stock??null},now);
  // No SKU identities or exact stock counts are needed in this public response.
  projection={hasVariants:q.hasVariants,offers:q.hasVariants?[]:q.offers.map(o=>({price:o.price,quantity:o.quantity===null?null:o.quantity>0?1:0}))};
  // An inherited seed variant is not an explicit CMS SKU contract.
  if(!q.hasVariants)variantSeo={status:'not-applicable',issues:[],dimensions:[],merchantIdCompatible:false};
  else if(!Array.isArray(cms.varian))variantSeo={status:'held',issues:[{code:'EXPLICIT_CMS_REQUIRED'}],dimensions:[],merchantIdCompatible:false};
  else if(!variants&&!diagnostics){/* Publication is disabled. */}
  else {
   const checked=inspectVariants(current,q.offers,id);
   if(variants)projection.offers=checked.offers;
   const issues=[...(!variants?[{code:'VARIANT_SEO_DISABLED'}]:[]),...checked.issues];
   variantSeo={status:variants&&checked.offers.length?'eligible':'held',issues,dimensions:checked.dimensions,merchantIdCompatible:checked.offers.length>0&&checked.offers.every(o=>id.length<=50&&(id+'_'+o.variantId).length<=50)};
  }
  if(reviews&&projection.offers.length){
   try{
    // Project only rating/moderation fields; no UID, name, text, order or author.
    const result=await readPublicReviews(db,id);
    if(result.seoEligible)projection.rating=result.rating;
   }catch{/* Review read failure never removes a valid price Offer. */}
  }
 }catch{/* Invalid catalog: metadata only. */}}
 const selected=direct&&variant?sharedVariant(cms.varian,variant):null;
 return {...(selected?{shareVariant:selected}:{}),product:publicMetadata(current,id),state:direct?'cms':'legacy-or-seed',projection,...(diagnostics?{variantSeo}:{})};
}
// GET diagnostics is public catalogue data only; allow exact Admin V5 web origins, never credentials.
const ADMIN_ORIGINS=new Set(['https://imamsales.com','https://www.imamsales.com','https://imamsalesnine.com','https://www.imamsalesnine.com','https://store.imamsales.com']);
function reply(status,data,origin){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(ADMIN_ORIGINS.has(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{'Vary':'Origin'})}});}
export default async function handler(request,context){
 if(request.method!=='GET')return reply(405,{code:'METHOD_NOT_ALLOWED'});
 const url=new URL(request.url);
 if(url.origin!==ORIGIN||context?.deploy?.context!=='production'||String(process.env.FIREBASE_PROJECT_ID||'').trim()!=='apin-web')return reply(503,{code:'SERVICE_DISABLED'});
 const ids=url.searchParams.getAll('id'),diag=url.searchParams.getAll('diagnostics'),sku=url.searchParams.getAll('variant'),origin=request.headers.get('origin');
 if(sku.length>1||sku.length===1&&!stableVariantId(sku[0])||ids.length!==1||!validId(ids[0])||diag.length>1||diag.length===1&&diag[0]!=='1'||[...url.searchParams.keys()].some(k=>!['id','diagnostics','variant'].includes(k)))return reply(400,{code:'ID_INVALID'},origin);
 try{const {db}=getPresenceFirebase();return reply(200,await loadCatalog(db,catalogSeed,ids[0],Date.now(),{variants:process.env.IMAMSTORE_SEO_VARIANTS==='1',reviews:process.env.IMAMSTORE_SEO_REVIEWS==='1',diagnostics:diag.length===1,variant:sku[0]}),origin);}
 catch(e){console.warn('SEO catalog unavailable',typeof e?.code==='number'?e.code:'READ_FAILED');return reply(503,{code:'CATALOG_UNAVAILABLE'},origin);}
}
