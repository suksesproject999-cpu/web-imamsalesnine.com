/** ImamStore voucher CMS API. Only verified Firebase Admin may write.
 * GET public: currently available catalog. GET ?admin=1: full catalog.
 * POST {action:'save',voucher} or {action:'disable',code}. Browser writes are never trusted.
 */
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {VOUCHER_COLLECTION,normalizePolicy,listVoucherCatalog,publicVouchers,VoucherCatalogError} from '../lib/voucher-catalog.mjs';
const ORIGINS=new Set(['https://imamsales.com','https://www.imamsales.com','https://store.imamsales.com']);
const preview=()=>['deploy-preview','branch-deploy'].includes(process.env.CONTEXT||'');
function answer(status,data,origin=''){
 const h=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private',
 'X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(ORIGINS.has(origin)){
  h.set('Access-Control-Allow-Origin',origin);
  h.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');
  h.set('Access-Control-Allow-Headers','Content-Type, Authorization');
 }
 return new Response(status===204?null:JSON.stringify(data),{status,headers:h});
}
async function verifyAdmin(request,auth){
 const m=/^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization')||'');
 if(!m)throw new VoucherCatalogError('AUTH_REQUIRED',401);
 let user;try{user=await auth.verifyIdToken(m[1],true)}catch{throw new VoucherCatalogError('SESSION_INVALID',401)}
 const expected=String(process.env.FIREBASE_ADMIN_UID||'').trim();
 if(!user?.uid||user.firebase?.sign_in_provider==='anonymous'||!(user.admin===true||(expected&&user.uid===expected)))
  throw new VoucherCatalogError('ADMIN_REQUIRED',403);
 return user;
}
export default async function handler(request){
 const origin=request.headers.get('Origin')||'';
 if(origin&&!ORIGINS.has(origin))return answer(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return answer(204,null,origin);
 if(!['GET','POST'].includes(request.method))return answer(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 if(preview())return answer(503,{success:false,code:'STAGING_NOT_ISOLATED'},origin);
 try{
  const {auth,db}=getPresenceFirebase();
  const url=new URL(request.url),administrative=url.searchParams.get('admin')==='1';
  if(request.method==='GET'){
   if(administrative)await verifyAdmin(request,auth);
   const list=await listVoucherCatalog(db,{includeInactive:administrative});
   return answer(200,{success:true,vouchers:administrative?list:publicVouchers(list)},origin);
  }
  await verifyAdmin(request,auth);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))
   throw new VoucherCatalogError('JSON_REQUIRED',415);
  const raw=await request.text();
  if(Buffer.byteLength(raw,'utf8')>12_000)throw new VoucherCatalogError('REQUEST_TOO_LARGE',413);
  let body;try{body=JSON.parse(raw)}catch{throw new VoucherCatalogError('INVALID_JSON')}
  if(!body||typeof body!=='object'||Array.isArray(body)||!['save','disable'].includes(body.action))
   throw new VoucherCatalogError('REQUEST_SHAPE_INVALID');
  if(body.action==='disable'){
   if(Object.keys(body).sort().join(',')!=='action,code')throw new VoucherCatalogError('REQUEST_SHAPE_INVALID');
   const code=String(body.code||'').toUpperCase();
   // Support disabling both legacy and CMS vouchers with an explicit override record.
   const all=await listVoucherCatalog(db,{includeInactive:true});
   const prev=all.find(v=>v.code===code);
   if(!prev)throw new VoucherCatalogError('VOUCHER_NOT_FOUND',404);
   await db.collection(VOUCHER_COLLECTION).doc(code).set({...prev,active:false,updatedAt:new Date().toISOString()});
   return answer(200,{success:true,code,active:false},origin);
  }
  if(Object.keys(body).sort().join(',')!=='action,voucher')throw new VoucherCatalogError('REQUEST_SHAPE_INVALID');
  const policy=normalizePolicy(body.voucher);
  const oldCatalog=await listVoucherCatalog(db,{includeInactive:true});
  const previous=oldCatalog.find(v=>v.code===policy.code);
  if(previous&&previous.type!==policy.type)
   throw new VoucherCatalogError('VOUCHER_IDENTITY_IMMUTABLE',409);
  const ref=db.collection(VOUCHER_COLLECTION).doc(policy.code);
  const capacity=db.collection('checkout_voucher_capacity').doc(policy.code);
  await db.runTransaction(async tx=>{
   const [old,count]=await Promise.all([tx.get(ref),tx.get(capacity)]);
   if(old.exists&&old.data()?.code!==policy.code)throw new VoucherCatalogError('VOUCHER_CODE_CONFLICT',409);
   const used=count.exists?Number(count.data()?.totalReserved||0):0;
   if(!Number.isSafeInteger(used)||used<0)throw new VoucherCatalogError('VOUCHER_CAPACITY_INVALID',503);
   if(policy.maxTotalUses!==null&&policy.maxTotalUses<used)throw new VoucherCatalogError('VOUCHER_LIMIT_BELOW_USED',409);
   // Keep earlier labels for legacy order records that only recorded voucher names.
   // A rename never changes the permanent code or the per-account usage ledger.
   const previousData=old.exists?old.data():null;
   const prior=[...(Array.isArray(previousData?.legacyNames)?previousData.legacyNames:[])];
   const earlier=previousData?.name||(previous?.name||'');
   if(earlier&&earlier!==policy.name)prior.push(earlier);
   const legacyNames=[...new Set(prior.filter(x=>typeof x==='string'&&x!==policy.name))];
   if(legacyNames.length>20)throw new VoucherCatalogError('VOUCHER_NAME_HISTORY_FULL',409);
   tx.set(ref,{...policy,legacyNames,
    createdAt:old.exists?old.data().createdAt||new Date().toISOString():new Date().toISOString(),updatedAt:new Date().toISOString()});
  });
  return answer(200,{success:true,voucher:policy},origin);
 }catch(e){
  if(e instanceof VoucherCatalogError)return answer(e.status||400,{success:false,code:e.code},origin);
  console.error('[ImamStore voucher cms]',String(e?.code||e?.name||'SERVER_ERROR').slice(0,70));
  return answer(503,{success:false,code:'VOUCHER_SERVICE_UNAVAILABLE'},origin);
 }
}
