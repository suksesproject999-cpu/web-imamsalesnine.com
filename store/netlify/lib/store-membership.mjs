/** R44 ImamStore Membership: independent of follows and voucher usage.
 * Only Firebase Admin SDK may mutate store_memberships; browser receives a safe projection.
 * Status activation requires a completed OWN order or an audited admin grant.
 */
import {createHmac,timingSafeEqual} from 'node:crypto';
export const MEMBERSHIP_COLLECTION='store_memberships';
export const COMPLETED_STATUS=new Set(['selesai','completed','complete','delivered']);
const ACTIVE='active';
const VALID=new Set(['pending','active','suspended']);
const ORDER_ID=/^[A-Za-z0-9_-]{4,100}$/;
export class MembershipError extends Error {constructor(code,status=400){super(code);this.code=code;this.status=status}}
const fail=(code,status)=>{throw new MembershipError(code,status)};
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const day=()=>new Date().toISOString();
// Defense in depth: Firestore client rules must also deny all membership writes.
// A server-only keyed seal prevents a forged client document from unlocking vouchers.
function signingKey(){return String(process.env.IMAMSTORE_MEMBERSHIP_SECRET||process.env.FIREBASE_PRIVATE_KEY||'').trim()}
const sealInput=(uid,d)=>JSON.stringify([uid,d.status,d.tier,d.activatedAt||null,d.expiresAt||null,d.sourceOrderId||null]);
function seal(uid,d){const key=signingKey();if(key.length<32)throw new MembershipError('MEMBERSHIP_SERVER_KEY_MISSING',503);
 return createHmac('sha256',key).update('imamstore-membership-v1\0'+sealInput(uid,d)).digest('hex');}
export function verifyMembership(data,uid){
 if(!data||data.uid!==uid||typeof data.seal!=='string'||!/^[a-f0-9]{64}$/.test(data.seal))return false;
 try{const valid=seal(uid,data);return timingSafeEqual(Buffer.from(valid,'hex'),Buffer.from(data.seal,'hex'))}
 catch{return false}
}
export function membershipProjection(data){
 const d=data&&typeof data==='object'?data:{};
 const status=VALID.has(d.status)?(d.status==='active'&&!verifyMembership(d,d.uid)?'pending':d.status):'none';
 return {status,tier:status===ACTIVE?'regular':null,active:status===ACTIVE,
  enrolledAt:typeof d.enrolledAt==='string'?d.enrolledAt:null,
  activatedAt:typeof d.activatedAt==='string'?d.activatedAt:null,
  expiresAt:typeof d.expiresAt==='string'?d.expiresAt:null};
}
export function memberActive(data,now=Date.now(),uid=data?.uid){
 if(!data||data.status!==ACTIVE||data.tier!=='regular'||!verifyMembership(data,uid))return false;
 if(data.expiresAt!=null){const t=Date.parse(data.expiresAt);if(!Number.isFinite(t)||now>=t)return false}
 return true;
}
export function validCompletedOrder(order,uid){
 const o=order&&typeof order==='object'?order:{};
 return o.uid===uid&&COMPLETED_STATUS.has(String(o.status||'').trim().toLowerCase());
}
async function findEligibleOrder({db,uid,orderNumber}){
 if(orderNumber){
  if(typeof orderNumber!=='string'||!ORDER_ID.test(orderNumber))fail('ORDER_NUMBER_INVALID');
  let doc=await db.collection('orders').doc(orderNumber).get();
  if(doc.exists){if(validCompletedOrder(doc.data(),uid))return doc.id;
   fail('ORDER_NOT_ELIGIBLE',409)}
  const snap=await db.collection('orders').where('orderNumber','==',orderNumber).limit(2).get();
  const matches=snap.docs.filter(d=>validCompletedOrder(d.data(),uid));
  if(matches.length===1)return matches[0].id;
  fail('ORDER_NOT_ELIGIBLE',409);
 }
 // Explicit check (not polling): bounded single-field UID query, avoids composite indexes.
 const snap=await db.collection('orders').where('uid','==',uid).limit(30).get();
 const eligible=snap.docs.find(d=>validCompletedOrder(d.data(),uid));
 return eligible?.id||null;
}
export async function readMembership(db,uid){
 if(typeof uid!=='string'||!uid)fail('CUSTOMER_REQUIRED',401);
 const snap=await db.collection(MEMBERSHIP_COLLECTION).doc(uid).get();
 return membershipProjection(snap.exists?snap.data():null);
}
export async function enrollMembership(db,uid,accept){
 if(accept!==true)fail('MEMBERSHIP_CONSENT_REQUIRED');
 const ref=db.collection(MEMBERSHIP_COLLECTION).doc(uid);
 return db.runTransaction(async tx=>{
  const doc=await tx.get(ref),data=doc.exists?doc.data():null;
  if(!data){const initial={uid,status:'pending',tier:'regular',enrolledAt:day(),activatedAt:null,
    expiresAt:null,sourceOrderId:null,updatedAt:day(),source:'customer-opt-in'};tx.create(ref,{...initial,seal:seal(uid,initial)});return {status:'pending',active:false}}
  // Enroll is idempotent. Suspended members cannot self-reinstate.
  return membershipProjection(data);
 });
}
export async function refreshMembership(db,uid,orderNumber=null){
 const ref=db.collection(MEMBERSHIP_COLLECTION).doc(uid);
 const old=await ref.get();
 if(!old.exists)fail('MEMBERSHIP_ENROLL_FIRST',409);
 if(old.data()?.status==='suspended')fail('MEMBERSHIP_SUSPENDED',403);
 if(memberActive(old.data()))return membershipProjection(old.data());
 if(old.data()?.status!=='pending')fail('MEMBERSHIP_STATUS_INVALID',409);
 const eligibleOrder=await findEligibleOrder({db,uid,orderNumber});
 if(!eligibleOrder)return {...membershipProjection(old.data()),eligible:false};
 return db.runTransaction(async tx=>{
  const doc=await tx.get(ref),state=doc.exists?doc.data():null;
  if(!state||state.uid!==uid)fail('MEMBERSHIP_STATUS_INVALID',409);
  if(state.status==='suspended')fail('MEMBERSHIP_SUSPENDED',403);
  if(memberActive(state))return membershipProjection(state);
  if(state.status!=='pending')fail('MEMBERSHIP_STATUS_INVALID',409);
  // Re-read exact order in the SAME transaction to prevent stale/forged eligibility.
  const orderDoc=await tx.get(db.collection('orders').doc(eligibleOrder));
  if(!orderDoc.exists||!validCompletedOrder(orderDoc.data(),uid))fail('ORDER_NOT_ELIGIBLE',409);
  const now=day();const next={...state,status:ACTIVE,tier:'regular',activatedAt:now,sourceOrderId:eligibleOrder,updatedAt:now,source:'completed-order'};tx.update(ref,{status:ACTIVE,tier:'regular',activatedAt:now,sourceOrderId:eligibleOrder,updatedAt:now,source:'completed-order',seal:seal(uid,next)});
  return {status:ACTIVE,tier:'regular',active:true,enrolledAt:state.enrolledAt||null,activatedAt:now,expiresAt:null};
 });
}
export async function adminSetMembership(db,uid,status,adminUid){
 if(!VALID.has(status))fail('MEMBERSHIP_STATUS_INVALID');
 if(typeof uid!=='string'||uid.length>128||!uid.trim())fail('MEMBERSHIP_UID_INVALID');
 const ref=db.collection(MEMBERSHIP_COLLECTION).doc(uid),audit=db.collection('store_membership_audit').doc();
 return db.runTransaction(async tx=>{
  const old=await tx.get(ref),prior=old.exists?old.data():null;
  if(prior?.status===status && (status!=='active'||memberActive(prior,Date.now(),uid)))return membershipProjection(prior);
  const now=day();const value={uid,status,tier:'regular',enrolledAt:prior?.enrolledAt||now,
   activatedAt:status===ACTIVE?(prior?.activatedAt||now):null,expiresAt:null,
   sourceOrderId:prior?.sourceOrderId||null,updatedAt:now,source:'admin-review'};
  tx.set(ref,{...value,seal:seal(uid,value)},{merge:true});tx.create(audit,{uid,by:adminUid,from:prior?.status||'none',to:status,at:now});
  return membershipProjection(value);
 });
}

/** R61A: read-only account summary. No points, ledger or voucher mutation. */
const safeMoney=v=>Number.isSafeInteger(v)&&v>=0&&v<=10000000000;
export function completedSavings(order,uid){
 if(!validCompletedOrder(order,uid))return null;
 const t=order.totals;
 if(!t||!safeMoney(t.subtotal)||t.subtotal===0||!safeMoney(t.productDiscount)||t.productDiscount>t.subtotal||!safeMoney(t.totalBayar))return null;
 // productDiscount already includes product + store; never add components again.
 const shipping=t.shippingDiscount??0, fee=t.shippingFee??0;
 if(!safeMoney(shipping)||!safeMoney(fee)||shipping>fee)return null;
 if(t.totalBayar!==t.subtotal-t.productDiscount+fee-shipping)return null;
 return t.productDiscount+shipping;
}
export async function membershipOverview(db,uid,{catalog,now=Date.now()}={}){
 if(typeof uid!=='string'||!uid)fail('CUSTOMER_REQUIRED',401);
 const [member,snap]=await Promise.all([
  db.collection(MEMBERSHIP_COLLECTION).doc(uid).get(),
  db.collection('orders').where('uid','==',uid).limit(101).get()
 ]);
 const active=member.exists&&memberActive(member.data(),now,uid);
 const docs=snap.docs.slice(0,100);let completed=0,verified=0,savings=0;
 for(const d of docs){const o=d.data();if(!validCompletedOrder(o,uid))continue;completed++;
  const value=completedSavings(o,uid);if(value!==null){verified++;savings+=value}}
 const result={completed,verified,savings,scanned:docs.length,partial:snap.docs.length>100,active,offers:null};
 if(active)result.loyalty=loyaltyPreview(docs,uid,active,result.partial);
 if(active&&typeof catalog==='function'){
  try{const today=new Date(now+7*3600000).toISOString().slice(0,10),until=new Date(now+7*3600000+7*86400000).toISOString().slice(0,10);
   const policies=await catalog(db,{now});
   result.offers=policies.filter(v=>v.audience==='member'&&v.active===true&&(!v.startsOn||v.startsOn<=today)&&v.expiresOn>=today&&v.expiresOn<=until)
    .sort((a,b)=>a.expiresOn.localeCompare(b.expiresOn)||a.code.localeCompare(b.code)).slice(0,5).map(v=>({name:v.name,expiresOn:v.expiresOn}));
  }catch{/* A failed catalog never becomes a false claim of no offers. */}
 }
 return result;
}

/** R61B: non-redeemable loyalty preview, not a stored wallet or payment instrument. */
const FINAL_LOYALTY_STATUS=new Set(['selesai','completed','complete']);
export function loyaltyPoints(order,uid){
 if(!order||order.uid!==uid||!FINAL_LOYALTY_STATUS.has(String(order.status||'').trim().toLowerCase()))return null;
 // Existing schema has no canonical refund ledger. Exclude known flags; no monetary entitlement.
 if(order.refunded===true||order.returned===true||order.cancelled===true||order.refund!=null||order.returnRequest!=null||order.refundAmount!=null&&order.refundAmount!==0||order.totals?.refundAmount!=null&&order.totals.refundAmount!==0||order.refundStatus!=null&&order.refundStatus!==''&&order.refundStatus!=='none'||order.returnStatus!=null&&order.returnStatus!==''&&order.returnStatus!=='none')return null;
 if(order.paymentStatus!=null&&!['paid','lunas','verified','confirmed','settled'].includes(String(order.paymentStatus).toLowerCase()))return null;
 if(completedSavings(order,uid)===null)return null;
 return Math.floor((order.totals.subtotal-order.totals.productDiscount)/1000);
}
export function loyaltyPreview(docs,uid,active,partial=false){
 if(!active)return null;
 const seen=new Set();let points=0,eligible=0;
 for(const d of docs.slice(0,100)){
  if(typeof d.id!=='string'||!d.id||seen.has(d.id))continue;
  seen.add(d.id);const o=d.data();if(o?.orderId!=null&&o.orderId!==d.id)continue;
  const value=loyaltyPoints(o,uid);if(value===null)continue;points+=value;eligible++;
 }
 return {points,eligible,scanned:Math.min(docs.length,100),partial:!!partial,redeemable:false,rate:1000};
}
/** Bounded aggregate only; does not send customer identities, balances or raw orders. */
export async function membershipAnalytics(db,now=Date.now()){
 const [members,orders]=await Promise.all([db.collection(MEMBERSHIP_COLLECTION).limit(201).get(),db.collection('orders').limit(201).get()]);
 const active=new Set(),seen=new Set(),counts=new Map();let registered=0,pending=0,suspended=0,unverified=0,points=0,eligible=0,savings=0;
 for(const d of members.docs.slice(0,200)){
  const m=d.data();if(seen.has(d.id))continue;seen.add(d.id);
  if(!verifyMembership(m,d.id)||!VALID.has(m.status)){unverified++;continue;}
  registered++;if(memberActive(m,now,d.id))active.add(d.id);else if(m.status==='pending')pending++;else if(m.status==='suspended')suspended++;else unverified++;
 }
 seen.clear();for(const d of orders.docs.slice(0,200)){
  if(seen.has(d.id))continue;seen.add(d.id);const o=d.data();if(!active.has(o?.uid)||o.orderId!=null&&o.orderId!==d.id)continue;
  const v=loyaltyPoints(o,o.uid);if(v===null)continue;eligible++;points+=v;savings+=completedSavings(o,o.uid);counts.set(o.uid,(counts.get(o.uid)||0)+1);
 }
 return {registered,active:active.size,pending,suspended,unverified,eligible,repeat:[...counts.values()].filter(x=>x>=2).length,points,savings,memberScanned:Math.min(200,members.docs.length),orderScanned:Math.min(200,orders.docs.length),partial:members.docs.length>200||orders.docs.length>200};
}
