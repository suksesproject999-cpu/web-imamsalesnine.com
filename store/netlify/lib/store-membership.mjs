/** R44 ImamStore Membership: independent of follows and voucher usage.
 * Only Firebase Admin SDK may mutate store_memberships; browser receives a safe projection.
 * Status activation requires a completed OWN order or an audited admin grant.
 */
import {createHmac,timingSafeEqual,createHash} from 'node:crypto';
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
export function membershipProjection(data,uid=data?.uid,now=Date.now()){
 const d=data&&typeof data==='object'?data:{};
 if(!data)return {status:'none',tier:null,active:false,enrolledAt:null,activatedAt:null,expiresAt:null};
 const valid=verifyMembership(d,uid)&&VALID.has(d.status)&&d.tier==='regular';
 const active=valid&&memberActive(d,now,uid);
 const status=!valid?'review':d.status==='active'&&!active?'expired':d.status;
 return {status,tier:active?'regular':null,active,
  manualReview:valid&&d.status==='pending'&&d.source==='admin-review',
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
 return o.uid===uid&&COMPLETED_STATUS.has(String(o.status||'').trim().toLowerCase())&&!refunded(o);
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
 // Query the eligible statuses first, then paginate the UID's history without
 // assuming the first 30 documents represent the user's purchases.
 const base=db.collection('orders').where('uid','==',uid);
 let cursor=null;
 for(let page=0;page<20;page++){
  let q=base.orderBy('__name__').limit(100);if(cursor)q=q.startAfter(cursor);
  const snap=await q.get();
  const eligible=snap.docs.find(d=>validCompletedOrder(d.data(),uid));
  if(eligible)return eligible.id;
  if(snap.docs.length<100)return null;
  cursor=snap.docs.at(-1);
 }
 fail('MEMBERSHIP_HISTORY_REVIEW',409);
}
export async function readMembership(db,uid,{activate=true}={}){
 if(typeof uid!=='string'||!uid)fail('CUSTOMER_REQUIRED',401);
 const snap=await db.collection(MEMBERSHIP_COLLECTION).doc(uid).get();
 const data=snap.exists?snap.data():null;
 if(activate&&data?.status==='pending'&&verifyMembership(data,uid)&&data.source!=='admin-review'){
  return refreshMembership(db,uid);
 }
 return membershipProjection(data,uid);
}
export async function enrollMembership(db,uid,accept){
 if(accept!==true)fail('MEMBERSHIP_CONSENT_REQUIRED');
 const ref=db.collection(MEMBERSHIP_COLLECTION).doc(uid);
 return db.runTransaction(async tx=>{
  const doc=await tx.get(ref),data=doc.exists?doc.data():null;
  if(!data){const initial={uid,status:'pending',tier:'regular',enrolledAt:day(),activatedAt:null,
    expiresAt:null,sourceOrderId:null,updatedAt:day(),source:'customer-opt-in'};tx.create(ref,{...initial,seal:seal(uid,initial)});return membershipProjection({...initial, seal:seal(uid,initial)},uid)}
  // Enroll is idempotent. Suspended members cannot self-reinstate.
  return membershipProjection(data,uid);
 });
}
export async function refreshMembership(db,uid,orderNumber=null){
 const ref=db.collection(MEMBERSHIP_COLLECTION).doc(uid);
 const old=await ref.get();
 if(!old.exists)fail('MEMBERSHIP_ENROLL_FIRST',409);
 if(old.data()?.status==='suspended')fail('MEMBERSHIP_SUSPENDED',403);
 if(!verifyMembership(old.data(),uid))fail('MEMBERSHIP_STATUS_INVALID',409);
 if(memberActive(old.data(),Date.now(),uid))return membershipProjection(old.data(),uid);
 if(old.data()?.source==='admin-review'&&old.data()?.status==='pending')return membershipProjection(old.data(),uid);
 if(old.data()?.status!=='pending')fail('MEMBERSHIP_STATUS_INVALID',409);
 const eligibleOrder=await findEligibleOrder({db,uid,orderNumber});
 if(!eligibleOrder)return {...membershipProjection(old.data(),uid),eligible:false};
 return db.runTransaction(async tx=>{
  const doc=await tx.get(ref),state=doc.exists?doc.data():null;
  if(!state||state.uid!==uid)fail('MEMBERSHIP_STATUS_INVALID',409);
  if(state.status==='suspended')fail('MEMBERSHIP_SUSPENDED',403);
  if(memberActive(state,Date.now(),uid))return membershipProjection(state,uid);
  if(!verifyMembership(state,uid)||state.status!=='pending')fail('MEMBERSHIP_STATUS_INVALID',409);
  if(state.source==='admin-review')return membershipProjection(state,uid);
  // Re-read exact order in the SAME transaction to prevent stale/forged eligibility.
  const orderDoc=await tx.get(db.collection('orders').doc(eligibleOrder));
  if(!orderDoc.exists||!validCompletedOrder(orderDoc.data(),uid))fail('ORDER_NOT_ELIGIBLE',409);
  const now=day();const next={...state,status:ACTIVE,tier:'regular',activatedAt:now,sourceOrderId:eligibleOrder,updatedAt:now,source:'completed-order'};tx.update(ref,{status:ACTIVE,tier:'regular',activatedAt:now,sourceOrderId:eligibleOrder,updatedAt:now,source:'completed-order',seal:seal(uid,next)});
  return {status:ACTIVE,tier:'regular',active:true,enrolledAt:state.enrolledAt||null,activatedAt:now,expiresAt:null};
 });
}
export async function adminSetMembership(db,uid,status,adminUid,reason=''){
 if(!VALID.has(status))fail('MEMBERSHIP_STATUS_INVALID');
 if(typeof reason!=='string'||reason.trim().length<3||reason.length>200)fail('MEMBERSHIP_REASON_REQUIRED');
 if(typeof uid!=='string'||uid.length>128||!uid.trim())fail('MEMBERSHIP_UID_INVALID');
 const ref=db.collection(MEMBERSHIP_COLLECTION).doc(uid),audit=db.collection('store_membership_audit').doc();
 return db.runTransaction(async tx=>{
  const old=await tx.get(ref),prior=old.exists?old.data():null;
  if(prior?.status===status && verifyMembership(prior,uid) && (status!=='active'||memberActive(prior,Date.now(),uid))&&(status!=='pending'||prior.source==='admin-review'))return membershipProjection(prior,uid);
  const now=day();const value={uid,status,tier:'regular',enrolledAt:prior?.enrolledAt||now,
   activatedAt:status===ACTIVE?(prior?.activatedAt||now):null,expiresAt:null,
   sourceOrderId:prior?.sourceOrderId||null,updatedAt:now,source:'admin-review'};
  tx.set(ref,{...value,seal:seal(uid,value)},{merge:true});tx.create(audit,{uid,by:adminUid,from:prior?.status||'none',to:status,at:now,reason:reason.trim()});
  return membershipProjection({...value,seal:seal(uid,value)},uid);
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
const FINAL_LOYALTY_STATUS=new Set(['selesai','completed','complete']);
function refunded(order){
 return order?.refunded===true||order?.returned===true||order?.cancelled===true||
 order?.refund!=null||order?.returnRequest!=null||order?.refundAmount!=null&&order.refundAmount!==0||
 order?.totals?.refundAmount!=null&&order.totals.refundAmount!==0||
 order?.refundStatus!=null&&order.refundStatus!==''&&order.refundStatus!=='none'||
 order?.returnStatus!=null&&order.returnStatus!==''&&order.returnStatus!=='none';
}
export function loyaltyPoints(order,uid){
 if(!order||order.uid!==uid||!FINAL_LOYALTY_STATUS.has(String(order.status||'').trim().toLowerCase())||refunded(order))return null;
 if(order.paymentStatus!=null&&!['paid','lunas','verified','confirmed','settled'].includes(String(order.paymentStatus).toLowerCase()))return null;
 if(completedSavings(order,uid)===null)return null;
 return Math.floor((order.totals.subtotal-order.totals.productDiscount)/1000);
}
export const REWARD_PREFIX='IMR86_';
const LIMIT=400, REWARD_LIMIT=30, ISSUED_LIMIT=10;
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const today=now=>new Date(now+7*3600000).toISOString().slice(0,10);
const keyHash=(x)=>createHash('sha256').update(x).digest('hex');
const memberRef=(db,uid)=>db.collection(MEMBERSHIP_COLLECTION).doc(uid);
const walletRef=(db,uid)=>memberRef(db,uid).collection('loyalty').doc('state');
const rewardsRef=(db,uid)=>memberRef(db,uid).collection('reward_vouchers');
const templatesRef=db=>db.collection('store_membership_rewards');
function mac(label,uid,body){
 const key=signingKey();if(key.length<32)fail('MEMBERSHIP_SERVER_KEY_MISSING',503);
 return createHmac('sha256',key).update(label+'\0'+uid+'\0'+JSON.stringify(body,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)).digest('hex');
}
function signed(label,uid,body){return {body,seal:mac(label,uid,body)}}
function checked(label,uid,data){
 if(!data||typeof data.seal!=='string'||!/^[a-f0-9]{64}$/.test(data.seal)||!data.body||
 !timingSafeEqual(Buffer.from(data.seal,'hex'),Buffer.from(mac(label,uid,data.body),'hex')))fail('MEMBERSHIP_LEDGER_INVALID',503);
 return data.body;
}
function canonicalEntries(entries){
 return Object.fromEntries(Object.entries(entries).sort(([a],[b])=>a.localeCompare(b)));
}
function pointsState(previous,docs,uid,now){
 const entries=Object.assign(Object.create(null),previous?.entries||{});
 const seen=new Set();
 for(const doc of docs){
  const id=doc.id,o=doc.data();if(!validId(id)||seen.has(id)||o?.uid!==uid||o.orderId!=null&&o.orderId!==id)continue;
  seen.add(id);const n=loyaltyPoints(o,uid)??0,prior=entries[id];
  if(n!==0||prior)if(!prior||prior.points!==n)entries[id]={points:n,at:new Date(now).toISOString(),delta:n-(prior?.points||0),number:String(o.orderNumber||id).slice(0,120)};
 }
 for(const id of Object.keys(entries))if(!seen.has(id)&&entries[id].points!==0)
  entries[id]={...entries[id],delta:-entries[id].points,points:0,at:new Date(now).toISOString()};
 if(Object.keys(entries).length>LIMIT*2)fail('MEMBERSHIP_HISTORY_REVIEW',409);
 const earned=Object.values(entries).reduce((n,x)=>n+x.points,0),spent=previous?.spent||0;
 if(!int(earned,0,Number.MAX_SAFE_INTEGER)||!int(spent,0,Number.MAX_SAFE_INTEGER))fail('MEMBERSHIP_LEDGER_INVALID',503);
 return {entries:canonicalEntries(entries),earned,spent};
}
export function validateReward(input){
 const allowed=['id','name','type','cost','discount','minimumSubtotal','validDays','active'];
 if(!input||Object.keys(input).sort().join(',')!==allowed.sort().join(',')||
 !/^[A-Z0-9_]{3,30}$/.test(input.id)||typeof input.name!=='string'||!input.name.trim()||input.name.length>90||
 !['store_fixed','product_fixed','shipping_fixed'].includes(input.type)||!int(input.cost,1,1e7)||
 !int(input.discount,1,1e8)||!int(input.minimumSubtotal,0,1e9)||!int(input.validDays,1,365)||typeof input.active!=='boolean')fail('REWARD_INVALID');
 return {...input,name:input.name.trim()};
}
export async function saveReward(db,input,adminUid,{createOnly=false}={}){
 const reward=validateReward(input),ref=templatesRef(db).doc(reward.id),audit=db.collection('store_membership_audit').doc();
 await db.runTransaction(async tx=>{const old=await tx.get(ref);if(createOnly&&old.exists)fail('REWARD_ID_EXISTS',409);if(!old.exists&&(await tx.get(templatesRef(db).limit(REWARD_LIMIT))).docs.length>=REWARD_LIMIT)fail('REWARD_CATALOG_LIMIT',409);tx.set(ref,{...reward,updatedAt:day()});
 tx.create(audit,{by:adminUid,action:'reward_save',id:reward.id,from:old.exists?old.data():null,to:reward,at:day()})});
 return reward;
}
export async function listRewards(db,{admin=false}={}){
 const snap=await templatesRef(db).limit(REWARD_LIMIT+1).get();
 if(snap.docs.length>REWARD_LIMIT)fail('REWARD_CATALOG_LIMIT',503);
 return snap.docs.map(d=>{const {updatedAt,...v}=d.data();if(v.id!==d.id)fail('REWARD_INVALID',503);return validateReward(v)}).filter(v=>admin||v.active);
}
function rewardPolicyFrom(data,uid,now,id){
 const b=checked('reward-v1',uid,data);
 const p=b.policy;
 if(b.uid!==uid||!p||typeof p.code!=='string'||p.code!==id||!p.code.startsWith(REWARD_PREFIX)||p.audience!=='member'||p.maxUsesPerAccount!==1)fail('MEMBERSHIP_LEDGER_INVALID',503);
 return p.active&&p.expiresOn>=today(now)?p:null;
}
// Private issued vouchers are read only for the authenticated owner. Never
// merge them into the public CMS or accept policy supplied by a browser.
export async function privateRewardPolicies(db,uid,{codes=null,tx=null,now=Date.now()}={}){
 const ref=rewardsRef(db,uid),read=x=>tx?tx.get(x):x.get();
 if(codes!==null){
  const ids=[...new Set(codes.filter(x=>typeof x==='string'&&x.startsWith(REWARD_PREFIX)))];
  if(!ids.length)return [];
  const docs=await Promise.all(ids.map(id=>read(ref.doc(id))));
  return docs.filter(d=>d.exists).map(d=>rewardPolicyFrom(d.data(),uid,now,d.id)).filter(Boolean);
 }
 // Expiry copied outside the signed payload solely for a bounded indexed query;
 // verify the signed expiry again before returning a policy.
 const snap=await read(ref.where('expiresOn','>=',today(now)).limit(101));
 if(snap.docs.length>100)fail('REWARD_CATALOG_LIMIT',503);
 return snap.docs.map(d=>rewardPolicyFrom(d.data(),uid,now,d.id)).filter(Boolean);
}
async function rewardHistory(db,uid){
 const snap=await rewardsRef(db,uid).orderBy('issuedAt','desc').limit(30).get();
 return snap.docs.map(d=>{const b=checked('reward-v1',uid,d.data());if(b.uid!==uid||b.policy?.code!==d.id)fail('MEMBERSHIP_LEDGER_INVALID',503);return {name:b.policy.name,cost:b.cost,code:d.id,at:b.issuedAt,expiresOn:b.policy.expiresOn}});
}
function rewardProjection(p){return {...p,requiresMembership:true,requiresFollow:false};}
// R87: read-only preflight for promotional eligibility; reuse the actual signed
// wallet/order calculation. Never credit, debit, issue a voucher or activate membership.
export async function rewardOfferReady(db,uid,now=Date.now()){
 const member=memberRef(db,uid),wallet=walletRef(db,uid);
 return db.runTransaction(async tx=>{
  const m=await tx.get(member);
  if(!m.exists||!memberActive(m.data(),now,uid))return false;
  const templates=await tx.get(templatesRef(db).limit(REWARD_LIMIT+1));
  if(templates.docs.length>REWARD_LIMIT)return false;
  const active=templates.docs.map(doc=>{const {updatedAt,...raw}=doc.data();if(raw.id!==doc.id)fail('REWARD_INVALID',503);return validateReward(raw)}).filter(v=>v.active);
  if(!active.length)return false;
  const [prior,orders,issued]=await Promise.all([tx.get(wallet),tx.get(db.collection('orders').where('uid','==',uid).limit(LIMIT+1)),tx.get(rewardsRef(db,uid).where('expiresOn','>=',today(now)).limit(ISSUED_LIMIT))]);
  if(orders.docs.length>LIMIT||issued.docs.length>=ISSUED_LIMIT)return false;
  const state=pointsState(prior.exists?checked('wallet-v1',uid,prior.data()):null,orders.docs,uid,now);
  return active.some(v=>state.earned-state.spent>=v.cost);
 });
}
export async function rewardWallet(db,uid,{redeem=null,now=Date.now()}={}){
 const ref=walletRef(db,uid),member=memberRef(db,uid),orders=db.collection('orders').where('uid','==',uid).limit(LIMIT+1);
 return db.runTransaction(async tx=>{
  const [m,w,history]=await Promise.all([tx.get(member),tx.get(ref),tx.get(orders)]);
  if(!m.exists||!memberActive(m.data(),now,uid))fail('MEMBERSHIP_ACTIVE_REQUIRED',403);
  if(history.docs.length>LIMIT)fail('MEMBERSHIP_HISTORY_REVIEW',409);
  const prior=w.exists?checked('wallet-v1',uid,w.data()):null;
  let state=pointsState(prior,history.docs,uid,now),issued=null;
  if(redeem){
   if(!/^[A-Z0-9_]{3,30}$/.test(redeem.id)||!(/^[A-Za-z0-9_-]{16,100}$/.test(redeem.nonce)))fail('REWARD_INVALID');
   const code=REWARD_PREFIX+keyHash(uid+'\0'+redeem.nonce).slice(0,32).toUpperCase();
   const target=rewardsRef(db,uid).doc(code);
   const existing=await tx.get(target);
   if(existing.exists){
    const old=checked('reward-v1',uid,existing.data());
    if(old.uid!==uid||old.policy?.code!==code||old.rewardId!==redeem.id)fail('REWARD_REQUEST_REUSED',409);
    issued=old.policy;
   }else{
    const [tpl,open]=await Promise.all([tx.get(templatesRef(db).doc(redeem.id)),tx.get(rewardsRef(db,uid).where('expiresOn','>=',today(now)).limit(ISSUED_LIMIT))]);
    if(!tpl.exists)fail('REWARD_UNAVAILABLE',409);
    const {updatedAt,...raw}=tpl.data(),reward=validateReward(raw);
    if(reward.id!==redeem.id||!reward.active)fail('REWARD_UNAVAILABLE',409);
    const expected=validateReward(redeem.expected);if(Object.keys(reward).some(k=>expected[k]!==reward[k]))fail('REWARD_CHANGED',409);
    if(open.docs.length>=ISSUED_LIMIT)fail('REWARD_WALLET_FULL',409);
    if(state.earned-state.spent<reward.cost)fail('POINTS_INSUFFICIENT',409);
    issued={code,name:reward.name,type:reward.type,discount:reward.discount,minimumSubtotal:reward.minimumSubtotal,maxDiscount:null,
     maxUsesPerAccount:1,maxTotalUses:null,startsOn:today(now),expiresOn:today(now+(reward.validDays-1)*86400000),active:true,description:'Reward penukaran poin • khusus akun ini',audience:'member',
     ...(reward.type==='store_fixed'?{requiresFollow:false,canCombineWithProductVoucher:false}:{}),
     ...(reward.type==='product_fixed'?{allowOnDiscounted:true}:{})};
    state={...state,spent:state.spent+reward.cost};
    const body={uid,rewardId:reward.id,cost:reward.cost,policy:issued,issuedAt:new Date(now).toISOString()};
    tx.create(target,{...signed('reward-v1',uid,body),expiresOn:issued.expiresOn,issuedAt:body.issuedAt});
   }
  }
  // Persist real per-order point credits/corrections and debits exactly once.
  if(!prior||mac('wallet-v1',uid,prior)!==mac('wallet-v1',uid,state))tx.set(ref,signed('wallet-v1',uid,state));
  return {earned:state.earned,spent:state.spent,balance:Math.max(0,state.earned-state.spent),adjustmentDebt:Math.max(0,state.spent-state.earned),
   rate:1000,history:Object.values(state.entries).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,30),issued:issued?rewardProjection(issued):null};
 });
}
export async function reconcileMembershipOrder(db,orderId){
 if(!validId(orderId))fail('ORDER_NUMBER_INVALID');
 const order=await db.collection('orders').doc(orderId).get();
 if(!order.exists||typeof order.data()?.uid!=='string')return {reconciled:false};
 const uid=order.data().uid,status=await readMembership(db,uid);
 if(status.active)await rewardWallet(db,uid);
 return {reconciled:true,active:status.active};
}
function memberSavings(order,uid,catalog){
 if(completedSavings(order,uid)===null)return null;
 const t=order.totals,codes=order.voucherCodes;
 if(!codes||typeof codes!=='object')return null;
 const byCode=new Map(catalog.map(v=>[v.code,v]));
 let sum=0;
 for(const [slot,field] of [['product','productVoucherDiscount'],['store','storeVoucherDiscount'],['shipping','shippingDiscount']]){
  const code=codes[slot];if(!code)continue;if(typeof code!=='string')return null;
  const member=code.startsWith(REWARD_PREFIX)||byCode.get(code)?.audience==='member';
  if(member){if(!safeMoney(t[field]))return null;sum+=t[field]}
 }
 return sum;
}
export async function membershipOverview(db,uid,{catalog,now=Date.now()}={}){
 const state=await readMembership(db,uid);
 const [snap,policies]=await Promise.all([db.collection('orders').where('uid','==',uid).limit(LIMIT+1).get(),typeof catalog==='function'?catalog(db,{now,includeInactive:true}):[]]);
 const partial=snap.docs.length>LIMIT,docs=snap.docs.slice(0,LIMIT);
 let completed=0,verified=0,savings=0,memberSavingsTotal=0,memberSavingsVerified=0;
 for(const d of docs){const o=d.data();if(!validCompletedOrder(o,uid))continue;completed++;const value=completedSavings(o,uid);if(value!==null){verified++;savings+=value}
  const m=memberSavings(o,uid,policies);if(m!==null){memberSavingsTotal+=m;memberSavingsVerified++}}
 const offers=policies.filter(v=>v.audience==='member'&&v.active===true&&(!v.startsOn||v.startsOn<=today(now))&&v.expiresOn>=today(now)).map(v=>({name:v.name,type:v.type,discount:v.discount,minimumSubtotal:v.minimumSubtotal,expiresOn:v.expiresOn}));
 let wallet=null,rewards=[],vouchers=[],redemptions=[];
 if(state.active){
  [rewards,vouchers,redemptions]=await Promise.all([listRewards(db),privateRewardPolicies(db,uid,{now}),rewardHistory(db,uid)]);
  if(!partial) try{wallet=await rewardWallet(db,uid,{now})}catch(e){if(e.code!=='MEMBERSHIP_HISTORY_REVIEW')throw e;}
 }
 return {state,completed,verified,savings,memberSavings:memberSavingsTotal,memberSavingsVerified,scanned:docs.length,partial,active:state.active,
  offers,wallet,rewards,redemptions,vouchers:vouchers.map(rewardProjection)};
}
export async function membershipPage(db,{cursor=null,status=null}={}){
 if(cursor!==null&&!validId(cursor))fail('MEMBERSHIP_CURSOR_INVALID');
 if(status!==null&&!VALID.has(status))fail('MEMBERSHIP_STATUS_INVALID');
 let q=db.collection(MEMBERSHIP_COLLECTION);if(status)q=q.where('status','==',status);
 q=q.orderBy('__name__').limit(41);
 if(cursor){const d=await memberRef(db,cursor).get();if(!d.exists)fail('MEMBERSHIP_CURSOR_INVALID');q=q.startAfter(d)}
 const snap=await q.get(),docs=snap.docs.slice(0,40);
 return {rows:docs.map(d=>({uid:d.id,...membershipProjection(d.data(),d.id)})),next:snap.docs.length>40?docs.at(-1).id:null};
}
export async function membershipAnalytics(db,now=Date.now()){
 const [members,orders]=await Promise.all([db.collection(MEMBERSHIP_COLLECTION).limit(1001).get(),db.collection('orders').limit(1001).get()]);
 const active=new Set(),counts=new Map();let registered=0,pending=0,suspended=0,unverified=0,points=0,eligible=0,savings=0;
 for(const d of members.docs.slice(0,1000)){const p=membershipProjection(d.data(),d.id,now);if(p.status==='review'){unverified++;continue}registered++;if(p.active)active.add(d.id);else if(p.status==='pending')pending++;else if(p.status==='suspended')suspended++;else unverified++}
 for(const d of orders.docs.slice(0,1000)){const o=d.data();if(!active.has(o?.uid)||o.orderId!=null&&o.orderId!==d.id)continue;const n=loyaltyPoints(o,o.uid);if(n===null)continue;eligible++;points+=n;savings+=completedSavings(o,o.uid);counts.set(o.uid,(counts.get(o.uid)||0)+1)}
 return {registered,active:active.size,pending,suspended,unverified,eligible,repeat:[...counts.values()].filter(n=>n>=2).length,points,savings,
 memberScanned:Math.min(1000,members.docs.length),orderScanned:Math.min(1000,orders.docs.length),partial:members.docs.length>1000||orders.docs.length>1000};
}
// Compatibility: old source imported this explicitly for read-only previews.
export function loyaltyPreview(docs,uid,active,partial=false){if(!active)return null;const state=pointsState(null,docs,uid,Date.now());return {points:state.earned,eligible:Object.values(state.entries).filter(e=>e.points>0).length,scanned:docs.length,partial,redeemable:false,rate:1000}}
