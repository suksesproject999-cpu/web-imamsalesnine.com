/* Catalog dialogue adapter: the sole matcher is the existing Store implementation. */
import search from '../../../store/assets/js/search/imamstore-catalog-search.js';
export {search};
// Only conversational syntax is removed; category synonyms remain admin-owned.
export function discoveryQuery(message,categories=[]){
 const q=search.normalize(message);
 if(!q||q.length>240)return null;
 // Fitment, comparisons, specifications and exact detail belong to their existing engines.
 if(/\b(bandingkan|perbandingan|vs|beda|perbedaan|cocok|fitment|kompatibel|pasang|wiring|socket|soket|spesifikasi|spek|berapa watt|harga|stok|foto|gambar|review|ulasan)\b/.test(q)||/\b(?:19|20)\d{2}\b/.test(q))return null;
 let term=q.replace(/^(?:(?:bro|gan|bang|min|tolong|dong|mohon|boleh|saya|aku|mau)\s+)+/,'');
 const leading=/^(?:apa saja|apa aja|apa pilihan|ada apa saja|ada apa aja|ada|carikan|cari|tampilkan|lihat daftar|daftar|pilihan|jenis|tipe|type|macam)(?:\s+(?:produk|dari|untuk|yang|tipe|type|jenis|model))?\s+/;
 const trailing= /\s+(?:itu\s+)?(?:ada\s+(?:(?:tipe|type|jenis|model|seri)\s+)?apa(?:\s+(?:aja|saja))?|(?:tipe|type|jenis|model|seri)\s+apa(?:\s+(?:aja|saja))?|apa\s+(?:aja|saja)|yang\s+tersedia|tersedia\s+apa(?:\s+(?:aja|saja))?|ada(?:\s+tidak|\s+nggak|\s+ga)?|tersedia)(?:\s+(?:ya|dong|bro))?$/;
 const wrapped=leading.test(term)||trailing.test(term);
 term=term.replace(leading,'').replace(trailing,'').replace(/\s+(?:di\s+imamstore|di\s+toko|ya|dong|bro)$/,'').trim();
 if(term.length<2||/^(?:produk|ini|itu|apa|yang|ada|saja|aja)$/.test(term))return null;
 const category=categories.some(c=>c.active!==false&&search.categoryTerms(c).includes(term));
 // Bare category keywords are accepted, including new categories set by admin.
 return wrapped||category||/^lampu(?:\s|$)/.test(term)?term:null;
}
// Vision output is structured observational evidence, not catalog authority.
const bounded=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const compact=value=>search.normalize(value).replace(/ /g,'');
const codeOK=value=>/^[A-Za-z0-9][A-Za-z0-9 ._/-]{1,79}$/.test(value)&&
 /[a-z]/i.test(value)&&!/^(?:\d+(?:[.,]\d+)?\s*(?:v|w|a|k|lm|mm|cm|hz|mah|rpm)|led|dc|ac)$/i.test(value);
export function decodeObservation(raw){
 try{
  // Older compatible providers sometimes wrap JSON. Do not treat parse failure as blurry photo.
  const json=typeof raw==='string'?raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,''): '';
  const obj=JSON.parse(json);
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||!['clear','uncertain'].includes(obj.clarity))return null;
  const query=search.normalize(bounded(obj.query,100)),code=bounded(obj.code,80);
  const codeReadable=typeof obj.codeReadable==='boolean'?obj.codeReadable:obj.clarity==='clear';
  const visibleText=bounded(obj.visibleText,1200);
  return {query,code:codeReadable&&codeOK(code)?code:'',codeReadable,visibleText,clarity:obj.clarity};
 }catch{return null;}
}
function tokens(value){return search.normalize(value).split(' ').filter(Boolean);}
function tokenSpans(value,max=6){
 const words=tokens(value),out=new Set();
 for(let i=0;i<words.length;i++)for(let n=1;n<=max&&i+n<=words.length;n++)out.add(words.slice(i,i+n).join(''));
 return out;
}
const skuKeys=p=>[p.sku,p.kode].filter(v=>typeof v==='string'&&codeOK(v.trim())).map(compact).filter(Boolean);
const modelLike=v=>/[a-z]/i.test(v)&&/\d/.test(v)&&v.length>=2;
function hasModel(p,code){
 const values=[p.nama,p.name,p.sku,p.kode,...(Array.isArray(p.aliases)?p.aliases:[]),...(Array.isArray(p.alias)?p.alias:[])];
 return values.some(v=>typeof v==='string'&&tokenSpans(v).has(code));
}
function labelRows(rows,text){
 const words=tokens(text),keys=new Map();
 for(const p of rows)for(const key of skuKeys(p))if(modelLike(key)){
  if(!keys.has(key))keys.set(key,[]);
  keys.get(key).push(p);
 }
 const hits=[];
 for(let i=0;i<words.length;i++){
  let key='';
  for(let end=i;end<words.length&&end<i+6;end++){
   key+=words[end];if(keys.has(key))hits.push({start:i,end,rows:keys.get(key)});
  }
 }
 // "Q5 PRO" is a longer label than "Q5"; retain distinct non-overlapping labels.
 const maximal=hits.filter(h=>!hits.some(k=>k.start<=h.start&&k.end>=h.end&&(k.start<h.start||k.end>h.end)));
 return [...new Set(maximal.flatMap(h=>h.rows))];
}
export function photoCandidates(rows,categories,observation){
 const empty={matches:[],exact:false,method:'uncertain',query:observation?.query||'',usedAI:true};
 if(!observation)return empty;
 // SKU is assessed first, regardless of category wording or overall object clarity.
 const code=compact(observation.code),textMatches=labelRows(rows,observation.visibleText||'');
 if(code&&observation.codeReadable!==false){
  const exact=rows.filter(p=>skuKeys(p).includes(code));
  if(exact.length){
   // If separate transcription contradicts the declared code, do not promote it to exact.
   if(textMatches.length&&!textMatches.some(p=>exact.includes(p)))return {...empty,matches:textMatches,method:'model_label',query:observation.visibleText.slice(0,100)};
   return {...empty,matches:exact,exact:exact.length===1,method:'sku',query:observation.code};
  }
  if(modelLike(code)){
   const matches=rows.filter(p=>hasModel(p,code));
   if(matches.length)return {...empty,matches,method:'model_label',query:observation.code};
  }
 }
 // A transcribed label can contain a catalog SKU even if the provider left code blank.
 if(textMatches.length)return {...empty,matches:textMatches,method:'model_label',query:observation.code||observation.query||'label foto'};
 if(observation.clarity!=='clear'||!observation.query)return empty;
 const term=observation.query,ctx=search.context(term,categories);
 // Use the shared Store matcher, then require evidence in identity fields or assigned category.
 const matches=search.find(rows,categories,term).filter(p=>search.categoryExact(p,term,categories,ctx)||
  [p.nama,p.sku,p.kode,p.kategori].some(v=>(' '+search.normalize(v)+' ').includes(' '+term+' ')));
 return {...empty,matches,method:matches.length?'category':'uncertain',query:term};
}
// Strongest match: actual uploaded bytes equal a public deployed product asset.
// Only the paths referenced by current visible catalog rows may resolve to products.
function assetPath(value){
 if(typeof value!=='string'||!value||value.startsWith('data:'))return '';
 try{
  const u=new URL(value,'https://imamsales.com/');
  if(u.protocol!=='https:'||u.username||u.password||!['imamsales.com','www.imamsales.com','store.imamsales.com','imamsalesnine.com','www.imamsalesnine.com','store.imamsalesnine.com'].includes(u.hostname))return '';
  const path=decodeURIComponent(u.pathname).replace(/^\/store\/images\//,'/images/');
  return path.startsWith('/images/produk/')?path:'';
 }catch{return '';}
}
function mediaFields(p){
 const v=p?.visual||{};
 return [p?.gambar,p?.image,p?.foto,p?.foto_utama,p?.fotoUtama,p?.mainImage,p?.imageUrl,p?.full_page,v.main,v.foto_utama,v.full_page,...['gallery','galeri','images','fotoProduk','fotoTambahan'].flatMap(k=>Array.isArray(p?.[k])?p[k]:[]),...(Array.isArray(v.additional)?v.additional:[])].map(x=>typeof x==='string'?x:x?.url??x?.src??x?.gambar??x?.image??x?.foto).filter(v=>typeof v==='string');
}
export function photoAssetMatches(snapshot,digest,index,dataUrl=''){
 const paths=new Set(index?.version===1&&/^[a-f0-9]{64}$/.test(digest)&&Array.isArray(index.hashes?.[digest])?index.hashes[digest]:[]);
 const data=typeof dataUrl==='string'?dataUrl.split(',',2)[1]:'';
 if(!paths.size&&!data)return null;
 const matches=snapshot.rows.filter(row=>{
  const projected=snapshot.publicRows.get(String(row.id));
  if(!projected)return false;
  // Current CMS/seed fields, and the existing public gallery projection; no external image downloads.
  const media=[...mediaFields(row),...mediaFields(projected)];
  return media.some(v=>(paths.size&&paths.has(assetPath(v)))||(data&&v.startsWith('data:image/')&&Math.abs(v.length-dataUrl.length)<32&&v.split(',',2)[1]===data));
 });
 if(matches.length)return {matches,exact:matches.length===1,method:'asset',query:'foto katalog',usedAI:false};
 // CMS may use an uploaded copy rather than the original local path.
 // Only a *server-verified asset path* may supply this additional clue, never the filename of an upload.
 const names=[...paths].map(v=>v.split('/').pop().replace(/\.[^.]+$/,'')).filter(v=>codeOK(v)&&modelLike(compact(v)));
 const full=new Set(names.map(compact));
 let byCode=snapshot.rows.filter(p=>skuKeys(p).some(k=>full.has(k)));
 if(!byCode.length){
  const gallery=new Set(names.map(v=>v.replace(/[-_ ]\d{1,2}$/,'')).map(compact));
  byCode=snapshot.rows.filter(p=>skuKeys(p).some(k=>gallery.has(k)));
  if(!byCode.length)byCode=snapshot.rows.filter(p=>[...full,...gallery].some(k=>modelLike(k)&&hasModel(p,k)));
 }
 return byCode.length?{matches:byCode,exact:false,method:'asset_label',query:names.join(', ').slice(0,100),usedAI:false}:null;
}

// Parse monetary constraints before any automotive or catalog routing. A
// decimal comma with multiplier is valid; grouped thousands are not decimals.
export function budgetQuery(message){
 const raw=String(message||'').trim();
 const cue=/\b(?:budget|anggaran|di bawah|dibawah|maksimal|maksimum|sampai|hingga|tidak lebih dari)\b/i;
 if(!cue.test(raw))return null;
 const m=raw.match(/\b(budget|anggaran|di bawah|dibawah|maksimal|maksimum|sampai|hingga|tidak lebih dari)\s*(?:harga\s*)?(?:rp\.?\s*)?(\d[\d.,]*)\s*(ribu|rb|juta|jt)?\s*(?:rupiah)?\b/i);
 if(!m)return {invalid:true};
 const n=m[2],mult=m[3]?.toLowerCase();
 let value;
 if(mult){
  if(/^\d{1,3}(?:\.\d{3})+$/.test(n))value=Number(n.replace(/\./g,''));
  else if(/^\d+(?:[.,]\d{1,2})?$/.test(n))value=Number(n.replace(',','.'));
  else return {invalid:true};
  value*= /^(rb|ribu)$/.test(mult)?1000:1000000;
 }else if(/^\d+$/.test(n)||/^\d{1,3}(?:[.,]\d{3})+$/.test(n))value=Number(n.replace(/[.,]/g,''));
 else return {invalid:true};
 if(!Number.isSafeInteger(value)||value<=0||value>1e12)return {invalid:true};
 if(/^(?:di bawah|dibawah)$/i.test(m[1]))value-=1;
 const rest=(raw.slice(0,m.index)+' '+raw.slice(m.index+m[0].length)).trim();
 return {max:value,rest};
}
