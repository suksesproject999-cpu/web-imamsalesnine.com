/** ImamStore R17A read-only multi-origin quote preview.
 * Opt-in, authenticated, rate-limited. NO checkout/payment permissions.
 * Real provider calls may incur costs. IMAMSTORE_MULTIWAREHOUSE_PREVIEW_ENABLED=false by default.
 */
import catalogSeed from '../../produk.json' with {type:'json'};
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {quoteForUser} from '../lib/checkout-order-service.mjs';
import {ShippingError,biteshipRates} from '../lib/shipping-quote.mjs';
import {warehouseAssignments,warehouseGroups,previewTotals} from '../lib/multiwarehouse-plan.mjs';
const ORIGINS=new Set(['https://store.imamsales.com','https://store.imamsalesnine.com']);
const LIMIT=new Map();
function reply(status,data,origin){
 const h={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','vary':'Origin','x-content-type-options':'nosniff'};
 if(ORIGINS.has(origin)){h['access-control-allow-origin']=origin;h['access-control-allow-headers']='Authorization, Content-Type';h['access-control-allow-methods']='POST, OPTIONS';}
 return new Response(status===204?null:JSON.stringify(data),{status,headers:h});
}
export default async function handler(request){
 const origin=request.headers.get('origin')||'';
 if(origin&&!ORIGINS.has(origin))return reply(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return reply(204,null,origin);
 if(request.method!=='POST')return reply(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 // Production-only preview: never connect a deploy-preview that could still use production Firebase.
 if(process.env.CONTEXT==='deploy-preview'||process.env.CONTEXT==='branch-deploy')return reply(503,{success:false,code:'STAGING_DISABLED'},origin);
 if(process.env.IMAMSTORE_MULTIWAREHOUSE_PREVIEW_ENABLED!=='true')return reply(503,{success:false,code:'MULTIWAREHOUSE_PREVIEW_DISABLED',message:'Tarif beberapa gudang belum diaktifkan.'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,{success:false,code:'JSON_REQUIRED'},origin);
 const bearer=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')||'');
 if(!bearer)return reply(401,{success:false,code:'AUTH_REQUIRED'},origin);
 let body;
 try{const raw=await request.text();if(Buffer.byteLength(raw)>5000)throw Error('TOO_LARGE');body=JSON.parse(raw);}catch{return reply(400,{success:false,code:'INVALID_REQUEST'},origin);}
 if(!body||Object.keys(body).some(k=>!['items','voucherCodes','destinationPostal'].includes(k))||!/^[0-9]{5}$/.test(String(body.destinationPostal||'')))
  return reply(400,{success:false,code:'DESTINATION_REQUIRED'},origin);
 try{
  const {auth,db}=getPresenceFirebase();
  const session=await auth.verifyIdToken(bearer[1],true);
  const uid=session?.uid;if(!uid||session.firebase?.sign_in_provider==='anonymous')return reply(403,{success:false,code:'CUSTOMER_REQUIRED'},origin);
  const now=Date.now();let r=LIMIT.get(uid)||{start:now,count:0};if(now-r.start>60000)r={start:now,count:0};r.count++;LIMIT.set(uid,r);if(LIMIT.size>1000)LIMIT.clear();
  if(r.count>3)return reply(429,{success:false,code:'TRY_LATER',message:'Terlalu banyak permintaan tarif. Coba sebentar lagi.'},origin);
  const q=await quoteForUser({db,uid,seedCatalog:catalogSeed,body:{action:'quote',items:body.items,voucherCodes:body.voucherCodes},voucherLedgerReady:process.env.CHECKOUT_VOUCHER_LEDGER_READY==='true'});
  const ids=[...new Set(q.items.map(i=>String(i.productId)))];
  const snapshots=await Promise.all(ids.map(id=>db.collection('cms_products').doc(id).get()));
  const seedMap=new Map(catalogSeed.map(p=>[String(p.id),p]));
  const products=new Map(ids.map((id,i)=>[id,{...(seedMap.get(id)||{}),...(snapshots[i].exists?snapshots[i].data():{}),id}]));
  const origins=[...new Set(warehouseAssignments(q.items,products))];
  const whSnaps=await Promise.all(origins.map(id=>db.collection('store_warehouses').doc(id).get()));
  const warehouseDocs=new Map(origins.map((id,i)=>[id,whSnaps[i].exists?whSnaps[i].data():null]));
  const groups=warehouseGroups(q.items,products,warehouseDocs);
  const couriers=process.env.IMAMSTORE_SHIPPING_COURIERS||'jnt,jne';
  const apiKey=process.env.BITESHIP_API_KEY;
  // Bounded parallel work, per-group independent quotes. Nothing is persisted.
  const output=await Promise.all(groups.map(async group=>{
   const insuranceValue=process.env.IMAMSTORE_SHIPPING_INSURANCE_ENABLED==='true'?group.items.reduce((n,i)=>n+i.value*i.quantity,0):0;
   const options=await biteshipRates({originPostal:group.originPostal,destinationPostal:body.destinationPostal,couriers,items:group.items,apiKey,insuranceValue});
   return {...group,options};
  }));
  const totals=previewTotals(q.totals.totalBayar,output,Number(q.vouchers?.shipping?.potentialDiscount||0));
  return reply(200,{success:true,finalPaymentReady:false,estimateOnly:true,quoteHash:q.quoteHash,
   parcelCount:output.length,groups:output,estimate:totals,
   message:'Perkiraan multi-gudang. Belum menjadi tagihan resmi dan tidak boleh digunakan untuk transfer.'},origin);
 }catch(err){
  const code=err instanceof ShippingError?err.code:
   String(err?.code||'').startsWith('VOUCHER_')?'VOUCHER_UNAVAILABLE':'SHIPPING_UNAVAILABLE';
  const status=err instanceof ShippingError?err.status:503;
  const messages={SHIPPING_WAREHOUSE_REQUIRED:'Ada produk yang belum mempunyai gudang asal.',SHIPPING_WAREHOUSE_UNAVAILABLE:'Gudang produk belum tersedia untuk pengiriman.',
   PRODUCT_WEIGHT_UNAVAILABLE:'Berat kirim produk belum lengkap.',SHIPPING_VARIANT_NOT_FOUND:'Pilihan varian berubah. Periksa keranjang.',
   SHIPPING_NO_SERVICE:'Belum ada layanan pengiriman untuk salah satu paket.',SHIPPING_PROVIDER_UNAVAILABLE:'Tarif kurir belum dapat diperiksa.',
   SHIPPING_MULTI_WAREHOUSE_UNSUPPORTED:'Pilihan pengiriman masih disiapkan.'};
  return reply(status,{success:false,code,message:messages[code]||'Tarif pengiriman belum tersedia. Silakan coba lagi.'},origin);
 }
}
