/* R73.2: canonical search for Store browser and AINEX server; no network or UI. */
(function(root,factory){
 const engine=factory();
 if(typeof module==='object'&&module.exports)module.exports=engine;
 else root.ImamStoreCatalogSearch=engine;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
// Pencarian semantik ringan berbasis kategori Store realtime; ID hanya relasi internal.
const searchNormalize=value=>String(value??'').toLocaleLowerCase('id-ID').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
function categorySearchTerms(c){
 const raw=[c.name,c.description,c.deskripsi,c.keywords,c.aliases,c.searchKeywords,c.kataKunci];
 return raw.flatMap(v=>Array.isArray(v)?v:[v]).filter(v=>typeof v==='string').flatMap(v=>v.split(/[,;\n]+/)).map(searchNormalize).filter(Boolean);
}
// Pencarian kode produk mengabaikan pemisah (ETZ 6V = ETZ6V, T10-4014 = T10 4014).
// Gunakan hanya sebagai tambahan; pencarian nama, brand, kategori dan banyak kata tetap sama.
const searchCompact=value=>searchNormalize(value).replace(/\s+/g,'');
function context(needle,storeCategories){
 const categoryMap=new Map(storeCategories.filter(c=>c.active!==false).map(c=>[c.id,categorySearchTerms(c)]));
 const exactIds=new Set([...categoryMap].filter(([,terms])=>terms.includes(needle)).map(([id])=>id));
 return {categoryMap,exactIds};
}
function categoryExact(p,needle,categories,ctx=context(needle,categories)){
 return (Array.isArray(p.storeCategories)?p.storeCategories:[]).some(id=>ctx.exactIds.has(id));
}
function searchMatches(p,needle,storeCategories=[],ctx=context(needle,storeCategories)){
 if(!needle)return true;
 // Admin's exact category aliases act as category filters, not incidental description matches.
 if(ctx.exactIds.size)return categoryExact(p,needle,storeCategories,ctx)||[p.sku,p.kode].some(v=>v&&searchCompact(v)===searchCompact(needle));
 const categories=(Array.isArray(p.storeCategories)?p.storeCategories:[])
  .flatMap(id=>ctx.categoryMap.get(id)||[]);
 const fields=[p.nama,p.brand,p.kategori,p.deskripsi,p.sku,p.kode,p.fungsi,p.aplikasi,p.tags,...categories];
 const normalized=fields.map(searchNormalize).filter(Boolean);
 if(normalized.some(v=>v.includes(needle)))return true;
 const compact=searchCompact(needle);
 if(compact.length>=3&&[p.sku,p.kode,p.nama].some(value=>searchCompact(value).includes(compact)))return true;
 // Semua kata boleh tersebar di nama, deskripsi, dan kategori, tetapi wajib semuanya cocok.
 const words=needle.split(' ').filter(Boolean);
 return words.length>1&&words.every(word=>normalized.some(v=>v.split(' ').some(token=>token.startsWith(word))));
}
// Urutkan hasil hanya ketika mode sort adalah populer. Sort murah/mahal/terbaru tetap asli.
function searchRelevance(p,needle,storeCategories=[],ctx=context(needle,storeCategories)){
 if(!needle)return 0;
 const compact=searchCompact(needle);
 const codes=[p.sku,p.kode].map(searchNormalize).filter(Boolean);
 if(codes.some(v=>v===needle||searchCompact(v)===compact))return 1000;
 if(codes.some(v=>v.startsWith(needle)||searchCompact(v).startsWith(compact)))return 850;
 if(codes.some(v=>v.includes(needle)||searchCompact(v).includes(compact)))return 700;
 // Prioritas kategori yang secara eksplisit dinamai admin, di bawah kode produk.
 if(categoryExact(p,needle,storeCategories,ctx))return 675;
 const name=searchNormalize(p.nama);
 if(name===needle)return 650;
 if(name.startsWith(needle))return 550;
 if(name.includes(needle))return 450;
 if(compact.length>=3&&searchCompact(name).includes(compact))return 350;
 return 100;
}

function find(products,categories,text,limit=Infinity){
 const needle=searchNormalize(text);
 if(needle.length<2)return [];
 const ctx=context(needle,categories);
 return products.filter(p=>searchMatches(p,needle,categories,ctx))
  .sort((a,b)=>searchRelevance(b,needle,categories,ctx)-searchRelevance(a,needle,categories,ctx)).slice(0,limit);
}
function cmsProductTime(p){
 const date=p?.createdAt??p?.updatedAt??null;
 if(date&&typeof date.toMillis==='function')return date.toMillis();
 if(date&&typeof date.seconds==='number')return date.seconds*1000;
 if(typeof date==='string'||typeof date==='number'){
  const ms=typeof date==='number'?date:Date.parse(date);
  if(Number.isFinite(ms)&&ms>0)return ms;
 }
 const match=String(p?.id??'').match(/^(?:NEW|COPY|P)-(\d{13})(?:-|$)/i);
 return match?Number(match[1]):0;
}
return Object.freeze({context,categoryExact,cmsProductTime,normalize:searchNormalize,matches:searchMatches,relevance:searchRelevance,find,categoryTerms:categorySearchTerms});
});
