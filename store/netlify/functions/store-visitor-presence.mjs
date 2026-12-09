/** R68: store-only presence. Exposes aggregate counts, never visitor identities.
 * Writes are restricted to verified Firebase Auth + App Check. No Firestore rule
 * widening; the private collection is accessed solely through the Admin SDK.
 */
import {getApp} from 'firebase-admin/app';
import {getAppCheck} from 'firebase-admin/app-check';
import {FieldValue,Timestamp} from 'firebase-admin/firestore';
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
const ORIGIN='https://store.imamsales.com';
const STORE_APP='1:733140414417:web:b6967fd053ac462b2ffaf0';
export const COLLECTION='store_visitor_presence';
export const ACTIVE_MS=120_000,WRITE_INTERVAL_MS=45_000,COUNT_CACHE_MS=20_000;
const UID=/^[A-Za-z0-9_-]{1,128}$/;
function response(status,body,cache=false){
 return new Response(JSON.stringify(body),{status,headers:{
  'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff',
  'Cache-Control':'no-store','Netlify-CDN-Cache-Control':cache?'public, s-maxage=20':'no-store'
 }});
}
export async function recordHeartbeat(db,uid,now=Date.now()){
 if(typeof uid!=='string'||!UID.test(uid))throw Error('INVALID_UID');
 const ref=db.collection(COLLECTION).doc(uid);
 // Cross-instance/tab throttle; never accept a browser timestamp or client UID.
 return db.runTransaction(async tx=>{
  const existing=await tx.get(ref);
  const last=existing.exists?existing.get('last_seen')?.toMillis?.():0;
  if(Number.isFinite(last)&&last>now-WRITE_INTERVAL_MS&&last<=now+5000)return false;
  tx.set(ref,{last_seen:FieldValue.serverTimestamp(),expiresAt:Timestamp.fromMillis(now+86400000)});
  return true;
 });
}
export async function countActive(db,now=Date.now()){
 const snap=await db.collection(COLLECTION)
  .where('last_seen','>=',Timestamp.fromMillis(now-ACTIVE_MS))
  .where('last_seen','<=',Timestamp.fromMillis(now))
  .count().get();
 const count=snap.data().count;
 if(!Number.isSafeInteger(count)||count<0)throw Error('INVALID_COUNT');
 return {count,asOf:now,windowSeconds:ACTIVE_MS/1000};
}
export function createHandler({services,enabled,clock=Date.now}){
 let cached=null,pending=null;
 return async function handler(request,context){
  const url=new URL(request.url);
  if(url.origin!==ORIGIN||url.search||!enabled(context))return response(503,{ok:false});
  if(!['GET','POST'].includes(request.method))return response(405,{ok:false});
  if(request.method==='POST'){
   if(request.headers.get('origin')!==ORIGIN)return response(403,{ok:false});
   const authHeader=/^Bearer ([^\s]+)$/i.exec(request.headers.get('authorization')||'');
   const appToken=request.headers.get('x-firebase-appcheck');
   if(!authHeader||!appToken||authHeader[1].length>8192||appToken.length>8192)return response(401,{ok:false});
   try{
    const {db,auth,appCheck}=services();
    let decoded,app;
    try{[decoded,app]=await Promise.all([auth.verifyIdToken(authHeader[1]),appCheck.verifyToken(appToken)])}
    catch{return response(401,{ok:false})}
    if(!UID.test(decoded?.uid||'')||app?.appId!==STORE_APP)return response(403,{ok:false});
    await recordHeartbeat(db,decoded.uid,clock());
    return response(200,{ok:true});
   }catch(e){console.warn('[Store visitor heartbeat]',String(e?.code||'unavailable'));return response(503,{ok:false})}
  }
  try{
   const now=clock();
   if(cached&&now-cached.asOf<COUNT_CACHE_MS)return response(200,{ok:true,...cached},true);
   if(!pending){
    pending=(async()=>{const result=await countActive(services().db,now);cached=result;return result})().finally(()=>{pending=null});
   }
   const result=await pending;
   return response(200,{ok:true,...result},true);
  }catch(e){cached=null;console.warn('[Store visitor count]',String(e?.code||'unavailable'));return response(503,{ok:false})}
 };
}
export default createHandler({
 enabled:context=>context?.deploy?.context==='production'&&String(process.env.FIREBASE_PROJECT_ID||'').trim()==='apin-web',
 services:()=>({...getPresenceFirebase(),appCheck:getAppCheck(getApp('imamstore-presence'))})
});
