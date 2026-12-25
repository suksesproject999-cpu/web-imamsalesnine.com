import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {authorized,requireAdminSession} from './profit-intelligence.mjs';
import {ProfitError} from '../lib/profit-intelligence.mjs';
import {rewardOfferReady,MembershipError} from '../lib/store-membership.mjs';
import {OfferError,loadConfig,saveConfig,scheduled,recordEvent,stats} from '../lib/store-smart-offers.mjs';
const origins=new Set(['https://store.imamsales.com','https://imamsales.com','https://www.imamsales.com']);
function reply(status,data,origin){
 const h=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin','X-Content-Type-Options':'nosniff'});
 if(origins.has(origin)){h.set('Access-Control-Allow-Origin',origin);h.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');h.set('Access-Control-Allow-Headers','Authorization, Content-Type, X-Imam-Admin-Session')}
 return new Response(status===204?null:JSON.stringify(data),{status,headers:h});
}
export default async function handler(req,context){
 const origin=req.headers.get('Origin')||'',send=(s,d)=>reply(s,d,origin);
 if(context?.deploy?.context!=='production'||['deploy-preview','branch-deploy'].includes(process.env.CONTEXT))return send(503,{success:false,code:'STAGING_NOT_ISOLATED'});
 if(origin&&!origins.has(origin))return send(403,{success:false,code:'ORIGIN_FORBIDDEN'});
 if(req.method==='OPTIONS')return send(204,null);
 try{
  const {auth,db}=getPresenceFirebase();
  if(req.method==='GET')return send(200,{success:true,data:await loadConfig(db)});
  if(req.method!=='POST')throw new OfferError('METHOD_NOT_ALLOWED',405);
  if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||''))throw new OfferError('JSON_REQUIRED',415);
  const token=/^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization')||'');if(!token)throw new OfferError('AUTH_REQUIRED',401);
  let user;try{user=await auth.verifyIdToken(token[1],true)}catch{throw new OfferError('SESSION_INVALID',401)}
  if(!user?.uid)throw new OfferError('AUTH_REQUIRED',401);
  if(Number(req.headers.get('Content-Length'))>16384)throw new OfferError('REQUEST_TOO_LARGE',413);
  const raw=await req.text();if(Buffer.byteLength(raw)>16384)throw new OfferError('REQUEST_TOO_LARGE',413);
  let b;try{b=JSON.parse(raw)}catch{throw new OfferError('INVALID_JSON')}
  const exact=(...keys)=>{if(!b||Array.isArray(b)||Object.keys(b).sort().join(',')!==['action',...keys].sort().join(','))throw new OfferError('INVALID_REQUEST')};
  let data;
  if(typeof b?.action==='string'&&b.action.startsWith('admin_')){
   if(user.firebase?.sign_in_provider==='anonymous'||!authorized(user,String(process.env.FIREBASE_ADMIN_UID||'').trim()))throw new OfferError('ADMIN_REQUIRED',403);
   await requireAdminSession(req.headers.get('X-Imam-Admin-Session')||'');
   if(b.action==='admin_get'){exact();data=await loadConfig(db)}
   else if(b.action==='admin_save'){exact('revision','config');data=await saveConfig(db,b.revision,b.config)}
   else if(b.action==='admin_stats'){exact();data=await stats(db)}
   else throw new OfferError('ACTION_INVALID');
  }else if(b?.action==='event'){exact('id','event');data={recorded:await recordEvent(db,user.uid,b.id,b.event)}}
  else if(b?.action==='reward_ready'){
   exact();if(user.firebase?.sign_in_provider==='anonymous')throw new OfferError('CUSTOMER_REQUIRED',403);
   const {config}=await loadConfig(db);
   data={ready:config.enabled&&scheduled(config.offers.find(x=>x.id==='reward'))&&await rewardOfferReady(db,user.uid)};
  }else throw new OfferError('ACTION_INVALID');
  return send(200,{success:true,data});
 }catch(e){if(e instanceof OfferError||e instanceof ProfitError||e instanceof MembershipError)return send(e.status,{success:false,code:e.code});console.error('[smart offers]',String(e?.code||e?.name||'unknown').slice(0,70));return send(503,{success:false,code:'SERVICE_UNAVAILABLE'})}
}
