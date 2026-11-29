/** ImamStore R12. Secure, read-only courier quote builder. No payment/order write.
 * Provider prices are never taken from the browser. Requirements:
 * IMAMSTORE_ORIGIN_POSTAL, BITESHIP_API_KEY, IMAMSTORE_SHIPPING_SECRET.
 */
import {createHmac,timingSafeEqual} from 'node:crypto';
const POSTAL=/^\d{5}$/;
const COURIER=/^[a-z0-9,_-]{2,180}$/;
const ID=/^[A-Za-z0-9_-]{1,120}$/;
// R16: supported services for bank-transfer checkout, same policy for quote and create.
/* IMAMSTORE_R34_SICEPAT_REG: single server-side service registry. */
export const FINAL_COURIER_CHOICES=Object.freeze([
 Object.freeze({code:'jne',service:'reg',name:'JNE REG',carrier:'JNE'}),
 Object.freeze({code:'jnt',service:'ez',name:'J&T Express EZ',carrier:'J&T Express'}),
 Object.freeze({code:'sicepat',service:'reg',name:'SiCepat REG',carrier:'SiCepat'})
]);
const SELECTED_SERVICES=Object.freeze(Object.fromEntries(FINAL_COURIER_CHOICES.map(x=>[x.code,x.service])));
const SERVICE_LABELS=Object.freeze(Object.fromEntries(FINAL_COURIER_CHOICES.map(x=>[x.code+':'+x.service,[x.carrier,x.service.toUpperCase()]])));
export const serviceAllowed=(courier,service)=>
 Object.prototype.hasOwnProperty.call(SELECTED_SERVICES,courier)&&SELECTED_SERVICES[courier]===service;
function courierSelection(couriers){
 const values=String(couriers||'').split(',').map(s=>s.trim().toLowerCase());
 if(values.length<1||values.length>FINAL_COURIER_CHOICES.length||new Set(values).size!==values.length||
    values.some(v=>!Object.prototype.hasOwnProperty.call(SELECTED_SERVICES,v)))fail('COURIERS_NOT_CONFIGURED',503);
 return values.join(',');
}
export class ShippingError extends Error {
 constructor(code,status=400){super(code);this.name='ShippingError';this.code=code;this.status=status}
}
const fail=(code,status)=>{throw new ShippingError(code,status)};
export function integer(v,min=0,max=1000000000){return Number.isSafeInteger(v)&&v>=min&&v<=max;}
export function courierOptions(pricing,requireInsurance=false){
 if(!Array.isArray(pricing))return [];
 const seen=new Set();const options=[];
 for(const r of pricing){
  const company=String(r.courier_code||r.company||'').toLowerCase();
  const service=String(r.courier_service_code||'').toLowerCase();
  const price=r.price;
  if(!serviceAllowed(company,service))continue;
  const insuranceFee=r.insurance_fee??0,codFee=r.cash_on_delivery_fee??0;
  if(requireInsurance && (r.available_for_insurance!==true||!Number.isSafeInteger(r.insurance_fee)))continue;
  if(!/^[a-z0-9_-]{2,40}$/.test(company)||!/^[a-z0-9_-]{1,40}$/.test(service)||
    !integer(price,0,100000000)||!integer(insuranceFee,0,100000000)||
    !integer(codFee,0,100000000)||codFee!==0||insuranceFee+codFee>price)continue;
  const key=company+':'+service;if(seen.has(key))continue;seen.add(key);
  options.push({id:key,courier:SERVICE_LABELS[key][0],service:SERVICE_LABELS[key][1],code:company,
   serviceCode:service,price,insuranceFee,shippingEligibleFee:price-insuranceFee-codFee,
   duration:String(r.duration||r.shipment_duration_range||'').slice(0,60)});
 }
 return options.sort((a,b)=>a.price-b.price).slice(0,30);
}
const weightKeys=['shippingWeightGrams','weightGrams','beratGram','berat_gram'];
function weightOf(p){for(const k of weightKeys){if(p?.[k]!=null&&p[k]!==''){const n=Number(p[k]);if(integer(n,1,1000000))return n;}}return null}
const dims=['length','width','height'];
export function parcelItems(verifiedItems,productDocuments,options={}){
 if(!Array.isArray(verifiedItems)||!verifiedItems.length||verifiedItems.length>10)fail('ITEMS_INVALID');
 return verifiedItems.map(item=>{
  const id=String(item.productId||'');const qty=Number(item.qty);
  if(!ID.test(id)||!integer(qty,1,999)||!integer(item.harga,1,1000000000))fail('ITEMS_INVALID');
  const p=productDocuments.get(id);
  if(!p)fail('PRODUCT_NOT_FOUND',422);
  let variant=null;
  if(item.variantId&&item.variantId!=='default'&&Array.isArray(p.varian))variant=p.varian.find(x=>String(x?.variantId||'')===String(item.variantId));
  // R17A safety: a product with an assigned warehouse must never be priced
  // through the old single-origin R13 payment flow. Multi-origin quotes use an
  // explicit read-only planner; final checkout must migrate separately.
  if(!options.allowMultiWarehouse && (p.shippingWarehouseId||variant?.shippingWarehouseId))
   fail('SHIPPING_MULTI_WAREHOUSE_UNSUPPORTED',409);
  const grams=weightOf(variant)||weightOf(p);
  if(!grams)fail('PRODUCT_WEIGHT_UNAVAILABLE',422);
  const result={name:String(item.nama||p.nama||'Produk').slice(0,160),value:item.harga,quantity:qty,weight:grams};
  for(const k of dims){const val=variant?.[k]??p[k];const n=Number(val);if(val!=null&&val!==''&&Number.isFinite(n)&&n>0&&n<=1000)result[k]=n;}
  return result;
 });
}
export function shippingTotals(productTotal,providerPrice,potential,shippingEligibleFee=providerPrice){
 if(!integer(productTotal,0,100000000000)||!integer(providerPrice,0,100000000)||
    !integer(potential,0,100000000)||!integer(shippingEligibleFee,0,providerPrice))fail('AMOUNT_INVALID');
 const applied=Math.min(shippingEligibleFee,potential);
 return Object.freeze({productTotal,shippingFee:providerPrice,shippingDiscount:applied,total:productTotal+providerPrice-applied});
}
function signature(secret,payload){return createHmac('sha256',secret).update(JSON.stringify(payload)).digest('hex')}
export function signOption(secret,payload){
 if(typeof secret!=='string'||secret.length<32)fail('QUOTE_SIGNATURE_NOT_CONFIGURED',503);
 const data=Buffer.from(JSON.stringify(payload),'utf8').toString('base64url');
 return data+'.'+signature(secret,payload);
}
export function verifyOption(secret,token,uid,quoteHash,destinationPostal,now=Date.now()){
 if(typeof token!=='string'||token.length>3000||!token.includes('.'))fail('SHIPPING_QUOTE_INVALID');
 const [data,tag]=token.split('.');if(!/^[a-f0-9]{64}$/.test(tag||''))fail('SHIPPING_QUOTE_INVALID');
 let payload;
 try{payload=JSON.parse(Buffer.from(data,'base64url').toString('utf8'))}catch{fail('SHIPPING_QUOTE_INVALID')}
 if(typeof secret!=='string'||secret.length<32)fail('QUOTE_SIGNATURE_NOT_CONFIGURED',503);
 const expected=signature(secret,payload);
 if(!timingSafeEqual(Buffer.from(tag),Buffer.from(expected)))fail('SHIPPING_QUOTE_INVALID');
 if(payload.uid!==uid||payload.quoteHash!==quoteHash||payload.destinationPostal!==destinationPostal)fail('SHIPPING_QUOTE_MISMATCH');
 if(!integer(payload.expiresAt,now+1,now+600000))fail('SHIPPING_QUOTE_EXPIRED',409);
 if(!integer(payload.price,0,100000000)||!integer(payload.discount,0,payload.price))fail('SHIPPING_QUOTE_INVALID');
 if(!serviceAllowed(payload.courier,payload.service))fail('SHIPPING_SERVICE_NOT_ALLOWED',409);
 return payload;
}
export async function biteshipRates({originPostal,destinationPostal,couriers,items,apiKey,insuranceValue=0,fetchImpl=fetch}){
 if(!POSTAL.test(String(originPostal))||!POSTAL.test(String(destinationPostal)))fail('POSTAL_REQUIRED',422);
 if(!COURIER.test(String(couriers||'')))fail('COURIERS_NOT_CONFIGURED',503);
 const selectedCouriers=courierSelection(couriers);
 if(!apiKey){console.warn('[ImamStore shipping] provider_key_missing');fail('SHIPPING_PROVIDER_NOT_CONFIGURED',503);}
 if(!integer(insuranceValue,0,100000000))fail('INSURANCE_AMOUNT_INVALID',422);
 const request={origin_postal_code:Number(originPostal),destination_postal_code:Number(destinationPostal),couriers:selectedCouriers,items,
  ...(insuranceValue>0?{courier_insurance:insuranceValue}:{})};
 // Diagnostics are deliberately metadata-only. Never log the API key, request
 // payload (which may contain product information), raw provider body, or URL.
 console.info('[ImamStore shipping] provider_request_started');
 let response;
 try{response=await fetchImpl('https://api.biteship.com/v1/rates/couriers',{
  method:'POST',headers:{Authorization:apiKey,'Content-Type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(7500)});
 }catch{
  console.warn('[ImamStore shipping] network_or_timeout');
  fail('SHIPPING_PROVIDER_UNAVAILABLE',503);
 }
 // Only use safe fields from provider errors. Deliberately discard messages,
 // addresses, raw JSON and any possible echoed headers or credentials.
 if(!response.ok){
  let providerCode='none';
  try{
   const body=await response.json();
   const raw=body?.error_code??body?.error?.code??body?.code;
   const candidate=String(raw??'');
   if(/^[A-Za-z0-9_-]{1,40}$/.test(candidate))providerCode=candidate;
  }catch{};
  const httpStatus=Number.isSafeInteger(response.status)&&response.status>=100&&response.status<=599?response.status:'unknown';
  console.warn(`[ImamStore shipping] provider_http_error status=${httpStatus} code=${providerCode}`);
  // Biteship code 40200000 means Rates quota exhausted / insufficient wallet.
  // This is NOT an invalid address; do not keep retrying or invent a tariff.
  if(httpStatus===402&&providerCode==='40200000')fail('SHIPPING_PROVIDER_QUOTA_EXHAUSTED',503);
  if(httpStatus===429)fail('SHIPPING_PROVIDER_RATE_LIMITED',503);
  if(providerCode==='40001070')fail('SHIPPING_COURIER_NOT_ACTIVATED',422);
  if(providerCode==='40001010')fail('SHIPPING_ROUTE_UNAVAILABLE',422);
  fail('SHIPPING_PROVIDER_UNAVAILABLE',503);
 }
 let data;
 try{data=await response.json()}catch{
  console.warn('[ImamStore shipping] provider_invalid_json');
  fail('SHIPPING_PROVIDER_UNAVAILABLE',503);
 }
 if(data?.success!==true){
  console.warn('[ImamStore shipping] provider_rejected_response');
  fail('SHIPPING_PROVIDER_UNAVAILABLE',503);
 }
 const options=courierOptions(data.pricing,insuranceValue>0);
 // Metadata-only diagnostics. The live account's activation and route coverage
 // can ONLY be determined by Biteship, not by assumptions about J&T's network.
 const rows=Array.isArray(data.pricing)?data.pricing:[];
 /* CLEAN_R28_JNT_REASON */
 const jntRows=rows.filter(r=>String(r?.courier_code||r?.company||'').trim().toLowerCase()==='jnt');
 const jntEzRows=jntRows.filter(r=>String(r?.courier_service_code||'').trim().toLowerCase()==='ez');
 const rawJntEz=jntEzRows.length>0;
 const eligibleJntEz=options.some(o=>o.code==='jnt'&&o.serviceCode==='ez');
 const jntReason=eligibleJntEz?'eligible':
  !jntRows.length?'provider_did_not_return_jnt':
  !jntEzRows.length?'provider_did_not_return_ez':
  insuranceValue>0&&jntEzRows.every(r=>r?.available_for_insurance!==true||!Number.isSafeInteger(r?.insurance_fee))?'insurance_rejected':
  'provider_price_or_fee_invalid';
 // Safe aggregate metadata only: never log key, destination, product, or raw response.
 console.info('[ImamStore shipping] jnt_ez_diagnostic returned='+rawJntEz+
  ' eligible='+eligibleJntEz+' reason='+jntReason+' insurance_requested='+(insuranceValue>0));
 if(!options.length){
  console.warn('[ImamStore shipping] no_allowed_services');
  fail('SHIPPING_NO_SERVICE',422);
 }
 console.info('[ImamStore shipping] provider_rates_ok');
 return options;
}
