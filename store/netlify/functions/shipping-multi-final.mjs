/** ImamStore R17B. Signed, authenticated whole-cart multi-origin courier quotes.
 * Production write gate must be ON to serve final offers. Does NOT create orders.
 * Firestore cache and per-UID counters bound provider costs across function instances.
 */
import {createHash} from 'node:crypto';
import catalogSeed from '../../produk.json' with {type:'json'};
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {quoteForUser} from '../lib/checkout-order-service.mjs';
import {ShippingError,biteshipRates} from '../lib/shipping-quote.mjs';
import {selectedWarehouseGroups} from '../lib/multiwarehouse-plan.mjs';
import {parcelFingerprint,buildMultiShippingOptions} from '../lib/multiwarehouse-final.mjs';
const ORIGINS=new Set(['https://store.imamsales.com','https://store.imamsalesnine.com']);
const STAGING_CONTEXTS=new Set(['deploy-preview','branch-deploy']);
function isolatedPreview(){
 const project=String(process.env.FIREBASE_PROJECT_ID||'').trim();
 const email=String(process.env.FIREBASE_CLIENT_EMAIL||'').trim();
 return STAGING_CONTEXTS.has(process.env.CONTEXT||'')&&
  process.env.CHECKOUT_STAGING_ISOLATED==='true'&&project&&project!=='apin-web'&&
  email.endsWith('@'+project+'.iam.gserviceaccount.com');
}
function previewOriginAllowed(origin,request){
 if(!isolatedPreview())return false;
 try{const a=new URL(origin),b=new URL(request.url);
  return a.origin===b.origin&&a.protocol==='https:'&&a.hostname.endsWith('.netlify.app');}
 catch{return false}
}
const hash=s=>createHash('sha256').update(s).digest('hex');
function reply(status,data,origin=''){
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0',
  'vary':'Origin','x-content-type-options':'nosniff'};
 if(ORIGINS.has(origin)||(isolatedPreview()&&origin.startsWith('https://')&&origin.endsWith('.netlify.app'))){headers['access-control-allow-origin']=origin;headers['access-control-allow-headers']='Authorization, Content-Type';headers['access-control-allow-methods']='POST, OPTIONS'}
 return new Response(status===204?null:JSON.stringify(data),{status,headers});
}
const enabled=()=>process.env.IMAMSTORE_FINAL_SHIPPING_ENABLED==='true'&&
 process.env.IMAMSTORE_MULTIWAREHOUSE_FINAL_ENABLED==='true'&&
 process.env.CHECKOUT_SECURITY_WRITE_ENABLED==='true';
export default async function handler(request){
 const origin=request.headers.get('origin')||'';
 if(origin&&!ORIGINS.has(origin)&&!previewOriginAllowed(origin,request))return reply(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return reply(204,null,origin);
 if(request.method!=='POST')return reply(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 // A preview may call the provider ONLY with a distinct Firebase project and service identity.
 if(STAGING_CONTEXTS.has(process.env.CONTEXT||'')&&!isolatedPreview())
  return reply(503,{success:false,code:'STAGING_NOT_ISOLATED'},origin);
 if(!enabled())return reply(503,{success:false,code:'SHIPPING_FINAL_NOT_ENABLED'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,{success:false,code:'JSON_REQUIRED'},origin);
 const match=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')||'');
 if(!match)return reply(401,{success:false,code:'AUTH_REQUIRED'},origin);
 let body;try{const raw=await request.text();if(Buffer.byteLength(raw)>6000)throw Error('TOO_LARGE');body=JSON.parse(raw)}
 catch{return reply(400,{success:false,code:'INVALID_REQUEST'},origin)}
 if(!body||typeof body!=='object'||Array.isArray(body)||
  Object.keys(body).some(k=>!['items','voucherCodes','destinationPostal','warehouseId'].includes(k))||
  !/^[A-Za-z0-9_-]{2,40}$/.test(String(body.warehouseId||''))||
  !/^\d{5}$/.test(String(body.destinationPostal||'')))return reply(400,{success:false,code:'DESTINATION_REQUIRED'},origin);
 try{
  const {auth,db}=getPresenceFirebase();
  const session=await auth.verifyIdToken(match[1],true);
  const uid=session?.uid;
  if(!uid||session.firebase?.sign_in_provider==='anonymous')return reply(403,{success:false,code:'CUSTOMER_REQUIRED'},origin);
  const q=await quoteForUser({db,uid,seedCatalog:catalogSeed,
   body:{action:'quote',items:body.items,voucherCodes:body.voucherCodes},
   voucherLedgerReady:process.env.CHECKOUT_VOUCHER_LEDGER_READY==='true'});
  // Never return partial shipping quotes for a mixed or incomplete cart.
  if(!q.finalShippingRequired||!q.multiWarehouseFinal)
   return reply(422,{success:false,code:'SHIPPING_CART_NOT_READY',message:'Pengiriman otomatis belum tersedia untuk seluruh produk.'},origin);
  const ids=[...new Set(q.items.map(i=>String(i.productId)))];
  const snapshots=await Promise.all(ids.map(id=>db.collection('cms_products').doc(id).get()));
  const seedMap=new Map(catalogSeed.map(p=>[String(p.id),p]));
  const products=new Map(ids.map((id,i)=>[id,{...(seedMap.get(id)||{}),...(snapshots[i].exists?snapshots[i].data():{}),id}]));
  const warehouseId=String(body.warehouseId);
  const warehouseSnap=await db.collection('store_warehouses').doc(warehouseId).get();
  const warehouseMap=new Map([[warehouseId,warehouseSnap.exists?warehouseSnap.data():null]]);
  const groups=selectedWarehouseGroups(q.items,products,warehouseId,warehouseMap);
  const fingerprint=parcelFingerprint(groups);
  const insured=process.env.IMAMSTORE_SHIPPING_INSURANCE_ENABLED==='true';
  const couriers=process.env.IMAMSTORE_SHIPPING_COURIERS||'jnt,jne';
  const secret=process.env.IMAMSTORE_SHIPPING_SECRET;
  const apiKey=process.env.BITESHIP_API_KEY;
  if(typeof secret!=='string'||secret.length<32||!apiKey)return reply(503,{success:false,code:'SHIPPING_PROVIDER_NOT_CONFIGURED'},origin);
  const now=Date.now(),destinationPostal=String(body.destinationPostal);
  const cacheKey=hash(JSON.stringify({uid,quoteHash:q.quoteHash,destinationPostal,
   fingerprint,warehouseId,insured,couriers,policy:'customer-warehouse-selected-r22'}));
  // One server-owned document per buyer: bounded Firestore usage, no ever-growing cache collection.
  const ref=db.collection('checkout_shipping_quote_state').doc(hash('r17b:'+uid));
  const getCached=data=>data?.cacheKey===cacheKey&&data?.cacheExpiresAt>now+10_000&&Array.isArray(data?.options)?data.options:null;
  const current=await ref.get();
  let options=getCached(current.exists?current.data():null);
  if(!options){
   // Atomic, cross-instance rate limiting before any paid Biteship request.
   const state=await db.runTransaction(async tx=>{
    const snap=await tx.get(ref),data=snap.exists?snap.data():{};
    const cached=getCached(data);if(cached)return {cached};
    const windowStart=Number(data?.windowStart)||0;
    const reset=now-windowStart>=5*60_000||windowStart>now;
    const count=reset?0:Number(data?.requestCount)||0;
    if(count>=30)return {limited:true};
    tx.set(ref,{uid,windowStart:reset?now:windowStart,requestCount:count+1},{merge:true});
    return {allowed:true};
   });
   if(state.limited)return reply(429,{success:false,code:'SHIPPING_RATE_LIMITED',message:'Ongkir sedang sibuk. Silakan coba kembali.'},origin);
   options=state.cached;
   if(!options){
    // Quote each actual fulfillment origin. These API requests may be billed.
    const priced=await Promise.all(groups.map(async group=>{
     const insuranceValue=insured?group.items.reduce((n,i)=>n+i.value*i.quantity,0):0;
     const rates=await biteshipRates({originPostal:group.originPostal,destinationPostal,
      couriers,items:group.items,apiKey,insuranceValue});
     return {...group,options:rates};
    }));
    const offeredCodes=new Set(priced.flatMap(group=>group.options.map(o=>o.code)));
    console.info('[ImamStore shipping] allowed_services_available jne='+offeredCodes.has('jne')+' jnt='+offeredCodes.has('jnt')+' insurance='+insured);
    options=buildMultiShippingOptions({secret,uid,quoteHash:q.quoteHash,destinationPostal,
     groups:priced,productTotal:q.totals.totalBayar,
     potential:Number(q.vouchers?.shipping?.potentialDiscount||0),now:Date.now()});
    // Cache only signed offers and their expiration; never credentials/provider response bodies.
    await ref.set({cacheKey,cacheExpiresAt:Math.min(...options.map(o=>o.expiresAt)),options},{merge:true});
   }
  }
  return reply(200,{success:true,finalPaymentReady:true,quoteHash:q.quoteHash,
   couriersAvailable:{jne:options.some(o=>o.courierCode==='jne'),jnt:options.some(o=>o.courierCode==='jnt')},
   warehouseId,warehouseName:groups[0].warehouseLabel,parcelCount:groups.length,options,
   message:'Tarif resmi sementara, berlaku sampai waktu yang tercantum. Periksa total sebelum membuat pesanan.'},origin);
 }catch(err){
  const code=err instanceof ShippingError?err.code:
   String(err?.code||'').startsWith('VOUCHER_')?'VOUCHER_UNAVAILABLE':'SHIPPING_UNAVAILABLE';
  const status=err instanceof ShippingError?err.status:503;
  const messages={SHIPPING_WAREHOUSE_REQUIRED:'Pilih lokasi pengiriman terlebih dahulu.',
   SHIPPING_WAREHOUSE_UNAVAILABLE:'Lokasi pengiriman ini sedang tidak tersedia.',PRODUCT_WEIGHT_UNAVAILABLE:'Berat kirim produk belum lengkap.',
   SHIPPING_NO_SERVICE:'Belum ada J&T/JNE untuk salah satu paket.',SHIPPING_PROVIDER_UNAVAILABLE:'Tarif ekspedisi belum tersedia.',
   SHIPPING_PROVIDER_QUOTA_EXHAUSTED:'Ongkir sedang tidak tersedia. Hubungi toko sebelum membayar.',
   SHIPPING_PROVIDER_RATE_LIMITED:'Ongkir sedang sibuk. Coba kembali beberapa saat lagi.',
   SHIPPING_COURIER_NOT_ACTIVATED:'Layanan kurir ini belum aktif. Silakan pilih ekspedisi lain.',
   SHIPPING_ROUTE_UNAVAILABLE:'Belum ada layanan pengiriman untuk alamat ini.',
   SHIPPING_VARIANT_NOT_FOUND:'Varian produk berubah. Periksa kembali keranjang.'};
  return reply(status,{success:false,code,message:messages[code]||'Tarif belum dapat dihitung. Coba lagi atau hubungi toko.'},origin);
 }
}
