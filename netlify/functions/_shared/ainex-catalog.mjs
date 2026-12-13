import storeSearch from '../../../store/assets/js/search/imamstore-catalog-search.js';
/* R71.2: one public, read-only projection. Never return raw CMS price/inventory or variant objects. */
import {describeCatalogOffers} from '../../../store/netlify/lib/checkout-quote.mjs';
import {visible,safePublic} from './ainex-workspace.mjs';
const ROOT='https://imamsales.com',STORE='https://store.imamsales.com';
const idOK=v=>/^[A-Za-z0-9_-]{1,120}$/.test(String(v??''));
const key=v=>String(v??'').normalize('NFKC').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const label=v=>typeof v==='string'?v.trim():typeof v==='object'&&v?label(v.nama??v.name??v.label??v.warna):'';
const text=v=>typeof v==='string'?v.trim().slice(0,3000):typeof v==='number'&&Number.isFinite(v)?String(v):'';
function distinct(rows){const map=new Map();for(const v of rows){const t=label(v);if(t&&t!=='[object Object]'&&!map.has(t.toLowerCase()))map.set(t.toLowerCase(),t);}return [...map.values()];}
export function variantLabels(v){return distinct(Array.isArray(v)?v.filter(x=>typeof x==='string'||visible(x)):typeof v==='string'?[v]:[]);}
export function specsView(v){const out={};if(v&&typeof v==='object'&&!Array.isArray(v))for(const [k,value] of Object.entries(v).slice(0,100)){if(!k||/^_|(?:cost|modal|supplier|internal|private|profit)/i.test(k))continue;const t=Array.isArray(value)?value.map(text).filter(Boolean).join(', '):text(value);if(t)out[k.slice(0,150)]=t;}return out;}
export function photoUrl(value,id,variant){
 const v=typeof value==='string'?value:value?.url??value?.src??value?.gambar??value?.image??value?.foto;
 if(typeof v!=='string'||!v.trim()||/no-image\.|placeholder\./i.test(v))return '';
 if(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(v)&&idOK(id)&&v.length<=4_000_000)return STORE+'/_share-image/'+encodeURIComponent(id)+(idOK(variant)?'?variant='+encodeURIComponent(variant):'');
 if(v.length>4096)return '';
 try{const u=new URL(v,ROOT+'/');if(u.protocol!=='https:'||u.username||u.password||u.hostname==='localhost'||u.hostname.endsWith('.local')||u.hostname.startsWith('[')||/^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.)/.test(u.hostname))return '';
 if(['imamsalesnine.com','www.imamsalesnine.com'].includes(u.hostname))u.hostname='imamsales.com';
 return u.href;}catch{return '';}
}
function photos(row,id){if(!row)return [];const v=row.visual||{},raw=[row.gambar,row.image,row.foto,row.foto_utama,row.fotoUtama,row.mainImage,row.imageUrl,v.foto_utama,v.main,...['gallery','galeri','images','fotoProduk','fotoTambahan'].flatMap(k=>Array.isArray(row[k])?row[k]:[]),...(Array.isArray(v.additional)?v.additional:[])];return [...new Set(raw.map(x=>photoUrl(x,id)).filter(Boolean))].slice(0,6);}
function quote(cms,id,now){
 if(!cms||!visible(cms))return null;
 try{
  // Pass exact CMS document to checkout's read-only projection, never seed prices.
  // Stock shape can be irregular; independently recover a price without asserting availability.
  let result;try{result=describeCatalogOffers(cms,now);}catch(e){if(e?.code!=='CATALOG_STOCK_INVALID')throw e;result=describeCatalogOffers({...cms,stok:null,stock:null,varian:Array.isArray(cms.varian)?cms.varian.map(v=>({...v,stok:null,stock:null})):cms.varian},now);}
  const offers=result.offers.flatMap(o=>{
    const v=result.hasVariants?cms.varian.find(x=>x?.variantId===o.variantId):null;
    if(v&&!visible(v))return [];
    return [{variantId:o.variantId,label:v?label(v):'',price:o.price,availability:o.quantity==null?'unknown':o.quantity>0?'in_stock':'out_of_stock'}];
  });
  if(!offers.length)return null;
  const values=offers.map(x=>x.price);
  return {min:Math.min(...values),max:Math.max(...values),offers,checkedAt:new Date(now).toISOString(),source:'cms'};
 }catch{return null;}
}
export const productKey=p=>key(p?.sku||p?.kode||p?.nama||p?.name);
export function mergeCatalog(seed,docs){
 const map=new Map();for(const s of seed||[]){const id=String(s.id??s.sku??s.nama??'');if(id)map.set(id,{id,seed:s,cms:null,direct:false});}
 const seen=new Set(),newCms=[];
 for(const doc of docs||[]){const row=doc.data(),id=String(row.id??doc.id);if(!idOK(id)||seen.has(id))throw Error('CMS_ID_CONFLICT');seen.add(id);
  const previous=map.get(id);const record={id,seed:previous?.seed||null,cms:row,direct:String(doc.id)===id};
  if(previous)map.set(id,record);else newCms.push(record);}
 return [...newCms.sort((a,b)=>storeSearch.cmsProductTime({...b.cms,id:b.id})-storeSearch.cmsProductTime({...a.cms,id:a.id})),...map.values()];
}
export function projectCatalog(records,now=Date.now()){
 const rows=[],blocked=new Set();
 for(const {id,seed,cms,direct} of records){
  const current={...seed,...cms,id};
  if(!visible(current)||cms&&!visible(cms)){for(const p of [seed,current])if(productKey(p))blocked.add(productKey(p));continue;}
  const out=safePublic(current);
  const cmsVariants=cms&&(Object.hasOwn(cms,'varian')||Object.hasOwn(cms,'variants'));
  out.varian=variantLabels(cmsVariants?(cms.varian??cms.variants):(current.varian??current.variants));delete out.variants;
  out.spesifikasi=specsView(current.spesifikasi);
  // CMS photos override seed; a seed image remains a legitimate same-ID fallback.
  const media=[...new Set([...photos(cms,id),...photos(seed,id)])];
  if(!media.length&&cms&&Array.isArray(cms.varian)){for(const v of cms.varian.filter(visible)){const p=photoUrl(v.gambar??v.image??v.foto,id,v.variantId);if(p){media.push(p);break;}}}
  out.visual={main:media[0]||'',additional:media.slice(1,6),full_page:photoUrl(current.visual?.full_page??current.full_page,id)};
  out.gambar=out.visual.main;
  for(const k of ['image','foto','foto_utama','full_page'])delete out[k];
  out.__ainexCatalog={source:cms?'cms':'seed',variantsAuthoritative:!!cmsVariants,storeUrl:idOK(id)?STORE+'/?product='+encodeURIComponent(id):STORE+'/',commercial:direct?quote(cms,id,now):null};
  rows.push(out);
 }
 return {rows,blocked};
}
export const rupiahLabel=n=>Number.isSafeInteger(n)&&n>0?'Rp '+n.toLocaleString('id-ID'):'';
export function priceLabel(quote){return quote?quote.min===quote.max?rupiahLabel(quote.min):rupiahLabel(quote.min)+' – '+rupiahLabel(quote.max):'';}
export function availabilityLabel(quote){if(!quote)return '';const states=quote.offers.map(x=>x.availability);return states.includes('in_stock')?'Tersedia menurut katalog; konfirmasi varian dan gudang di ImamStore.':states.every(x=>x==='out_of_stock')?'Stok katalog habis; cek kembali di ImamStore.':'';}
