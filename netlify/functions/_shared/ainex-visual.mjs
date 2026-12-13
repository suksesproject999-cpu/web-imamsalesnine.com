import {createHash,randomUUID} from 'node:crypto';
import {firestore,authorizeAudience} from './ainex-workspace.mjs';

export const JOBS='imam_private_ainex_visual_jobs', COUNTERS='imam_private_ainex_visual_usage', POLICY='imam_private_ainex_visual_config';
export const LIMIT=3*1024*1024, TTL=24*60*60*1000, ACTIVE=12*60*1000;
const SIZES={square:'1024x1024',portrait:'1024x1536',landscape:'1536x1024'};
const MODELS=new Set(['gpt-image-2.5-flare','gpt-image-2.5-sunburst','gpt-image-2','gpt-image-2.6-flare','gpt-image-2.6-sunburst']);
const DEFAULT={adminEnabled:true,vipEnabled:true,adminDaily:8,vipDaily:3,globalDaily:20};
export const masterEnabled=()=>process.env.AINEX_VISUAL_ENABLED==='1'&&!!process.env.OPENAI_API_KEY;
export function modelName(){const m=process.env.AINEX_VISUAL_MODEL||'gpt-image-2.5-flare';if(!MODELS.has(m))throw new VisualError('MODEL_CONFIG',503);return m;}
export class VisualError extends Error{constructor(code,status=400){super(code);this.code=code;this.status=status;}}
const MSG={
 LOCKED:'Pembuatan gambar belum diaktifkan untuk akun ini.',AUTH:'Sesi berakhir. Silakan masuk kembali.',FORBIDDEN:'Gambar tidak tersedia untuk akun ini.',
 LIMIT:'Kuota pembuatan gambar hari ini sudah habis. Coba kembali besok.',BUSY:'Masih ada gambar yang sedang diproses. Tunggu hingga selesai.',
 QUOTA_INPUT:'Masukkan kuota berupa bilangan bulat nonnegatif yang valid.',QUOTA_PENDING:'Permintaan kuota masih menunggu keputusan admin.',QUOTA_AVAILABLE:'Kuota masih tersedia.',QUOTA_STALE:'Data kuota sudah berubah atau kedaluwarsa. Muat ulang.',QUOTA_WAIT:'Tunggu sebentar sebelum mengajukan kembali.',INPUT:'Permintaan gambar belum lengkap.',FORMAT:'Gunakan JPG, PNG, atau WebP maksimal 3 MB.',REFERENCE:'Foto referensi tidak tersedia. Lampirkan foto JPG, PNG, atau WebP.',
 EXPIRED:'Gambar atau permintaan sudah kedaluwarsa.',PROVIDER:'Layanan gambar belum dapat menyelesaikan permintaan. Coba lagi nanti.',
 MODEL_CONFIG:'Model gambar belum dikonfigurasi dengan benar.',PROVIDER_ACCESS:'Akses atau kuota layanan gambar belum tersedia. Hubungi admin.',
 PROVIDER_POLICY:'Permintaan gambar tidak dapat diproses. Ubah deskripsi gambar.',STORAGE:'Penyimpanan gambar belum tersedia. Hubungi admin.',
 TIMEOUT:'Pembuatan gambar melewati batas waktu. Tidak akan diulang otomatis.',MISSING:'Permintaan gambar tidak ditemukan.',INTERNAL:'Layanan gambar belum tersedia. Coba lagi nanti.'
};
export const messageFor=code=>MSG[code]||MSG.INTERNAL;
export function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
export function fail(err){const code=err instanceof VisualError?err.code:'INTERNAL';return reply({error:code,reply:messageFor(code)},err instanceof VisualError?err.status:503);}
export function authenticate(request,role){const x=authorizeAudience(role,request.headers.get('authorization'));if(!x||!['admin','vip'].includes(x.role))throw new VisualError('AUTH',401);return {...x,owner:createHash('sha256').update(x.role+':'+(x.folder||'admin')).digest('hex')};}
export function validId(id){if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw new VisualError('INPUT');return id.toLowerCase();}
export function dayKey(now=Date.now()){return new Date(now+7*3600000).toISOString().slice(0,10);}
// No arbitrary role ceiling; safe integer bounds preserve exact accounting.
export const QUOTA_MAX=Number.MAX_SAFE_INTEGER;
const quotaNumber=n=>Number.isSafeInteger(n)&&n>=0;
const plusQuota=(a,b)=>{if(!quotaNumber(a)||!quotaNumber(b)||a>QUOTA_MAX-b)throw new VisualError('QUOTA_INPUT');return a+b;};
const quotaInput=n=>{if(!quotaNumber(n))throw new VisualError('QUOTA_INPUT');return n;};
export function policyView(value={}){
  const p={...DEFAULT};for(const k of ['adminEnabled','vipEnabled'])if(typeof value[k]==='boolean')p[k]=value[k];
  for(const k of ['adminDaily','vipDaily','globalDaily'])if(quotaNumber(value[k]))p[k]=value[k];
  return p;
}
export function validatePolicy(value){for(const k of ['adminEnabled','vipEnabled'])if(typeof value?.[k]!=='boolean')throw new VisualError('QUOTA_INPUT');for(const k of ['adminDaily','vipDaily','globalDaily'])quotaInput(value[k]);return policyView(value);}
export async function visualStore(){const {getStore}=await import('@netlify/blobs');return getStore({name:'ainex-visual-r72',consistency:'strong'});}
const folderOK=f=>typeof f==='string'&&/^[a-z0-9][a-z0-9-]{1,64}$/.test(f);
const ownerFor=folder=>createHash('sha256').update('vip:'+folder).digest('hex');
export function refs(db,identity,id,now=Date.now()){
  const day=dayKey(now),config=db.collection(POLICY);
  return {job:db.collection(JOBS).doc(id),policy:config.doc('policy'),global:db.collection(COUNTERS).doc(day+'_global'),account:db.collection(COUNTERS).doc(day+'_'+identity.owner),override:identity.role==='vip'?config.doc('vip_'+identity.folder):null,request:identity.role==='vip'?config.doc('request_'+identity.folder):null,day};
}
const data=snap=>snap?.exists?snap.data():null;
const countOf=v=>{if(v?.count===undefined)return 0;if(!quotaNumber(v.count))throw new VisualError('INTERNAL',503);return v.count;};
function vipConfig(value,day){
  return {enabled:value?.enabled!==false,daily:quotaNumber(value?.daily)?value.daily:null,bonus:value?.bonusDay===day&&quotaNumber(value?.bonus)?value.bonus:0};
}
export function effectiveQuota(policy,role,override,day){
  const v=vipConfig(override,day),base=role==='admin'?policy.adminDaily:v.daily??policy.vipDaily;
  return {enabled:policy[role+'Enabled']&&(role==='admin'||v.enabled),base,bonus:role==='vip'?v.bonus:0,limit:role==='vip'?Math.min(QUOTA_MAX,base+v.bonus):base};
}
function usageView(policy,identity,override,account,global,day){
  const q=effectiveQuota(policy,identity.role,override,day),used=countOf(account),total=countOf(global);
  return {enabled:masterEnabled()&&q.enabled,base:q.base,bonus:q.bonus,limit:q.limit,used,remaining:masterEnabled()&&q.enabled?Math.max(0,Math.min(q.limit-used,policy.globalDaily-total)):0,globalExhausted:total>=policy.globalDaily};
}
export async function policyStatus(db,identity,now=Date.now()){
  const r=refs(db,identity,'unused',now);
  const [p,a,g,o]=await Promise.all([r.policy.get(),r.account.get(),r.global.get(),r.override?.get()]);
  const policy=policyView(data(p)||{});
  return {master:masterEnabled(),...usageView(policy,identity,data(o),data(a),data(g),r.day),day:r.day,...(identity.role==='admin'?{policy,total:countOf(data(g)),model:modelName()}: {})};
}
function roster(){let accounts;try{accounts=JSON.parse(process.env.VIP_ACCOUNTS||'[]');}catch{throw new VisualError('INTERNAL',503);}
  if(!Array.isArray(accounts))throw new VisualError('INTERNAL',503);
  return [...new Map(accounts.filter(a=>folderOK(a?.folder)&&typeof a.nama==='string').map(a=>[a.folder,{folder:a.folder,name:a.nama.slice(0,180)}])).values()].sort((a,b)=>a.name.localeCompare(b.name,'id'));
}
function requireAdmin(identity){if(identity.role!=='admin')throw new VisualError('FORBIDDEN',403);}
function targetVip(identity,folder){requireAdmin(identity);if(!folderOK(folder)||!roster().some(a=>a.folder===folder))throw new VisualError('QUOTA_INPUT');return {role:'vip',folder,owner:ownerFor(folder)};}
function requestView(value,day){return value?.day===day?{id:value.id,status:value.status,amount:value.amount,granted:value.granted??0,mode:value.mode??null}:null;}
function audit(db,tx,event,fields,now){tx.create(db.collection(POLICY).doc('audit_'+randomUUID()),{event,...fields,at:now,day:dayKey(now),actor:'admin'});}
export async function quotaDashboard(db,identity,now=Date.now()){
  const result=await policyStatus(db,identity,now),r=refs(db,identity,'unused',now);
  if(identity.role==='vip'){result.request=requestView(data(await r.request.get()),r.day);return result;}
  // Registry is the authoritative roster; never return passwords, usernames or tokens.
  result.accounts=await Promise.all(roster().map(async item=>{
    const v={role:'vip',folder:item.folder,owner:ownerFor(item.folder)},vr=refs(db,v,'unused',now);
    const [o,a,q]=await Promise.all([vr.override.get(),vr.account.get(),vr.request.get()]);
    const config=vipConfig(data(o),r.day),usage=usageView(result.policy,v,data(o),data(a),{count:result.total},r.day);
    return {...item,config,...usage,request:requestView(data(q),r.day)};
  }));
  result.max=QUOTA_MAX;return result;
}
export async function saveQuotaPolicy(db,identity,value,now=Date.now()){
  requireAdmin(identity);const policy=validatePolicy(value),r=refs(db,identity,'unused',now);
  await db.runTransaction(async tx=>{const previous=policyView(data(await tx.get(r.policy))||{});tx.set(r.policy,policy);audit(db,tx,'policy',{previous,policy},now);});
}
export async function saveVipQuota(db,identity,value,now=Date.now()){
  const v=targetVip(identity,value?.folder),r=refs(db,v,'unused',now);
  if(typeof value.enabled!=='boolean'||!(value.daily===null||quotaNumber(value.daily)))throw new VisualError('QUOTA_INPUT');
  quotaInput(value.bonus);if(value.day!==r.day)throw new VisualError('QUOTA_STALE',409);
  await db.runTransaction(async tx=>{
    const [p,o]=await Promise.all([tx.get(r.policy),tx.get(r.override)]),policy=policyView(data(p)||{});
    const previous=vipConfig(data(o),r.day),next={enabled:value.enabled,daily:value.daily,bonus:value.bonus,bonusDay:r.day};
    if(!value.expected||['enabled','daily','bonus'].some(k=>previous[k]!==value.expected[k]))throw new VisualError('QUOTA_STALE',409);
    plusQuota(next.daily??policy.vipDaily,next.bonus);
    tx.set(r.override,next);audit(db,tx,'vip_config',{folder:v.folder,previous,next},now);
  });
}
export async function requestQuota(db,identity,value,now=Date.now()){
  if(identity.role!=='vip')throw new VisualError('FORBIDDEN',403);
  const amount=quotaInput(value?.amount);if(!amount)throw new VisualError('QUOTA_INPUT');
  const r=refs(db,identity,'unused',now);
  await db.runTransaction(async tx=>{
    const [p,a,g,o,q]=await Promise.all([tx.get(r.policy),tx.get(r.account),tx.get(r.global),tx.get(r.override),tx.get(r.request)]);
    const prev=data(q),current=requestView(prev,r.day);if(current?.status==='pending')return;
    if(current&&now-(prev.updatedAt||0)<60000)throw new VisualError('QUOTA_WAIT',429);
    const policy=policyView(data(p)||{}),u=usageView(policy,identity,data(o),data(a),data(g),r.day);
    if(u.enabled&&u.remaining>0)throw new VisualError('QUOTA_AVAILABLE',409);
    const next={id:randomUUID(),day:r.day,status:'pending',amount,createdAt:now,updatedAt:now};
    tx.set(r.request,next);tx.create(db.collection(POLICY).doc('audit_'+randomUUID()),{event:'request',folder:identity.folder,request:next,actor:'vip',at:now,day:r.day});
  });
}
export async function decideQuota(db,identity,value,now=Date.now()){
  const v=targetVip(identity,value?.folder),r=refs(db,v,'unused',now),decision=value.decision;
  if(!['deny','temporary','permanent'].includes(decision)||typeof value.id!=='string')throw new VisualError('QUOTA_INPUT');
  const amount=decision==='deny'?0:quotaInput(value.amount);if(decision!=='deny'&&!amount)throw new VisualError('QUOTA_INPUT');
  await db.runTransaction(async tx=>{
    const [p,o,q]=await Promise.all([tx.get(r.policy),tx.get(r.override),tx.get(r.request)]),prev=data(q);
    if(!prev||prev.id!==value.id||prev.day!==r.day)throw new VisualError('QUOTA_STALE',409);
    if(prev.status!=='pending')throw new VisualError('QUOTA_STALE',409);
    const policy=policyView(data(p)||{}),config=vipConfig(data(o),r.day);
    if(decision!=='deny'){
      const next={...config,bonusDay:r.day};
      if(decision==='temporary')next.bonus=plusQuota(config.bonus,amount);
      else next.daily=plusQuota(config.daily??policy.vipDaily,amount);
      plusQuota(next.daily??policy.vipDaily,next.bonus);tx.set(r.override,next);
    }
    const result={...prev,status:decision==='deny'?'denied':'approved',granted:amount,mode:decision,updatedAt:now};
    tx.set(r.request,result);audit(db,tx,'decision',{folder:v.folder,request:result},now);
  });
}
export async function reserve(db,identity,id,details,now=Date.now()){
  const r=refs(db,identity,id,now);
  return db.runTransaction(async tx=>{
    const [j,p,a,g,o]=await Promise.all([tx.get(r.job),tx.get(r.policy),tx.get(r.account),tx.get(r.global),r.override?tx.get(r.override):undefined]);
    const job=data(j);if(job){if(job.owner!==identity.owner)throw new VisualError('FORBIDDEN',403);return {job,existing:true};}
    const policy=policyView(data(p)||{}),account=data(a)||{},global=data(g)||{};
    const q=effectiveQuota(policy,identity.role,data(o),r.day);
    if(!masterEnabled()||!q.enabled)throw new VisualError('LOCKED',403);
    if(countOf(account)>=q.limit||countOf(global)>=policy.globalDaily)throw new VisualError('LIMIT',429);
    if(account.activeUntil>now)throw new VisualError('BUSY',409);
    const expiresAt=new Date(now+TTL);
    const next={owner:identity.owner,role:identity.role,accountKey:r.account.id,status:'preparing',createdAt:now,deadline:now+ACTIVE,expiresAt,mode:details.mode,size:details.size};
    tx.create(r.job,next);
    tx.set(r.account,{count:countOf(account)+1,activeJob:id,activeUntil:now+ACTIVE,expiresAt:new Date(now+3*TTL)},{merge:true});
    tx.set(r.global,{count:countOf(global)+1,expiresAt:new Date(now+3*TTL)},{merge:true});
    return {job:next,existing:false};
  });
}
export async function ownedJob(db,identity,id){const snap=await db.collection(JOBS).doc(id).get(),j=data(snap);if(!j)throw new VisualError('MISSING',404);if(j.owner!==identity.owner)throw new VisualError('FORBIDDEN',403);if(j.expiresAt.toMillis?j.expiresAt.toMillis()<=Date.now():new Date(j.expiresAt).getTime()<=Date.now())throw new VisualError('EXPIRED',410);return j;}
export async function claim(db,identity,id,now=Date.now()){
  const ref=db.collection(JOBS).doc(id);
  return db.runTransaction(async tx=>{const j=data(await tx.get(ref));if(!j||j.owner!==identity.owner||j.status!=='queued'||j.deadline<=now)return null;tx.update(ref,{status:'running',startedAt:now});return j;});
}
export async function finish(db,id,status,extra={}){
  const ref=db.collection(JOBS).doc(id);
  return db.runTransaction(async tx=>{const j=data(await tx.get(ref));if(!j||['done','failed'].includes(j.status))return false;
    const account=db.collection(COUNTERS).doc(j.accountKey),a=data(await tx.get(account));tx.update(ref,{status,...extra,finishedAt:Date.now()});
    if(a?.activeJob===id)tx.update(account,{activeJob:null,activeUntil:0});return true;});
}
export function imageMime(bytes){
  const b=Buffer.from(bytes);
  if(b.length<12||b.length>LIMIT)return null;
  if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
  if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';
  return null;
}
export function validateDetails(form){
  const prompt=String(form.get('message')||'').trim(),mode=String(form.get('mode')||''),size=String(form.get('size')||'square'),sourceJob=String(form.get('sourceJob')||''),sku=String(form.get('referenceSku')||''),image=form.get('image');
  if(!prompt||prompt.length>3000||!['generate','edit'].includes(mode)||!Object.hasOwn(SIZES,size)||sku.length>120||/[\x00-\x1f]/.test(sku))throw new VisualError('INPUT');
  if(sourceJob)validId(sourceJob);
  const hasImage=image&&typeof image!=='string'&&image.size>0;
  if([!!sourceJob,!!sku,!!hasImage].filter(Boolean).length>1)throw new VisualError('INPUT');
  if(mode==='edit'&&!sourceJob&&!sku&&!hasImage)throw new VisualError('REFERENCE');
  if(hasImage&&(image.size>LIMIT||!/^image\/(png|jpeg|webp)$/.test(image.type)))throw new VisualError('FORMAT',415);
  return {prompt,mode,size,sourceJob,sku,image:hasImage?image:null};
}
// Only the canonical catalogue's own, fixed HTTPS media origins. No redirects.
export function referenceURL(value){
  let u;try{u=new URL(value);}catch{return null;}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return null;
  if(['imamsales.com','www.imamsales.com','imamsalesnine.com','www.imamsalesnine.com','store.imamsales.com'].includes(u.hostname)&&/^\/images\/(?:produk|product)\//i.test(u.pathname))return u;
  if(u.hostname==='store.imamsales.com'&&/^\/_share-image\/[A-Za-z0-9_-]{1,120}$/.test(u.pathname)&&[...u.searchParams.keys()].every(k=>k==='variant')&&(!u.searchParams.has('variant')||/^[A-Za-z0-9_-]{1,120}$/.test(u.searchParams.get('variant'))))return u;
  if(u.hostname==='res.cloudinary.com'&&/^\/[^/]+\/image\/upload\//.test(u.pathname))return u;
  if(u.hostname==='firebasestorage.googleapis.com'&&/^\/v0\/b\/(?:apin-web\.appspot\.com|apin-web\.firebasestorage\.app)\/o\//.test(u.pathname))return u;
  return null;
}
async function limitedBody(response,max){
  const length=Number(response.headers.get('content-length')||0);if(length>max)throw new VisualError('FORMAT');
  const reader=response.body?.getReader();if(!reader)throw new VisualError('REFERENCE');
  const chunks=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new VisualError('FORMAT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  return Buffer.concat(chunks,size);
}
export async function getReference(sku,resolve,fetcher=fetch){
  const p=await resolve(sku),url=referenceURL(p?.url);if(!url)throw new VisualError('REFERENCE');
  const response=await fetcher(url.href,{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new VisualError('REFERENCE');
  const bytes=await limitedBody(response,LIMIT);if(!imageMime(bytes))throw new VisualError('REFERENCE');
  return {bytes,name:String(p.name||sku).slice(0,160)};
}
export async function generate(details,reference,fetcher=fetch){
  const model=modelName(),params={model,prompt:details.prompt,size:SIZES[details.size],quality:'medium',output_format:'jpeg',output_compression:82,n:1};
  let body,headers={Authorization:'Bearer '+process.env.OPENAI_API_KEY};
  if(reference){const mime=imageMime(reference);if(!mime)throw new VisualError('FORMAT');body=new FormData();for(const [k,v] of Object.entries(params))body.set(k,String(v));body.set('image',new Blob([reference],{type:mime}),'reference.'+({ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[mime]));}
  else{body=JSON.stringify(params);headers['Content-Type']='application/json';}
  let res;try{res=await fetcher('https://api.openai.com/v1/images/'+(reference?'edits':'generations'),{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(7*60*1000)});}catch(e){throw new VisualError(e?.name==='TimeoutError'||e?.name==='AbortError'?'TIMEOUT':'PROVIDER',503);}
  if(!res.ok){let code='';try{code=(await res.json())?.error?.code||'';}catch{}throw new VisualError(res.status===401||res.status===403||res.status===429||res.status===404?'PROVIDER_ACCESS':/policy|moderation|safety/i.test(code)?'PROVIDER_POLICY':'PROVIDER',503);}
  const raw=await limitedBody(res,Math.ceil(LIMIT*4/3)+65536);let result;try{result=JSON.parse(raw.toString('utf8'));}catch{throw new VisualError('PROVIDER');}
  const b=result?.data?.[0]?.b64_json;if(typeof b!=='string'||b.length>Math.ceil(LIMIT*4/3)||!/^[A-Za-z0-9+/=]+$/.test(b))throw new VisualError('PROVIDER');
  const bytes=Buffer.from(b,'base64');if(imageMime(bytes)!=='image/jpeg')throw new VisualError('PROVIDER');
  return bytes;
}
export function jobView(id,j){return {id,status:j.status,mode:j.mode,size:j.size,error:j.error||null,reply:j.error?messageFor(j.error):null,deadline:j.deadline};}
export const dependencies=async()=>({db:firestore(),store:await visualStore()});
