/** ImamStore R44: dedicated, authenticated membership endpoint. */
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {readMembership,enrollMembership,refreshMembership,adminSetMembership,membershipOverview,membershipAnalytics,MembershipError,rewardWallet,listRewards,saveReward,privateRewardPolicies,membershipPage,reconcileMembershipOrder} from '../lib/store-membership.mjs';
import {authorized,requireAdminSession} from './profit-intelligence.mjs';
import {ProfitError} from '../lib/profit-intelligence.mjs';
import {listVoucherCatalog} from '../lib/voucher-catalog.mjs';
const ORIGINS=new Set(['https://store.imamsales.com','https://imamsales.com','https://www.imamsales.com']);
const badContext=()=>['deploy-preview','branch-deploy'].includes(process.env.CONTEXT||'');
function reply(status,data,origin=''){
 const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Vary':'Origin','X-Content-Type-Options':'nosniff'});
 if(ORIGINS.has(origin)){
  headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Methods','POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers','Authorization, Content-Type, X-Imam-Admin-Session');
 }
 return new Response(status===204?null:JSON.stringify(data),{status,headers});
}

export default async function handler(request,context){
 const origin=request.headers.get('Origin')||'';
 if(badContext())return reply(503,{success:false,code:'STAGING_NOT_ISOLATED'},origin);
 if(origin&&!ORIGINS.has(origin))return reply(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return reply(204,null,origin);
 if(request.method!=='POST')return reply(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,{success:false,code:'JSON_REQUIRED'},origin);
 const match=/^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization')||'');
 if(!match)return reply(401,{success:false,code:'AUTH_REQUIRED'},origin);
 try{
  const {auth,db}=getPresenceFirebase();
  let user;try{user=await auth.verifyIdToken(match[1],true)}catch{return reply(401,{success:false,code:'SESSION_INVALID'},origin)}
  if(!user?.uid||user.firebase?.sign_in_provider==='anonymous')return reply(403,{success:false,code:'CUSTOMER_REQUIRED'},origin);
  const raw=await request.text();if(Buffer.byteLength(raw,'utf8')>2000)return reply(413,{success:false,code:'REQUEST_TOO_LARGE'},origin);
  let body;try{body=JSON.parse(raw)}catch{return reply(400,{success:false,code:'INVALID_JSON'},origin)}
  if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.action!=='string')return reply(400,{success:false,code:'REQUEST_SHAPE_INVALID'},origin);
  const admin=body.action.startsWith('admin_');
  if(context?.deploy?.context!=='production')throw new MembershipError('STAGING_NOT_ISOLATED',503);
  if(admin){if(!authorized(user,String(process.env.FIREBASE_ADMIN_UID||'').trim()))throw new MembershipError('ADMIN_REQUIRED',403);
   await requireAdminSession(request.headers.get('X-Imam-Admin-Session')||'');}
  const exact=(...keys)=>{if(Object.keys(body).sort().join(',')!==['action',...keys].sort().join(','))throw new MembershipError('REQUEST_SHAPE_INVALID')};
  let data;
  if(body.action==='admin_analytics'){
   if(context?.deploy?.context!=='production')throw new MembershipError('STAGING_NOT_ISOLATED',503);
   if(Object.keys(body).join(',')!=='action')throw new MembershipError('REQUEST_SHAPE_INVALID');
   data=await membershipAnalytics(db);
  }else if(body.action==='overview'){
   if(context?.deploy?.context!=='production')throw new MembershipError('STAGING_NOT_ISOLATED',503);
   if(Object.keys(body).join(',')!=='action')throw new MembershipError('REQUEST_SHAPE_INVALID');
   data=await membershipOverview(db,user.uid,{catalog:listVoucherCatalog});
  }else if(body.action==='status'){
   if(Object.keys(body).join(',')!=='action')throw new MembershipError('REQUEST_SHAPE_INVALID');
   data=await readMembership(db,user.uid);
  }else if(body.action==='enroll'){
   if(Object.keys(body).sort().join(',')!=='accept,action')throw new MembershipError('REQUEST_SHAPE_INVALID');
   await enrollMembership(db,user.uid,body.accept);data=await readMembership(db,user.uid);
  }else if(body.action==='refresh'){
   if(Object.keys(body).some(x=>!['action','orderNumber'].includes(x)))throw new MembershipError('REQUEST_SHAPE_INVALID');
   data=await refreshMembership(db,user.uid,body.orderNumber||null);
  }else if(body.action==='rewards'){
   exact();const state=await readMembership(db,user.uid);
   data={state,vouchers:state.active?(await privateRewardPolicies(db,user.uid)).map(v=>({...v,requiresMembership:true,requiresFollow:false})):[]};
  }else if(body.action==='redeem'){
   exact('id','nonce','expected');data=await rewardWallet(db,user.uid,{redeem:{id:body.id,nonce:body.nonce,expected:body.expected}});
  }else if(body.action==='admin_rewards'){
   exact();data=await listRewards(db,{admin:true});
  }else if(body.action==='admin_reward_save'){
   exact('reward','createOnly');if(typeof body.createOnly!=='boolean')throw new MembershipError('REQUEST_SHAPE_INVALID');data=await saveReward(db,body.reward,user.uid,{createOnly:body.createOnly});
  }else if(body.action==='admin_reconcile_order'){
   exact('orderId');data=await reconcileMembershipOrder(db,body.orderId);
  }else if(body.action==='admin_list'){
   exact('cursor','status');data=await membershipPage(db,{cursor:body.cursor,status:body.status});
   const accounts=data.rows.length?await auth.getUsers(data.rows.map(r=>({uid:r.uid}))):{users:[]};
   const emails=new Map(accounts.users.map(a=>[a.uid,a.email||'']));
   data.rows=data.rows.map(r=>({...r,email:emails.get(r.uid)||''}));
  }else if(body.action==='admin_lookup'||body.action==='admin_set'){

   if(typeof body.email!=='string'||body.email.length>254||!/^\S+@\S+\.\S+$/.test(body.email))throw new MembershipError('EMAIL_INVALID');
   const account=await auth.getUserByEmail(body.email.trim().toLowerCase());
   if(body.action==='admin_lookup'){
    if(Object.keys(body).sort().join(',')!=='action,email')throw new MembershipError('REQUEST_SHAPE_INVALID');
    const state=await readMembership(db,account.uid);let wallet=null;if(state.active)try{const w=await rewardWallet(db,account.uid);wallet={earned:w.earned,spent:w.spent,balance:w.balance,adjustmentDebt:w.adjustmentDebt}}catch(e){if(e.code!=='MEMBERSHIP_HISTORY_REVIEW')throw e;}data={...state,wallet,email:account.email||'',uid:account.uid};
   }else{
    if(Object.keys(body).sort().join(',')!=='action,email,reason,status')throw new MembershipError('REQUEST_SHAPE_INVALID');
    data={...await adminSetMembership(db,account.uid,body.status,user.uid,body.reason),email:account.email||'',uid:account.uid};
   }
  }else throw new MembershipError('ACTION_INVALID');
  return reply(200,{success:true,membership:data},origin);
 }catch(e){
  if(e instanceof MembershipError||e instanceof ProfitError)return reply(e.status,{success:false,code:e.code},origin);
  if(e?.code==='auth/user-not-found')return reply(404,{success:false,code:'ACCOUNT_NOT_FOUND'},origin);
  console.error('[ImamStore membership]',String(e?.code||e?.name||'SERVER_ERROR').slice(0,70));
  return reply(503,{success:false,code:'MEMBERSHIP_SERVICE_UNAVAILABLE'},origin);
 }
}
