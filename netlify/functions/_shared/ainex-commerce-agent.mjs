/* R77: deterministic commerce planner. One catalog, no model-issued writes.
 * Plans are advisory. Only the original Store cart/checkout executes user actions.
 */
const idOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v);
const clean=v=>String(v??'').normalize('NFKC').trim();
const skuKey=v=>clean(v).toLowerCase().replace(/[^a-z0-9]/g,'');
const plain=v=>clean(v).replace(/[<>\x00-\x1f\x7f]/g,' ').slice(0,180);
const money=n=>'Rp '+n.toLocaleString('id-ID');
const offerOK=o=>o&&idOK(o.variantId)&&Number.isSafeInteger(o.price)&&o.price>0&&o.availability==='in_stock';
export const PLAN_TTL=120000;
export const AGENT_FLAGS=Object.freeze({commerceAgentEnabled:true,commerceAgentCartEnabled:true,commerceAgentBundleEnabled:true,commerceAgentNavigationEnabled:true});
export function featureEnabled(policy,key){return policy?.commerceAgentEnabled===true&&policy?.[key]===true;}
function answer(reply,route,action=null,products=[]){return {reply,route:'commerce_agent:'+route,usedAI:false,usedWeb:false,products,commerceAction:action,state:{activeProduct:null,vehicle:null}};}
const nav=(kind,now)=>({kind,expiresAt:now+PLAN_TTL});
const publicProduct=p=>({name:plain(p.nama||p.name),sku:plain(p.sku||p.kode),store_url:'https://store.imamsales.com/?product='+encodeURIComponent(String(p.id)),price:'',visual:{main:p.visual?.main||''}});
const vehicleWords=q=>{
 const t=clean(q).toLowerCase();
 const motor=/\b(?:motor|sepeda motor|motorcycle|motorbike|matic|skuter|scooter)\b/.test(t);
 const mobil=/\b(?:mobil|car|passenger car|mpv|suv|sedan|hatchback|pickup|pick-up)\b/.test(t);
 return motor&&mobil?'both':motor?'motor':mobil?'mobil':null;
};
const modelKind=hint=>{
 const model=clean(hint?.model).toLowerCase();
 if(['vixion','verza','r15','cb150r','cbr150','byson','beat','vario','scoopy','jupiter','mio','fino','klx'].includes(model))return 'motor';
 if(['avanza','veloz','xenia','brio','fortuner','xpander','pajero','stargazer'].includes(model))return 'mobil';
 return null;
};
function vehicleKind(q,hint){
 const byText=vehicleWords(q),byModel=modelKind(hint);
 return byText==='both'||byText&&byModel&&byText!==byModel?'both':byText||byModel;
}
function productKind(p){
 // Use only explicit catalogue application labels, never infer exact compatibility from a general vehicle class.
 const spec=Object.entries(p?.spesifikasi||{}).filter(([k])=>/^(?:aplikasi|application|kendaraan|vehicle|tipe kendaraan|jenis kendaraan|peruntukan)$/i.test(k.trim())).map(([,v])=>typeof v==='string'?v:'');
 const name=vehicleWords(p?.nama||p?.name),application=vehicleWords(spec.join(' '));
 if(name&&application&&name!=='both'&&application!=='both'&&name!==application)return 'conflict';
 return (name&&name!=='both'?name:null)||(application&&application!=='both'?application:null)||name||application||vehicleWords(p?.kategori||p?.category)||'unknown';
}
function officialPhoto(p){
 try{const u=new URL(p?.visual?.main||'');
  if(u.protocol==='https:'&&!u.username&&!u.password&&['imamsales.com','www.imamsales.com','store.imamsales.com'].includes(u.hostname)&&(!u.port||u.port==='443')&&u.href.length<=4096)return u.href;
 }catch{}
 return '';
}
const mediaFor=rows=>rows.map(p=>({id:String(p.id),photo:officialPhoto(p),application:productKind(p)}));
const tokens=v=>(clean(v).toLowerCase().match(/[a-z0-9]+(?:[-_/.+][a-z0-9]+)*/g)||[]).map(skuKey);
function matchBundleProduct(rows,text){
 const words=tokens(text),matches=[];
 for(const p of rows){
  const k=skuKey(p.sku||p.kode);if(k.length<2||k.length>80)continue;
  for(let i=0;i<words.length;i++){
   let joined='';
   for(let j=i;j<Math.min(words.length,i+10);j++){
    joined+=words[j];if(joined.length>k.length)break;
    if(joined===k){matches.push({p,start:i,end:j,key:k});break;}
   }
  }
 }
 // Longest exact token span wins over a substring (Q5 vs Q5-PRO), but distinct SKU mentions remain ambiguous.
 const maximal=matches.filter(m=>!matches.some(n=>n.start<=m.start&&n.end>=m.end&&(n.start<m.start||n.end>m.end)));
 const ids=new Map(maximal.filter(m=>!(/^(?:pro|max|plus|ultra|mini|lite|premium|turbo|neo|new|v2|v3)$/.test(words[m.end+1]||'')&&!maximal.some(n=>n.start===m.end+1))).map(m=>[String(m.p.id),m.p]));
 return ids.size===1?[...ids.values()][0]:null;
}
function parseBudget(q){
 const marker=/\b(?:budget(?:nya)?|bujet(?:nya)?|anggaran(?:nya)?|dana(?:nya)?|maksimal|maksimum|maks\.?|max\.?|di\s*bawah|dibawah|tidak lebih dari)\s*(?:(?:sekitar|kurang lebih|cuma|hanya)\s+)?/gi;
 const markers=[...q.matchAll(marker)];
 if(markers.length>1)return {invalid:true};
 let start=markers[0]?.index,head=markers[0]?.[0]||'',m=null;
 const amount=/^(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(ribu|rb|k|juta|jt)?(?=$|[^a-z0-9])/i;
 if(head)m=q.slice(start+head.length).match(amount);
 else{
  const tail=q.match(/(?:^|\s)((?:rp\.?\s*\d+(?:[.,]\d+)*(?:\s*(?:ribu|rb|k|juta|jt))?|\d+(?:[.,]\d+)*\s*(?:ribu|rb|k|juta|jt)))(?=\s*(?:aja|saja|dong|ya|bro|[.!?])?\s*$)/i);
  if(!tail)return null;
  start=tail.index+tail[0].indexOf(tail[1]);m=tail[1].match(amount);
 }
 if(!m)return {invalid:true};
 const raw=m[1],unit=(m[2]||'').toLowerCase();
 let n;
 if(/^\d+$/.test(raw))n=Number(raw);
 else if(/^\d{1,3}(?:\.\d{3})+$|^\d{1,3}(?:,\d{3})+$/.test(raw))n=Number(raw.replace(/[.,]/g,''));
 else if(unit&&/^\d+[.,]\d{1,2}$/.test(raw))n=Number(raw.replace(',','.'));
 else return {invalid:true};
 n*=unit==='juta'||unit==='jt'?1000000:unit?1000:1;
 return Number.isSafeInteger(n)&&n>0&&n<=1e9?{max:n,rest:(q.slice(0,start)+' '+q.slice(start+head.length+m[0].length)).trim()}:{invalid:true};
}
const forbiddenBundle=q=>/\b(?:jangan|batal(?:kan)?|tidak mau|nggak mau|gak mau|ga usah|nggak usah|tanpa paket)\b/i.test(q);
function bundleCommand(q){
 if(forbiddenBundle(q))return null;
 if(!/\b(?:paket(?:in|kan)?|bundle(?:kan)?|bundling|beli bersamaan|sekalian (?:dengan )?(?:pelengkap|aksesoris|aksesori))\b/i.test(q))return null;
 if(!/^(?:paket|bundle|bundling|beli bersamaan)\b/i.test(q)&&!/\b(?:rekomendasi(?:kan)?|rekomendasiin|saran(?:kan)?|carikan|cari(?:in)?|buat(?:kan|in)?|bikin(?:in)?|susun(?:kan)?|pilih(?:kan)?|mau|ingin|minta|tolong|bantu|ada|paket(?:kan|in)|sekalian)\b/i.test(q))return null;
 const b=parseBudget(q);return {text:b?.rest||q,budget:b};
}
const vehiclePrompt='Paket ini akan digunakan untuk motor atau mobil?';
function bundleFollowup(q,memory,hint){
 const kind=vehicleKind(q,hint);
 if(!kind||kind==='both'||q.length>100||forbiddenBundle(q)||/\b(?:harga|stok|berapa|bandingkan|tambah|keranjang|checkout|pesanan|voucher|foto|spesifikasi|jual|beli|garansi|retur)\b/i.test(q))return null;
 const prev=Array.isArray(memory)?memory.slice(-2):[];
 if(prev.length!==2||prev[0]?.role!=='user'||prev[1]?.role!=='assistant'||!String(prev[1].content).includes(vehiclePrompt))return null;
 const original=bundleCommand(clean(prev[0].content));return original?{...original,vehicle:kind}:null;
}
function options(p){
 const quote=p?.__ainexCatalog?.commercial;
 if(p?.__ainexCatalog?.source!=='cms'||!quote||!Array.isArray(quote.offers))return [];
 return quote.offers.filter(offerOK).map(o=>({id:String(p.id),sku:plain(p.sku||p.kode),name:plain(p.nama||p.name),variantId:o.variantId,variant:plain(o.label||'Default'),price:o.price,qty:1})).filter(o=>idOK(o.id)&&o.name);
}
function proposal(groups,now,max=null){
 return {kind:'cart_proposal',expiresAt:now+PLAN_TTL,budget:max,groups:groups.map(g=>g.slice(0,24))};
}
function exactProduct(rows,query){
 const k=skuKey(query);if(!k||k.length<2)return null;
 const matches=rows.filter(p=>skuKey(p.sku||p.kode)===k);
 return matches.length===1?matches[0]:null;
}
function cartCommand(q){
 const m=q.match(/^(?:tolong\s+)?(?:masukkan|masukin|tambahkan|tambah|masuk(?:kan)?)\s+(?:produk\s+)?(.+?)\s+(?:ke|di)\s+keranjang(?:\s+(?:saya|dong|bro))?[.!?]*$/i);
 if(!m)return null;
 let s=m[1].trim(),qty=1;
 const n=s.match(/^(\d{1,4})\s*(?:x|unit|pcs|buah)\s+(.+)$/i)||s.match(/^(.+?)\s+(\d{1,4})\s*(?:unit|pcs|buah)$/i);
 if(n){if(/^\d+$/.test(n[1])){qty=Number(n[1]);s=n[2];}else{qty=Number(n[2]);s=n[1];}}
 return {sku:s,qty};
}
export function isExplicitCartCommand(message){return !!cartCommand(clean(message).replace(/[!?]+$/,''));}
export function workspaceNavigation(intent,policy,now=Date.now()){
 if(!featureEnabled(policy,'commerceAgentNavigationEnabled'))return null;
 const kind={customer_orders:'open_orders',vouchers:'open_vouchers',checkout_help:'open_cart'}[intent];return kind?nav(kind,now):null;
}
export function commercePlan({message,snapshot,cmsRecords,policy,memory=[],vehicleHint=null,clientVersion="",now=Date.now()}){
 if(policy?.commerceAgentEnabled!==true)return null;
 const q=clean(message).replace(/[!?]+$/,'');
 if(!q||q.length>500)return null;
 if(/^(?:bantu (?:saya |aku )?belanja|mulai belanja|asisten belanja)$/i.test(q))return answer('Siap. Sebutkan kendaraan dan tahun (jika relevan), jenis produk, kebutuhan, dan budget. Contoh: “Lampu utama Honda Vario 125 2021, budget 500 ribu”. Untuk membandingkan, tulis dua SKU; untuk paket, tulis “Paket SKU budget 500 ribu”.','shopping');
 if(featureEnabled(policy,'commerceAgentNavigationEnabled')){
  if(/^(?:tolong\s+)?(?:buka|lihat|cek)\s+keranjang(?: saya)?$/i.test(q))return answer('Buka keranjang untuk memilih produk, memeriksa harga, voucher, alamat dan ongkir. Pesanan belum dibuat.','cart',nav('open_cart',now));
  if(/^(?:buka\s+|lanjut(?:kan)?\s+(?:ke\s+)?)?checkout$/i.test(q))return answer('Lanjutkan ke ringkasan checkout untuk produk yang dipilih dalam keranjang. Periksa alamat, voucher, ongkir, dan total sebelum membuat pesanan.','checkout',nav('open_checkout',now));
  if(/^(?:tolong\s+)?(?:buka|lihat)\s+(?:riwayat\s+)?pesanan(?: saya)?$/i.test(q))return answer('Buka menu Pesanan untuk melihat status dan pilihan layanan setelah pembelian. Login diperlukan.','orders',nav('open_orders',now));
  if(/^(?:tolong\s+)?(?:buka|gunakan|pilih|pakai)\s+voucher(?: saya)?$/i.test(q))return answer('Pilih voucher di halaman keranjang. Sistem ImamStore akan memeriksa kelayakan dan kombinasi voucher.','voucher',nav('open_vouchers',now));
  if(/^(?:bantuan\s+)?(?:retur|pengembalian|refund|garansi|komplain|klaim garansi)(?:\s|$)/i.test(q))return answer('Untuk bantuan setelah pembelian, buka pesanan terkait dan periksa opsi layanan. Saya tidak dapat menyetujui retur, garansi, pengembalian dana, atau mengubah status pesanan secara otomatis.','after_sales',nav('open_orders',now));
  if(/^(?:hapus|keluarkan|kurangi)\s+.+\s+(?:dari|di)\s+keranjang$/i.test(q))return answer('Buka keranjang untuk memastikan baris dan varian yang dimaksud, lalu ubah atau hapus produk dengan kontrol resmi.','cart',nav('open_cart',now));
 }
 const cart=cartCommand(q),bundle=cart?null:(bundleCommand(q)||bundleFollowup(q,memory,vehicleHint));
 if(!cart&&!bundle)return null;
 if(cart&&!featureEnabled(policy,'commerceAgentCartEnabled')||bundle&&!featureEnabled(policy,'commerceAgentBundleEnabled'))return answer('Fitur tindakan belanja ini sedang tidak aktif. Anda tetap dapat membeli melalui katalog ImamStore.','disabled');
 if(!snapshot?.ready)return answer('Katalog belum dapat diperbarui. Coba lagi sebelum memilih produk.','unavailable');
 const rows=[...snapshot.publicRows.values()];
 if(cart){
  if(!Number.isSafeInteger(cart.qty)||cart.qty<1||cart.qty>20)return answer('Sebutkan jumlah 1–20 unit. Untuk jumlah lebih besar gunakan keranjang ImamStore.','clarification');
  const p=exactProduct(rows,cart.sku);if(!p)return answer('Sebutkan satu SKU lengkap dan unik, misalnya “Tambahkan 2 unit Q5-PRO ke keranjang”.','clarification');
  const items=options(p).map(o=>({...o,qty:cart.qty}));if(!items.length)return answer('Harga atau ketersediaan varian belum terverifikasi. Buka detail produk untuk memeriksanya.','unavailable',null,[publicProduct(p)]);
  return answer('Pilih varian dan periksa estimasi harga sebelum menambahkan produk. Tidak ada perubahan keranjang sampai Anda mengonfirmasi.','cart_proposal',{...proposal([items],now),media:mediaFor([p])},[]);
 }
 if(bundle.budget?.invalid)return answer('Sebutkan budget yang jelas, misalnya “Paket Q5-PRO budget 500 ribu”.','clarification');
 const main=matchBundleProduct(rows,bundle.text);if(!main)return answer('Sebutkan satu kode produk utama paket secara lengkap, misalnya “Paket Q5-PRO budget 500 ribu”.','clarification');
 // Only official administrator-curated relations from the current direct CMS document may be used.
 const record=cmsRecords?.find(r=>String(r.id)===String(main.id)&&r.direct===true)?.cms;
 if(record?.bundleEnabled!==true||!Array.isArray(record.bundleProductIds))return answer('Belum ada paket resmi untuk produk ini. Anda tetap dapat melihat detail produk dan produk pelengkap di ImamStore.','bundle_unavailable',null,[publicProduct(main)]);
 const extras=[...new Set(record.bundleProductIds.map(String))].filter(id=>idOK(id)&&id!==String(main.id)).slice(0,3).map(id=>snapshot.publicRows.get(id)).filter(Boolean);
 const max=bundle.budget?.max??null,primary=options(main).sort((a,b)=>a.price-b.price);
 if(!primary.length)return answer('Harga atau stok produk utama belum terverifikasi.','unavailable',null,[publicProduct(main)]);
 const candidates=extras.map(p=>({p,kind:productKind(p),offers:options(p).sort((a,b)=>a.price-b.price)})).filter(x=>x.offers.length&&x.kind!=='conflict');
 if(!candidates.length)return answer('Produk pelengkap resmi belum tersedia dengan harga dan stok terverifikasi.','bundle_unavailable',null,[publicProduct(main)]);
 const vehicle=bundle.vehicle||vehicleKind(q,vehicleHint),mainKind=productKind(main);
 if(mainKind==='conflict')return answer('Informasi jenis kendaraan pada produk utama belum konsisten. Periksa detail produk atau konsultasikan dengan ImamStore.','bundle_unavailable',null,[publicProduct(main)]);
 const needVehicle=mainKind==='motor'||mainKind==='mobil'||candidates.some(x=>x.kind==='motor'||x.kind==='mobil'||x.kind==='both');
 if(vehicle==='both'||!vehicle&&needVehicle){
  const sku=plain(main.sku||main.kode),budget=max?' budget '+money(max):'';
  return answer(vehiclePrompt+' Pilih salah satu agar pelengkap sesuai kebutuhan. Contoh: “Paket '+sku+' untuk motor'+budget+'”.','bundle_vehicle',{kind:'bundle_vehicle_choice',expiresAt:now+PLAN_TTL,sku,budget:max});
 }
 if(vehicle&&(mainKind==='motor'||mainKind==='mobil')&&mainKind!==vehicle)return answer('Label produk utama menunjukkan penggunaan untuk '+mainKind+'. Saya belum dapat memastikan kecocokannya dengan '+vehicle+'. Periksa detail produk atau konsultasikan pemasangan.','bundle_unavailable',null,[publicProduct(main)]);
 const relevant=candidates.filter(x=>!vehicle||x.kind==='unknown'||x.kind==='both'||x.kind===vehicle);
 if(!relevant.length)return answer('Belum ada pelengkap resmi yang sesuai kategori '+(vehicle||'kendaraan')+'. Produk utama tetap dapat dilihat secara terpisah.','bundle_unavailable',null,[publicProduct(main)]);
 const affordable=relevant.map(x=>({...x,offers:x.offers.filter(o=>max===null||primary[0].price+o.price<=max)})).filter(x=>x.offers.length);
 if(!affordable.length)return answer(max?'Belum ditemukan paket resmi dalam budget '+money(max)+'.':'Belum tersedia pelengkap dengan harga terverifikasi.','bundle_unavailable',null,[publicProduct(main)]);
 const minExtra=Math.min(...affordable.map(x=>x.offers[0].price)),minimum=primary[0].price+minExtra;
 const mainOffers=primary.filter(o=>max===null||o.price+minExtra<=max);
 const products=[main,...affordable.map(x=>x.p)];
 const copy='Pilihan pelengkap resmi'+(vehicle?' untuk kategori '+vehicle:'')+'. Estimasi paket mulai '+money(minimum)+(max?' dengan batas '+money(max):'')+'. Pilih minimal satu pelengkap sesuai kebutuhan. Kecocokan model, soket dan pemasangan tetap perlu diperiksa.';
 // Old clients lack optional-selection UI; do not send a proposal that would turn alternatives into required items.
 if(clientVersion!=='R77.2'||!featureEnabled(policy,'commerceAgentCartEnabled'))return answer(copy+' Buka detail produk untuk memilih pelengkap.','bundle_choices',null,products.map(publicProduct));
 return answer(copy,'bundle_proposal',{...proposal([mainOffers,...affordable.map(x=>x.offers)],now,max),bundle:{optional:true,vehicle:vehicle||null},media:mediaFor(products)},[]);
}
