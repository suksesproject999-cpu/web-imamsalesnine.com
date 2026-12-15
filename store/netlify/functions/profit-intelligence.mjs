/** R56 private admin-only endpoint. Disabled until Rules + environment are verified. */
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {ProfitError,isId,money,unitMoney,shape,keyFor,configKey,seal,unseal,productVariants,scenario,orderView,calculate} from '../lib/profit-intelligence.mjs';
const origins=new Set(['https://imamsales.com','https://www.imamsales.com','https://store.imamsales.com']);
const COST='imam_private_product_costs', REPORT='imam_private_order_profit';
const fail=(c,s)=>{throw new ProfitError(c,s)};
function response(status,data,origin){const h=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin','X-Content-Type-Options':'nosniff'});if(origins.has(origin)){h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Methods','POST, OPTIONS');h.set('Access-Control-Allow-Headers','Authorization, Content-Type, X-Imam-Admin-Session')}return new Response(status===204?null:JSON.stringify(data),{status,headers:h})}
function validId(id){if(!isId(id))fail('ID_INVALID');return id}
function costRef(db,p,v){return db.collection(COST).doc(keyFor(COST,p,v))}
function reportRef(db,id){return db.collection(REPORT).doc(keyFor(REPORT,id))}
function readPrivate(key,s){return s.exists?unseal(key,s.id,s.data()):null}
async function resolveOrder(db,number){validId(number);if(/^IS-[A-Z2-9]{9}$/.test(number)){const s=await db.collection('checkout_order_numbers').doc(number).get();if(!s.exists)fail('ORDER_NOT_FOUND',404);return validId(s.data().orderId)}return number}
async function getOrder(db,id,tx=null){const ref=db.collection('orders').doc(id),lr=db.collection('checkout_order_variants').doc(id);const [s,l]=await Promise.all([tx?tx.get(ref):ref.get(),tx?tx.get(lr):lr.get()]);if(!s.exists)fail('ORDER_NOT_FOUND',404);return orderView(id,s.data(),l.exists?l.data():null)}
// R56.2: match Kelola Pesanan's existing dual identity. A verified Firebase
// token is necessary but never sufficient; the main-site admin session is
// verified server-to-server on every private request. No browser role trusted.
export function authorized(user,uid){const provider=user?.firebase?.sign_in_provider;return !!(uid&&user?.uid===uid&&typeof provider==='string'&&provider&&provider!=='anonymous')}
const ADMIN_VERIFY_URL='https://imamsales.com/.netlify/functions/verify-token';
export async function requireAdminSession(token){
 if(!token)fail('ADMIN_SESSION_REQUIRED',401);
 if(token.length>8192||!/^\S+$/.test(token))fail('ADMIN_SESSION_INVALID',403);
 let r,body;
 try{
  r=await fetch(ADMIN_VERIFY_URL,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(r.status===401||r.status===403)fail('ADMIN_SESSION_INVALID',403);
  if(r.status!==200)fail('ADMIN_VERIFY_UNAVAILABLE',503);
  body=await r.json();
 }catch(e){if(e instanceof ProfitError)throw e;fail('ADMIN_VERIFY_UNAVAILABLE',503)}
 if(body?.success!==true||body?.user?.role!=='admin')fail('ADMIN_SESSION_INVALID',403);
}
export async function perform(db,key,user,b){switch(b?.action){
 case 'product':{shape(b,['action','productId']);const id=validId(b.productId);const s=await db.collection('cms_products').doc(id).get();if(!s.exists)fail('PRODUCT_NOT_FOUND',404);const p=s.data();const variants=productVariants(p);const costs=await Promise.all(variants.map(async v=>{const ref=costRef(db,id,v.id);const r=readPrivate(key,await ref.get());return {...v,cost:r?money(r.cost):null,updatedAt:r?.updatedAt??null}}));return {id,name:String(p.nama??p.name??p.title??id).slice(0,200),variants:costs}}
 case 'save_cost':{shape(b,['action','productId','variantId','cost','expectedUpdatedAt']);const p=validId(b.productId),v=validId(b.variantId),cost=unitMoney(b.cost);if(b.expectedUpdatedAt!==null&&typeof b.expectedUpdatedAt!=='string')fail('REQUEST_INVALID');const ref=costRef(db,p,v);return db.runTransaction(async tx=>{const [product,old]=await Promise.all([tx.get(db.collection('cms_products').doc(p)),tx.get(ref)]);if(!product.exists||!productVariants(product.data()).some(x=>x.id===v))fail('PRODUCT_NOT_FOUND',404);const previous=readPrivate(key,old);if((previous?.updatedAt??null)!==b.expectedUpdatedAt)fail('COST_CHANGED',409);const record={productId:p,variantId:v,cost,updatedAt:new Date().toISOString(),updatedBy:user.uid};tx.set(ref,seal(key,ref.id,record));return {cost,updatedAt:record.updatedAt}})}
 case 'scenario':{shape(b,['action','price','cost','voucher','shippingSubsidy','expense','targetBps']);const {action,...data}=b;return scenario(data)}
 case 'order':{shape(b,['action','number']);const id=await resolveOrder(db,b.number),order=await getOrder(db,id);const report=readPrivate(key,await reportRef(db,id).get());const suggestedCosts=await Promise.all(order.lines.map(async l=>l.variantId?readPrivate(key,await costRef(db,l.productId,l.variantId).get())?.cost??null:null));return {order,report,suggestedCosts,digest:keyFor(order)}}
 case 'record':{shape(b,['action','number','unitCosts','actualShipping','expense','confirmed','digest']);if(b.confirmed!==true)fail('CONFIRM_REQUIRED');const id=await resolveOrder(db,b.number);return db.runTransaction(async tx=>{const order=await getOrder(db,id,tx),ref=reportRef(db,id),old=await tx.get(ref);if(old.exists)fail('REPORT_EXISTS',409);if(!order.finished)fail('ORDER_NOT_FINISHED',409);if(keyFor(order)!==b.digest)fail('ORDER_CHANGED',409);const result=calculate(order,b.unitCosts,b.actualShipping,b.expense);const report={order,...result,recordedAt:new Date().toISOString(),recordedBy:user.uid};tx.create(ref,{...seal(key,ref.id,report),createdAt:new Date()});return report})}
 case 'summary':
 case 'summary_product':{
  const product=b.action==='summary_product';
  shape(b,product?['action','period','productId']:['action','period']);
  if(!['today','yesterday','week','last_week','month','last_month','year','last_year'].includes(b.period))fail('REQUEST_INVALID');
  const productId=product?validId(b.productId):null;
  const now=Date.now(),local=new Date(now+7*3600000),y=local.getUTCFullYear(),m=local.getUTCMonth(),d=local.getUTCDate(),at=(yy,mm,dd)=>new Date(Date.UTC(yy,mm,dd)-7*3600000),w=d-(local.getUTCDay()+6)%7;
  const ranges={today:[at(y,m,d),new Date(now+1)],yesterday:[at(y,m,d-1),at(y,m,d)],week:[at(y,m,w),new Date(now+1)],last_week:[at(y,m,w-7),at(y,m,w)],month:[at(y,m,1),new Date(now+1)],last_month:[at(y,m-1,1),at(y,m,1)],year:[at(y,0,1),new Date(now+1)],last_year:[at(y-1,0,1),at(y,0,1)]};
  const [from,to]=ranges[b.period];
  const snap=await db.collection(REPORT).where('createdAt','>=',from).where('createdAt','<',to).limit(501).get();
  if(snap.docs.length>500)fail('REPORT_RANGE_TOO_LARGE',409);
  let total=0,recorded=0,subtotal=0,cost=0,qty=0,missing=0;
  for(const doc of snap.docs){
   const report=readPrivate(key,doc);if(!Number.isSafeInteger(report?.profit))fail('PRIVATE_DATA_INVALID',409);
   if(!product){total+=report.profit;recorded++;continue;}
   if(!Array.isArray(report.lines)){missing++;continue;}
   const lines=report.lines.filter(l=>l?.productId===productId);
   if(!lines.length)continue;
   recorded++;
   for(const l of lines){if(!Number.isSafeInteger(l.qty)||l.qty<1||!Number.isSafeInteger(l.price)||l.price<0||!Number.isSafeInteger(l.cost)||l.cost<0)fail('PRIVATE_DATA_INVALID',409);subtotal+=l.qty*l.price;cost+=l.cost;qty+=l.qty;}
  }
  if(product){if(![subtotal,cost,qty].every(Number.isSafeInteger))fail('AMOUNT_INVALID');return {recorded,qty,subtotal,cost,gross:subtotal-cost,missing,from:from.toISOString(),to:to.toISOString()};}
  if(!Number.isSafeInteger(total))fail('AMOUNT_INVALID');
  return {recorded,total,from:from.toISOString(),to:to.toISOString()};
 }
 case 'recent':{shape(b,['action']);const ss=await db.collection(REPORT).orderBy('createdAt','desc').limit(20).get();const entries=await Promise.all(ss.docs.map(async s=>{const r=readPrivate(key,s);const os=await db.collection('orders').doc(validId(r.order.id)).get();const status=os.exists?String(os.data().status||''):'tidak ditemukan';return {number:r.order.number,recordedAt:r.recordedAt,profit:r.profit,marginBps:r.marginBps,status,eligible:os.exists&&['selesai','completed','complete','delivered'].includes(status.trim().toLowerCase())}}));return {entries}}
 default:fail('ACTION_INVALID');}}
export default async function handler(req,context){const origin=req.headers.get('Origin')||'';try{if(origin&&!origins.has(origin))return response(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);if(process.env.IMAM_PROFIT_ENABLED!=='true'||context?.deploy?.context!=='production')fail('SERVICE_DISABLED',503);if(req.method==='OPTIONS')return response(204,null,origin);if(req.method!=='POST')fail('METHOD_NOT_ALLOWED',405);if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))fail('JSON_REQUIRED',415);const m=/^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization')||'');if(!m)fail('AUTH_REQUIRED',401);const {auth,db}=getPresenceFirebase();let user;try{user=await auth.verifyIdToken(m[1],true)}catch{fail('AUTH_INVALID',401)}if(!authorized(user,String(process.env.FIREBASE_ADMIN_UID||'').trim()))fail('ADMIN_REQUIRED',403);await requireAdminSession(req.headers.get('X-Imam-Admin-Session')||'');const key=configKey(process.env.IMAM_PROFIT_KEY);const raw=await req.text();if(Buffer.byteLength(raw)>16000)fail('REQUEST_TOO_LARGE',413);let b;try{b=JSON.parse(raw)}catch{fail('REQUEST_INVALID')};const data=await perform(db,key,user,b);return response(200,{success:true,data},origin)}catch(e){return response(e instanceof ProfitError?e.status:503,{success:false,code:e instanceof ProfitError?e.code:'SERVICE_UNAVAILABLE'},origin)}}
