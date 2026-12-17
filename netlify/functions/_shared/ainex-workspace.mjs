import {productContactMessage} from "./imam-contact.mjs";
/* R71: verified audiences and deterministic, read-only summaries. Never forward private documents to an AI model. */
import jwt from 'jsonwebtoken';
import {initializeApp,getApps,cert as firebaseCert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {listVoucherCatalog} from '../../../store/netlify/lib/voucher-catalog.mjs';
import {describeCatalogOffers} from '../../../store/netlify/lib/checkout-quote.mjs';
export function authorizeAudience(role,header,env=process.env,now=Date.now()){
  if(!role||role==='public')return {role:'public'};
  if(!['admin','vip'].includes(role))return null;
  const match=/^Bearer\s+([^\s]+)$/i.exec(header||'');if(!match||!env.JWT_SECRET)return null;
  try{
    const user=jwt.verify(match[1],env.JWT_SECRET,{algorithms:['HS256'],clockTimestamp:Math.floor(now/1000)});
    if(user.role!==role||!Number.isFinite(user.exp)||user.exp*1000<=now||user.exp*1000>now+91*60000)return null;
    if(role==='admin')return {role};
    if(typeof user.folder!=='string'||! /^[a-z0-9][a-z0-9-]{1,64}$/.test(user.folder)||typeof user.nama!=='string')return null;
    const accounts=JSON.parse(env.VIP_ACCOUNTS||'[]');
    if(!Array.isArray(accounts)||!accounts.some(a=>a&&a.username===user.username&&a.folder===user.folder&&a.nama===user.nama))return null;
    return {role,folder:user.folder};
  }catch{return null;}
}
let db;
export function firestore(){
  if(db)return db;
  const projectId='apin-web',env=process.env;
  const existing=getApps().find(a=>a.name==='ainex-r71');
  if(existing){if(existing.options.projectId!==projectId)throw Error('PROJECT_MISMATCH');db=getFirestore(existing);return db;}
  let cert;
  if(env.FIREBASE_PROJECT_ID&&env.FIREBASE_CLIENT_EMAIL&&env.FIREBASE_PRIVATE_KEY){
    if(env.FIREBASE_PROJECT_ID!==projectId)throw Error('PROJECT_MISMATCH');
    cert={projectId,clientEmail:env.FIREBASE_CLIENT_EMAIL,privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')};
  }else if(env.FIREBASE_SERVICE_ACCOUNT_JSON){
    cert=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);if(cert.project_id!==projectId)throw Error('PROJECT_MISMATCH');
  }else throw Error('NOT_CONFIGURED');
  const app=initializeApp({credential:firebaseCert(cert),projectId},'ainex-r71');
  db=getFirestore(app);return db;
}
export function visible(p){return p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&p.hidden!==true&&p.public!==false&&!['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&!['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());}
export function safePublic(p){
  const out={};for(const k of ['id','sku','kode','nama','name','brand','subbrand','kategori','category','alias','aliases','varian','variants','deskripsi','description','keunggulan','features','spesifikasi','visual','gambar','image','foto','foto_utama','full_page','catalog_page','harga','price','harga_normal','regular_price','harga_promo','promo_price','stok','stock','availability']){
    if(p[k]!==undefined)out[k]=p[k];
  }
  const contactMessage=productContactMessage(p);if(contactMessage)out.contactMessage=contactMessage;
  // Commercial values may differ by warehouse, variant, promotion or membership.
  // Do not send raw stock tables, wholesale pricing, supplier or internal metadata.
  for(const key of ['harga','price','harga_normal','regular_price','harga_promo','promo_price','stok','stock','availability'])delete out[key];
  return out;
}
export async function deadline(p,ms=5500){let timer;try{return await Promise.race([p,new Promise((_,rej)=>timer=setTimeout(()=>rej(Error('TIMEOUT')),ms))]);}finally{clearTimeout(timer);}}

const clean=q=>String(q||'').normalize('NFKC').toLowerCase().trim().replace(/[?!.]+$/,'');
const has=(q,rx)=>rx.test(q);
const fmt=n=>Number(n).toLocaleString('id-ID');
const rup=n=>'Rp'+fmt(n);
const money=n=>Number.isSafeInteger(n)&&n>=0;
const boundedText=s=>String(s||'').replace(/[\x00-\x1f\x7f<>]/g,' ').slice(0,120);
const finished=s=>['selesai','completed','complete','delivered'].includes(String(s||'').trim().toLowerCase());
const cancelled=s=>['batal','dibatalkan','cancelled','canceled','expired','kedaluwarsa','ditolak','rejected'].includes(String(s||'').trim().toLowerCase());
const open=s=>!!s&&!finished(s)&&!cancelled(s);
const pending=s=>['pending','checkout_created','pending_payment','menunggu pembayaran','menunggu konfirmasi'].includes(String(s||'').trim().toLowerCase());
export function period(q,now=Date.now()){
 q=clean(q);
 const local=new Date(now+7*3600000),y=local.getUTCFullYear(),m=local.getUTCMonth(),d=local.getUTCDate();
 const start=(yy,mm,dd)=>Date.UTC(yy,mm,dd)-7*3600000;
 if(/kemarin|hari lalu/.test(q))return {from:start(y,m,d-1),to:start(y,m,d),label:'kemarin'};
 if(/minggu lalu/.test(q)){const offset=(local.getUTCDay()+6)%7;return {from:start(y,m,d-offset-7),to:start(y,m,d-offset),label:'minggu lalu'};}
 if(/bulan lalu/.test(q))return {from:start(y,m-1,1),to:start(y,m,1),label:'bulan lalu'};
 if(/bulan ini|bulanan/.test(q))return {from:start(y,m,1),to:now+1,label:'bulan ini'};
 if(/minggu ini|mingguan/.test(q))return {from:start(y,m,d-(local.getUTCDay()+6)%7),to:now+1,label:'minggu ini'};
 if(/hari ini|harian/.test(q))return {from:start(y,m,d),to:now+1,label:'hari ini'};
 if(/tahun lalu/.test(q))return {from:start(y-1,0,1),to:start(y,0,1),label:'tahun lalu'};
 if(/tahun ini|tahunan/.test(q))return {from:start(y,0,1),to:now+1,label:'tahun ini'};
 return null;
}
// A request containing two explicit periods must never silently collapse to one.
const periodRx=/\b(?:hari ini|kemarin|minggu ini|minggu lalu|bulan ini|bulan lalu|tahun ini|tahun lalu|harian|mingguan|bulanan|tahunan)\b/g;
export function periodQuestions(question){
 const periods=[...new Set(clean(question).match(periodRx)||[])];
 if(periods.length<2)return null;
 if(periods.length!==2)return [];
 const base=clean(question).replace(periodRx,' ').replace(/\b(?:bandingkan|bandingin|perbandingan|dibandingkan|dibanding|dengan|versus|vs|dan|antara)\b/g,' ').replace(/\s+/g,' ').trim();
 return periods.map(p=>base+' '+p);
}
export function workspaceIntent(text,role){
 const q=clean(text);
 if(!q||/^(buat|bikin|tulis|jelaskan cara|bagaimana cara|cara menghitung|apa itu|pengertian|definisi|contoh|desain)\b/.test(q))return null;
 if(role==='admin'){
  if(/\b(kuota|token ai|biaya ai|pengeluaran ai|pemakaian ai|penggunaan ai)\b/.test(q)||/\b(ainex|ai)\b/.test(q)&&/\b(kesehatan|performa|error|gangguan|keamanan|penyalahgunaan|statistik)\b/.test(q))return 'ai_usage';
  if(/\b(laba|profit|keuntungan|modal produk|margin)\b/.test(q))return 'profit';
  if(/\b(berat|data produk|merchant|kesehatan katalog)\b/.test(q)&&/\b(produk|katalog|merchant)\b/.test(q))return 'catalog_health';
  if(/\b(stok|restock|persediaan)\b/.test(q))return 'inventory';
  if(/\b(voucher|diskon)\b/.test(q)&&/\b(efektif|efektivitas|penggunaan|analisis|aktif|jumlah|potongan)\b/.test(q))return 'voucher_admin';
  if(/\b(mitra|vip)\b/.test(q)&&/\b(aktif|teraktif|ranking|performa|pembelian|analisis|belanja|terbanyak|terbesar|tertinggi)\b/.test(q))return 'partners';
  if(/\b(vip|dokumen|klaim)\b/.test(q)&&/\b(jumlah|ringkasan|pesanan|status|klaim|berapa|total)\b/.test(q))return 'documents';
  if(/\b(?:paling laris|terlaris|paling banyak terjual)\b/.test(q))return 'store_orders';
  if(/\b(omzet|omset|penjualan|terlaris|transaksi|pesanan|order)\b/.test(q)&&/\b(berapa|jumlah|ringkasan|total|analisis|terlaris|belum|status|omzet|omset|penjualan)\b/.test(q))return 'store_orders';
  if(/\b(jumlah|berapa|ringkasan|total)\b/.test(q)&&/\b(produk|katalog)\b/.test(q))return 'catalog';
 }
 if(role==='vip'&&(/\b(restock|stok ulang)\b/.test(q)||/\bproduk\b.*\b(sering|terbanyak|dibeli|pembelian|riwayat)\b/.test(q)||/\briwayat produk\b/.test(q)))return 'partner_restock';
 if(role==='vip'&&/\b(pesanan|order|invoice|klaim|dokumen|pembelian|transaksi)\b/.test(q)&&/\b(saya|sendiri|akun|jumlah|berapa|status|riwayat|ringkasan|belum|total|invoice|terakhir|terbanyak|sering|bulanan)\b/.test(q))return 'documents';
 if(role==='commerce'){
  if(/\b(pesanan|order|pembelian|transaksi)\b/.test(q)&&/\b(saya|akun|riwayat|status|jumlah|berapa|belum|terakhir)\b/.test(q))return 'customer_orders';
  if(/\b(voucher|kupon)\b/.test(q)&&/\b(ada|aktif|tersedia|saya|berlaku|apa|berapa|lihat|cek|bisa|pakai|sisa|hemat|klaim)\b/.test(q))return 'vouchers';
  if(/\b(keranjang|checkout|ongkir)\b/.test(q)&&/\b(saya|berapa|total|cek|hitung|voucher|estimasi|biaya)\b/.test(q))return 'checkout_help';
 }
 return null;
}
export async function customerIdentity(token){
 if(typeof token!=='string'||token.length>8192||!/^\S+$/.test(token))return null;
 try{firestore();const app=getApps().find(a=>a.name==='ainex-r71');const u=await deadline(getAuth(app).verifyIdToken(token,true),4000);
 return u.uid&&u.firebase?.sign_in_provider&&u.firebase.sign_in_provider!=='anonymous'?{role:'commerce',uid:u.uid}:null;}catch{return null;}
}
// A follow-up is interpreted only in a previously selected workspace; its
// text is never trusted for identity, permissions or data. Never replay answers.
export function workspaceQuestion(question,previous,role){
 const q=clean(question),last=clean(previous);
 if(workspaceIntent(q,role)||!last||!workspaceIntent(last,role))return question;
 if(/^(?:kalau |kalo |bagaimana |gimana )?(?:yang )?(?:terakhir|belum selesai|statusnya|jumlahnya|bulan lalu|bulan ini|minggu lalu|minggu ini|kemarin|hari ini)(?: bagaimana| gimana| statusnya| berapa| saja| ya){0,3}$/.test(q)){
  const base=last.replace(/\b(?:hari ini|kemarin|minggu (?:ini|lalu)|bulan (?:ini|lalu)|tahun (?:ini|lalu)|bulanan|yang belum selesai|terakhir)\b/g,' ').trim();
  return (base+' '+q).slice(0,500);
 }
 return question;
}
const LIMIT=500;
function range(query,k,p,numeric=false){
 if(!p)return query;
 return query.where(k,'>=',numeric?p.from:new Date(p.from)).where(k,'<',numeric?p.to:new Date(p.to));
}
function unsupportedPeriod(q,p){return !p&&/\b(?:tanggal|[0-9]+\s+(?:hari|minggu|bulan|tahun)\s+(?:terakhir|lalu)|(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)|tahun\s+20\d{2})\b/.test(q);}
function selectStatus(rows,q){
 if(/\b(?:belum selesai|masih berjalan|belum tuntas|masih aktif)\b/.test(q))return rows.filter(r=>open(r.data.status));
 if(/\b(?:pending|tertunda|menunggu pembayaran|menunggu konfirmasi)\b/.test(q))return rows.filter(r=>pending(r.data.status));
 if(/\b(?:selesai|completed|delivered)\b/.test(q))return rows.filter(r=>finished(r.data.status));
 if(/\b(?:batal|dibatalkan|cancelled)\b/.test(q))return rows.filter(r=>cancelled(r.data.status));
 return rows;
}
function sortRecent(rows,k){return [...rows].sort((a,b)=>(timeOf(b.data,k)||0)-(timeOf(a.data,k)||0));}
function selectedType(q){const claim=/\b(?:klaim|claim)\b/.test(q),order=/\b(?:pesanan|order|pembelian|transaksi|belanja)\b/.test(q);return claim&&!order?'klaim':order&&!claim?'order':null;}

async function readRows(query,cap=LIMIT){
 const snap=await deadline(query.limit(cap+1).get(),6500);
 if(snap.docs.length>cap)throw Error('WORKSPACE_TOO_MANY');
 return snap.docs.map(d=>({id:d.id,data:d.data()}));
}
// Date ranges use the actual field type. If Firestore has not built a
// composite owner/date index, fall back to a bounded owner-only paginated scan.
// Never return a partial count or widen ownership. All other errors fail closed.
async function readScopedRows(query,p,k,numeric=false){
 if(!p)return readRows(query);
 try{return await readRows(range(query,k,p,numeric));}
 catch(e){
  if(![9,'failed-precondition','FAILED_PRECONDITION'].includes(e?.code))throw e;
  const out=[];let cursor=null,scanned=0;
  for(let page=0;page<10;page++){
   const q=cursor?query.startAfter(cursor):query;
   const snap=await deadline(q.limit(200).get(),4000);
   out.push(...scope(snap.docs.map(d=>({id:d.id,data:d.data()})),p,k));
   scanned+=snap.docs.length;
   if(out.length>LIMIT)throw Error('WORKSPACE_TOO_MANY');
   if(snap.docs.length<200)return out;
   cursor=snap.docs.at(-1);
   if(scanned>=2000)throw Error('WORKSPACE_INDEX_REQUIRED');
  }
  throw Error('WORKSPACE_INDEX_REQUIRED');
 }
}
function timeOf(x,k){const n=x[k];return typeof n==='number'?n:n instanceof Date?n.getTime():n?.toMillis?.()??(typeof n==='string'?Date.parse(n):NaN);}
function scope(rows,p,k){return !p?rows:rows.filter(r=>{const t=timeOf(r.data,k);return Number.isFinite(t)&&t>=p.from&&t<p.to;});}
const docsLabel=(p)=>p?'Periode: '+p.label+' (WIB).':'Periode: seluruh dokumen yang tercatat.';
function summaryRows(rows){return '- Pesanan: '+fmt(rows.filter(r=>r.data.type==='order').length)+'\n- Klaim: '+fmt(rows.filter(r=>r.data.type==='klaim').length)+'\n- Dokumen berstatus pending: '+fmt(rows.filter(r=>pending(r.data.status)).length);}
function findId(q){const id=(q.match(/\b(?:invoice|pesanan|order)\s+(?:nomor\s+)?([a-z0-9][a-z0-9_-]{4,119})\b/i)||[])[1];return id&&/\d/.test(id)?id:null;}
function idMatches(id,r){return [r.id,r.data.invoice,r.data.orderNumber,r.data.orderId].some(x=>typeof x==='string'&&x.toLowerCase()===id.toLowerCase());}
function rowStatus(r){return boundedText(r.data.status)||'belum tercatat';}
function amounts(rows,get){const values=rows.map(get),valid=values.filter(money),total=valid.reduce((a,b)=>a+b,0);if(!Number.isSafeInteger(total))throw Error('AMOUNT_INVALID');return {total,known:valid.length,missing:values.length-valid.length};}
function fmtAmount(x){if(x.missing&&!x.known)return 'Belum terverifikasi ('+x.missing+' data nominal tidak valid)';return rup(x.total)+(x.missing?' ('+x.missing+' data nominal belum dapat diverifikasi)':'');}
export async function workspaceSummary(identity,intent,getDb=firestore,question='',now=Date.now()){
 if(!identity||!['admin','vip','commerce'].includes(identity.role))throw Error('FORBIDDEN');
 const role=identity.role,q=clean(question),p=period(q,now);
 const allowed={admin:['catalog','documents','store_orders','inventory','catalog_health','voucher_admin','partners','profit','ai_usage'],vip:['documents','partner_restock'],commerce:['customer_orders','vouchers','checkout_help']};
 if(!allowed[role].includes(intent))throw Error('FORBIDDEN');
 if(role==='vip'&&!/^[a-z0-9][a-z0-9-]{1,64}$/.test(identity.folder||''))throw Error('FORBIDDEN');
 const comparisons=periodQuestions(q);
 if(comparisons){if(comparisons.length!==2)return 'Bandingkan maksimal dua periode yang jelas.';if(!['documents','partner_restock','partners','store_orders','customer_orders','voucher_admin'].includes(intent))return 'Jenis data ini tidak memiliki ringkasan berdasarkan periode.';const [a,b]=await Promise.all(comparisons.map(x=>workspaceSummary(identity,intent,getDb,x,now)));return '**Perbandingan dua periode (WIB)**\n\n'+a+'\n\n'+b;}
 if(unsupportedPeriod(q,p))return 'Periode belum dapat dipastikan. Pilih hari ini, kemarin, minggu ini/lalu, bulan ini/lalu, atau tahun ini/lalu.';
 if(intent==='checkout_help')return 'Agar hasilnya tepat, buka keranjang atau checkout ImamStore. Harga, voucher, ongkir, varian dan gudang dihitung oleh mesin belanja asli. AINEX tidak menghitung ulang atau mengubah transaksi Anda.';
 if(intent==='profit')return 'Laba tercatat berbeda dari omzet. Laporan laba dilindungi oleh akses Admin Profit Intelligence. Buka menu Profit Intelligence untuk analisis laba aktual; AINEX tidak menebak modal, margin atau membuka laporan terenkripsi melalui jalur yang berbeda.';
 if(intent==='store_orders'&&/\b(?:kas|uang masuk|pembayaran diterima|sudah dibayar)\b/.test(q))return 'Data pembayaran diterima belum terhubung ke ledger kas terverifikasi. Nilai pesanan selesai tidak sama dengan kas masuk.';
 const db=getDb();
 if(intent==='catalog'||intent==='inventory'||intent==='catalog_health'){
  const rows=await readRows(db.collection('cms_products'),2000),active=rows.filter(r=>visible(r.data));
  if(intent==='catalog')return '**Ringkasan katalog CMS**\n- Produk tercatat: '+fmt(rows.length)+'\n- Produk publik/aktif: '+fmt(active.length)+'\nSumber: CMS. Bukan stok fisik.';
  if(intent==='catalog_health'){
   const bad=active.filter(({data:x})=>!(Number(x.berat??x.weight??x.berat_gram)>0)&&!(Array.isArray(x.varian)&&x.varian.length&&x.varian.every(v=>Number(v?.berat??v?.weight)>0)));
   const unnamed=active.filter(r=>!String(r.data.nama||r.data.name||'').trim());
   return '**Pemeriksaan katalog aktif**\n- Produk: '+fmt(active.length)+'\n- Perlu cek berat: '+fmt(bad.length)+'\n- Nama kosong: '+fmt(unnamed.length)+'\n'+bad.slice(0,12).map(r=>'- '+boundedText(r.data.nama||r.data.name||r.id)).join('\n')+'\nSumber: CMS; validasi final pengiriman dan Merchant tetap dilakukan pada mesin masing-masing.';
  }
  let low=[],unknown=0;const sku=q.match(/\b[a-z][a-z0-9-]*\d[a-z0-9-]*\b/i)?.[0];const candidates=sku?active.filter(r=>[r.id,r.data.sku,r.data.kode,...String(r.data.nama||r.data.name||'').split(/[^a-zA-Z0-9-]+/)].some(x=>String(x||'').toLowerCase()===sku)):active;
  for(const r of candidates){try{const offers=describeCatalogOffers(r.data,now).offers;for(const o of offers){if(!Number.isSafeInteger(o.quantity)||o.quantity<0){unknown++;continue;}if(sku||o.quantity<=5)low.push({name:boundedText(r.data.nama||r.data.name||r.id),variant:boundedText(o.variantId||''),qty:o.quantity});}}catch{unknown++;}}
  return '**Pemeriksaan stok katalog**\n- '+fmt(low.length)+(sku?' penawaran yang cocok':' penawaran dengan stok 0–5')+'\n- '+fmt(unknown)+' penawaran/data belum terverifikasi\n'+low.slice(0,20).map(x=>'- '+x.name+(x.variant?' ('+x.variant+')':'')+': '+x.qty).join('\n')+'\nStok di atas adalah stok CMS, bukan stok terpisah per gudang. Varian dapat berbagi stok produk. Gunakan sebagai daftar pemeriksaan restock, bukan jumlah pemesanan otomatis.';
 }
 if(intent==='vouchers'||intent==='voucher_admin'){
  const list=await deadline(listVoucherCatalog(db,{now}),5500);
  if(intent==='vouchers'){
   const personal=/\b(saya|akun|sisa|klaim|bisa (?:pakai|gunakan)|untuk (?:saya|keranjang))\b/.test(q);
   if(personal&&!identity.uid)return 'Masuk ke akun ImamStore untuk memeriksa sisa pemakaian voucher Anda.';
   const status=identity.voucherStatus;
   const text=list.slice(0,15).map(v=>{
    const x=status?.[v.code],remaining=Number.isSafeInteger(x?.remaining)&&x.remaining>=0?' — sisa pemakaian '+fmt(x.remaining):personal?' — sisa belum terverifikasi':'';
    return '- '+boundedText(v.name)+' ( '+boundedText(v.code)+' ) — '+boundedText(v.audience||'publik')+'; minimum '+rup(v.minimumSubtotal||0)+remaining+(x?.saved===true?' (tersimpan)':'');
   });
   return '**Voucher aktif ImamStore**\n'+(text.join('\n')||'Belum ada voucher aktif.')+'\n'+(personal&&!status?'Status akun belum dapat diperiksa. ':'')+'Sisa pemakaian bukan jaminan potongan; kelayakan, keanggotaan, minimum transaksi dan kombinasi diperiksa oleh mesin checkout asli.';
  }
  const rows=scope(await readRows(p?db.collection('orders').where('createdAt','>=',new Date(p.from)).where('createdAt','<',new Date(p.to)):db.collection('orders')),p,'createdAt').filter(r=>finished(r.data.status));
  const used=rows.filter(r=>Object.values(r.data.voucherCodes||{}).some(Boolean));
  return '**Ringkasan voucher**\n'+docsLabel(p)+'\n- Voucher aktif: '+fmt(list.length)+'\n- Pesanan selesai dengan voucher: '+fmt(used.length)+' / '+fmt(rows.length)+'\n- Potongan produk/toko tercatat: '+fmtAmount(amounts(used,r=>r.data.totals?.productDiscount))+'\n- Potongan ongkir: '+fmtAmount(amounts(used,r=>r.data.totals?.shippingDiscount))+'\nSumber: katalog voucher dan pesanan selesai; bukan pengukuran kausal efektivitas promosi.';
 }
 if(intent==='documents'||intent==='partner_restock'||intent==='partners'){
  let query=db.collection('invoice');if(role==='vip')query=query.where('vip_folder','==',identity.folder);
  // No private record may ever enter the model context. Keep ownership on the server.
  if(intent==='documents'&&!question){
   const [o,c,pend]=await deadline(Promise.all([query.where('type','==','order').count().get(),query.where('type','==','klaim').count().get(),query.where('status','==','pending').count().get()]));
   return '**Ringkasan dokumen**\n- Pesanan: '+fmt(o.data().count)+'\n- Klaim: '+fmt(c.data().count)+'\n- Dokumen berstatus pending: '+fmt(pend.data().count);
  }
  const id=intent==='documents'?findId(q):null,type=selectedType(q),owns=r=>role!=='vip'||r.data.vip_folder===identity.folder;
  // VIP submit uses numeric created_at (milliseconds). Modern invoice IDs are document IDs.
  if(id){
   let exact;
   if(typeof db.collection('invoice').doc==='function'){
    const snap=await deadline(db.collection('invoice').doc(id.toUpperCase()).get());
    if(snap.exists)exact={id:snap.id,data:snap.data()};
   }
   if(!exact){const found=await readRows(query.where('invoice','==',id.toUpperCase()),5);exact=found.find(r=>idMatches(id,r));}
   if(!exact||!owns(exact)||(type&&exact.data.type!==type))return 'Dokumen tidak ditemukan pada akses akun ini. Periksa kembali nomor invoice.';
   return '**Dokumen '+boundedText(exact.data.invoice||exact.id)+'**\n- Jenis: '+boundedText(exact.data.type)+'\n- Status: '+rowStatus(exact)+'\n- Total tercatat: '+(money(exact.data.total)?rup(exact.data.total):'Belum terverifikasi')+'\nSumber: invoice.';
  }
  const owned=(await readScopedRows(query,p,'created_at',true)).filter(owns);
  const rows=scope(owned,p,'created_at');
  if(intent==='partners'){
   const map=new Map(),byValue=/\b(belanja|nilai|nominal|omzet|pembelian|terbesar|tertinggi)\b/.test(q);
   for(const r of rows){const f=r.data.vip_folder;if(r.data.type!=='order'||cancelled(r.data.status)||typeof f!=='string'||!/^[a-z0-9-]+$/.test(f))continue;
    const x=map.get(f)||{count:0,total:0,missing:0};x.count++;if(money(r.data.total))x.total+=r.data.total;else x.missing++;if(!Number.isSafeInteger(x.total))throw Error('AMOUNT_INVALID');map.set(f,x);}
   if(byValue&&[...map.values()].some(x=>x.missing))return 'Sebagian nominal dokumen belum valid. Peringkat nilai belanja tidak dapat diverifikasi secara lengkap.';
   return '**Aktivitas mitra — '+(byValue?'nilai dokumen pesanan':'jumlah dokumen pesanan')+'**\n'+docsLabel(p)+'\n'+([...map].sort((a,b)=>byValue?b[1].total-a[1].total:b[1].count-a[1].count).slice(0,10).map(([f,n])=>'- '+f+': '+(byValue?rup(n.total):fmt(n.count)+' dokumen')).join('\n')||'Belum ada data.')+'\nTidak termasuk dokumen batal. Nilai pesanan bukan pembayaran diterima.';
  }
  if(intent==='partner_restock'||/\b(?:produk.*(?:sering|terbanyak)|sering.*(?:beli|dibeli))\b/.test(q)){
   // Line items have invoice but no vip_folder; only query after verifying each owning header.
   const headers=rows.filter(r=>r.data.type==='order'&&finished(r.data.status));
   if(headers.length>40)return 'Pilih periode lebih pendek untuk analisis produk yang dibeli (maksimal 40 dokumen selesai per ringkasan).';
   const counts=new Map();
   for(let i=0;i<headers.length;i+=4){
    const group=await Promise.all(headers.slice(i,i+4).map(async h=>({h,lines:await readRows(db.collection('pesanan').where('invoice','==',h.data.invoice||h.id),100)})));
    for(const {h,lines} of group)for(const {data:l} of lines){if(l.invoice!==(h.data.invoice||h.id)||l.type!=='order'||l.nama!==h.data.nama||!money(l.qty)||!l.qty||typeof l.produk!=='string')continue;const key=boundedText(l.produk);counts.set(key,(counts.get(key)||0)+l.qty);}
   }
   return '**Riwayat produk pada pesanan selesai**\n'+docsLabel(p)+'\n'+([...counts].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([name,n])=>'- '+name+': '+fmt(n)+' unit').join('\n')||'Belum ada rincian pembelian terverifikasi.')+'\nIni riwayat pembelian, bukan stok fisik toko Anda. Masukkan stok tersisa untuk merencanakan restock.';
  }
  const selected=selectStatus(type?rows.filter(r=>r.data.type===type):rows,q);
  const recent=sortRecent(selected,'created_at'),last=/\bterakhir\b/.test(q);
  const list=last?recent.slice(0,1):recent.slice(0,8);
  return '**'+(type==='klaim'?'Klaim':type==='order'?'Pesanan':'Dokumen')+' '+(role==='vip'?'akun Anda':'VIP')+'**\n'+docsLabel(p)+'\n'+(type==='klaim'?'- Klaim: '+fmt(selected.length):type==='order'?'- Pesanan: '+fmt(selected.length):summaryRows(selected))+(type==='klaim'?'':'\n- Nilai dokumen pesanan tercatat: '+fmtAmount(amounts(selected.filter(r=>r.data.type==='order'&&!cancelled(r.data.status)),r=>r.data.total)))+(has(q,/riwayat|status|terakhir|belum|pending|tertunda/)?'\n'+(list.map(r=>'- '+boundedText(r.data.invoice||r.id)+' — '+rowStatus(r)).join('\n')||'Tidak ada dokumen yang cocok.'):'')+'\nSumber: invoice; nilai dokumen bukan bukti pembayaran.'+(role==='vip'?' Dokumen tanpa identitas folder tidak termasuk.':'');

 }
 if(intent==='customer_orders'||intent==='store_orders'){
  if(role==='commerce'&&!identity.uid)return 'Masuk ke akun ImamStore terlebih dahulu untuk memeriksa pesanan Anda.';
  let query=db.collection('orders');if(role==='commerce')query=query.where('uid','==',identity.uid);
  const id=role==='commerce'?findId(q):null;
  let all;
  if(id){
   all=await readRows(query.where('orderNumber','==',id.toUpperCase()),5);
   if(!all.length&&typeof db.collection('orders').doc==='function'){const d=await deadline(db.collection('orders').doc(id).get());if(d.exists)all=[{id:d.id,data:d.data()}];}
  }else all=await readScopedRows(query,p,'createdAt');
  const owned=role==='commerce'?all.filter(r=>r.data.uid===identity.uid):all,rows=scope(owned,p,'createdAt');
  if(role==='commerce'){const selected=selectStatus(id?owned.filter(r=>idMatches(id,r)):rows,q),recent=sortRecent(selected,'createdAt'),list=recent.slice(0,/\bterakhir\b/.test(q)?1:10);
   return '**Pesanan akun Anda**\n'+docsLabel(p)+'\n- Jumlah pesanan yang cocok: '+fmt(selected.length)+'\n'+(list.map(r=>'- '+boundedText(r.data.orderNumber||r.id)+' — '+rowStatus(r)).join('\n')||'Belum ada pesanan yang cocok.')+'\nSumber: pesanan ImamStore. Buka menu Pesanan untuk rincian lengkap.';}
  if(/\b(?:status|belum selesai|tertunda|menunggu pembayaran|dibatalkan)\b/.test(q)&&! /\b(?:omzet|omset|penjualan|terlaris)\b/.test(q)){const filtered=selectStatus(rows,q);return '**Status pesanan ImamStore**\n'+docsLabel(p)+'\n- Jumlah pesanan yang cocok: '+fmt(filtered.length)+'\n'+(sortRecent(filtered,'createdAt').slice(0,10).map(r=>'- '+boundedText(r.data.orderNumber||r.id)+' — '+rowStatus(r)).join('\n')||'Tidak ada pesanan yang cocok.')+'\nSumber: orders.';}
  const completed=rows.filter(r=>finished(r.data.status));
  const map=new Map();for(const r of completed)for(const i of Array.isArray(r.data.items)?r.data.items:[]){if(money(i.qty)&&i.productId){const v=map.get(i.productId)||{name:boundedText(i.nama||i.productId),qty:0};v.qty+=i.qty;map.set(i.productId,v);}}
  const revenue=amounts(completed,r=>{const t=r.data.totals;return money(t?.subtotal)&&money(t?.productDiscount)&&t.subtotal>=t.productDiscount?t.subtotal-t.productDiscount:null});
  return '**Ringkasan bisnis ImamStore**\n'+docsLabel(p)+'\n- Pesanan tercatat: '+fmt(rows.length)+'\n- Pesanan selesai: '+fmt(completed.length)+'\n- Menunggu pembayaran/konfirmasi: '+fmt(rows.filter(r=>pending(r.data.status)).length)+'\n- Penjualan produk neto pesanan selesai (tanpa ongkir): '+fmtAmount(revenue)+'\n**Produk terlaris berdasarkan kuantitas**\n'+([...map.values()].sort((a,b)=>b.qty-a.qty).slice(0,10).map(x=>'- '+x.name+': '+fmt(x.qty)+' unit').join('\n')||'Belum ada data.')+'\nSumber: orders, berdasarkan tanggal dibuat dan status selesai saat laporan dibaca. Angka sebelum retur/refund yang belum tercatat, bukan tanggal pembayaran, laba atau laporan kas.';
 }
 throw Error('FORBIDDEN');
}
