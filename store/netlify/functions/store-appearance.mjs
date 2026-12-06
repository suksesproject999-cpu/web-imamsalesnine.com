// Public storefront appearance; only a verified store admin can change it.
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
const ORIGINS=new Set(['https://imamsales.com','https://www.imamsales.com','https://store.imamsales.com']);
const MAX=360_000, COLLECTION='store_appearance', DOC='header';
const fail=(status,code)=>Object.assign(new Error(code),{status,code});
function answer(status,data,origin){
 const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(ORIGINS.has(origin)){headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');headers.set('Access-Control-Allow-Headers','Authorization, Content-Type')}
 return new Response(status===204?null:JSON.stringify(data),{status,headers});
}
async function admin(request,auth){
 const token=/^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization')||'')?.[1];
 if(!token)throw fail(401,'AUTH_REQUIRED');
 let user;try{user=await auth.verifyIdToken(token,true)}catch{throw fail(401,'SESSION_INVALID')}
 const expected=String(process.env.FIREBASE_ADMIN_UID||'').trim();
 if(!user?.uid||user.firebase?.sign_in_provider==='anonymous'||!(user.admin===true||(expected&&user.uid===expected)))throw fail(403,'ADMIN_REQUIRED');
}
// Check a bounded canonical JPEG data URI and its real SOF dimensions.
export function validatePhoto(value){
 if(typeof value!=='string'||value.length>MAX||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw fail(400,'IMAGE_INVALID');
 const encoded=value.slice(23), b=Buffer.from(encoded,'base64');
 if(b.toString('base64')!==encoded||b.length<32||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw fail(400,'IMAGE_INVALID');
 let i=2;
 while(i+4<b.length){
  if(b[i++]!==255)break;
  while(b[i]===255)i++;
  const marker=b[i++];if(marker===218||marker===217)break;
  const len=b.readUInt16BE(i);if(len<2||i+len>b.length)break;
  if([192,193,194].includes(marker)){
   if(len<8)break;const h=b.readUInt16BE(i+3),w=b.readUInt16BE(i+5);
   if(w<64||h<64||w>1600||h>1600)break;
   return value;
  }
  i+=len;
 }
 throw fail(400,'IMAGE_INVALID');
}
export function makeHandler(getServices=getPresenceFirebase){
 return async request=>{
  const origin=request.headers.get('Origin')||'';
  if(origin&&!ORIGINS.has(origin))return answer(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
  if(request.method==='OPTIONS')return answer(204,null,origin);
  if(!['GET','POST'].includes(request.method))return answer(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
  if(['deploy-preview','branch-deploy'].includes(process.env.CONTEXT||''))return answer(503,{success:false,code:'STAGING_NOT_ISOLATED'},origin);
  try{
   const {auth,db}=getServices(),ref=db.collection(COLLECTION).doc(DOC);
   if(request.method==='GET'){
    if(new URL(request.url).searchParams.get('admin')==='1')await admin(request,auth);
    const data=(await ref.get()).data()||{};
    return answer(200,{success:true,photo:data.photo?validatePhoto(data.photo):null},origin);
   }
   await admin(request,auth);
   if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw fail(415,'JSON_REQUIRED');
   if(Number(request.headers.get('content-length')||0)>MAX+128)throw fail(413,'REQUEST_TOO_LARGE');
   const raw=await request.text();if(Buffer.byteLength(raw)>MAX+128)throw fail(413,'REQUEST_TOO_LARGE');
   let body;try{body=JSON.parse(raw)}catch{throw fail(400,'INVALID_JSON')}
   if(!body||typeof body!=='object'||Array.isArray(body))throw fail(400,'REQUEST_INVALID');
   let photo;
   if(body.action==='save'&&Object.keys(body).sort().join(',')==='action,photo')photo=validatePhoto(body.photo);
   else if(body.action==='reset'&&Object.keys(body).join(',')==='action')photo=null;
   else throw fail(400,'REQUEST_INVALID');
   await ref.set({photo,updatedAt:new Date().toISOString()});
   return answer(200,{success:true,photo},origin);
  }catch(e){
   if(e.status)return answer(e.status,{success:false,code:e.code},origin);
   console.error('[ImamStore appearance]',String(e?.code||e?.name||'SERVER_ERROR').slice(0,70));
   return answer(503,{success:false,code:'APPEARANCE_UNAVAILABLE'},origin);
  }
 };
}
export default makeHandler();
