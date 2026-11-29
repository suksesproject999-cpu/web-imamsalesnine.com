/** ImamStore R17B - signed whole-cart multi-origin courier offer.
 * This is the ONLY multi-origin pricing contract accepted by checkout.
 * No customer-provided price or warehouse assignment is trusted.
 */
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {ShippingError,signOption,shippingTotals,serviceAllowed,integer,FINAL_COURIER_CHOICES} from './shipping-quote.mjs';
const fail=(code,status=409)=>{throw new ShippingError(code,status)};
const wid=/^[A-Za-z0-9_-]{2,40}$/;
const postal=/^\d{5}$/;
const same=(a,b)=>a===b;
const fp=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');

/** Documents and package lines are from the server's verified catalog and warehouses. */
export function parcelFingerprint(groups){
 if(!Array.isArray(groups)||!groups.length||groups.length>10)fail('SHIPPING_GROUPS_INVALID');
 const ids=new Set();
 const values=groups.map(g=>{
  if(!wid.test(String(g.warehouseId||''))||!postal.test(String(g.originPostal||''))||
     !Array.isArray(g.items)||g.items.length<1||ids.has(g.warehouseId))fail('SHIPPING_GROUPS_INVALID');
  ids.add(g.warehouseId);
  return {warehouseId:g.warehouseId,originPostal:String(g.originPostal),items:g.items};
 });
 values.sort((a,b)=>a.warehouseId.localeCompare(b.warehouseId));
 return fp(values);
}
const cleanOption=o=>{
 if(!o||!serviceAllowed(o.code,o.serviceCode)||
 !integer(o.price,0,100000000)||!integer(o.insuranceFee,0,o.price)||
 !integer(o.shippingEligibleFee,0,o.price-o.insuranceFee))fail('SHIPPING_SERVICE_NOT_ALLOWED',409);
 return {code:o.code,service:o.serviceCode,price:o.price,insuranceFee:o.insuranceFee,eligibleFee:o.shippingEligibleFee};
};

/** Return the configured final courier choices (no cross-provider fallback).
 * Each offer signs EVERY parcel and the global discount once.
 */
export function buildMultiShippingOptions({secret,uid,quoteHash,destinationPostal,groups,productTotal,potential,now=Date.now()}){
 if(typeof uid!=='string'||!uid||!/^[a-f0-9]{64}$/.test(String(quoteHash))||!postal.test(String(destinationPostal)))fail('SHIPPING_QUOTE_INVALID');
 const parcelHash=parcelFingerprint(groups);
 if(!integer(productTotal,0,100000000000)||!integer(potential,0,100000000))fail('SHIPPING_AMOUNT_INVALID');
 for(const group of groups)if(!Array.isArray(group.options)||!group.options.length)fail('SHIPPING_NO_SERVICE',422);
 // IMAMSTORE_R34_SICEPAT_REG: use the same registry as provider validation.
 // Never substitute one courier for a different courier on any parcel.
 const services=FINAL_COURIER_CHOICES;
 const results=[],expiresAt=now+5*60_000;
 for(const strategy of services){
  // Offer this courier only if it serves EVERY warehouse in the order.
  if(groups.some(group=>!group.options.some(o=>o.code===strategy.code&&o.serviceCode===strategy.service)))continue;
  const legs=groups.map(group=>{
   const o=group.options.find(x=>x.code===strategy.code&&x.serviceCode===strategy.service);
   const normalized=cleanOption(o);
   return {warehouseId:group.warehouseId,originPostal:String(group.originPostal),
    warehouseLabel:String(group.warehouseLabel||group.warehouseId).slice(0,70),...normalized,
    duration:String(o.duration||'').slice(0,40)};
  });
  const fee=legs.reduce((n,o)=>n+o.price,0);
  const insuranceFee=legs.reduce((n,o)=>n+o.insuranceFee,0);
  const eligibleFee=legs.reduce((n,o)=>n+o.eligibleFee,0);
  const totals=shippingTotals(productTotal,fee,potential,eligibleFee);
  const label=strategy.name+(legs.length>1?' · '+legs.length+' paket':'');
  const signed={version:1,kind:'multi-warehouse-final',uid,quoteHash,destinationPostal:String(destinationPostal),
   parcelHash,productTotal,price:totals.shippingFee,discount:totals.shippingDiscount,
   insuranceFee,eligibleFee,label,expiresAt,
   packages:legs.map(({warehouseId,code,service,price,insuranceFee,eligibleFee})=>({warehouseId,code,service,price,insuranceFee,eligibleFee}))};
  const quoteToken=signOption(secret,signed);
  if(quoteToken.length>3000)fail('SHIPPING_TOO_MANY_WAREHOUSES',422);
  results.push({id:strategy.code,label,courierCode:strategy.code,price:totals.shippingFee,shippingDiscount:totals.shippingDiscount,
   productTotal:totals.productTotal,total:totals.total,insuranceFee,expiresAt,quoteToken,
   parcels:legs.map(x=>({...x,courier:strategy.carrier,serviceName:x.service.toUpperCase()}))});
 }
 if(!results.length)fail('SHIPPING_NO_SERVICE',422);
 return results;
}

/** Revalidate signature and current warehouse/parcel fingerprint inside order transaction. */
export function verifyMultiShippingOption({secret,token,uid,quoteHash,destinationPostal,groups,productTotal,potential,now=Date.now()}){
 if(typeof token!=='string'||token.length>3000||token.split('.').length!==2)fail('SHIPPING_QUOTE_INVALID');
 const [encoded,tag]=token.split('.');if(!/^[A-Za-z0-9_-]+$/.test(encoded)||!/^[a-f0-9]{64}$/.test(tag))fail('SHIPPING_QUOTE_INVALID');
 if(typeof secret!=='string'||secret.length<32)fail('QUOTE_SIGNATURE_NOT_CONFIGURED',503);
 const canonical=Buffer.from(encoded,'base64url');
 if(canonical.length>2500||canonical.toString('base64url')!==encoded)fail('SHIPPING_QUOTE_INVALID');
 const digest=createHmac('sha256',secret).update(canonical.toString('utf8')).digest('hex');
 if(!timingSafeEqual(Buffer.from(tag,'hex'),Buffer.from(digest,'hex')))fail('SHIPPING_QUOTE_INVALID');
 let signed;try{signed=JSON.parse(canonical.toString('utf8'))}catch{fail('SHIPPING_QUOTE_INVALID')}
 if(signed.kind!=='multi-warehouse-final'||signed.version!==1||
    !same(signed.uid,uid)||!same(signed.quoteHash,quoteHash)||
    !same(signed.destinationPostal,destinationPostal))fail('SHIPPING_QUOTE_MISMATCH');
 if(!integer(signed.expiresAt,now+1,now+600000))fail('SHIPPING_QUOTE_EXPIRED');
 if(!same(signed.parcelHash,parcelFingerprint(groups)))fail('SHIPPING_PARCEL_CHANGED');
 if(!same(signed.productTotal,productTotal)||!integer(signed.price,0,1000000000)||
    !integer(signed.discount,0,signed.price)||!integer(signed.insuranceFee,0,signed.price)||
    !integer(signed.eligibleFee,0,signed.price-signed.insuranceFee))fail('SHIPPING_QUOTE_MISMATCH');
 if(!Array.isArray(signed.packages)||signed.packages.length!==groups.length||
    typeof signed.label!=='string'||signed.label.length<1||signed.label.length>100||
    /[\x00-\x1f\x7f]/.test(signed.label))fail('SHIPPING_QUOTE_INVALID');
 // A signed offer cannot contain a different courier in another parcel.
 const courierCode=signed.packages[0]?.code;
 const courierService=FINAL_COURIER_CHOICES.find(x=>x.code===courierCode);
 const courierName=courierService?.name||null;
 if(!courierName||signed.packages.some(p=>p.code!==courierCode||p.service!==courierService.service)||
   signed.label!==courierName+(groups.length>1?' · '+groups.length+' paket':''))fail('SHIPPING_COURIER_MISMATCH');
 const sorted=[...groups].sort((a,b)=>a.warehouseId.localeCompare(b.warehouseId));
 let fee=0,insured=0,eligible=0;
 for(let i=0;i<sorted.length;i++){
  const row=signed.packages[i];if(!row||row.warehouseId!==sorted[i].warehouseId||
    !serviceAllowed(row.code,row.service)||!integer(row.price,0,100000000)||
    !integer(row.insuranceFee,0,row.price)||
    !integer(row.eligibleFee,0,row.price-row.insuranceFee))fail('SHIPPING_QUOTE_INVALID');
  fee+=row.price;insured+=row.insuranceFee;eligible+=row.eligibleFee;
 }
 if(fee!==signed.price||insured!==signed.insuranceFee||eligible!==signed.eligibleFee)fail('SHIPPING_QUOTE_INVALID');
 const totals=shippingTotals(productTotal,fee,potential,eligible);
 if(totals.shippingDiscount!==signed.discount)fail('SHIPPING_QUOTE_MISMATCH');
 return {label:signed.label,totals,packages:signed.packages.map((p,i)=>({...p,
   originPostal:sorted[i].originPostal,warehouseLabel:sorted[i].warehouseLabel||p.warehouseId})),
   expiresAt:signed.expiresAt,insuranceFee:insured};
}
