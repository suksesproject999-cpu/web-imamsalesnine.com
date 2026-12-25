/**
 * ImamStore Checkout Security Pro — 1.3, server-only order service.
 * Uses 1.2 quote engine and the existing Firestore database. No UI hooks.
 * API must verify Firebase Auth bearer token before calling these functions.
 * Account-limited vouchers require verified, migrated server redemption ledger.
 * Atomically reserves CMS saleable stock when creating each order. Legacy orders are unchanged.
 */
import {createHash} from 'node:crypto';
import {quoteCheckout,CheckoutQuoteError,MAX_CHECKOUT_LINES} from './checkout-quote.mjs';
import {listVoucherCatalog,listVoucherCatalogInTransaction,VoucherCatalogError} from './voucher-catalog.mjs';
/* R35_DYN_VOUCHERS: same policy collection for quote, order and admin */
import {usageForVoucher} from './checkout-voucher-usage.mjs';
import {memberActive,privateRewardPolicies,REWARD_PREFIX} from './store-membership.mjs';
import {allocationPlan,stockPatches} from './checkout-stock.mjs';
import {verifyOption,shippingTotals,ShippingError,parcelItems} from './shipping-quote.mjs';
import {selectedWarehouseGroups,autoShippingCartReady} from './multiwarehouse-plan.mjs';
import {verifyMultiShippingOption} from './multiwarehouse-final.mjs';

const ID=/^[A-Za-z0-9_-]{1,120}$/;
const NONCE=/^[A-Za-z0-9_-]{16,100}$/;
const CUSTOMER_FIELDS=['nama','wa','email','provinsi','kota','kodepos','alamat'];
const ALLOWED_QUOTE=['action','items','voucherCodes'];
const ALLOWED_CREATE=[...ALLOWED_QUOTE,'requestId','customer','ekspedisi','catatan','quoteHash','shippingQuoteToken','warehouseId'];
const OWN=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const hash=s=>createHash('sha256').update(s).digest('hex');
export class CheckoutServerError extends Error{
  constructor(code,status=400){super(code);this.name='CheckoutServerError';this.code=code;this.status=status}
}
function fail(code,status){throw new CheckoutServerError(code,status)}
function plain(x){return x!==null&&typeof x==='object'&&!Array.isArray(x)&&(
 Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null)}
function allowed(o,fields,required=[]){
 if(!plain(o)||Object.keys(o).some(k=>!fields.includes(k))||required.some(k=>!OWN(o,k)))fail('REQUEST_SHAPE_INVALID');
}
function str(x,min,max){return typeof x==='string'&&x.length>=min&&x.length<=max&&
 !/[\x00-\x1f\x7f]/.test(x)}
function customerCheck(c){
 allowed(c,CUSTOMER_FIELDS,CUSTOMER_FIELDS);
 if(!str(c.nama,1,160)||!c.nama.trim()||!str(c.wa,8,30)||!/^\+?[0-9 ()-]{8,30}$/.test(c.wa)||
    !str(c.email,0,160)||!str(c.provinsi,1,150)||!c.provinsi.trim()||
    !str(c.kota,1,150)||!c.kota.trim()||!str(c.kodepos,5,5)||!/^\d{5}$/.test(c.kodepos)||
    !str(c.alamat,1,1600)||!c.alamat.trim())fail('CUSTOMER_INVALID');
 return Object.fromEntries(CUSTOMER_FIELDS.map(k=>[k,c[k].trim()]));
}
function normalize(body,creating){
 allowed(body,creating?ALLOWED_CREATE:ALLOWED_QUOTE,['action','items',...(creating?['requestId','customer','ekspedisi','catatan']:[])]);
 if(body.action!==(creating?'create':'quote'))fail('ACTION_INVALID');
 if(!Array.isArray(body.items)||body.items.length<1||body.items.length>MAX_CHECKOUT_LINES)fail('LINE_COUNT_INVALID');
 const items=body.items.map(line=>{
  allowed(line,['productId','variantId','qty'],['productId','qty']);
  if(typeof line.productId!=='string'||!ID.test(line.productId))fail('PRODUCT_ID_INVALID');
  if(line.variantId!==undefined&&(typeof line.variantId!=='string'||!ID.test(line.variantId)))fail('VARIANT_ID_INVALID');
  if(!Number.isSafeInteger(line.qty)||line.qty<1||line.qty>999)fail('LINE_QUANTITY_INVALID');
  return {...line};
 });
 const vouchers=body.voucherCodes;
 if(vouchers!==undefined){
  allowed(vouchers,['product','store','shipping']);
  for(const key of ['product','store','shipping'])if(vouchers[key]!==undefined&&vouchers[key]!==null&&
     (typeof vouchers[key]!=='string'||vouchers[key].length>80))fail('VOUCHER_CODE_INVALID');
 }
 const request={items,voucherCodes:vouchers};
 if(!creating)return request;
 if(typeof body.requestId!=='string'||!NONCE.test(body.requestId))fail('REQUEST_ID_INVALID');
 if(typeof body.quoteHash!=='string'||!/^[a-f0-9]{64}$/.test(body.quoteHash))fail('QUOTE_HASH_REQUIRED');
 if(!str(body.ekspedisi,1,100)||!body.ekspedisi.trim()||!str(body.catatan,0,500))fail('SHIPPING_INVALID');
 if(body.shippingQuoteToken!==undefined && (typeof body.shippingQuoteToken!=='string'||body.shippingQuoteToken.length>3000))fail('SHIPPING_QUOTE_INVALID');
 if(body.warehouseId!==undefined && (typeof body.warehouseId!=='string'||!/^[A-Za-z0-9_-]{2,40}$/.test(body.warehouseId)))fail('SHIPPING_WAREHOUSE_REQUIRED');
 return {...request,requestId:body.requestId,quoteHash:body.quoteHash,customer:customerCheck(body.customer),
   ekspedisi:body.ekspedisi.trim(),catatan:body.catatan.trim(),shippingQuoteToken:body.shippingQuoteToken||null,warehouseId:body.warehouseId||null};
}
function indexSeed(seed){
 if(!Array.isArray(seed))fail('SEED_CATALOG_UNAVAILABLE',503);
 const mapped=new Map();
 for(const p of seed){
  if(!plain(p))continue;
  const k=String(p.id??'');
  if(!ID.test(k))continue;
  if(mapped.has(k))fail('SEED_ID_CONFLICT',503);
  mapped.set(k,p);
 }
 return mapped;
}
function prepareProducts(lines,seed,documents){
 const products=new Map();
 for(const line of lines){
  const id=line.productId;
  if(products.has(id))continue;
  const doc=documents.get(id);
  const base=seed.get(id);
  if(doc?.exists){
   const data=doc.data();
   if(!plain(data)|| (data.id!==undefined&&String(data.id)!==id))fail('CMS_ID_CONFLICT',503);
   products.set(id,{...base,...data,id});
  }else if(base)products.set(id,{...base,id});
 }
 return products;
}
async function accountPolicies(db,uid,publicPolicies,{codes=null,tx=null,now=Date.now()}={}){
 const base=publicPolicies.filter(v=>!v.code.startsWith(REWARD_PREFIX));
 if(codes!==null&&!codes.some(x=>typeof x==='string'&&x.startsWith(REWARD_PREFIX)))return base;
 if(codes===null){
  const m=await (tx?tx.get(db.collection('store_memberships').doc(uid)):db.collection('store_memberships').doc(uid).get());
  if(!memberActive(m.data(),now,uid))return base;
 }
 try{return [...base,...await privateRewardPolicies(db,uid,{codes,tx,now})]}
 catch(e){fail(e?.code||'VOUCHER_UNAVAILABLE',503)}
}
function voucherCodesFrom(request){
 const codes=[request.voucherCodes?.product,request.voucherCodes?.store,request.voucherCodes?.shipping].filter(x=>typeof x==='string'&&x);
 return [...new Set(codes)];
}
function claimsFor(db,uid,codes){return codes.map(code=>({code,ref:db.collection('checkout_voucher_claims').doc(hash('voucher\0'+uid+'\0'+code))}));}
function redemptionRefs(db,uid,request){
 return claimsFor(db,uid,voucherCodesFrom(request));
}
const CANCELLED=new Set(['cancelled','canceled','dibatalkan','batal','rejected','ditolak','expired','kedaluwarsa']);
const FINISHED=new Set(['completed','complete','paid','confirmed','delivered','selesai','lunas']);
const statusOf=order=>String(order?.status||'').trim().toLowerCase();
const statusUsage=order=>CANCELLED.has(statusOf(order))?'cancelled':FINISHED.has(statusOf(order))?'used':'reserved';
/** Verify historical usage from authoritative Firestore orders, including legacy voucher-name snapshots.
 * Fail closed if history cannot be read completely. This is a bounded bridge until migration. */
async function readVoucherHistory(db,uid,codes,policies,knownOrders){
 if(!codes.length)return new Map();
 const collection=db.collection('orders');
 if(typeof collection.where!=='function')return null; // older in-memory mocks only
 let snapshots;
 try{snapshots=await collection.where('uid','==',uid).limit(201).get()}
 catch(_){fail('VOUCHER_HISTORY_UNAVAILABLE',503)}
 if(!Array.isArray(snapshots.docs)||snapshots.docs.length>200)fail('VOUCHER_HISTORY_TOO_LARGE',503);
 const result=new Map(codes.map(code=>[code,{state:'available',orders:[]} ]));
 for(const doc of snapshots.docs){
  const order=doc.data();
  if(order?.uid!==uid)continue;
  if(knownOrders)knownOrders.set(doc.id,doc);
  for(const code of codes){
   const v=policies.find(x=>x.code===code);
   if(!v)continue;
   const productName=String(order?.vouchers?.product||order?.totals?.productVoucherName||'').trim();
   const storeName=String(order?.vouchers?.store||order?.totals?.storeVoucherName||'').trim();
   const shipping=order?.vouchers?.shipping;
   const shippingName=String((typeof shipping==='object'&&shipping?shipping.name:shipping)||order?.totals?.shippingVoucherName||'').trim();
   const shippingCode=typeof shipping==='object'&&shipping?String(shipping.code||''):'';
   // Name-only historical orders must still count after a display-name rename.
   // New orders are matched by their immutable voucher code.
   const matchesName=name=>name===v.name||(Array.isArray(v.legacyNames)&&v.legacyNames.includes(name));
   const applied=code.startsWith(REWARD_PREFIX)?Object.values(order?.voucherCodes||{}).includes(code)||shippingCode===code:v.type==='shipping_fixed'?(shippingCode===code||order?.voucherCodes?.shipping===code||matchesName(shippingName)):
    (v.type.startsWith('store_')?(order?.voucherCodes?.store===code||matchesName(storeName)||code==='BELANJA50'&&(order?.voucherCodes?.product===code||matchesName(productName))):(order?.voucherCodes?.product===code||matchesName(productName)));
   if(!applied)continue;
   const entry=result.get(code);entry.orders.push(doc.id);
   const state=statusUsage(order);
   if(state==='used'||(state==='reserved'&&entry.state!=='used'))entry.state=state;
  }
 }
 return result;
}
async function usageForClaims({db,uid,claims,ledger,history,policies,voucherLedgerReady=false,readOrder}){
 const result=new Map();
 for(let i=0;i<claims.length;i++){
  const {code}=claims[i];
  const policy=policies.find(v=>v.code===code);
  if(!policy||!Number.isSafeInteger(policy.maxUsesPerAccount))fail('TRUSTED_VOUCHERS_INVALID');
  let usage;
  try{usage=await usageForVoucher({db,uid,code,maxUses:policy.maxUsesPerAccount,
    ledger:ledger[i],history,ledgerReady:voucherLedgerReady,readOrder})}
  catch(err){fail(err?.code||'VOUCHER_USAGE_UNVERIFIED',503)}
  result.set(code,usage);
 }
 return result;
}
function entitlementsFromUsage(usages){
 const result=new Map();
 for(const [code,usage] of usages){
  // Quotes cannot grant a voucher based on browser input.
  if(usage.remaining===0){
   if(usage.reserved>0)fail('VOUCHER_RESERVED',409);
   fail('VOUCHER_LIMIT_REACHED',409);
  }
  result.set(code,true);
 }
 return result;
}
function quoteFor(request,products,entitlement,now,policies,followedStore=false,membership=false){
 return quoteCheckout({items:request.items,voucherCodes:request.voucherCodes},{products,
  vouchers:policies,voucherEntitlements:entitlement,now,stockPolicy:'strict',
  enableStoreVoucher:true,followedStore,memberActive:membership});
}
/* Bind buyer consent to exactly one server-verified quote (including names, variant IDs, price and vouchers).
 * This is not an authorization token; server recalculates it in the Firestore transaction. */
function quoteHash(quote){return hash(JSON.stringify({items:quote.items,totals:quote.totals,vouchers:quote.vouchers}));}
function summary(quote){return {quoteHash:quoteHash(quote),version:quote.version,items:quote.items.map(({productId,variantId,nama,varian,qty,harga,flash})=>({productId,variantId,nama,varian,qty,harga,flash})),
 totals:quote.totals,vouchers:quote.vouchers,stockStatus:quote.stockStatus,
 warnings:quote.warnings,shippingPotential:quote.shippingPotential};}
function receipt(order,duplicate=false){return {orderId:order.orderId,orderNumber:order.orderNumber||order.orderId,totals:order.totals,
  items:order.items,vouchers:order.vouchers,...(order.shipping?{shipping:order.shipping}:{}),
  duplicate,checkoutStatus:order.status,
  paymentDueAt:order.paymentDueAt?.toDate?.()?.toISOString?.()||
   (order.paymentDueAt instanceof Date?order.paymentDueAt.toISOString():null)};}
function payloadDigest(data){
 const codes=data.voucherCodes||{};
 return hash(JSON.stringify({items:data.items,voucherCodes:{product:codes.product||'',shipping:codes.shipping||'',...(codes.store?{store:codes.store}: {})},
  customer:data.customer,ekspedisi:data.ekspedisi,catatan:data.catatan,quoteHash:data.quoteHash,
   ...(data.shippingQuoteToken?{shippingQuoteToken:data.shippingQuoteToken}:{}),...(data.warehouseId?{warehouseId:data.warehouseId}:{})}));
}
// R3: a customer-facing 12-character order number, while Firestore document ID
// remains stable for stock reservations, voucher claims and request idempotency.
// Collision is fail-closed through a unique Firestore document created atomically.
const ORDER_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function publicOrderNumber(key){
 let n=BigInt('0x'+key.slice(0,14));
 let result='';
 for(let i=0;i<9;i++){result=ORDER_ALPHABET[Number(n%32n)]+result;n/=32n;}
 return 'IS-'+result;
}
function metaRefs(db,uid,requestId,now){
 const key=hash('request\0'+uid+'\0'+requestId);
 const number=publicOrderNumber(key);
 return {attempt:db.collection('checkout_request_keys').doc(key),
  order:db.collection('orders').doc('ORD-'+key.slice(0,48)),
  orderNumber:number,numberRef:db.collection('checkout_order_numbers').doc(number),
  rate:db.collection('checkout_order_limits').doc(hash('rate\0'+uid+'\0'+Math.floor(now/600000)))};
}
function verifiedUser(uid){if(typeof uid!=='string'||uid.length<1||uid.length>128)fail('AUTH_REQUIRED',401)}
function verifiedDependencies({db,seedCatalog,serverTimestamp}){
 if(!db||typeof db.collection!=='function'||typeof db.runTransaction!=='function'||!Array.isArray(seedCatalog)||
 typeof serverTimestamp!=='function')fail('SERVER_CONFIG_INVALID',503);
}
/** Read-only estimate; no stock reserve or voucher claim. */
export async function quoteForUser({db,seedCatalog,uid,body,now=Date.now(),voucherLedgerReady=false}){
 verifiedUser(uid);
 if(!db||typeof db.collection!=='function')fail('SERVER_CONFIG_INVALID',503);
 const req=normalize(body,false),seed=indexSeed(seedCatalog);
 const policies=await accountPolicies(db,uid,await listVoucherCatalog(db,{now}),{codes:voucherCodesFrom(req),now});
 const productRefs=[...new Set(req.items.map(x=>x.productId))].map(id=>({id,ref:db.collection('cms_products').doc(id)}));
 const claims=redemptionRefs(db,uid,req);
 const docs=await Promise.all(productRefs.map(x=>x.ref.get()));
 const ledger=await Promise.all(claims.map(x=>x.ref.get()));
 const history=await readVoucherHistory(db,uid,claims.map(x=>x.code),policies);
 const usages=await usageForClaims({db,uid,claims,ledger,history,policies,voucherLedgerReady,
  readOrder:ref=>ref.get()});
 const map=new Map(productRefs.map((x,i)=>[x.id,docs[i]]));
 const products=prepareProducts(req.items,seed,map);
 for(const {code} of claims){
  const policy=policies.find(x=>x.code===code);
  if(policy?.maxTotalUses==null)continue;
  const cap=await db.collection('checkout_voucher_capacity').doc(code).get();
  const used=cap.exists?Number(cap.data()?.totalReserved||0):0;
  if(!Number.isSafeInteger(used)||used<0||used>=policy.maxTotalUses)fail('VOUCHER_LIMIT_REACHED',409);
 }
 const selectedCodes=Object.values(req.voucherCodes||{}).filter(Boolean);
 const requiring=policies.filter(p=>selectedCodes.includes(p.code));
 const needFollow=requiring.some(p=>p.audience==='follower'||p.requiresFollow===true);
 const needMember=requiring.some(p=>p.audience==='member');
 const follower=needFollow&&(await db.collection('store_followers').doc(uid).get()).data()?.following===true;
 const member=needMember&&memberActive((await db.collection('store_memberships').doc(uid).get()).data(),now,uid);
 const quote=quoteFor(req,products,entitlementsFromUsage(usages),now,policies,follower,member);
 // R20: when multi-origin pricing is enabled, its requirement is PER CART,
 // not a blanket global ban on products without weight/warehouse metadata.
 const multiEnabled=process.env.IMAMSTORE_FINAL_SHIPPING_ENABLED==='true' &&
   process.env.IMAMSTORE_MULTIWAREHOUSE_FINAL_ENABLED==='true';
 const ready=multiEnabled&&autoShippingCartReady(quote.items,products);
 return {...summary(quote),voucherUsage:Object.fromEntries(usages),
  finalShippingRequired:process.env.IMAMSTORE_FINAL_SHIPPING_ENABLED==='true',
  multiWarehouseFinal:ready};
}
// R57B: advisory only. Uses the SAME quote engine and entitlement readers as checkout.
// No order, stock, wallet, voucher ledger, or Biteship writes.
export async function recommendVouchersForUser({db,seedCatalog,uid,body,now=Date.now(),voucherLedgerReady=false}){
 verifiedUser(uid);
 if(!db||typeof db.collection!=='function')fail('SERVER_CONFIG_INVALID',503);
 allowed(body,['action','items'],['action','items']);
 if(body.action!=='recommend_vouchers')fail('ACTION_INVALID');
 const req=normalize({action:'quote',items:body.items},false),seed=indexSeed(seedCatalog);
 const policies=await accountPolicies(db,uid,await listVoucherCatalog(db,{now}),{now});
 const ids=[...new Set(req.items.map(x=>x.productId))];
 const docs=await Promise.all(ids.map(id=>db.collection('cms_products').doc(id).get()));
 const products=prepareProducts(req.items,seed,new Map(ids.map((id,i)=>[id,docs[i]])));
 const plainQuote=quoteFor(req,products,new Map(),now,policies);
 const subtotal=plainQuote.totals.subtotal;
 const possible=policies.filter(v=>v.minimumSubtotal<=subtotal);
 const [follower,member]=await Promise.all([
  possible.some(p=>p.audience==='follower'||p.requiresFollow===true)?db.collection('store_followers').doc(uid).get().then(d=>d.data()?.following===true):false,
  possible.some(p=>p.audience==='member')?db.collection('store_memberships').doc(uid).get().then(d=>memberActive(d.data(),now,uid)):false
 ]);
 const candidates=possible.filter(v=>(v.audience!=='member'||member)&&(!(v.audience==='follower'||v.requiresFollow===true)||follower));
 // Refuse rather than silently truncate a catalog and mislabel an incomplete search.
 if(candidates.length>24)fail('RECOMMENDATION_LIMIT',409);
 const claims=claimsFor(db,uid,candidates.map(v=>v.code));
 const ledger=await Promise.all(claims.map(x=>x.ref.get()));
 const history=await readVoucherHistory(db,uid,claims.map(x=>x.code),policies);
 const orderReads=new Map();
 const readOrder=ref=>{const k=ref.id;if(!k)fail('SERVER_CONFIG_INVALID',503);if(!orderReads.has(k))orderReads.set(k,ref.get());return orderReads.get(k)};
 const usages=await usageForClaims({db,uid,claims,ledger,history,policies,voucherLedgerReady,readOrder});
 const usable=[];
 for(const v of candidates){
  if(!(usages.get(v.code)?.remaining>0))continue;
  if(v.maxTotalUses!=null){
   const cap=await db.collection('checkout_voucher_capacity').doc(v.code).get();
   const used=cap.exists?Number(cap.data()?.totalReserved||0):0;
   if(!Number.isSafeInteger(used)||used<0||used>=v.maxTotalUses)continue;
  }
  usable.push(v);
 }
 const entitlement=new Map(usable.map(v=>[v.code,true]));
 const options=type=>[null,...usable.filter(v=>type==='shipping'?v.type==='shipping_fixed':v.type.startsWith(type+'_'))];
 let best=null;
 const skippable=new Set(['VOUCHER_COMBINATION_FORBIDDEN','VOUCHER_MINIMUM_NOT_MET','VOUCHER_FOLLOW_REQUIRED','VOUCHER_MEMBER_REQUIRED','VOUCHER_EXPIRED','VOUCHER_UNAVAILABLE']);
 // Exhaustive for bounded product/store/shipping slots; all money comes from quoteFor.
 for(const p of options('product'))for(const s of options('store'))for(const h of options('shipping')){
  const codes={product:p?.code||'',store:s?.code||'',shipping:h?.code||''};
  let q;
  try{q=quoteFor({...req,voucherCodes:codes},products,entitlement,now,policies,follower,member)}
  catch(e){if(e instanceof CheckoutQuoteError&&skippable.has(e.code))continue;throw e}
  // Primary: verified merchandise discount. Secondary: potential shipping discount.
  // Fewer vouchers on ties avoids wasting quota for no additional benefit.
  const count=Object.values(codes).filter(Boolean).length;
  const d=q.totals.productDiscount,ship=q.shippingPotential;
  if(!best||d>best.discount||(d===best.discount&&(ship>best.shippingPotential||(ship===best.shippingPotential&&count<best.count)))){
   best={discount:d,shippingPotential:ship,count,codes,subtotal:q.totals.subtotal,merchandiseTotal:q.totals.totalBayar,
    productVoucherDiscount:q.totals.productVoucherDiscount,storeVoucherDiscount:q.totals.storeVoucherDiscount,
    names:{product:p?.name||null,store:s?.name||null,shipping:h?.name||null}};
  }
 }
 if(!best)fail('RECOMMENDATION_UNAVAILABLE',503);
 return {recommendation:best,shippingFinal:false,checkedAt:now};
}

/** Read-only, authenticated voucher balance for the customer's voucher sheet. */
export async function voucherStatusForUser({db,uid,now=Date.now(),voucherLedgerReady=false}){
 verifiedUser(uid);
 if(!db||typeof db.collection!=='function')fail('SERVER_CONFIG_INVALID',503);
 const policies=(await accountPolicies(db,uid,await listVoucherCatalog(db,{now}),{now})).filter(v=>v.maxUsesPerAccount!=null);
 const claims=claimsFor(db,uid,policies.map(v=>v.code));
 const knownOrders=new Map();
 const history=await readVoucherHistory(db,uid,claims.map(x=>x.code),policies,knownOrders);
 // This read-only view can reuse order snapshots already verified for this customer.
 // The redemption transaction continues to read and verify its own order snapshots.
 const readOrder=ref=>{
  if(!knownOrders.has(ref.id))knownOrders.set(ref.id,ref.get());
  return knownOrders.get(ref.id);
 };
 const entries=await Promise.all(policies.map(async(policy,index)=>{
  const code=policy.code;
  try{
   const ledger=await claims[index].ref.get();
   const usage=await usageForVoucher({db,uid,code,maxUses:policy.maxUsesPerAccount,
    ledger,history,ledgerReady:voucherLedgerReady,readOrder});
   const expired=now>Date.parse(policy.expiresOn+'T23:59:59.999+07:00');
   return [code,{limit:usage.limit,used:usage.used,reserved:usage.reserved,
    remaining:usage.remaining,status:expired?'expired':usage.status}];
  }catch(error){
   if(!['VOUCHER_USAGE_UNVERIFIED','VOUCHER_HISTORY_TOO_LARGE'].includes(error?.code))throw error;
   return [code,{status:'unverified'}];
  }
 }));
 const vouchers=Object.fromEntries(entries);
 return {vouchers};
}
/** Server-only write, OFF in HTTP handler unless explicit gate enabled.
 * Firestore transaction reads all catalog/ledger/idempotency/rate docs before writes.
 * max 6 distinct create orders per 10-min UID bucket, with idempotent retries free.
 */
export async function createForUser({db,seedCatalog,uid,body,now=Date.now(),
 serverTimestamp,voucherLedgerReady=false,expiryEnabled=false}){
 verifiedUser(uid);
 verifiedDependencies({db,seedCatalog,serverTimestamp});
 const req=normalize(body,true),seed=indexSeed(seedCatalog),digest=payloadDigest(req);
 const meta=metaRefs(db,uid,req.requestId,now);
 const productRefs=[...new Set(req.items.map(x=>x.productId))].map(id=>({id,ref:db.collection('cms_products').doc(id)}));
 const claims=redemptionRefs(db,uid,req);
 const initialPolicies=await accountPolicies(db,uid,await listVoucherCatalog(db,{now}),{codes:voucherCodesFrom(req),now});
 // Browser cannot write new /orders after R24 cutover; legacy account history is read-only.
 const history=await readVoucherHistory(db,uid,claims.map(x=>x.code),initialPolicies);
 return db.runTransaction(async tx=>{
  const policies=await accountPolicies(db,uid,await listVoucherCatalogInTransaction(tx,db,{now:Date.now()}),{codes:voucherCodesFrom(req),tx,now:Date.now()});
  const caps=claims.map(x=>({code:x.code,ref:db.collection('checkout_voucher_capacity').doc(x.code)}));
  const refs=[meta.attempt,...productRefs.map(x=>x.ref),...claims.map(x=>x.ref),...caps.map(x=>x.ref),meta.rate];
  const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
  const old=snapshots[0];
  if(old.exists){
   if(old.data()?.uid!==uid||old.data()?.payloadDigest!==digest||old.data()?.orderId!==meta.order.id)
    fail('REQUEST_ID_REUSED',409);
   const orderSnap=await tx.get(meta.order);
   if(!orderSnap.exists||orderSnap.data()?.uid!==uid)fail('ORDER_REFERENCE_BROKEN',503);
   if(CANCELLED.has(statusOf(orderSnap.data())))fail('ORDER_ALREADY_CLOSED',409);
   return receipt(orderSnap.data(),true);
  }
  const cms=new Map(productRefs.map((p,i)=>[p.id,snapshots[1+i]]));
  const products=prepareProducts(req.items,seed,cms);
  const firstClaim=1+productRefs.length;
  const claimSnapshots=snapshots.slice(firstClaim,firstClaim+claims.length);
  // Re-read every historical and current claim order inside the transaction.
  // The shared claim document serializes concurrent orders for the same UID/code.
  const usages=await usageForClaims({db,uid,claims,ledger:claimSnapshots,history,policies,
   voucherLedgerReady,readOrder:ref=>tx.get(ref)});
  // Follower eligibility must be re-read INSIDE the order transaction, before any write.
  const selectedCodes=Object.values(req.voucherCodes||{}).filter(Boolean);
  const requiring=policies.filter(p=>selectedCodes.includes(p.code));
  const needFollow=requiring.some(p=>p.audience==='follower'||p.requiresFollow===true);
  const needMember=requiring.some(p=>p.audience==='member');
  const follower=needFollow&&(await tx.get(db.collection('store_followers').doc(uid))).data()?.following===true;
  const member=needMember&&memberActive((await tx.get(db.collection('store_memberships').doc(uid))).data(),Date.now(),uid);
  const quote=quoteFor(req,products,entitlementsFromUsage(usages),Date.now(),policies,follower,member);
  // Prevent price / voucher / variant changes between quote and order creation.
  if(quoteHash(quote)!==req.quoteHash)fail('QUOTE_CHANGED',409);
  // R13: shipping total is NEVER accepted as a browser number. It is reconstructed
  // from a five-minute HMAC courier quote bound to UID, product quote and postal code.
  const multiEnabled=process.env.IMAMSTORE_FINAL_SHIPPING_ENABLED==='true' &&
    process.env.IMAMSTORE_MULTIWAREHOUSE_FINAL_ENABLED==='true';
  // Re-evaluate exactly the same readiness predicate as the quote read,
  // against freshly verified CMS product/variant records INSIDE this transaction.
  // If ANY item lacks metadata, keep the entire cart in legacy confirmation.
  const finalShipping=process.env.IMAMSTORE_FINAL_SHIPPING_ENABLED==='true';
  if(multiEnabled&&!autoShippingCartReady(quote.items,products))fail('PRODUCT_WEIGHT_UNAVAILABLE',409);
  let payableTotals={...quote.totals},shippingRecord=null;
  if(finalShipping && process.env.IMAMSTORE_MULTIWAREHOUSE_FINAL_ENABLED==='true'){
   // R17B: verify an offer covering EVERY warehouse, not the R13 one-origin token.
   // The extra warehouse reads happen inside the SAME transaction before writes.
   if(!req.shippingQuoteToken)fail('SHIPPING_QUOTE_REQUIRED',409);
   let groups,verified;
   try{
    if(!req.warehouseId)fail('SHIPPING_WAREHOUSE_REQUIRED',409);
    const warehouseRef=db.collection('store_warehouses').doc(req.warehouseId);
    const warehouseDoc=await tx.get(warehouseRef);
    const warehouses=new Map([[req.warehouseId,warehouseDoc.exists?warehouseDoc.data():null]]);
    groups=selectedWarehouseGroups(quote.items,products,req.warehouseId,warehouses);
    verified=verifyMultiShippingOption({secret:process.env.IMAMSTORE_SHIPPING_SECRET,
     token:req.shippingQuoteToken,uid,quoteHash:quoteHash(quote),destinationPostal:req.customer.kodepos,
     groups,productTotal:quote.totals.totalBayar,
     potential:Number(quote.vouchers?.shipping?.potentialDiscount||0),now:Date.now()});
   }catch(e){if(e instanceof ShippingError)fail(e.code,e.status);throw e}
   if(req.ekspedisi!==verified.label)fail('SHIPPING_COURIER_MISMATCH',409);
   payableTotals={...quote.totals,shippingFee:verified.totals.shippingFee,
    shippingDiscount:verified.totals.shippingDiscount,totalBayar:verified.totals.total};
   shippingRecord={provider:'biteship',mode:'customer-selected-warehouse',label:verified.label,
    warehouseId:req.warehouseId,warehouseName:groups[0].warehouseLabel,
    fee:verified.totals.shippingFee,discount:verified.totals.shippingDiscount,
    insuranceFee:verified.insuranceFee,
    packages:verified.packages.map(p=>({warehouseId:p.warehouseId,
     warehouseLabel:p.warehouseLabel,originPostal:p.originPostal,
     courier:p.code,service:p.service,fee:p.price,insuranceFee:p.insuranceFee})),
    quoteExpiresAt:new Date(verified.expiresAt)};
  }else if(finalShipping){
   if(!req.shippingQuoteToken)fail('SHIPPING_QUOTE_REQUIRED',409);
   let signed;
   try{signed=verifyOption(process.env.IMAMSTORE_SHIPPING_SECRET,req.shippingQuoteToken,uid,
     quoteHash(quote),req.customer.kodepos,Date.now());}
   catch(e){if(e instanceof ShippingError)fail(e.code,e.status);throw e}
   const parcel=parcelItems(quote.items,products);
   const parcelHash=hash(JSON.stringify(parcel));
   if(signed.parcelHash!==parcelHash || signed.originPostal!==process.env.IMAMSTORE_ORIGIN_POSTAL)
    fail('SHIPPING_PARCEL_CHANGED',409);
   const insuranceValue=process.env.IMAMSTORE_SHIPPING_INSURANCE_ENABLED==='true'
    ?parcel.reduce((n,i)=>n+i.value*i.quantity,0):0;
   if(signed.insuranceValue!==insuranceValue)fail('SHIPPING_INSURANCE_MISMATCH',409);
   if(!Number.isSafeInteger(signed.insuranceFee)||signed.insuranceFee<0||
      !Number.isSafeInteger(signed.shippingEligibleFee)||signed.shippingEligibleFee<0||
      signed.insuranceFee+signed.shippingEligibleFee>signed.price)fail('SHIPPING_QUOTE_INVALID',409);
   const label=String(signed.label||'');
   if(!label||label.length>100||/[\x00-\x1f\x7f]/.test(label)||label!==req.ekspedisi)fail('SHIPPING_COURIER_MISMATCH',409);
   let shippingTotal;
   try{shippingTotal=shippingTotals(quote.totals.totalBayar,signed.price,
      Number(quote.vouchers?.shipping?.potentialDiscount||0),signed.shippingEligibleFee);}
   catch(e){if(e instanceof ShippingError)fail(e.code,e.status);throw e}
   if(shippingTotal.shippingDiscount!==signed.discount)fail('SHIPPING_QUOTE_MISMATCH',409);
   payableTotals={...quote.totals,shippingFee:shippingTotal.shippingFee,
     shippingDiscount:shippingTotal.shippingDiscount,totalBayar:shippingTotal.total};
   shippingRecord={provider:'biteship',courier:signed.courier,service:signed.service,label,
     fee:shippingTotal.shippingFee,discount:shippingTotal.shippingDiscount,insuranceFee:signed.insuranceFee,
     quotedAt:new Date(signed.expiresAt-5*60000),quoteExpiresAt:new Date(signed.expiresAt)};
  }else if(req.shippingQuoteToken){fail('SHIPPING_FINAL_NOT_ENABLED',409)}

  const rateSnap=snapshots[snapshots.length-1];
  const count=rateSnap.exists?rateSnap.data()?.count:0;
  if(!Number.isSafeInteger(count)||count<0||count>=6)fail('ORDER_RATE_LIMITED',429);
  // Global voucher quota is counted atomically on first order creation.
  // The counter is conservative: cancellation does not automatically reissue quota.
  const capStart=firstClaim+claims.length;
  for(let i=0;i<claims.length;i++){
   const p=policies.find(x=>x.code===claims[i].code);
   if(!p)fail('VOUCHER_UNAVAILABLE',409);
   if(p.maxTotalUses==null)continue;
   const snap=snapshots[capStart+i];
   const total=snap.exists?Number(snap.data()?.totalReserved||0):0;
   if(!Number.isSafeInteger(total)||total<0||total>=p.maxTotalUses)fail('VOUCHER_LIMIT_REACHED',409);
  }
  // RESERVE saleable CMS stock atomically in the SAME transaction as the order.
  // Retry on concurrent checkout re-reads CMS; a second order cannot spend the same 100 units.
  const allocations=allocationPlan(quote.items,products);
  const stockWrites=stockPatches(products,allocations,-1);
  // All Firestore reads must precede writes, including implicit order-exists check.
  const timestamp=serverTimestamp();
  // Time is authoritative server time. Legacy R1 orders without dueAt are excluded from auto-expiry.
  const paymentDueAt=expiryEnabled?new Date(Date.now()+60*60_000):null;
  const order={orderId:meta.order.id,orderNumber:meta.orderNumber,uid,customer:req.customer,ekspedisi:req.ekspedisi,
   catatan:req.catatan,items:quote.orderItems.map(i=>({...i})),totals:payableTotals,
   ...(shippingRecord?{shipping:shippingRecord}:{}),
   vouchers:{...quote.vouchers},voucherCodes:{product:req.voucherCodes?.product||null,shipping:req.voucherCodes?.shipping||null,
    ...(req.voucherCodes?.store?{store:req.voucherCodes.store}: {})},
   status:'checkout_created',channel:'whatsapp',
   createdAt:timestamp,updatedAt:timestamp,...(paymentDueAt?{paymentDueAt}:{})};
  for(const [id,patch] of stockWrites)tx.set(db.collection('cms_products').doc(id),patch,{merge:true});
  // One immutable record of stock held by this order. Admin can release it exactly once.
  tx.create(db.collection('checkout_stock_reservations').doc(meta.order.id),{
   orderId:meta.order.id,uid,state:'reserved',items:allocations,
   ...(paymentDueAt?{expiresAt:paymentDueAt}:{}),createdAt:timestamp,updatedAt:timestamp});
  tx.create(meta.order,order);
  tx.create(meta.numberRef,{orderId:meta.order.id,uid,createdAt:timestamp});
  // Preserve permanent Variant ID privately without changing the legacy order schema.
  tx.create(db.collection('checkout_order_variants').doc(meta.order.id),{
   orderId:meta.order.id,uid,items:quote.items.map(x=>({productId:x.productId,variantId:x.variantId,qty:x.qty})),
   createdAt:timestamp});
  tx.create(meta.attempt,{uid,orderId:meta.order.id,payloadDigest:digest,createdAt:timestamp});
  for(let i=0;i<claims.length;i++){
   const x=claims[i],usage=usages.get(x.code);
   // Keep the legacy orderId field for older readers, and record all active/used claims.
   const payload={uid,code:x.code,orderId:meta.order.id,
    orderIds:[...usage.liveLedgerIds,meta.order.id],state:'reserved',updatedAt:timestamp};
   if(claimSnapshots[i].exists)tx.set(x.ref,payload,{merge:true});
   else tx.create(x.ref,{...payload,createdAt:timestamp});
  }
  for(let i=0;i<claims.length;i++){
   const p=policies.find(x=>x.code===claims[i].code);
   if(p?.maxTotalUses==null)continue;
   const previous=snapshots[capStart+i];
   const total=previous.exists?Number(previous.data().totalReserved||0):0;
   tx.set(caps[i].ref,{code:claims[i].code,totalReserved:total+1,updatedAt:timestamp}, {merge:true});
  }
  tx.set(meta.rate,{count:count+1,updatedAt:timestamp});
  return receipt(order,false);
 });
}
export const CHECKOUT_STAGE_13={version:'api-r1',maxLines:MAX_CHECKOUT_LINES,orderWriteEnabledByDefault:false};
