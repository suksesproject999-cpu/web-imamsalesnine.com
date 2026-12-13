/* R73: one server-owned chat policy in the existing private AINEX quota collections.
 * Counts accepted text requests and attempted OpenAI Responses calls separately.
 * No browser counters, PII, prompt content or provider credentials are persisted. */
import {createHmac,randomUUID} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {firestore,deadline} from './ainex-workspace.mjs';
import {POLICY,COUNTERS,dayKey} from './ainex-visual.mjs';
const roles=['public','commerce','admin','vip'];
export const DEFAULT_CHAT=Object.freeze({publicEnabled:true,commerceEnabled:true,adminEnabled:true,vipEnabled:true,publicDaily:120,commerceDaily:120,adminDaily:100,vipDaily:40,visitorDaily:12,globalDaily:500,providerDaily:300,rounds:6,adminReserve:0,vipReserve:0,tokenDaily:0,costMicrosDaily:0,rateMicrosPerMillion:0});
const numeric=Object.keys(DEFAULT_CHAT).filter(k=>typeof DEFAULT_CHAT[k]==='number');
const bool=Object.keys(DEFAULT_CHAT).filter(k=>typeof DEFAULT_CHAT[k]==='boolean');
const valid=(k,v)=>Number.isSafeInteger(v)&&v>=0&&v<=(k==='rounds'?6:['tokenDaily','costMicrosDaily','rateMicrosPerMillion'].includes(k)?1000000000:100000)&& (k!=='rounds'||v>=1);
export class ChatQuotaError extends Error{constructor(code,status){super(code);this.code=code;this.status=status;}}
export function chatPolicy(value={}){const p={...DEFAULT_CHAT};for(const k of bool)if(typeof value[k]==='boolean')p[k]=value[k];for(const k of numeric)if(valid(k,value[k]))p[k]=value[k];return p;}
export function validateChatPolicy(value){if(!value||bool.some(k=>typeof value[k]!=='boolean')||numeric.some(k=>!valid(k,value[k]))||value.adminReserve+value.vipReserve>value.providerDaily||(value.costMicrosDaily>0&&!value.rateMicrosPerMillion))throw new ChatQuotaError('CHAT_POLICY_INVALID',400);return chatPolicy(value);}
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
 const r=refs(db,now),role=identity.role,override=role==='vip'?db.collection(POLICY).doc('chat_vip_'+identity.folder):null,account=r.counter('account_'+key(identity,ip)),global=r.counter('global'),channel=r.counter('role_'+role);
 return deadline(db.runTransaction(async tx=>{
  const [p,a,g,c,o]=await Promise.all([tx.get(r.policy),tx.get(account),tx.get(global),tx.get(channel),override?tx.get(override):null]);
  const policy=chatPolicy(read(p));const an=count(a),gn=count(g),cn=count(c);
  if(!policy[role+'Enabled']||read(o).enabled===false)throw new ChatQuotaError('CHAT_DISABLED',403);
  const userLimit=role==='vip'?vipLimit(policy,read(o)):role==='admin'?policy.adminDaily:policy.visitorDaily;
  const channelLimit=role==='public'||role==='commerce'?policy[role+'Daily']:Number.MAX_SAFE_INTEGER;
  if(an>=userLimit||gn>=policy.globalDaily||cn>=channelLimit)throw new ChatQuotaError('CHAT_LIMIT',429);
  bump(tx,r,account,an);bump(tx,r,global,gn);bump(tx,r,channel,cn);
  return {role,rounds:policy.rounds,calls:0};
 }),5000);
}
const context=new AsyncLocalStorage();
export const withChatBudget=(budget,fn)=>context.run(budget,fn);
function vipLimit(policy,override){return valid('vipDaily',override.daily)?override.daily:policy.vipDaily;}
const tokenCount=x=>Number.isSafeInteger(x)&&x>=0?x:0;
export function estimateTokens(options){
 try{const body=JSON.parse(options?.body||'{}');let images=0;
 const safe=JSON.stringify(body,(k,v)=>{if(k==='image_url'&&typeof v==='string'){images++;return '[image]';}return v;});
 return Buffer.byteLength(safe)+images*32768+(Number(body.max_output_tokens)||2048);
 }catch{return 65536;}
}
export async function reserveProvider(db,budget,now=Date.now(),estimate=0){
 if(!budget||budget.calls>=budget.rounds)throw new ChatQuotaError('CHAT_PROVIDER_LIMIT',429);
 budget.calls++;
 const r=refs(db,now),ref=r.counter('provider'),channel=r.counter('provider_'+budget.role),admin=r.counter('provider_admin'),vip=r.counter('provider_vip'),tokens=r.counter('token_reserved'),cost=r.counter('cost_reserved');
 await deadline(db.runTransaction(async tx=>{
  const [p,s,c,a,v,t,k]=await Promise.all([tx.get(r.policy),tx.get(ref),tx.get(channel),tx.get(admin),tx.get(vip),tx.get(tokens),tx.get(cost)]),policy=chatPolicy(read(p)),used=count(s);
  if(!policy[budget.role+'Enabled'])throw new ChatQuotaError('CHAT_DISABLED',403);
  const reserve=(budget.role==='admin'?0:Math.max(0,policy.adminReserve-count(a)))+(budget.role==='vip'?0:Math.max(0,policy.vipReserve-count(v)));
  const projected=Math.ceil(estimate*policy.rateMicrosPerMillion/1000000);
  if(used>=Math.max(0,policy.providerDaily-reserve)||budget.calls>policy.rounds||(policy.tokenDaily&&count(t)+estimate>policy.tokenDaily)||(policy.costMicrosDaily&&count(k)+projected>policy.costMicrosDaily))throw new ChatQuotaError('CHAT_PROVIDER_LIMIT',429);
  bump(tx,r,ref,used);bump(tx,r,channel,count(c));
  if(estimate){tx.set(tokens,{count:count(t)+estimate,expiresAt:r.expiresAt},{merge:true});tx.set(cost,{count:count(k)+projected,expiresAt:r.expiresAt},{merge:true});}
 }),5000);
}
async function trackUsage(db,budget,data,now){
 const u=data?.usage,actual=tokenCount(u?.total_tokens)||tokenCount(u?.input_tokens)+tokenCount(u?.output_tokens);
 const r=refs(db,now),refsToWrite=[r.counter('token_actual'),r.counter('token_actual_'+budget.role),r.counter('usage_reported_'+budget.role)];
 if(!actual)return;
 await deadline(db.runTransaction(async tx=>{const snaps=await Promise.all(refsToWrite.map(ref=>tx.get(ref)));refsToWrite.forEach((ref,i)=>tx.set(ref,{count:count(snaps[i])+(i===2?1:actual),expiresAt:r.expiresAt},{merge:true}));}),3000);
}
export async function chatProviderFetch(url,options){
 const db=firestore(),budget=context.getStore(),now=Date.now();
 await reserveProvider(db,budget,now,estimateTokens(options));
 const response=await fetch(url,options);
 if(response.ok){try{await trackUsage(db,budget,await response.clone().json(),now);}catch{/* count attempted calls even when provider usage reporting unavailable */}}
 return response;
}
export async function chatDashboard(db,identity,now=Date.now()){
 if(!['admin','vip'].includes(identity?.role))throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const r=refs(db,now),rolesToRead=identity.role==='admin'?roles:[];
 const [p,g,provider,a,o,...channels]=await Promise.all([r.policy.get(),r.counter('global').get(),r.counter('provider').get(),r.counter('account_'+key(identity)).get(),identity.role==='vip'?db.collection(POLICY).doc('chat_vip_'+identity.folder).get():Promise.resolve(null),...rolesToRead.map(role=>r.counter('role_'+role).get())]);
 const policy=chatPolicy(read(p)),used=count(a),total=count(g);
 const limit=identity.role==='vip'?vipLimit(policy,read(o)):policy[identity.role+'Daily'],enabled=policy[identity.role+'Enabled']&&read(o).enabled!==false;
 const common={day:r.day,enabled,used,limit,remaining:enabled?Math.max(0,Math.min(limit-used,policy.globalDaily-total)):0};
 if(identity.role!=='admin')return common;
 const keys=['token_reserved','cost_reserved','token_actual',...roles.flatMap(role=>['provider_'+role,'token_actual_'+role,'usage_reported_'+role,'outcome_'+role,'unresolved_'+role,'latency_'+role])];
 const stats=Object.fromEntries((await Promise.all(keys.map(k=>r.counter(k).get()))).map((snap,i)=>[keys[i],count(snap)]));
 return {...common,policy,total,providerUsed:count(provider),channels:Object.fromEntries(rolesToRead.map((role,i)=>[role,count(channels[i])])),stats};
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

function knownVip(folder){
 try{return /^[a-z0-9][a-z0-9-]{1,64}$/.test(folder)&&JSON.parse(process.env.VIP_ACCOUNTS||'[]').some(a=>a.folder===folder);}catch{return false;}
}
export async function vipChatPolicy(db,identity,folder,value){
 if(identity?.role!=='admin'||!knownVip(folder))throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const ref=db.collection(POLICY).doc('chat_vip_'+folder);
 if(value!==undefined){
  if(!value||typeof value.enabled!=='boolean'||(value.daily!==null&&!valid('vipDaily',value.daily)))throw new ChatQuotaError('CHAT_POLICY_INVALID',400);
  await db.runTransaction(async tx=>{const old=read(await tx.get(ref));if((old.daily??null)!==(value.expected?.daily??null)||(old.enabled!==false)!==value.expected?.enabled)throw new ChatQuotaError('CHAT_POLICY_STALE',409);tx.set(ref,{enabled:value.enabled,daily:value.daily});});
 }
 const row=read(await ref.get());return {folder,enabled:row.enabled!==false,daily:row.daily??null};
}
export async function chatUsageReply(identity){
 const x=await chatDashboard(firestore(),identity);
 return '**Penggunaan percakapan AINEX hari ini (WIB)**\n- Permintaan: '+x.total+' / '+x.policy.globalDaily+'\n- Panggilan model yang dicoba: '+x.providerUsed+' / '+x.policy.providerDaily+'\n- Token yang dilaporkan provider: '+x.stats.token_actual+'\n- Estimasi reservasi token: '+x.stats.token_reserved+'\n- Estimasi reservasi biaya: USD '+(x.stats.cost_reserved/1000000).toFixed(4)+' (jika tarif diisi).\nTidak termasuk biaya tool web, gambar, Firebase atau Netlify. Bukan tagihan aktual.';
}

// Aggregate outcome metrics are operational signals, not measured factual accuracy.
export async function recordChatOutcome(db,role,result,started,now=Date.now()){
 if(!roles.includes(role))return;
 const r=refs(db,started),route=String(result?.route||''),bad=!!result?.error||/unavailable|uncertain|not_identified|clarification|guard:|quota/.test(route),refsToWrite=[r.counter('outcome_'+role),r.counter('unresolved_'+role),r.counter('latency_'+role)];
 try{await deadline(db.runTransaction(async tx=>{const snaps=await Promise.all(refsToWrite.map(x=>tx.get(x)));const values=[1,bad?1:0,Math.max(0,Math.min(120000,now-started))];refsToWrite.forEach((ref,i)=>tx.set(ref,{count:count(snaps[i])+values[i],expiresAt:r.expiresAt},{merge:true}));}),2000);}catch{}
}
