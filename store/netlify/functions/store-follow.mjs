/** R43 production: UID-verified follow with an atomic dynamic follower count.
 * Checkout authorization is always validated server-side. No notification or Rules changes.
 * POST {action:'status'} or {action:'set',following:boolean} with Bearer ID token.
 */
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
const ORIGINS=new Set(['https://store.imamsales.com']);
function respond(status,data,origin=''){
 const h=new Headers({'Content-Type':'application/json; charset=utf-8',
   'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(ORIGINS.has(origin)){
  h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Methods','POST, OPTIONS');
  h.set('Access-Control-Allow-Headers','Authorization, Content-Type');
 }
 return new Response(status===204?null:JSON.stringify(data),{status,headers:h});
}
export default async function handler(request){
 const origin=request.headers.get('origin')||'';
 if(origin&&!ORIGINS.has(origin))return respond(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return respond(204,null,origin);
 if(request.method!=='POST')return respond(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 if(['deploy-preview','branch-deploy'].includes(process.env.CONTEXT||''))
  return respond(503,{success:false,code:'FOLLOW_NOT_ENABLED'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))
  return respond(415,{success:false,code:'JSON_REQUIRED'},origin);
 const bearer=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')||'');
 if(!bearer)return respond(401,{success:false,code:'AUTH_REQUIRED'},origin);
 let body;
 try{const raw=await request.text();if(Buffer.byteLength(raw)>1024)return respond(413,{success:false,code:'REQUEST_TOO_LARGE'},origin);body=JSON.parse(raw)}
 catch{return respond(400,{success:false,code:'INVALID_JSON'},origin)}
 if(!body||typeof body!=='object'||Array.isArray(body)||!['status','set'].includes(body.action)||
   Object.keys(body).some(k=>!['action','following'].includes(k))||
   (body.action==='status'&&Object.keys(body).length!==1)||
   (body.action==='set'&&(Object.keys(body).length!==2||typeof body.following!=='boolean')))
  return respond(400,{success:false,code:'REQUEST_SHAPE_INVALID'},origin);
 try{
  const {auth,db}=getPresenceFirebase();
  let user;try{user=await auth.verifyIdToken(bearer[1],true)}catch{return respond(401,{success:false,code:'SESSION_INVALID'},origin)}
  if(!user?.uid||user.firebase?.sign_in_provider==='anonymous')return respond(403,{success:false,code:'CUSTOMER_REQUIRED'},origin);
  const ref=db.collection('store_followers').doc(user.uid);
  // Legacy visitor_id followers are retained in landing.like. Verified Firebase UID
  // followers use a separate aggregate field on that SAME existing document.
  // This avoids a second snapshot listener, a collection scan and double-updating
  // the historical counter. Neither the voucher nor the checkout logic is changed.
  const countRef=db.collection('interaksi_web').doc('landing');
  const countedKey='verifiedFollowCount';
  function safeVerifiedCounter(snap){
   if(!snap.exists)throw Object.assign(new Error('FOLLOW_COUNTER_MISSING'),{code:'FOLLOW_COUNTER_MISSING'});
   const n=snap.data()?.[countedKey];
   if(n===undefined)return 0; // Before R43 this field did not exist.
   if(!Number.isSafeInteger(n)||n<0)throw Object.assign(new Error('FOLLOW_COUNTER_INVALID'),{code:'FOLLOW_COUNTER_INVALID'});
   return n;
  }
  if(body.action==='status'){
   const snap=await ref.get();
   let following=snap.exists&&snap.data()?.following===true;
   // One-time lazy reconciliation of R41 accounts that followed before R43.
   // Repeated status calls cost one document read only, never repeat a write.
   if(following&&snap.data()?.memberCounted!==true){
    following=await db.runTransaction(async tx=>{
     const fresh=await tx.get(ref);
     if(!fresh.exists||fresh.data()?.following!==true)return false;
     if(fresh.data()?.memberCounted===true)return true;
     const total=safeVerifiedCounter(await tx.get(countRef));
     tx.update(countRef,{[countedKey]:total+1});
     tx.set(ref,{memberCounted:true},{merge:true});
     return true;
    });
   }
   return respond(200,{success:true,following},origin);
  }
  const result=await db.runTransaction(async tx=>{
   const snap=await tx.get(ref);
   const current=snap.exists?snap.data()||{}:{};
   const previous=current.following===true;
   const counted=current.memberCounted===true;
   if(!previous&&counted)throw Object.assign(new Error('FOLLOW_MARKER_INVALID'),{code:'FOLLOW_MARKER_INVALID'});
   const next=body.following;
   const nextCounted=next;
   const delta=Number(nextCounted)-Number(counted);
   if(previous===next&&delta===0)return {following:next,changed:false};
   // Responsive toggling without the old five-second lock, but a strict per-UID
   // daily mutation cap protects Firestore quota against rapid on/off abuse.
   const timestamp=new Date().toISOString();
   const day=timestamp.slice(0,10);
   const changedToday=current.followChangeDay===day?Number(current.followChangeCount)||0:0;
   if(previous!==next&&(!Number.isSafeInteger(changedToday)||changedToday<0||changedToday>=40))
    throw Object.assign(new Error('FOLLOW_DAILY_LIMIT'),{code:'FOLLOW_DAILY_LIMIT'});
   // A repeated request must not decrement/increment twice. Transition and
   // counter are committed atomically in one server-side Firestore transaction.
   if(delta!==0){
    const total=safeVerifiedCounter(await tx.get(countRef));
    if(total+delta<0||!Number.isSafeInteger(total+delta))
     throw Object.assign(new Error('FOLLOW_COUNTER_INVALID'),{code:'FOLLOW_COUNTER_INVALID'});
    tx.update(countRef,{[countedKey]:total+delta});
   }
   tx.set(ref,{uid:user.uid,following:next,memberCounted:nextCounted,
    ...(!snap.exists?{createdAt:timestamp}:{}),
    ...(previous!==next?{updatedAt:timestamp,followChangeDay:day,followChangeCount:changedToday+1}:{})},{merge:true});
   return {following:next,changed:previous!==next};
  });
  return respond(200,{success:true,...result},origin);
 }catch(e){if(e?.code==='FOLLOW_DAILY_LIMIT')return respond(429,{success:false,code:'FOLLOW_DAILY_LIMIT'},origin);
  console.error('[ImamStore follow]',String(e?.code||e?.name||'ERROR').slice(0,60));
  return respond(503,{success:false,code:'FOLLOW_UNAVAILABLE'},origin)}
}
