/* R73: one server-owned chat policy in the existing private AINEX quota collections.
 * Counts accepted text requests and attempted OpenAI Responses calls separately.
 * No browser counters, PII, prompt content or provider credentials are persisted. */
import {createHmac,randomUUID} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {AGENT_FLAGS} from './ainex-commerce-agent.mjs';
import {firestore,deadline,period,periodQuestions} from './ainex-workspace.mjs';
import {POLICY,COUNTERS,dayKey} from './ainex-visual.mjs';
const roles=['public','commerce','admin','vip'];
export const DEFAULT_CHAT=Object.freeze({...AGENT_FLAGS,publicEnabled:true,commerceEnabled:true,adminEnabled:true,vipEnabled:true,publicDaily:120,commerceDaily:120,adminDaily:100,vipDaily:40,visitorDaily:12,globalDaily:500,providerDaily:300,rounds:6,adminReserve:0,vipReserve:0,adminRequestReserve:0,vipRequestReserve:0,tokenDaily:0,costMicrosDaily:0,rateMicrosPerMillion:0});
const numeric=Object.keys(DEFAULT_CHAT).filter(k=>typeof DEFAULT_CHAT[k]==='number');
const bool=Object.keys(DEFAULT_CHAT).filter(k=>typeof DEFAULT_CHAT[k]==='boolean');
const valid=(k,v)=>Number.isSafeInteger(v)&&v>=0&&v<=(k==='rounds'?6:['tokenDaily','costMicrosDaily','rateMicrosPerMillion'].includes(k)?1000000000:100000)&& (k!=='rounds'||v>=1);
export class ChatQuotaError extends Error{constructor(code,status){super(code);this.code=code;this.status=status;}}
export function chatPolicy(value={}){const p={...DEFAULT_CHAT};for(const k of bool)if(typeof value[k]==='boolean')p[k]=value[k];for(const k of numeric)if(valid(k,value[k]))p[k]=value[k];return p;}
export function validateChatPolicy(value){if(!value||bool.some(k=>typeof value[k]!=='boolean')||numeric.some(k=>!valid(k,value[k]))||value.adminReserve+value.vipReserve>value.providerDaily||value.adminRequestReserve+value.vipRequestReserve>value.globalDaily||(value.costMicrosDaily>0&&!value.rateMicrosPerMillion))throw new ChatQuotaError('CHAT_POLICY_INVALID',400);return chatPolicy(value);}
const read=s=>s?.exists?s.data():{};
function count(s){const n=read(s).count??0;if(!Number.isSafeInteger(n)||n<0)throw new ChatQuotaError('CHAT_UNAVAILABLE',503);return n;}
function key(identity,ip,secret=process.env.JWT_SECRET){
 if(identity.role==='admin')return 'admin';
 if(identity.role==='vip')return 'vip_'+identity.folder;
 // Only the runtime's context.ip is passed here, never caller-supplied headers.
 // No IP in Firestore; missing runtime IP shares a conservative bucket.
 return 'visitor_'+(ip&&secret?createHmac('sha256',secret).update(String(ip)).digest('hex').slice(0,32):'unknown');
}
function refs(db,now){const day=dayKey(now),c=db.collection(COUNTERS);return {day,policy:db.collection(POLICY).doc('chat_policy'),counter:k=>c.doc(day+'_chat_'+k),expiresAt:new Date(now+3*86400000),aggregateExpiresAt:new Date(now+400*86400000)};}
function bump(tx,r,ref,n,aggregate=true){tx.set(ref,{count:n+1,expiresAt:aggregate?r.aggregateExpiresAt:r.expiresAt},{merge:true});}
export async function reserveChat(db,identity,ip,now=Date.now()){
 if(!roles.includes(identity?.role))throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const r=refs(db,now),role=identity.role,override=role==='vip'?db.collection(POLICY).doc('chat_vip_'+identity.folder):null,account=r.counter('account_'+key(identity,ip)),global=r.counter('global'),channel=r.counter('role_'+role),admin=r.counter('role_admin'),vip=r.counter('role_vip');
 return deadline(db.runTransaction(async tx=>{
  const [p,a,g,c,o,ad,vi]=await Promise.all([tx.get(r.policy),tx.get(account),tx.get(global),tx.get(channel),override?tx.get(override):null,tx.get(admin),tx.get(vip)]);
  const policy=chatPolicy(read(p));const an=count(a),gn=count(g),cn=count(c);
  if(!policy[role+'Enabled']||read(o).enabled===false)throw new ChatQuotaError('CHAT_DISABLED',403);
  const userLimit=role==='vip'?vipLimit(policy,read(o)):role==='admin'?policy.adminDaily:policy.visitorDaily;
  const channelLimit=role==='public'||role==='commerce'?policy[role+'Daily']:Number.MAX_SAFE_INTEGER;
  const reserved=requestReserve(policy,role,count(ad),count(vi));
  if(an>=userLimit||gn>=Math.max(0,policy.globalDaily-reserved)||cn>=channelLimit)throw new ChatQuotaError('CHAT_LIMIT',429);
  bump(tx,r,account,an,false);bump(tx,r,global,gn);bump(tx,r,channel,cn);
  return {role,rounds:policy.rounds,calls:0,commerceAgent:{audience:role,...Object.fromEntries(Object.keys(AGENT_FLAGS).map(k=>[k,policy[k]]))}};
 }),5000);
}
const context=new AsyncLocalStorage();
export const withChatBudget=(budget,fn)=>context.run(budget,fn);
export const currentCommercePolicy=()=>context.getStore()?.commerceAgent||null;
function requestReserve(policy,role,admin,vip){
 const a=policy.adminEnabled?Math.min(policy.adminRequestReserve,policy.globalDaily):0;
 const v=policy.vipEnabled?Math.min(policy.vipRequestReserve,Math.max(0,policy.globalDaily-a)):0;
 return (role==='admin'?0:Math.max(0,a-admin))+(role==='vip'?0:Math.max(0,v-vip));
}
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
  const reserve=(budget.role==='admin'?0:Math.max(0,(policy.adminEnabled?policy.adminReserve:0)-count(a)))+(budget.role==='vip'?0:Math.max(0,(policy.vipEnabled?policy.vipReserve:0)-count(v)));
  const projected=Math.ceil(estimate*policy.rateMicrosPerMillion/1000000);
  if(used>=Math.max(0,policy.providerDaily-reserve)||budget.calls>policy.rounds||(policy.tokenDaily&&count(t)+estimate>policy.tokenDaily)||(policy.costMicrosDaily&&count(k)+projected>policy.costMicrosDaily))throw new ChatQuotaError('CHAT_PROVIDER_LIMIT',429);
  bump(tx,r,ref,used);bump(tx,r,channel,count(c));
  if(estimate){tx.set(tokens,{count:count(t)+estimate,expiresAt:r.aggregateExpiresAt},{merge:true});tx.set(cost,{count:count(k)+projected,expiresAt:r.aggregateExpiresAt},{merge:true});}
 }),5000);
}
async function trackUsage(db,budget,data,now){
 const u=data?.usage,actual=tokenCount(u?.total_tokens)||tokenCount(u?.input_tokens)+tokenCount(u?.output_tokens);
 const r=refs(db,now),refsToWrite=[r.counter('token_actual'),r.counter('token_actual_'+budget.role),r.counter('usage_reported_'+budget.role)];
 if(!actual)return;
 await deadline(db.runTransaction(async tx=>{const snaps=await Promise.all(refsToWrite.map(ref=>tx.get(ref)));refsToWrite.forEach((ref,i)=>tx.set(ref,{count:count(snaps[i])+(i===2?1:actual),expiresAt:r.aggregateExpiresAt},{merge:true}));}),3000);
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
 const [p,g,provider,a,o,ad,vi,...channels]=await Promise.all([r.policy.get(),r.counter('global').get(),r.counter('provider').get(),r.counter('account_'+key(identity)).get(),identity.role==='vip'?db.collection(POLICY).doc('chat_vip_'+identity.folder).get():Promise.resolve(null),r.counter('role_admin').get(),r.counter('role_vip').get(),...rolesToRead.map(role=>r.counter('role_'+role).get())]);
 const policy=chatPolicy(read(p)),used=count(a),total=count(g);
 const limit=identity.role==='vip'?vipLimit(policy,read(o)):policy[identity.role+'Daily'],enabled=policy[identity.role+'Enabled']&&read(o).enabled!==false;
 const common={day:r.day,enabled,used,limit,remaining:enabled?Math.max(0,Math.min(limit-used,policy.globalDaily-total-requestReserve(policy,identity.role,count(ad),count(vi)))):0};
 if(identity.role!=='admin')return common;
 const keys=['commerce_agent_requests','commerce_agent_proposals','token_reserved','cost_reserved','token_actual',...roles.flatMap(role=>['provider_'+role,'token_actual_'+role,'usage_reported_'+role,'outcome_'+role,'unresolved_'+role,'latency_'+role])];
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
// Role aggregates contain no prompts, identities or IPs. Keep account quota
// counters on their original short TTL. Historical data prior to R74.1 may
// already have expired; never present a partial period as an actual invoice.
export async function chatUsageReply(identity,question='',db=firestore(),now=Date.now()){
 if(identity?.role!=='admin')throw new ChatQuotaError('CHAT_FORBIDDEN',403);
 const comparisons=periodQuestions(question);if(comparisons){if(comparisons.length!==2)return 'Bandingkan maksimal dua periode.';const [a,b]=await Promise.all(comparisons.map(x=>chatUsageReply(identity,x,db,now)));return a+'\n\n'+b;}
 const p=period(question,now);
 if(!p&&/\b(?:tanggal|[0-9]+\s+(?:hari|minggu|bulan|tahun)|januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b/i.test(question))return 'Pilih hari ini, kemarin, minggu ini/lalu, bulan ini/lalu, atau tahun ini/lalu.';
 if(!p||p.label==='hari ini'){
  const x=await chatDashboard(db,identity,now);
  return '**Penggunaan percakapan AINEX hari ini (WIB)**\n- Permintaan: '+x.total+' / '+x.policy.globalDaily+'\n- Panggilan model yang dicoba: '+x.providerUsed+' / '+x.policy.providerDaily+'\n- Token yang dilaporkan provider: '+x.stats.token_actual+'\n- Estimasi reservasi token: '+x.stats.token_reserved+'\n- Estimasi reservasi biaya: USD '+(x.stats.cost_reserved/1000000).toFixed(4)+' (jika tarif diisi).\n'+roles.map(role=>'- '+role+': '+(x.channels[role]||0)+' permintaan, '+(x.stats['unresolved_'+role]||0)+' tercatat belum terselesaikan, rata-rata '+Math.round((x.stats['latency_'+role]||0)/Math.max(1,x.stats['outcome_'+role]||0))+' ms (sampel backend)').join('\n')+'\nIndikator operasional, bukan hasil audit akurasi atau bukti serangan. Tidak termasuk biaya tool web, gambar, Firebase atau Netlify. Bukan tagihan aktual.';
 }
 const keys=['global','provider','token_actual','token_reserved','cost_reserved'],days=[];
 for(let t=p.from;t<p.to;t+=86400000)days.push(t);
 if(days.length>366)return 'Pilih periode lebih pendek.';
 const totals=Object.fromEntries(keys.map(k=>[k,0]));let retained=0;
 for(let i=0;i<days.length;i+=25){
  const batch=days.slice(i,i+25),docs=batch.flatMap(t=>keys.map(k=>refs(db,t).counter(k)));
  const snaps=await deadline(typeof db.getAll==='function'?db.getAll(...docs):Promise.all(docs.map(x=>x.get())),5000);
  for(let j=0;j<batch.length;j++){if(snaps[j*keys.length]?.exists)retained++;for(let k=0;k<keys.length;k++)totals[keys[k]]+=count(snaps[j*keys.length+k]);}
 }
 return '**Penggunaan AINEX — '+p.label+' (WIB)**\n- Hari dengan catatan tersedia: '+retained+' dari '+days.length+'\n- Permintaan tercatat: '+totals.global+'\n- Panggilan model tercatat: '+totals.provider+'\n- Token dilaporkan: '+totals.token_actual+'\n- Estimasi reservasi biaya: USD '+(totals.cost_reserved/1000000).toFixed(4)+'\nHari tanpa catatan mungkin tidak ada aktivitas atau data lama sudah kedaluwarsa. Hanya data yang tersedia; bukan tagihan aktual. Tidak mencakup tool web, gambar, Firebase atau Netlify.';
}

// Aggregate outcome metrics are operational signals, not measured factual accuracy.
export async function recordChatOutcome(db,role,result,started,now=Date.now()){
 if(!roles.includes(role))return;
 const r=refs(db,started),route=String(result?.route||''),bad=!!result?.error||/unavailable|uncertain|not_identified|clarification|guard:|quota|ambiguous|store_search_empty/.test(route),refsToWrite=[r.counter('outcome_'+role),r.counter('unresolved_'+role),r.counter('latency_'+role)];
 const agent=role==='commerce'&&route.startsWith('commerce_agent:');if(agent)refsToWrite.push(r.counter('commerce_agent_requests'));if(agent&&result?.commerceAction?.kind==='cart_proposal')refsToWrite.push(r.counter('commerce_agent_proposals'));
 try{await deadline(db.runTransaction(async tx=>{const snaps=await Promise.all(refsToWrite.map(x=>tx.get(x)));const values=[1,bad?1:0,Math.max(0,Math.min(120000,now-started)),1,1];refsToWrite.forEach((ref,i)=>tx.set(ref,{count:count(snaps[i])+values[i],expiresAt:r.aggregateExpiresAt},{merge:true}));}),2000);}catch{}
}
