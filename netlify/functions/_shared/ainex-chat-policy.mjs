/* R73: one server-owned chat policy in the existing private AINEX quota collections.
 * Counts accepted text requests and attempted OpenAI Responses calls separately.
 * No browser counters, PII, prompt content or provider credentials are persisted. */
import {createHmac,randomUUID} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {firestore,deadline} from './ainex-workspace.mjs';
import {POLICY,COUNTERS,dayKey} from './ainex-visual.mjs';
const roles=['public','commerce','admin','vip'];
export const DEFAULT_CHAT=Object.freeze({publicEnabled:true,commerceEnabled:true,adminEnabled:true,vipEnabled:true,publicDaily:120,commerceDaily:120,adminDaily:100,vipDaily:40,visitorDaily:12,globalDaily:500,providerDaily:300,rounds:6});
const numeric=Object.keys(DEFAULT_CHAT).filter(k=>typeof DEFAULT_CHAT[k]==='number');
const bool=Object.keys(DEFAULT_CHAT).filter(k=>typeof DEFAULT_CHAT[k]==='boolean');
const valid=(k,v)=>Number.isSafeInteger(v)&&v>=0&&v<=(k==='rounds'?6:100000)&& (k!=='rounds'||v>=1);
export class ChatQuotaError extends Error{constructor(code,status){super(code);this.code=code;this.status=status;}}
export function chatPolicy(value={}){const p={...DEFAULT_CHAT};for(const k of bool)if(typeof value[k]==='boolean')p[k]=value[k];for(const k of numeric)if(valid(k,value[k]))p[k]=value[k];return p;}
export function validateChatPolicy(value){if(!value||bool.some(k=>typeof value[k]!=='boolean')||numeric.some(k=>!valid(k,value[k])))throw new ChatQuotaError('CHAT_POLICY_INVALID',400);return chatPolicy(value);}
const read=s=>s?.exists?s.data():{};
function count(s){const n=read(s).count??0;if(!Number.isSafeInteger(n)||n<0)throw new ChatQuotaError('CHAT_UNAVAILABLE',503);return n;}
function key(identity,ip,secret=process.env.JWT_SECRET){
 if(identity.role==='admin')return 'admin';
 if(identity.role==='vip')return 'vip_'+identity.folder;
 // Only the runtime's context.ip is passed here, never caller-supplied headers.
 // No IP in Firestore; missing runtime IP shares a conservative bucket.
 return 'visitor_'+(ip&&secret?createHmac('sha256',secret).update(String(ip)).digest('hex').slice(0,32):'unknown');
}
function refs(db,now){const day=dayKey(now),c=db.collection(COUNTERS);return {day,policy:db.collection(POLICY).doc('chat_policy'),counter:k=>c.doc(day+'_chat_'+k),expiresAt:new Date(now+3*86400000)};}
function bump(tx,r,ref,n){tx.set(ref,{count:n+1,expiresAt:r.expiresAt},{merge:true});}
export async function reserveChat(db,identity,ip,now=Date.now()){
 if(!roles.includes(identity?.role))throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const r=refs(db,now),role=identity.role,account=r.counter('account_'+key(identity,ip)),global=r.counter('global'),channel=r.counter('role_'+role);
 return deadline(db.runTransaction(async tx=>{
  const [p,a,g,c]=await Promise.all([tx.get(r.policy),tx.get(account),tx.get(global),tx.get(channel)]);
  const policy=chatPolicy(read(p));const an=count(a),gn=count(g),cn=count(c);
  if(!policy[role+'Enabled'])throw new ChatQuotaError('CHAT_DISABLED',403);
  const userLimit=role==='vip'||role==='admin'?policy[role+'Daily']:policy.visitorDaily;
  const channelLimit=role==='public'||role==='commerce'?policy[role+'Daily']:Number.MAX_SAFE_INTEGER;
  if(an>=userLimit||gn>=policy.globalDaily||cn>=channelLimit)throw new ChatQuotaError('CHAT_LIMIT',429);
  bump(tx,r,account,an);bump(tx,r,global,gn);bump(tx,r,channel,cn);
  return {role,rounds:policy.rounds,calls:0};
 }),5000);
}
const context=new AsyncLocalStorage();
export const withChatBudget=(budget,fn)=>context.run(budget,fn);
export async function reserveProvider(db,budget,now=Date.now()){
 if(!budget||budget.calls>=budget.rounds)throw new ChatQuotaError('CHAT_PROVIDER_LIMIT',429);
 budget.calls++;
 const r=refs(db,now),ref=r.counter('provider');
 await deadline(db.runTransaction(async tx=>{
  const [p,s]=await Promise.all([tx.get(r.policy),tx.get(ref)]),policy=chatPolicy(read(p)),used=count(s);
  if(!policy[budget.role+'Enabled'])throw new ChatQuotaError('CHAT_DISABLED',403);
  if(used>=policy.providerDaily||budget.calls>policy.rounds)throw new ChatQuotaError('CHAT_PROVIDER_LIMIT',429);
  bump(tx,r,ref,used);
 }),5000);
}
export async function chatProviderFetch(url,options){
 await reserveProvider(firestore(),context.getStore());
 return fetch(url,options);
}
export async function chatDashboard(db,identity,now=Date.now()){
 if(!['admin','vip'].includes(identity?.role))throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const r=refs(db,now),rolesToRead=identity.role==='admin'?roles:[];
 const [p,g,provider,a,...channels]=await Promise.all([r.policy.get(),r.counter('global').get(),r.counter('provider').get(),r.counter('account_'+key(identity)).get(),...rolesToRead.map(role=>r.counter('role_'+role).get())]);
 const policy=chatPolicy(read(p)),used=count(a),total=count(g);
 const common={day:r.day,enabled:policy[identity.role+'Enabled'],used,limit:policy[identity.role+'Daily'],remaining:policy[identity.role+'Enabled']?Math.max(0,Math.min(policy[identity.role+'Daily']-used,policy.globalDaily-total)):0};
 return identity.role==='admin'?{...common,policy,total,providerUsed:count(provider),channels:Object.fromEntries(rolesToRead.map((role,i)=>[role,count(channels[i])]))}:common;
}
export async function saveChatPolicy(db,identity,value,now=Date.now()){
 if(identity?.role!=='admin')throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const policy=validateChatPolicy(value?.policy),expected=validateChatPolicy(value?.expected),r=refs(db,now);
 await db.runTransaction(async tx=>{
  const previous=chatPolicy(read(await tx.get(r.policy)));
  if(Object.keys(previous).some(k=>previous[k]!==expected[k]))throw new ChatQuotaError('CHAT_POLICY_STALE',409);
  tx.set(r.policy,policy);tx.create(db.collection(POLICY).doc('audit_chat_'+randomUUID()),{event:'chat_policy',actor:'admin',at:now,day:r.day,previous,policy});
 });
}
export const chatQuotaMessage=code=>({CHAT_DISABLED:'Layanan AINEX untuk kanal ini sedang dinonaktifkan.',CHAT_LIMIT:'Batas percakapan hari ini sudah tercapai. Coba kembali setelah pukul 00.00 WIB.',CHAT_PROVIDER_LIMIT:'Batas pemrosesan AI tercapai. Pertanyaan katalog yang tersedia tetap dapat dijawab.',CHAT_POLICY_INVALID:'Pengaturan kuota percakapan tidak valid.',CHAT_POLICY_STALE:'Pengaturan berubah. Muat ulang sebelum menyimpan.'}[code]||'Layanan AINEX belum tersedia. Coba kembali sebentar.');
