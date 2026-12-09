// One public share contract for link metadata, CMS projection and file sharing.
// Never crop or enlarge the source merely to fill a landscape frame.
(() => {
 const origin='https://store.imamsales.com';
 const idOk=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(id);
 const variantOk=id=>idOk(id)&&!/^__.*__$/.test(id)&&id!=='default'&&!id.startsWith('legacy-');
 function link(id,variant){
  if(!idOk(String(id??'')))return '';
  return origin+'/?product='+encodeURIComponent(String(id))+(variantOk(variant)?'&variant='+encodeURIComponent(variant):'');
 }
 function visible(p){
  return !!p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&
   !['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&
   !['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());
 }
 function normalize(value){
  const raw=(typeof value==='string'?value:(value?.url||value?.src||value?.gambar||value?.image||value?.foto||value?.thumbnail));
  if(typeof raw!=='string'||!raw.trim()||/(?:no-image\.|placeholder\.)/i.test(raw))return null;
  const source=raw.trim();
  if(/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(source))return source.length<=4_000_000?{kind:'inline',source}:null;
  try{
   const u=new URL(source,origin+'/'),host=u.hostname.toLowerCase();
   if(u.protocol!=='https:'||u.username||u.password||u.href.length>4096||
    host==='localhost'||host.endsWith('.local')||host==='0.0.0.0'||host.startsWith('[')||/^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host))return null;
   return {kind:'url',source:u.href};
  }catch{return null;}
 }
 function candidates(product,variant=false){
  if(!product)return [];
  const keys=variant?['gambar','image','foto','thumbnail']:['gambar','image','thumbnail','foto','fotoUtama','mainImage','photo','imageUrl'];
  const galleries=variant?['gallery','galeri','images','fotoTambahan']:['gallery','galeri','images','fotoProduk','fotoTambahan'];
  const raw=[...keys.map(k=>product[k]),...galleries.flatMap(k=>Array.isArray(product[k])?product[k]:[])];
  const result=[];
  for(const item of raw){
   const p=normalize(item);
   if(!p||result.some(x=>x.source===p.source)||p.kind==='inline'&&result.length)continue;
   result.push(p);if(result.length===4)break;
  }
  return result;
 }
 function forProduct(product,selected){
  if(!visible(product))return [];
  const entries=Array.isArray(product.varian)?product.varian:[];
  const record=selected&&entries.find(v=>v?.variantId===selected.variantId&&visible(v));
  const specific=record?candidates(record,true).map(p=>({...p,variantId:selected.variantId})):[];
  const general=candidates(product);
  // SKU-only catalogue gallery is a valid base preview, never a substitute for another selected SKU.
  const fallback=!selected&&!general.length?entries.filter(visible).flatMap(v=>candidates(v,true)).find(p=>p.kind==='url'):null;
  return [...specific,...general,...(fallback?[fallback]:[])].filter((p,i,a)=>a.findIndex(x=>x.source===p.source)===i);
 }
 function publicSource(photo,id){
  if(!photo)return '';
  return photo.kind==='inline'?origin+'/_share-image/'+encodeURIComponent(String(id))+(variantOk(photo.variantId)?'?variant='+encodeURIComponent(photo.variantId):''):photo.source;
 }
 function preview(source){
  if(!source)return {url:'',jpeg:false};
  try{
   const photo=new URL(source,origin);
   if(photo.origin!==origin||photo.username||photo.password||
      !/^\/images\/.+\.(?:jpe?g|png|webp|gif|avif)$/i.test(photo.pathname))
    return {url:source,jpeg:false};
   if(/^\/images\/share\/[^/]+\.jpg$/i.test(photo.pathname))
    return {url:photo.href,jpeg:true};
   const cdn=new URL('/.netlify/images',origin);
   cdn.search=new URLSearchParams({url:photo.pathname+photo.search,w:'1200',h:'1200',fit:'contain',fm:'jpg',q:'80'}).toString();
   return {url:cdn.href,jpeg:true};
  }catch{return {url:'',jpeg:false};}
 }
 globalThis.ImamStoreShareImage=Object.freeze({preview,normalize,candidates,forProduct,publicSource,link});
})();
