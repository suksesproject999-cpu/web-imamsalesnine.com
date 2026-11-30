/** Voucher catalog managed by ImamStore. Server is the sole source of discount policy.
 * Historical V43 vouchers remain available as fallback until explicitly overridden in Firestore.
 */
import {CHECKOUT_VOUCHERS} from './checkout-vouchers.mjs';
export const VOUCHER_COLLECTION='checkout_voucher_policies';
const CODE=/^[A-Z0-9_]{3,40}$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const TYPES=new Set(['product_fixed','product_percent','shipping_fixed']);
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const text=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\x00-\x1F\x7F<>]/.test(s);
const day=s=>DATE.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00+07:00'))&&new Date(s+'T12:00:00+07:00').toISOString().slice(0,10)===s;
export class VoucherCatalogError extends Error{constructor(code,status=400){super(code);this.code=code;this.status=status}}
const reject=(code)=>{throw new VoucherCatalogError(code)};
export function normalizePolicy(input,{editing=false}={}){
 if(!input||typeof input!=='object'||Array.isArray(input))reject('VOUCHER_INVALID');
 const allowed=new Set(['code','name','type','discount','minimumSubtotal','maxDiscount','maxUsesPerAccount','maxTotalUses','expiresOn','startsOn','active','description']);
 if(Object.keys(input).some(k=>!allowed.has(k)))reject('VOUCHER_INVALID');
 const v={code:String(input.code||'').trim().toUpperCase(),name:String(input.name||'').trim(),type:input.type,
  discount:Number(input.discount),minimumSubtotal:Number(input.minimumSubtotal),
  maxDiscount:input.maxDiscount==null?null:Number(input.maxDiscount),
  maxUsesPerAccount:Number(input.maxUsesPerAccount),maxTotalUses:input.maxTotalUses==null?null:Number(input.maxTotalUses),
  startsOn:input.startsOn||null,expiresOn:input.expiresOn,active:input.active===true,
  description:input.description==null?'':String(input.description).trim()};
 if(!CODE.test(v.code)||!text(v.name,100)||!TYPES.has(v.type)||!int(v.minimumSubtotal,0,1_000_000_000)||
   !int(v.maxUsesPerAccount,1,100)||!day(v.expiresOn)||!text(v.description||'Voucher',200))reject('VOUCHER_INVALID');
 if(v.startsOn!==null&&(!day(v.startsOn)||v.startsOn>v.expiresOn))reject('VOUCHER_INVALID');
 if(v.type==='product_percent'){
  if(!int(v.discount,1,100)||v.maxDiscount!==null&&!int(v.maxDiscount,1,1_000_000_000))reject('VOUCHER_INVALID');
 }else if(!int(v.discount,1,1_000_000_000)||v.maxDiscount!==null)reject('VOUCHER_INVALID');
 if(v.maxTotalUses!==null&&!int(v.maxTotalUses,1,1_000_000))reject('VOUCHER_INVALID');
 return v;
}
export function legacyPolicy(){return CHECKOUT_VOUCHERS.map(v=>({
 code:v.code,name:v.name,type:v.type,discount:v.discount,minimumSubtotal:v.minimumSubtotal,
 maxDiscount:v.maxDiscount??null,maxUsesPerAccount:v.maxUsesPerAccount,startsOn:null,
 expiresOn:v.expiresOn,maxTotalUses:null,active:true,description:''}));}
export function mergeCatalog(docs,{includeInactive=false,now=Date.now()}={}){
 if(!Array.isArray(docs)||docs.length>100)throw new VoucherCatalogError('VOUCHER_CATALOG_UNAVAILABLE',503);
 const map=new Map(legacyPolicy().map(v=>[v.code,v]));
 for(const d of docs){
  const {createdAt,updatedAt,...policy}=d;
  const v=normalizePolicy(policy);map.set(v.code,v);
 }
 const today=new Date(now+7*3600_000).toISOString().slice(0,10);
 return [...map.values()].filter(v=>includeInactive||(v.active&&(!v.startsOn||v.startsOn<=today)&&v.expiresOn>=today)).sort((a,b)=>a.code.localeCompare(b.code));
}
export async function listVoucherCatalog(db,opts={}){
 const snap=await db.collection(VOUCHER_COLLECTION).limit(101).get();
 if(snap.docs.length>100)throw new VoucherCatalogError('VOUCHER_CATALOG_UNAVAILABLE',503);
 return mergeCatalog(snap.docs.map(x=>x.data()),opts);
}
export async function listVoucherCatalogInTransaction(tx,db,opts={}){
 const snap=await tx.get(db.collection(VOUCHER_COLLECTION).limit(101));
 if(snap.docs.length>100)throw new VoucherCatalogError('VOUCHER_CATALOG_UNAVAILABLE',503);
 return mergeCatalog(snap.docs.map(x=>x.data()),opts);
}
export function publicVouchers(list){return list.map(({code,name,type,discount,minimumSubtotal,maxDiscount,maxUsesPerAccount,maxTotalUses,startsOn,expiresOn,description})=>
 ({code,name,type,discount,minimumSubtotal,maxDiscount,maxUsesPerAccount,maxTotalUses,startsOn,expiresOn,description}));}
