/** ImamStore Checkout Security Pro 1.3 — isolated Netlify Function.
 * No direct effect on existing checkout until Stage 1.4 changes its caller.
 * POST {action:'quote',items,voucherCodes}; optional create is explicitly gated.
 * Static /produk.json is bundled from store/produk.json copied by Netlify build.
 */
import catalogSeed from '../../produk.json' with {type:'json'};
import {FieldValue} from 'firebase-admin/firestore';
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {CheckoutQuoteError} from '../lib/checkout-quote.mjs';
import {CheckoutServerError,quoteForUser,createForUser,voucherStatusForUser,recommendVouchersForUser} from '../lib/checkout-order-service.mjs';
import {reportPayment} from '../lib/checkout-expiry.mjs';
import {VoucherWalletError,readVoucherWallet,setVoucherSavedForUser,attachSavedToUsage} from '../lib/checkout-voucher-wallet.mjs';
const ORIGINS=new Set(['https://store.imamsales.com','https://store.imamsalesnine.com']);
const MAX_BODY_BYTES=12_288;
const STAGING_CONTEXTS=new Set(['deploy-preview','branch-deploy']);
const PRODUCTION_FIREBASE_PROJECT='apin-web';
/* Isolated preview guard: a Netlify Deploy Preview must never silently use
 * production Firebase Admin credentials. Read-only and writes both stop until
 * its Firebase project and service-account identity are explicitly separate. */
function isolatedStaging(){
 const project=String(process.env.FIREBASE_PROJECT_ID||'').trim();
 const email=String(process.env.FIREBASE_CLIENT_EMAIL||'').trim();
 return process.env.CHECKOUT_STAGING_ISOLATED==='true'&&
   project.length>0&&project!==PRODUCTION_FIREBASE_PROJECT&&
   email.endsWith('@'+project+'.iam.gserviceaccount.com');
}
function previewMode(){return STAGING_CONTEXTS.has(process.env.CONTEXT||'')}
function previewOriginAllowed(origin,request){
 if(!previewMode()||!isolatedStaging()||!origin)return false;
 try{
  const input=new URL(origin),target=new URL(request.url);
  return input.origin===target.origin&&input.protocol==='https:'&&
   input.hostname.endsWith('.netlify.app');
 }catch{return false}
}
// Per-instance best-effort throttle; durable 6-per-10min create limit lives in Firestore.
const QUOTE_THROTTLE=new Map();
function quoteAllowed(uid,recommendation=false){
 const now=Date.now();let slot=QUOTE_THROTTLE.get(uid);
 if(!slot||now-slot.start>=60_000){slot={start:now,count:0};QUOTE_THROTTLE.set(uid,slot)}
 if(recommendation){slot.recommendations=(slot.recommendations||0)+1;if(slot.recommendations>3)return false}
 slot.count++;
 if(QUOTE_THROTTLE.size>2000){for(const [k,v] of QUOTE_THROTTLE){if(now-v.start>=60_000)QUOTE_THROTTLE.delete(k)}
  if(QUOTE_THROTTLE.size>2000)QUOTE_THROTTLE.clear()}
 return slot.count<=40;
}
const MESSAGES={
 AUTH_REQUIRED:'Silakan masuk menggunakan akun pelanggan.',
 REPORT_INVALID:'Nomor pesanan tidak valid.',
 ORDER_NOT_FOUND:'Pesanan tidak ditemukan pada akun ini.',
 RESERVATION_MISSING:'Pesanan tidak memiliki reservasi aktif.',
 ORDER_NOT_PENDING:'Pesanan sudah tidak menunggu pembayaran.',
 RESERVATION_EXPIRED:'Waktu pembayaran telah berakhir. Hubungi admin untuk pemeriksaan transfer.',
 PAYMENT_ALREADY_REPORTED:'Laporan pembayaran untuk pesanan ini sudah diterima.',
 REQUEST_SHAPE_INVALID:'Data permintaan checkout tidak sesuai.',
 REQUEST_ID_REUSED:'Permintaan ini sudah pernah digunakan untuk pesanan lain.',
 PRODUCT_UNAVAILABLE:'Produk tidak tersedia atau sudah dinonaktifkan.',
 VARIANT_NOT_FOUND:'Varian sudah berubah. Pilih varian kembali.',
 VARIANT_ID_REQUIRED:'Varian belum memiliki identitas resmi. Hubungi admin toko.',
 STOCK_UNVERIFIED:'Stok produk belum dapat dikonfirmasi. Hubungi admin.',
 STOCK_INSUFFICIENT:'Stok tidak mencukupi. Perbarui jumlah pesanan.',
 VOUCHER_USAGE_UNVERIFIED:'Hak voucher belum dapat diverifikasi.',
 WALLET_UNAVAILABLE:'Voucher belum dapat disimpan. Silakan coba lagi.',
 VOUCHER_WALLET_NOT_READY:'Simpan voucher belum tersedia. Silakan coba kembali.',
 VOUCHER_LEDGER_NOT_READY:'Pemeriksaan riwayat voucher belum siap. Coba tanpa voucher.',
 VOUCHER_HISTORY_UNAVAILABLE:'Riwayat voucher sedang tidak tersedia. Coba kembali.',
 VOUCHER_HISTORY_TOO_LARGE:'Riwayat voucher akun perlu ditinjau admin.',
 VOUCHER_ALREADY_USED:'Voucher sudah pernah dipakai akun ini.',
 VOUCHER_RESERVED:'Semua jatah voucher sedang digunakan pada pesanan aktif.',
 VOUCHER_LIMIT_REACHED:'Jatah voucher untuk promo ini sudah habis.',
 VOUCHER_UNAVAILABLE:'Voucher tidak tersedia untuk pesanan ini.',
 VOUCHER_EXPIRED:'Voucher sudah berakhir.',
 VOUCHER_MINIMUM_NOT_MET:'Minimal pembelian voucher belum terpenuhi.',
 VOUCHER_FOLLOW_REQUIRED:'Ikuti ImamStore untuk menggunakan voucher khusus pengikut.',
 VOUCHER_MEMBER_REQUIRED:'Voucher eksklusif memerlukan membership ImamStore aktif.',
 VOUCHER_FOLLOW_POLICY_INVALID:'Ketentuan voucher toko tidak sesuai.',
 VOUCHER_COMBINATION_FORBIDDEN:'Kombinasi voucher ini tidak tersedia.',
 VOUCHER_DUPLICATE:'Satu voucher tidak dapat digunakan dua kali.',
 ORDER_RATE_LIMITED:'Terlalu banyak permintaan. Coba kembali nanti.',
 ORDER_ALREADY_CLOSED:'Pesanan ini sudah dibatalkan atau kedaluwarsa. Buat pesanan baru.',
 REQUEST_ID_INVALID:'ID permintaan tidak valid.',
 QUOTE_HASH_REQUIRED:'Konfirmasi harga server belum lengkap. Buka kembali checkout.',
 QUOTE_CHANGED:'Harga, varian, atau voucher berubah. Perbarui ringkasan dan coba lagi.',
 LINE_COUNT_INVALID:'Maksimal 10 jenis produk per pesanan.',
 CUSTOMER_INVALID:'Alamat dan data penerima perlu diperiksa.',
 SHIPPING_INVALID:'Pilihan ekspedisi atau catatan tidak sesuai.',
 SHIPPING_QUOTE_REQUIRED:'Pilih pengiriman dan periksa total pembayaran terlebih dahulu.',
 SHIPPING_QUOTE_EXPIRED:'Tarif pengiriman sudah berubah atau melewati batas waktu. Periksa lagi tarifnya.',
 SHIPPING_QUOTE_INVALID:'Tarif pengiriman tidak dapat diverifikasi. Periksa kembali pilihan kurir.',
 SHIPPING_QUOTE_MISMATCH:'Tarif atau isi pesanan berubah. Pilih kurir kembali.',
 SHIPPING_COURIER_MISMATCH:'Pilihan kurir berubah. Pilih pengiriman kembali.',
 SHIPPING_PARCEL_CHANGED:'Berat atau ukuran produk berubah. Periksa kembali ongkir.',
 SHIPPING_INSURANCE_MISMATCH:'Biaya perlindungan pengiriman berubah. Pilih kurir kembali.',
 SHIPPING_FINAL_NOT_ENABLED:'Pengiriman otomatis belum dapat digunakan untuk pesanan ini.',
 SHIPPING_PROVIDER_UNAVAILABLE:'Tarif pengiriman belum dapat diperiksa. Coba beberapa saat lagi.',
 SHIPPING_WAREHOUSE_REQUIRED:'Gudang pengiriman salah satu produk belum dipilih. Hubungi toko.',
 SHIPPING_WAREHOUSE_UNAVAILABLE:'Gudang produk sedang tidak melayani pengiriman. Hubungi toko.',
 SHIPPING_GROUPS_INVALID:'Data paket pengiriman belum sesuai. Hubungi toko.',
 SHIPPING_NO_SERVICE:'J&T/JNE belum tersedia untuk salah satu paket.',
 SHIPPING_SERVICE_NOT_ALLOWED:'Pilihan jasa pengiriman berubah. Pilih kembali.',
 SHIPPING_TOO_MANY_WAREHOUSES:'Jumlah pengiriman terlalu banyak untuk satu pesanan.',
};
function respond(status,obj,origin=''){
 const h=new Headers({'Content-Type':'application/json; charset=utf-8',
  'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(ORIGINS.has(origin)||(previewMode()&&isolatedStaging()&&origin.startsWith('https://')&&origin.endsWith('.netlify.app'))){
  h.set('Access-Control-Allow-Origin',origin);
  h.set('Access-Control-Allow-Methods','POST, OPTIONS');
  h.set('Access-Control-Allow-Headers','Authorization, Content-Type');
 }
 return new Response(status===204?null:JSON.stringify(obj),{status,headers:h});
}
export default async function handler(request,context){
 const origin=request.headers.get('origin')||'';
 if(previewMode()&&!isolatedStaging())
  return respond(503,{success:false,code:'STAGING_NOT_ISOLATED'},origin);
 if(origin&&!ORIGINS.has(origin)&&!previewOriginAllowed(origin,request))
  return respond(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return respond(204,null,origin);
 if(request.method!=='POST')return respond(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))
  return respond(415,{success:false,code:'JSON_REQUIRED'},origin);
 const bearer=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')||'');
 if(!bearer)return respond(401,{success:false,code:'AUTH_REQUIRED',message:MESSAGES.AUTH_REQUIRED},origin);
 if(Number(request.headers.get('content-length')||0)>MAX_BODY_BYTES)
  return respond(413,{success:false,code:'REQUEST_TOO_LARGE'},origin);
 let body;
 try{
  const raw=await request.text();
  if(Buffer.byteLength(raw,'utf8')>MAX_BODY_BYTES)
   return respond(413,{success:false,code:'REQUEST_TOO_LARGE'},origin);
  body=JSON.parse(raw);
 }catch{return respond(400,{success:false,code:'INVALID_JSON'},origin)}
 try{
  const {auth,db}=getPresenceFirebase();
  let decoded;
  try{decoded=await auth.verifyIdToken(bearer[1],true)}
  catch{return respond(401,{success:false,code:'SESSION_INVALID',message:'Sesi habis. Masuk kembali.'},origin)}
  if(!decoded?.uid||decoded.firebase?.sign_in_provider==='anonymous')
   return respond(403,{success:false,code:'CUSTOMER_REQUIRED',message:MESSAGES.AUTH_REQUIRED},origin);
  const args={db,seedCatalog:catalogSeed,uid:decoded.uid,body,
   voucherLedgerReady:process.env.CHECKOUT_VOUCHER_LEDGER_READY==='true'};
  if(body?.action==='voucher_status'){
   if(!body||Object.keys(body).sort().join(',')!=='action')
    return respond(400,{success:false,code:'REQUEST_SHAPE_INVALID'},origin);
   if(!quoteAllowed(decoded.uid))return respond(429,{success:false,code:'QUOTE_RATE_LIMITED'},origin);
   const data=await voucherStatusForUser(args);
   const wallet=await readVoucherWallet({db,uid:decoded.uid,codes:Object.keys(data.vouchers)});
   return respond(200,{success:true,...data,vouchers:attachSavedToUsage(data.vouchers,wallet)},origin);
  }
  if(body?.action==='voucher_save'||body?.action==='voucher_unsave'){
   if(process.env.CHECKOUT_SECURITY_WRITE_ENABLED!=='true')
    return respond(503,{success:false,code:'VOUCHER_WALLET_NOT_READY',message:'Simpan voucher belum tersedia. Silakan coba kembali.'},origin);
   if(!body||Object.keys(body).sort().join(',')!=='action,code'||typeof body.code!=='string')
    return respond(400,{success:false,code:'REQUEST_SHAPE_INVALID'},origin);
   if(!quoteAllowed(decoded.uid))return respond(429,{success:false,code:'QUOTE_RATE_LIMITED'},origin);
   const saved=await setVoucherSavedForUser({db,uid:decoded.uid,code:body.code,saved:body.action==='voucher_save'});
   return respond(200,{success:true,...saved},origin);
  }
  if(body?.action==='recommend_vouchers'){
   // Production only; do not inherit the build-only CONTEXT check for this new action.
   if(context?.deploy?.context!=='production')return respond(503,{success:false,code:'RECOMMENDATION_UNAVAILABLE'},origin);
   if(!quoteAllowed(decoded.uid,true))return respond(429,{success:false,code:'QUOTE_RATE_LIMITED'},origin);
   const data=await recommendVouchersForUser(args);
   return respond(200,{success:true,...data},origin);
  }
  if(body?.action==='quote'){
   if(!quoteAllowed(decoded.uid))return respond(429,{success:false,code:'QUOTE_RATE_LIMITED',message:'Terlalu banyak permintaan harga. Coba kembali.'},origin);
   const data=await quoteForUser(args);
   return respond(200,{success:true,...data},origin);
  }
  if(body?.action==='report_payment'){
   if(process.env.CHECKOUT_SECURITY_WRITE_ENABLED!=='true')
    return respond(503,{success:false,code:'ORDER_WRITE_NOT_ACTIVATED'},origin);
   if(!body||Object.keys(body).sort().join(',')!=='action,orderId')
    return respond(400,{success:false,code:'REQUEST_SHAPE_INVALID'},origin);
   const data=await reportPayment({db,uid:decoded.uid,orderId:body.orderId,
    serverTimestamp:()=>FieldValue.serverTimestamp()});
   return respond(200,{success:true,...data},origin);
  }
  if(body?.action==='create'){
   // Default OFF — do NOT activate until Rules cutover and Stage 1.4 client integration.
   if(process.env.CHECKOUT_SECURITY_WRITE_ENABLED!=='true')
    return respond(503,{success:false,code:'ORDER_WRITE_NOT_ACTIVATED',
     message:'Pembuatan pesanan aman belum diaktifkan.'},origin);
   const data=await createForUser({...args,expiryEnabled:process.env.CHECKOUT_STOCK_EXPIRY_ENABLED==='true',
    serverTimestamp:()=>FieldValue.serverTimestamp()});
   return respond(200,{success:true,...data},origin);
  }
  return respond(400,{success:false,code:'ACTION_INVALID'},origin);
 }catch(err){
  if(err instanceof VoucherWalletError||err instanceof CheckoutQuoteError||err instanceof CheckoutServerError||String(err?.code||'').startsWith('REPORT_')||
   ['ORDER_NOT_FOUND','RESERVATION_MISSING','ORDER_NOT_PENDING','RESERVATION_EXPIRED','PAYMENT_ALREADY_REPORTED'].includes(err?.code)){
   const code=err.code||'CHECKOUT_INVALID',status=(err instanceof CheckoutServerError||err instanceof VoucherWalletError)?err.status:400;
   return respond(status,{success:false,code,message:MESSAGES[code]||'Data checkout perlu diperiksa kembali.'},origin);
  }
  console.error('[checkout security]',String(err?.code||err?.name||'INTERNAL').slice(0,60));
  return respond(503,{success:false,code:'CHECKOUT_UNAVAILABLE',
   message:'Layanan checkout belum tersedia. Coba kembali.'},origin);
 }
}
