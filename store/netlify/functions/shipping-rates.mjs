/** Authenticated courier quote endpoint. Does not create an order or accept payment.
 * The order endpoint separately verifies the signed token when final shipping is enabled.
 */
import catalogSeed from '../../produk.json' with {type:'json'};
import {createHash} from 'node:crypto';
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {quoteForUser} from '../lib/checkout-order-service.mjs';
import {ShippingError,parcelItems,biteshipRates,shippingTotals,signOption} from '../lib/shipping-quote.mjs';
const ORIGINS=new Set(['https://store.imamsales.com','https://store.imamsalesnine.com']);
const STAGING=new Set(['deploy-preview','branch-deploy']);
function isolatedStaging(){const project=String(process.env.FIREBASE_PROJECT_ID||'').trim();
 const email=String(process.env.FIREBASE_CLIENT_EMAIL||'').trim();
 return process.env.CHECKOUT_STAGING_ISOLATED==='true' && project && project!=='apin-web' &&
  email.endsWith('@'+project+'.iam.gserviceaccount.com');}
function previewOriginAllowed(origin,request){
 if(!STAGING.has(process.env.CONTEXT||'')||!isolatedStaging())return false;
 try{const a=new URL(origin),b=new URL(request.url);return a.origin===b.origin&&
  a.protocol==='https:'&&a.hostname.endsWith('.netlify.app');}catch{return false}
}
const WINDOW=new Map();
function reply(status,data,origin=''){
 const h={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff','vary':'Origin'};
 if(ORIGINS.has(origin)||(STAGING.has(process.env.CONTEXT||'')&&isolatedStaging()&&origin.endsWith('.netlify.app'))){h['access-control-allow-origin']=origin;h['access-control-allow-headers']='Authorization, Content-Type';h['access-control-allow-methods']='POST, OPTIONS'}
 return new Response(status===204?null:JSON.stringify(data),{status,headers:h});
}
export default async function handler(request){
 const origin=request.headers.get('origin')||'';
 if(STAGING.has(process.env.CONTEXT||'')&&!isolatedStaging())return reply(503,{success:false,code:'SHIPPING_STAGING_DISABLED'},origin);
 if(origin&&!ORIGINS.has(origin)&&!previewOriginAllowed(origin,request))return reply(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return reply(204,null,origin);
 if(request.method!=='POST')return reply(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 if(process.env.IMAMSTORE_SHIPPING_RATES_ENABLED!=='true')
  return reply(503,{success:false,code:'SHIPPING_PREVIEW_DISABLED',message:'Pilihan pengiriman otomatis sedang disiapkan toko.'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,{success:false,code:'JSON_REQUIRED'},origin);
 const bearer=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')||'');
 if(!bearer)return reply(401,{success:false,code:'AUTH_REQUIRED',message:'Silakan masuk untuk melihat tarif pengiriman.'},origin);
 let body;
 try{const raw=await request.text();if(Buffer.byteLength(raw)>5000)throw Error();body=JSON.parse(raw)}catch{return reply(400,{success:false,code:'INVALID_REQUEST'},origin)}
 if(!body||Object.keys(body).some(x=>!['items','voucherCodes','destinationPostal'].includes(x))||
    !/^\d{5}$/.test(String(body.destinationPostal||'')))return reply(400,{success:false,code:'DESTINATION_REQUIRED'},origin);
 try{
  const {auth,db}=getPresenceFirebase();
  const session=await auth.verifyIdToken(bearer[1],true);
  if(!session?.uid||session.firebase?.sign_in_provider==='anonymous')return reply(403,{success:false,code:'CUSTOMER_REQUIRED'},origin);
  const now=Date.now(),counter=WINDOW.get(session.uid)||{start:now,count:0};
  if(now-counter.start>60000){counter.start=now;counter.count=0}counter.count++;WINDOW.set(session.uid,counter);
  if(WINDOW.size>1500)WINDOW.clear();
  if(counter.count>10)return reply(429,{success:false,code:'TRY_LATER',message:'Terlalu banyak permintaan tarif. Coba kembali sebentar lagi.'},origin);
  const q=await quoteForUser({db,uid:session.uid,seedCatalog:catalogSeed,
   body:{action:'quote',items:body.items,voucherCodes:body.voucherCodes},
   voucherLedgerReady:process.env.CHECKOUT_VOUCHER_LEDGER_READY==='true'});
  const ids=[...new Set(q.items.map(x=>x.productId))];
  const docs=await Promise.all(ids.map(id=>db.collection('cms_products').doc(id).get()));
  const seed=new Map(catalogSeed.map(x=>[String(x.id),x]));
  const products=new Map(ids.map((id,i)=>[id,{...(seed.get(id)||{}),...(docs[i].exists?docs[i].data():{}),id}]));
  const items=parcelItems(q.items,products);
  const parcelHash=createHash('sha256').update(JSON.stringify(items)).digest('hex');
  const insured=process.env.IMAMSTORE_SHIPPING_INSURANCE_ENABLED==='true';
  const insuranceValue=insured?items.reduce((n,i)=>n+i.value*i.quantity,0):0;
  const options=await biteshipRates({originPostal:process.env.IMAMSTORE_ORIGIN_POSTAL,
   destinationPostal:body.destinationPostal,couriers:process.env.IMAMSTORE_SHIPPING_COURIERS||'jnt,jne',
   items,apiKey:process.env.BITESHIP_API_KEY,insuranceValue});
  const productTotal=q.totals.totalBayar;
  const potential=Number(q.vouchers?.shipping?.potentialDiscount||0);
  const expiresAt=Date.now()+5*60000;
  const results=options.map(o=>{
   const t=shippingTotals(productTotal,o.price,potential,o.shippingEligibleFee);
   const label=(o.courier+' '+o.service).trim().slice(0,100);
   return {...o,...t,label,expiresAt,quoteToken:signOption(process.env.IMAMSTORE_SHIPPING_SECRET,{uid:session.uid,
    quoteHash:q.quoteHash,destinationPostal:body.destinationPostal,originPostal:process.env.IMAMSTORE_ORIGIN_POSTAL,
    parcelHash,insuranceValue,insuranceFee:o.insuranceFee,shippingEligibleFee:o.shippingEligibleFee,
    price:o.price,discount:t.shippingDiscount,
    courier:o.code,service:o.serviceCode,label,expiresAt})};
  });
  return reply(200,{success:true,finalPaymentReady:process.env.IMAMSTORE_FINAL_SHIPPING_ENABLED==='true' &&
    process.env.CHECKOUT_SECURITY_WRITE_ENABLED==='true',quoteHash:q.quoteHash,options:results,
   message:'Tarif ditampilkan sebagai penawaran. Pembayaran menunggu aktivasi total final.'},origin);
 }catch(err){
  const code=err instanceof ShippingError?err.code:
   String(err?.code||'').startsWith('VOUCHER_')?'VOUCHER_UNAVAILABLE':'SHIPPING_UNAVAILABLE';
  const status=err instanceof ShippingError?err.status:503;
  const messages={PRODUCT_WEIGHT_UNAVAILABLE:'Berat produk belum lengkap. Hubungi toko untuk bantuan.',
   SHIPPING_NO_SERVICE:'Belum ada layanan pengiriman untuk alamat ini.',POSTAL_REQUIRED:'Kode pos pengiriman perlu diperiksa.',
   COURIERS_NOT_CONFIGURED:'Pilihan ekspedisi sedang diperbarui. Silakan coba lagi nanti.',
   SHIPPING_PROVIDER_NOT_CONFIGURED:'Pilihan pengiriman sedang disiapkan toko.',
   SHIPPING_PROVIDER_UNAVAILABLE:'Tarif pengiriman belum dapat diperiksa. Coba lagi nanti.'};
  return reply(status,{success:false,code,message:messages[code]||'Tarif pengiriman belum tersedia. Silakan coba lagi.'},origin);
 }
}
