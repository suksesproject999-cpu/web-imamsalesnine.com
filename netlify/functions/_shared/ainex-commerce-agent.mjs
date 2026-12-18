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
function parseBudget(q){
 const m=q.match(/\b(?:budget|anggaran|maksimal|maksimum|di bawah|dibawah)\s*(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d+(?:[,.]\d+)?)\s*(ribu|rb|juta|jt)?\b/i);
 if(!m)return /\b(?:budget|anggaran|maksimal|maksimum|di bawah|dibawah)\b/i.test(q)?{invalid:true}:null;
 let n=m[1];if(m[2])n=Number(/^\d{1,3}(?:\.\d{3})+$/.test(n)?n.replace(/\./g,''):n.replace(',','.'))*(/^(ribu|rb)$/i.test(m[2])?1000:1e6);else n=Number(n.replace(/\./g,''));
 return Number.isSafeInteger(n)&&n>0&&n<=1e9?{max:n,rest:q.replace(m[0],' ').trim()}:{invalid:true};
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
function bundleCommand(q){
 const m=q.match(/^(?:tolong\s+)?(?:(?:buatkan|carikan|rekomendasi|buat|cari)\s+)?(?:paket|bundle)\s+(?:produk\s+)?(.+?)\s*[.!?]*$/i);
 if(!m)return null;
 const b=parseBudget(m[1]);return {sku:(b?.rest||m[1]).trim(),budget:b};
}
export function workspaceNavigation(intent,policy,now=Date.now()){
 if(!featureEnabled(policy,'commerceAgentNavigationEnabled'))return null;
 const kind={customer_orders:'open_orders',vouchers:'open_vouchers',checkout_help:'open_cart'}[intent];return kind?nav(kind,now):null;
}
export function commercePlan({message,snapshot,cmsRecords,policy,now=Date.now()}){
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
 const cart=cartCommand(q),bundle=bundleCommand(q);
 if(!cart&&!bundle)return null;
 if(cart&&!featureEnabled(policy,'commerceAgentCartEnabled')||bundle&&!featureEnabled(policy,'commerceAgentBundleEnabled'))return answer('Fitur tindakan belanja ini sedang tidak aktif. Anda tetap dapat membeli melalui katalog ImamStore.','disabled');
 if(!snapshot?.ready)return answer('Katalog belum dapat diperbarui. Coba lagi sebelum memilih produk.','unavailable');
 const rows=[...snapshot.publicRows.values()];
 if(cart){
  if(!Number.isSafeInteger(cart.qty)||cart.qty<1||cart.qty>20)return answer('Sebutkan jumlah 1–20 unit. Untuk jumlah lebih besar gunakan keranjang ImamStore.','clarification');
  const p=exactProduct(rows,cart.sku);if(!p)return answer('Sebutkan satu SKU lengkap dan unik, misalnya “Tambahkan 2 unit Q5-PRO ke keranjang”.','clarification');
  const items=options(p).map(o=>({...o,qty:cart.qty}));if(!items.length)return answer('Harga atau ketersediaan varian belum terverifikasi. Buka detail produk untuk memeriksanya.','unavailable',null,[publicProduct(p)]);
  return answer('Pilih varian dan periksa estimasi harga sebelum menambahkan produk. Tidak ada perubahan keranjang sampai Anda mengonfirmasi.','cart_proposal',proposal([items],now),[]);
 }
 if(bundle.budget?.invalid)return answer('Sebutkan budget yang jelas, misalnya “Paket Q5-PRO budget 500 ribu”.','clarification');
 const main=exactProduct(rows,bundle.sku);if(!main)return answer('Sebutkan SKU produk utama paket secara lengkap, misalnya “Paket Q5-PRO budget 500 ribu”.','clarification');
 // Relations MUST come from the current CMS document, not seed or inferred compatibility.
 const record=cmsRecords?.find(r=>String(r.id)===String(main.id)&&r.direct===true)?.cms;
 if(record?.bundleEnabled!==true||!Array.isArray(record.bundleProductIds))return answer('Belum ada paket resmi yang ditentukan admin untuk produk ini. Saya tidak akan menebak produk pelengkap.','bundle_unavailable',null,[publicProduct(main)]);
 const extras=[...new Set(record.bundleProductIds.map(String))].filter(id=>idOK(id)&&id!==String(main.id)).slice(0,3).map(id=>snapshot.publicRows.get(id)).filter(Boolean);
 const max=bundle.budget?.max??null,primary=options(main).sort((a,b)=>a.price-b.price);
 if(!primary.length)return answer('Harga atau stok produk utama belum terverifikasi.','unavailable',null,[publicProduct(main)]);
 const choices=extras.map(p=>options(p).sort((a,b)=>a.price-b.price)).filter(g=>g.length);
 // Choose lowest-priced eligible curated extra first; never invent a discount.
 choices.sort((a,b)=>a[0].price-b[0].price);
 let total=primary[0].price,groups=[primary];
 for(const g of choices){if(max===null||total+g[0].price<=max){groups.push(g);total+=g[0].price;}}
 if(groups.length<2)return answer(max?'Belum ditemukan paket resmi dengan harga katalog dalam budget '+money(max)+'.':'Produk pelengkap resmi belum tersedia dengan harga dan stok terverifikasi.','bundle_unavailable',null,[publicProduct(main)]);
 return answer('Paket dari rekomendasi resmi ImamStore. Estimasi mulai '+money(total)+(max?' (budget '+money(max)+')':'')+'. Pilih varian setiap produk sebelum menambahkan. Kecocokan kendaraan dan pemasangan masih perlu diperiksa; voucher dan ongkir mengikuti checkout.','bundle_proposal',featureEnabled(policy,'commerceAgentCartEnabled')?proposal(groups,now,max):null,featureEnabled(policy,'commerceAgentCartEnabled')?[]:[publicProduct(main),...extras.map(publicProduct)]);
}
