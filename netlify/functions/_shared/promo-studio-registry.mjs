import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {COOKIE} from './promo-studio-session.mjs';

// Activate only after confirming the separate Studio site and security checks.
export const VIP_ACCESS_ENABLED=process.env.PROMO_STUDIO_VIP_ENABLED==='true'&&/^[a-f0-9]{96}$/.test(process.env.PROMO_STUDIO_BRIDGE_KEY||'');
const KEY='registry-v1', MAX_USERS=500, MAX_EVENTS=500, TTL=3600;
const safeUser=/^[A-Za-z0-9_.-]{3,64}$/;
const safeFolder=/^[a-z0-9][a-z0-9-]{1,64}$/;
const nowSeconds=()=>Math.floor(Date.now()/1000);
const random=n=>randomBytes(n).toString('base64url');
const digest=(cfg,scope,value)=>createHmac('sha256',cfg.key).update(scope+'\0'+value).digest('base64url');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export class RegistryError extends Error {constructor(status){super('Studio registry request rejected');this.status=status;}}
export function identities(cfg,env=process.env){
 const raw=JSON.parse(env.VIP_ACCOUNTS||'[]');if(!Array.isArray(raw)||raw.length>MAX_USERS)throw new RegistryError(503);
 const users=raw.filter(x=>x&&typeof x.username==='string'&&typeof x.folder==='string');
 return users.filter(x=>safeUser.test(x.username)&&safeFolder.test(x.folder)&&x.username!==cfg.username&&typeof x.password==='string'&&x.password.length>0&&users.filter(y=>y.username===x.username).length===1&&users.filter(y=>y.folder===x.folder).length===1).map(x=>({
  id:createHash('sha256').update(JSON.stringify([x.username,x.folder])).digest('hex'),
  username:x.username,folder:x.folder,name:typeof x.nama==='string'?x.nama.slice(0,100):x.username,
  binding:digest(cfg,'vip-identity',JSON.stringify([x.username,x.folder,x.password]))
 }));
}
const empty=()=>({v:1,grants:{},events:[]});
function checkState(data){
 if(!data||data.v!==1||!data.grants||Array.isArray(data.grants)||typeof data.grants!=='object'||!Array.isArray(data.events)||data.events.length>MAX_EVENTS||Object.keys(data.grants).length>MAX_USERS)throw new RegistryError(503);
 return data;
}
function record(state,action,id,username,now){
 state.events.unshift({action,id,username,at:now});state.events.length=Math.min(state.events.length,MAX_EVENTS);
}
export function makeRegistry(store,cfg,{env=process.env,enabled=VIP_ACCESS_ENABLED,clock=nowSeconds}={}){
 const users=()=>identities(cfg,env);
 async function read(){
  const result=await store.getWithMetadata(KEY,{type:'json',consistency:'strong'});
  if(result===null)return {data:empty(),etag:null};
  if(typeof result.etag!=='string'||!result.etag)throw new RegistryError(503);
  return {data:checkState(result.data),etag:result.etag};
 }
 async function mutate(change){
  for(let i=0;i<5;i++){
   const {data,etag}=await read();const result=change(data);
   if(!result.write)return result.value;
   const outcome=await store.setJSON(KEY,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});
   if(outcome.modified===true)return result.value;
   if(outcome.modified!==false)throw new RegistryError(503);
  }
  throw new RegistryError(409);
 }
 function current(user,grant,now){return !!(grant&&grant.revoked===false&&grant.until>now&&equal(grant.binding,user.binding));}
 async function list(){
  const {data}=await read(), now=clock();
  const rows=users().map(u=>{
   const g=data.grants[u.id], valid=current(u,g,now);
   return {id:u.id,name:u.name,username:u.username,folder:u.folder,status:!g?'none':g.revoked?'revoked':!equal(g.binding,u.binding)?'changed':g.until<=now?'expired':enabled?'active':'pending',until:g?.until||null,lastLogin:g?.lastLogin||null,sessionActive:!!(enabled&&valid&&g.session?.exp>now)};
  });
  return {enabled,rows,events:data.events.slice(0,100),eventRetention:MAX_EVENTS};
 }
 async function manage(action,id,days){
  if(typeof id!=='string'||!(/^[a-f0-9]{64}$/).test(id))throw new RegistryError(400);
  if(action==='grant'&&!([1,7,14,30,60,90].includes(days)))throw new RegistryError(400);
  if(action!=='grant'&&action!=='revoke')throw new RegistryError(400);
  const user=users().find(x=>x.id===id);
  if(!user)throw new RegistryError(404);
  const code=action==='grant'?random(18):null;
  return mutate(state=>{
   const now=clock(), old=state.grants[id];
   if(action==='revoke'){
    if(!old||old.revoked)return {write:false,value:{success:true}};
    state.grants[id]={...old,revoked:true,session:null,codeHash:null};
    record(state,'revoke',id,user.username,now);
    return {write:true,value:{success:true}};
   }
   if(!old&&Object.keys(state.grants).length>=MAX_USERS)throw new RegistryError(409);
   const until=now+days*86400;
   state.grants[id]={binding:user.binding,version:random(18),codeHash:digest(cfg,'studio-code',id+'\0'+code),until,revoked:false,session:null,lastLogin:null};
   record(state,old?'renew':'grant',id,user.username,now);
   return {write:true,value:{success:true,username:user.username,code,until,enabled}};
  });
 }
 async function login(username,password){
  if(!enabled||typeof username!=='string'||typeof password!=='string'||!safeUser.test(username)||!(/^[A-Za-z0-9_-]{24}$/).test(password))return null;
  const user=users().find(x=>x.username===username);if(!user)return null;
  return mutate(state=>{
   const now=clock(),g=state.grants[user.id];
   if(!current(user,g,now)||!equal(g.codeHash,digest(cfg,'studio-code',user.id+'\0'+password)))return {write:false,value:null};
   const exp=Math.min(now+TTL,g.until),nonce=random(18);
   g.session={nonce,exp};g.lastLogin=now;
   const body=Buffer.from(JSON.stringify({v:2,aud:'promo-studio-vip',id:user.id,version:g.version,nonce,exp,iat:now})).toString('base64url');
   record(state,'login',user.id,user.username,now);
   return {write:true,value:{token:'v2.'+body+'.'+digest(cfg,'studio-vip-session',body),maxAge:exp-now}};
  });
 }
 function tokenPayload(request){
  if(!enabled||request.headers.has('Authorization'))return null;
  const c=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
  if(c.length!==1)return null;const token=c[0].slice(COOKIE.length+1);
  if(token.length>2048)return null;
  try{
   const [v,b,s,...rest]=token.split('.');
   if(v!=='v2'||rest.length||!b||!equal(s,digest(cfg,'studio-vip-session',b)))return null;
   const p=JSON.parse(Buffer.from(b,'base64url').toString('utf8')),now=clock();
   if(p.v!==2||p.aud!=='promo-studio-vip'||!(/^[a-f0-9]{64}$/).test(p.id)||!Number.isSafeInteger(p.exp)||!Number.isSafeInteger(p.iat)||p.iat>now+30||p.exp<=now||p.exp<=p.iat||p.exp>p.iat+TTL)return null;
   return p;
  }catch{return null;}
 }
 function active(state,p,u,now){
  const g=state.grants[p.id];return current(u,g,now)&&equal(p.version,g.version)&&equal(p.nonce,g.session?.nonce)&&g.session?.exp===p.exp;
 }
 async function verify(request){
  const p=tokenPayload(request);if(!p)return {status:401};
  const u=users().find(x=>x.id===p.id);if(!u)return {status:401};
  const {data}=await read();return active(data,p,u,clock())?{status:200,expires:p.exp}:{status:401};
 }
 async function logout(request){
  const p=tokenPayload(request);if(!p)return;
  const u=users().find(x=>x.id===p.id);if(!u)return;
  await mutate(state=>{
   const now=clock();if(!active(state,p,u,now))return {write:false};
   state.grants[p.id].session=null;record(state,'logout',p.id,u.username,now);
   return {write:true};
  });
 }
 return {list,manage,login,verify,logout};
}
export async function registry(cfg){
 const {getStore}=await import('@netlify/blobs');
 return makeRegistry(getStore({name:'imamsales-promo-studio-p52',consistency:'strong'}),cfg);
}
