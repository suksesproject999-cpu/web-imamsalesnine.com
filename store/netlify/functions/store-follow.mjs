/** R39 candidate: explicit follow/unfollow for a verified customer account.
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
  if(body.action==='status'){
   const snap=await ref.get();return respond(200,{success:true,following:snap.exists&&snap.data()?.following===true},origin);
  }
  const result=await db.runTransaction(async tx=>{
   const snap=await tx.get(ref);
   const previous=snap.exists&&snap.data()?.following===true;
   if(previous===body.following)return {following:previous,changed:false};
   // Keep follow/unfollow intentional and prevent rapid repeated Firestore writes.
   const changedAt=Date.parse(snap.data()?.updatedAt||'');
   if(Number.isFinite(changedAt)&&Date.now()-changedAt<5000)throw Object.assign(new Error('FOLLOW_COOLDOWN'),{code:'FOLLOW_COOLDOWN'});
   const timestamp=new Date().toISOString();
   tx.set(ref,{uid:user.uid,following:body.following,updatedAt:timestamp,
    ...(!snap.exists?{createdAt:timestamp}:{})},{merge:true});
   return {following:body.following,changed:true};
  });
  return respond(200,{success:true,...result},origin);
 }catch(e){if(e?.code==='FOLLOW_COOLDOWN')return respond(429,{success:false,code:'FOLLOW_COOLDOWN'},origin);
  console.error('[ImamStore follow]',String(e?.code||e?.name||'ERROR').slice(0,60));
  return respond(503,{success:false,code:'FOLLOW_UNAVAILABLE'},origin)}
}
