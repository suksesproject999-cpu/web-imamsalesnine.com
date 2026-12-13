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
// Vision output is a query, never an authorization to assert an exact match.
export function decodeObservation(raw){
 try{
  const obj=JSON.parse(raw);
  if(!obj||typeof obj!=='object'||Array.isArray(obj))return null;
  const query=typeof obj.query==='string'?search.normalize(obj.query):'';
  const code=typeof obj.code==='string'?obj.code.trim():'';
  if(query.length<2||query.length>100||!['clear','uncertain'].includes(obj.clarity))return null;
  return {query,code:/^[A-Za-z0-9 ._/-]{2,80}$/.test(code)?code:'',clarity:obj.clarity};
 }catch{return null;}
}
export function photoCandidates(rows,categories,observation){
 if(!observation||observation.clarity!=='clear')return {matches:[],exact:false};
 const term=observation.query,ctx=search.context(term,categories);
 // Visual candidates need actual category membership or a product identity match;
 // a random product merely mentioning "flasher" in a description is not evidence.
 const matches=search.find(rows,categories,term).filter(p=>search.categoryExact(p,term,categories,ctx)||
   [p.nama,p.sku,p.kode,p.kategori].some(v=>{const n=search.normalize(v);return n===term||n.startsWith(term+' '); }));
 if(!observation.code)return {matches,exact:false};
 const compact=v=>search.normalize(v).replace(/ /g,'');
 const code=compact(observation.code);
 const exact=matches.filter(p=>[p.sku,p.kode].some(v=>compact(v)===code));
 return exact.length===1?{matches:exact,exact:true}:{matches,exact:false};
}
