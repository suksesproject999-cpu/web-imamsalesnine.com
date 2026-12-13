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
  const out={};for(const k of ['id','sku','kode','nama','name','brand','subbrand','kategori','category','alias','aliases','varian','variants','deskripsi','description','keunggulan','features','spesifikasi','visual','gambar','image','foto','foto_utama','full_page','catalog_page','whatsapp','harga','price','harga_normal','regular_price','harga_promo','promo_price','stok','stock','availability']){
    if(p[k]!==undefined)out[k]=p[k];
  }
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
const finished=s=>['selesai','completed','complete','delivered'].includes(String(s||'').toLowerCase());
const pending=s=>['pending','checkout_created','pending_payment','menunggu pembayaran','menunggu konfirmasi'].includes(String(s||'').toLowerCase());
function period(q,now){
 const local=new Date(now+7*3600000),y=local.getUTCFullYear(),m=local.getUTCMonth(),d=local.getUTCDate();
 const start=(yy,mm,dd)=>Date.UTC(yy,mm,dd)-7*3600000;
 if(/bulan lalu/.test(q))return {from:start(y,m-1,1),to:start(y,m,1),label:'bulan lalu'};
 if(/bulan ini|bulanan/.test(q))return {from:start(y,m,1),to:now+1,label:'bulan ini'};
 if(/minggu ini/.test(q))return {from:start(y,m,d-(local.getUTCDay()+6)%7),to:now+1,label:'minggu ini'};
 if(/hari ini/.test(q))return {from:start(y,m,d),to:now+1,label:'hari ini'};
 if(/tahun ini/.test(q))return {from:start(y,0,1),to:now+1,label:'tahun ini'};
 return null;
}
export function workspaceIntent(text,role){
 const q=clean(text);
 if(!q||/^(buat|bikin|tulis|jelaskan cara|bagaimana cara|contoh|desain)\b/.test(q))return null;
 if(role==='admin'){
  if(/\b(kuota|token ai|biaya ai|pengeluaran ai|pemakaian ai|penggunaan ai)\b/.test(q))return 'ai_usage';
  if(/\b(laba|profit|keuntungan|modal produk|margin)\b/.test(q))return 'profit';
  if(/\b(berat|data produk|merchant|kesehatan katalog)\b/.test(q)&&/\b(produk|katalog|merchant)\b/.test(q))return 'catalog_health';
  if(/\b(stok|restock|persediaan)\b/.test(q))return 'inventory';
  if(/\b(voucher|diskon)\b/.test(q)&&/\b(efektif|efektivitas|penggunaan|analisis|aktif|jumlah|potongan)\b/.test(q))return 'voucher_admin';
  if(/\b(mitra|vip)\b/.test(q)&&/\b(aktif|teraktif|ranking|performa|pembelian|analisis)\b/.test(q))return 'partners';
  if(/\b(vip|dokumen|klaim)\b/.test(q)&&/\b(jumlah|ringkasan|pesanan|status|klaim|berapa|total)\b/.test(q))return 'documents';
  if(/\b(omzet|omset|penjualan|terlaris|transaksi|pesanan|order)\b/.test(q)&&/\b(berapa|jumlah|ringkasan|total|analisis|terlaris|belum|status|omzet|omset|penjualan)\b/.test(q))return 'store_orders';
  if(/\b(jumlah|berapa|ringkasan|total)\b/.test(q)&&/\b(produk|katalog)\b/.test(q))return 'catalog';
 }
 if(role==='vip'&&/\b(pesanan|order|invoice|klaim|dokumen|pembelian|transaksi)\b/.test(q)&&/\b(saya|sendiri|akun|jumlah|berapa|status|riwayat|ringkasan|belum|total|invoice)\b/.test(q))return 'documents';
 if(role==='vip'&&/\b(restock|stok ulang)\b/.test(q))return 'partner_restock';
 if(role==='commerce'){
  if(/\b(pesanan|order|pembelian|transaksi)\b/.test(q)&&/\b(saya|akun|riwayat|status|jumlah|berapa|belum)\b/.test(q))return 'customer_orders';
  if(/\b(voucher|kupon)\b/.test(q)&&/\b(ada|aktif|tersedia|saya|berlaku|apa|berapa|lihat|cek)\b/.test(q))return 'vouchers';
  if(/\b(keranjang|checkout|ongkir)\b/.test(q)&&/\b(saya|berapa|total|cek|hitung|voucher)\b/.test(q))return 'checkout_help';
 }
 return null;
}
export async function customerIdentity(token){
 if(typeof token!=='string'||token.length>8192||!/^\S+$/.test(token))return null;
 try{firestore();const app=getApps().find(a=>a.name==='ainex-r71');const u=await deadline(getAuth(app).verifyIdToken(token,true),4000);
 return u.uid&&u.firebase?.sign_in_provider&&u.firebase.sign_in_provider!=='anonymous'?{role:'commerce',uid:u.uid}:null;}catch{return null;}
}
const LIMIT=500;
async function readRows(query,cap=LIMIT){
 const snap=await deadline(query.limit(cap+1).get(),6500);
 if(snap.docs.length>cap)throw Error('WORKSPACE_TOO_MANY');
 return snap.docs.map(d=>({id:d.id,data:d.data()}));
}
function timeOf(x,k){const n=x[k];return typeof n==='number'?n:n instanceof Date?n.getTime():n?.toMillis?.()??(typeof n==='string'?Date.parse(n):NaN);}
function scope(rows,p,k){return !p?rows:rows.filter(r=>{const t=timeOf(r.data,k);return Number.isFinite(t)&&t>=p.from&&t<p.to;});}
const docsLabel=(p)=>p?'Periode: '+p.label+' (WIB).':'Periode: seluruh dokumen yang tercatat.';
function summaryRows(rows){return '- Pesanan: '+fmt(rows.filter(r=>r.data.type==='order').length)+'\n- Klaim: '+fmt(rows.filter(r=>r.data.type==='klaim').length)+'\n- Dokumen berstatus pending: '+fmt(rows.filter(r=>pending(r.data.status)).length);}
function findId(q){const id=(q.match(/\b(?:invoice|pesanan|order)\s+(?:nomor\s+)?([a-z0-9][a-z0-9_-]{4,119})\b/i)||[])[1];return id&&/\d/.test(id)?id:null;}
function idMatches(id,r){return [r.id,r.data.invoice,r.data.orderNumber,r.data.orderId].some(x=>typeof x==='string'&&x.toLowerCase()===id.toLowerCase());}
function rowStatus(r){return boundedText(r.data.status)||'belum tercatat';}
function amounts(rows,get){const values=rows.map(get),valid=values.filter(money);return {total:valid.reduce((a,b)=>a+b,0),known:valid.length,missing:values.length-valid.length};}
function fmtAmount(x){return rup(x.total)+(x.missing?' ('+x.missing+' data nominal belum dapat diverifikasi)':'');}
export async function workspaceSummary(identity,intent,getDb=firestore,question='',now=Date.now()){
 if(!identity||!['admin','vip','commerce'].includes(identity.role))throw Error('FORBIDDEN');
 const role=identity.role,q=clean(question),p=period(q,now);
 const allowed={admin:['catalog','documents','store_orders','inventory','catalog_health','voucher_admin','partners','profit','ai_usage'],vip:['documents','partner_restock'],commerce:['customer_orders','vouchers','checkout_help']};
 if(!allowed[role].includes(intent))throw Error('FORBIDDEN');
 if(role==='vip'&&!/^[a-z0-9][a-z0-9-]{1,64}$/.test(identity.folder||''))throw Error('FORBIDDEN');
 if(intent==='checkout_help')return 'Agar hasilnya tepat, buka keranjang atau checkout ImamStore. Harga, voucher, ongkir, varian dan gudang dihitung oleh mesin belanja asli. AINEX tidak menghitung ulang atau mengubah transaksi Anda.';
 if(intent==='profit')return 'Laba tercatat berbeda dari omzet. Laporan laba dilindungi oleh akses Admin Profit Intelligence. Buka menu Profit Intelligence untuk analisis laba aktual; AINEX tidak menebak modal, margin atau membuka laporan terenkripsi melalui jalur yang berbeda.';
 const db=getDb();
 if(intent==='catalog'||intent==='inventory'||intent==='catalog_health'){
  const rows=await readRows(db.collection('cms_products'),2000),active=rows.filter(r=>visible(r.data));
  if(intent==='catalog')return '**Ringkasan katalog CMS**\n- Produk tercatat: '+fmt(rows.length)+'\n- Produk publik/aktif: '+fmt(active.length)+'\nSumber: CMS. Bukan stok fisik.';
  if(intent==='catalog_health'){
   const bad=active.filter(({data:x})=>!(Number(x.berat??x.weight??x.berat_gram)>0)&&!(Array.isArray(x.varian)&&x.varian.length&&x.varian.every(v=>Number(v?.berat??v?.weight)>0)));
   const unnamed=active.filter(r=>!String(r.data.nama||r.data.name||'').trim());
   return '**Pemeriksaan katalog aktif**\n- Produk: '+fmt(active.length)+'\n- Perlu cek berat: '+fmt(bad.length)+'\n- Nama kosong: '+fmt(unnamed.length)+'\n'+bad.slice(0,12).map(r=>'- '+boundedText(r.data.nama||r.data.name||r.id)).join('\n')+'\nSumber: CMS; validasi final pengiriman dan Merchant tetap dilakukan pada mesin masing-masing.';
  }
  let low=[],unknown=0;const sku=q.match(/\b[a-z][a-z0-9-]*\d[a-z0-9-]*\b/i)?.[0];const candidates=sku?active.filter(r=>[r.id,r.data.sku,r.data.kode].some(x=>String(x||'').toLowerCase()===sku)):active;
  for(const r of candidates){try{const offers=describeCatalogOffers(r.data,now).offers;for(const o of offers){if(!Number.isSafeInteger(o.quantity)||o.quantity<0){unknown++;continue;}if(sku||o.quantity<=5)low.push({name:boundedText(r.data.nama||r.data.name||r.id),variant:boundedText(o.variantId||''),qty:o.quantity});}}catch{unknown++;}}
  return '**Pemeriksaan stok katalog**\n- '+fmt(low.length)+(sku?' penawaran yang cocok':' penawaran dengan stok 0–5')+'\n- '+fmt(unknown)+' penawaran/data belum terverifikasi\n'+low.slice(0,20).map(x=>'- '+x.name+(x.variant?' ('+x.variant+')':'')+': '+x.qty).join('\n')+'\nStok di atas adalah stok CMS, bukan stok terpisah per gudang. Varian dapat berbagi stok produk. Gunakan sebagai daftar pemeriksaan restock, bukan jumlah pemesanan otomatis.';
 }
 if(intent==='vouchers'||intent==='voucher_admin'){
  const list=await deadline(listVoucherCatalog(db,{now}),5500);
  if(intent==='vouchers')return '**Voucher aktif ImamStore**\n'+(list.length?list.slice(0,15).map(v=>'- '+boundedText(v.name)+' — '+boundedText(v.audience||'publik')+'; minimum '+rup(v.minimumSubtotal||0)).join('\n'):'Belum ada voucher aktif.')+'\nKelayakan pribadi, klaim dan kombinasi voucher dihitung di checkout.';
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
  const all=await readRows(query),owned=role==='vip'?all.filter(r=>r.data.vip_folder===identity.folder):all,rows=scope(owned,p,'created_at');
  if(intent==='partners'){const map=new Map();for(const r of rows){const f=r.data.vip_folder;if(r.data.type==='order'&&typeof f==='string'&&/^[a-z0-9-]+$/.test(f))map.set(f,(map.get(f)||0)+1);}
   return '**Aktivitas mitra berdasarkan dokumen pesanan**\n'+docsLabel(p)+'\n'+([...map].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([f,n])=>'- '+f+': '+fmt(n)+' dokumen').join('\n')||'Belum ada dokumen dengan identitas mitra.')+'\nBukan peringkat omzet atau pembayaran.';}
  if(intent==='partner_restock')return '**Perencanaan restock mitra**\n'+summaryRows(rows)+'\nAINEX belum mengetahui stok fisik di toko Anda. Sebutkan produk yang hampir habis atau stok yang tersisa agar saya dapat menyarankan katalog tanpa mengasumsikan stok.';
  const id=findId(q);if(id&&!['status','berapa','jumlah','bulan','belum','selesai','pending','terakhir','aktif','terdaftar'].includes(id)){
   const row=owned.find(r=>idMatches(id,r));if(!row)return 'Dokumen tidak ditemukan pada akses akun ini. Periksa kembali nomor invoice.';
   return '**Dokumen '+boundedText(row.data.invoice||row.id)+'**\n- Jenis: '+boundedText(row.data.type)+'\n- Status: '+rowStatus(row)+'\n- Total tercatat: '+(money(row.data.total)?rup(row.data.total):'Belum terverifikasi')+'\nSumber: invoice.';
  }
  return '**Ringkasan '+(role==='vip'?'dokumen akun Anda':'dokumen VIP')+'**\n'+docsLabel(p)+'\n'+summaryRows(rows)+'\n- Nilai dokumen pesanan tercatat: '+fmtAmount(amounts(rows.filter(r=>r.data.type==='order'&&!['batal','cancelled','canceled'].includes(String(r.data.status).toLowerCase())),r=>r.data.total))+(has(q,/riwayat|status|terakhir|belum/)?'\n'+rows.filter(r=>!/belum/.test(q)||pending(r.data.status)).sort((a,b)=>(timeOf(b.data,'created_at')||0)-(timeOf(a.data,'created_at')||0)).slice(0,8).map(r=>'- '+boundedText(r.data.invoice||r.id)+' — '+rowStatus(r)).join('\n'):'')+'\nSumber: invoice; nilai dokumen bukan bukti pembayaran.'+(role==='vip'?' Dokumen lama tanpa identitas folder tidak termasuk.':'');
 }
 if(intent==='customer_orders'||intent==='store_orders'){
  if(role==='commerce'&&!identity.uid)return 'Masuk ke akun ImamStore terlebih dahulu untuk memeriksa pesanan Anda.';
  let query=db.collection('orders');if(role==='commerce')query=query.where('uid','==',identity.uid);else if(p)query=query.where('createdAt','>=',new Date(p.from)).where('createdAt','<',new Date(p.to));
  const all=await readRows(query),owned=role==='commerce'?all.filter(r=>r.data.uid===identity.uid):all,rows=scope(owned,p,'createdAt');
  if(role==='commerce'){const id=findId(q),selected=id?owned.filter(r=>idMatches(id,r)):rows;return '**Pesanan akun Anda**\n'+docsLabel(p)+'\n'+(selected.sort((a,b)=>(timeOf(b.data,'createdAt')||0)-(timeOf(a.data,'createdAt')||0)).slice(0,10).map(r=>'- '+boundedText(r.data.orderNumber||r.id)+' — '+rowStatus(r)).join('\n')||'Belum ada pesanan yang cocok.')+'\nSumber: pesanan ImamStore. Buka menu Pesanan untuk rincian lengkap.';}
  const completed=rows.filter(r=>finished(r.data.status));
  const map=new Map();for(const r of completed)for(const i of Array.isArray(r.data.items)?r.data.items:[]){if(money(i.qty)&&i.productId){const v=map.get(i.productId)||{name:boundedText(i.nama||i.productId),qty:0};v.qty+=i.qty;map.set(i.productId,v);}}
  const revenue=amounts(completed,r=>{const t=r.data.totals;return money(t?.subtotal)&&money(t?.productDiscount)&&t.subtotal>=t.productDiscount?t.subtotal-t.productDiscount:null});
  return '**Ringkasan bisnis ImamStore**\n'+docsLabel(p)+'\n- Pesanan tercatat: '+fmt(rows.length)+'\n- Pesanan selesai: '+fmt(completed.length)+'\n- Menunggu pembayaran/konfirmasi: '+fmt(rows.filter(r=>pending(r.data.status)).length)+'\n- Penjualan produk neto pesanan selesai (tanpa ongkir): '+fmtAmount(revenue)+'\n**Produk terlaris berdasarkan kuantitas**\n'+([...map.values()].sort((a,b)=>b.qty-a.qty).slice(0,10).map(x=>'- '+x.name+': '+fmt(x.qty)+' unit').join('\n')||'Belum ada data.')+'\nSumber: orders; bukan laba atau laporan kas.';
 }
 throw Error('FORBIDDEN');
}
