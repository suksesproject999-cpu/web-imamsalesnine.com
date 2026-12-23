import {createHmac,timingSafeEqual,randomUUID} from 'node:crypto';
import {ORIGIN,route,session,sameOriginPost,json,respond,bridge} from './studio-client.mjs';
import {pageBinding,principal} from './studio-p9.mjs';
const PATH='/promo-by-imamsalesnine/video-ai',WORKER=PATH+'-worker';
const MODEL='gemini-omni-1.2-flash',API='https://generativelanguage.googleapis.com/v1beta/interactions';
const AGE=20*60*1000,MAX=24*1024*1024,CHUNK=1024*1024;
const fail=(status,code)=>Object.assign(Error(code),{status,code});
const control=()=>({v:1,enabled:false,ownerLimit:1,vipLimit:0,globalLimit:1,day:'',used:0,counts:{}});
const empty=()=>({v:1,job:null});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const keyOK=x=>typeof x==='string'&&/^(owner|vip)-[a-f0-9]{64}$/.test(x);
const configured=e=>typeof e.STUDIO_VIDEO_GEMINI_KEY==='string'&&e.STUDIO_VIDEO_GEMINI_KEY.trim().length>=20&&/^[a-f0-9]{96}$/.test(e.PROMO_STUDIO_BRIDGE_KEY||'');
const int=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const active=(j,t)=>j&&['queued','running'].includes(j.status)&&t-j.created<AGE;
const rejectedStatus=status=>[400,401,403,404,405,413,415,422].includes(status);
function roll(d,t){const day=new Date(t+7*3600000).toISOString().slice(0,10);if(d.day!==day){d.day=day;d.counts={};d.used=0;}}
function remaining(d,w,t){roll(d,t);return Math.max(0,Math.min((w.role==='owner'?d.ownerLimit:d.vipLimit)-(d.counts[w.key]||0),d.globalLimit-d.used));}
function policy(d,w,t,env){const r={role:w.role,enabled:d.enabled,configured:configured(env),remaining:remaining(d,w,t),model:MODEL};if(w.role==='owner')r.control={enabled:d.enabled,ownerLimit:d.ownerLimit,vipLimit:d.vipLimit,globalLimit:d.globalLimit,used:d.used};return r;}
const pub=j=>j?Object.fromEntries(['id','status','created','projectId','sceneIndex','product','aspect','duration','resolution','error','providerStatus','providerCode','stage','bytes','chunks'].filter(k=>Object.hasOwn(j,k)).map(k=>[k,j[k]])):null;
async function get(s,k,init){const r=await s.getWithMetadata(k,{type:'json',consistency:'strong'});if(!r)return {data:init(),etag:null};if(r.data?.v!==1||!r.etag)throw fail(503,'STORAGE');return r;}
async function change(s,k,init,fn){for(let i=0;i<8;i++){const {data,etag}=await get(s,k,init);if(fn(data)===false)return data;const r=await s.setJSON(k,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});if(r.modified===true)return data;if(r.modified!==false)throw fail(503,'STORAGE');}throw fail(409,'CONFLICT');}
async function body(req,max){if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')||!req.body)throw fail(400,'INPUT');let size=0;const chunks=[],r=req.body.getReader();try{for(;;){const {done,value}=await r.read();if(done)break;size+=value.length;if(size>max){await r.cancel();throw fail(413,'SIZE');}chunks.push(Buffer.from(value));}}finally{r.releaseLock();}let b;try{b=JSON.parse(Buffer.concat(chunks).toString());}catch{throw fail(400,'INPUT');}if(!b||typeof b!=='object'||Array.isArray(b))throw fail(400,'INPUT');return b;}
const clean=(v,max)=>{if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v))throw fail(400,'INPUT');return v.trim();};
function args(b){if(!uuid(b.projectId)||!int(b.sceneIndex,7)||!['9:16','16:9'].includes(b.aspect)||![4,8].includes(b.duration)||!['360p','720p'].includes(b.resolution)||b.approved!==true||b.consent!==true)throw fail(400,'INPUT');const image=clean(b.image,950000),m=/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);if(!m)throw fail(400,'IMAGE');const data=Buffer.from(m[1],'base64');if(data.length<32||data.length>700000||data.toString('base64')!==m[1]||data.subarray(0,3).toString('hex')!=='ffd8ff')throw fail(400,'IMAGE');const product=clean(b.product,160),prompt=clean(b.prompt,900),narration=clean(b.narration||'',350);if(!product||!prompt||!['id','en','ms'].includes(b.language)||!['ambient','narration'].includes(b.audio))throw fail(400,'INPUT');return {projectId:b.projectId,sceneIndex:b.sceneIndex,aspect:b.aspect,duration:b.duration,resolution:b.resolution,product,prompt,narration,language:b.language,audio:b.audio,image:m[1]};}
function sign(k,raw){return createHmac('sha256',k).update('studio-video-p18\0'+raw).digest('hex');}
function verify(k,raw,sig){return /^[a-f0-9]{96}$/.test(k||'')&&/^[a-f0-9]{64}$/.test(sig||'')&&timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(sign(k,raw),'hex'));}
const clipKey=(key,id)=>'clip-'+key+'-'+id;
export function createVideoHandler({open,profileOpen,call=bridge,env=process.env,fetcher=fetch,clock=Date.now}){
 return async req=>{
 if(!route(req,PATH))return respond(404,null);
 if(!['GET','POST'].includes(req.method))return respond(405,null,{Allow:'GET, POST'});
 if(req.method==='POST'&&!sameOriginPost(req))return json(403,{success:false,code:'ORIGIN'});
 const t=session(req);if(!t||req.headers.get('X-Studio-Page')!==pageBinding(t))return json(401,{success:false,code:'SESSION'});
 try{
 const auth=await call({action:'verify',token:t}),w=principal(t,auth);if(!w)throw fail(auth.status===503?503:401,'SESSION');
 if(w.role==='vip'&&profileOpen){const p=await profileOpen(),cfg=await p.getWithMetadata('owner-feature-config',{type:'json',consistency:'strong'});if(cfg&&cfg.data?.flags?.instant!==true)throw fail(403,'DISABLED');}
 const s=await open(),now=clock(),k='job-'+w.key;let {data:d}=await get(s,'control',control);
 let {data:{job:j}}=await get(s,k,empty);
 if(req.method==='GET')return json(200,{success:true,policy:policy(d,w,now,env),job:pub(j),expired:!!j&&['queued','running'].includes(j.status)&&!active(j,now)});
 const b=await body(req,1000000);
 if(b.action==='control'){if(w.role!=='owner')throw fail(403,'OWNER');if(typeof b.enabled!=='boolean'||!int(b.ownerLimit,5)||!int(b.vipLimit,2)||!int(b.globalLimit,10))throw fail(400,'INPUT');d=await change(s,'control',control,x=>{x.enabled=b.enabled;x.ownerLimit=b.ownerLimit;x.vipLimit=b.vipLimit;x.globalLimit=b.globalLimit;});return json(200,{success:true,policy:policy(d,w,now,env),job:pub(j)});}
 if(b.action==='chunk'){if(!uuid(b.id)||j?.id!==b.id||j.status!=='done'||!int(b.index,j.chunks-1))throw fail(404,'CLIP');const rec=await s.getWithMetadata(clipKey(w.key,j.id),{type:'json',consistency:'strong'});if(rec?.data?.id!==j.id||typeof rec.data.data!=='string')throw fail(404,'CLIP');const v=rec.data.data.slice(b.index*CHUNK,(b.index+1)*CHUNK);if(!v)throw fail(404,'CLIP');return json(200,{success:true,id:j.id,index:b.index,data:v});}
 if(b.action==='clear'){let previous;await change(s,k,empty,x=>{if(active(x.job,now))throw fail(409,'BUSY');if(!uuid(b.id)||x.job?.id!==b.id)throw fail(409,'CONFLICT');previous=x.job;x.job=null;});for(const id of new Set([previous?.id,previous?.previousClipId]))if(uuid(id))try{await s.delete(clipKey(w.key,id));}catch{console.warn('[Studio Video] clip cleanup pending');}return json(200,{success:true,policy:policy(d,w,now,env),job:null});}
 if(b.action!=='generate')throw fail(400,'INPUT');
 if(!configured(env))throw fail(503,'API_CONFIG');
 const a=args(b);if(!d.enabled)throw fail(403,'DISABLED');if(remaining(d,w,now)<1)throw fail(429,'QUOTA');
 const id=randomUUID();let old;
 await change(s,k,empty,x=>{if(active(x.job,now))throw fail(409,'BUSY');old=x.job;const previousClipId=old?.status==='done'?old.id:old?.previousClipId;x.job={id,status:'queued',created:now,...a,...(uuid(previousClipId)?{previousClipId}:{})};});
 const restore=async()=>{let restored=false;await change(s,k,empty,x=>{restored=false;if(x.job?.id!==id||x.job.status!=='queued')return false;x.job=old;restored=true;});return restored;};
 try{d=await change(s,'control',control,x=>{if(!x.enabled)throw fail(403,'DISABLED');if(remaining(x,w,now)<1)throw fail(429,'QUOTA');x.used++;x.counts[w.key]=(x.counts[w.key]||0)+1;});}
 catch(e){await restore();throw e;}
 const raw=JSON.stringify({key:w.key,id,at:now});let dispatch='accepted',http=0;
 try{const r=await fetcher(ORIGIN+WORKER,{method:'POST',headers:{'Content-Type':'application/json','X-Video-Signature':sign(env.PROMO_STUDIO_BRIDGE_KEY,raw)},body:raw,redirect:'error',signal:AbortSignal.timeout(10000)});http=r.status;if(http!==202)dispatch='unconfirmed';}
 catch{dispatch='unconfirmed';}
 if(rejectedStatus(http)&&await restore()){
  try{d=await change(s,'control',control,x=>{const date=new Date(now+7*3600000).toISOString().slice(0,10);if(x.day!==date)return false;x.used=Math.max(0,x.used-1);x.counts[w.key]=Math.max(0,(x.counts[w.key]||0)-1);});}catch{console.warn('[Studio Video] quota reconciliation pending');}
  throw fail(503,'QUEUE_REJECTED');
 }
 return json(202,{success:true,dispatch,policy:policy(d,w,now,env),job:pub({id,status:'queued',created:now,...a})});
 }catch(e){return json(e.status||503,{success:false,code:e.code||'SERVICE'});}
 };
}
function prompt(j){return 'Create one realistic automotive advertising clip from the supplied approved reference image. Begin with this image composition. Keep the same adult presenter, product shape, packaging, logo, colors and details as closely as possible. Natural restrained movements, no fabricated specifications, text overlays, pricing, or extra objects. Do not invent product claims. Direction: '+j.prompt+'. Product: '+j.product+'. '+(j.audio==='narration'&&j.narration?'Use this exact short spoken script in '+({id:'Indonesian',en:'English',ms:'Malay'}[j.language])+', natural delivery, no extra claims: '+j.narration:'No speaking; only natural ambient sound or original subtle music.')+'.';}
const knownCodes=new Set(['INVALID_ARGUMENT','INVALID_REQUEST','CONTENT_BLOCKED','SAFETY','PERMISSION_DENIED','UNAUTHENTICATED','RESOURCE_EXHAUSTED','RATE_LIMIT_EXCEEDED','DEADLINE_EXCEEDED','GATEWAY_TIMEOUT','INTERNAL','INTERNAL_SERVER_ERROR','API_ERROR','UNAVAILABLE','SERVICE_UNAVAILABLE','FAILED_PRECONDITION','NOT_FOUND','CANCELLED','BILLING_DISABLED','BILLING_REQUIRED','MODEL_NOT_FOUND']);
function providerCode(d){const raw=d?.errors?.[0]?.code??d?.error?.status??d?.error?.code;const code=typeof raw==='string'?raw.split(/[\/#]/).pop().toUpperCase().replace(/-/g,'_'):'';return knownCodes.has(code)?code:'UNSPECIFIED';}
const knownStatuses=new Set(['in_progress','pending','queued','running','completed','failed','cancelled','requires_action','requires_continuation','incomplete']);
function statusOf(d){const v=typeof d?.status==='string'?d.status.toLowerCase():'';return knownStatuses.has(v)?v:'unknown';}
function mapped(code,fallback){if(['CONTENT_BLOCKED','SAFETY'].includes(code))return 'PROVIDER_SAFETY';if(['INVALID_ARGUMENT','INVALID_REQUEST','MODEL_NOT_FOUND','NOT_FOUND'].includes(code))return 'PROVIDER_INPUT';if(['BILLING_DISABLED','BILLING_REQUIRED','FAILED_PRECONDITION'].includes(code))return 'PROVIDER_BILLING';if(['UNAUTHENTICATED','PERMISSION_DENIED'].includes(code))return 'PROVIDER_AUTH';if(['RESOURCE_EXHAUSTED','RATE_LIMIT_EXCEEDED'].includes(code))return 'PROVIDER_LIMIT';if(['DEADLINE_EXCEEDED','GATEWAY_TIMEOUT'].includes(code))return 'TIMEOUT';if(['INTERNAL','INTERNAL_SERVER_ERROR','API_ERROR','UNAVAILABLE','SERVICE_UNAVAILABLE'].includes(code))return 'PROVIDER_TEMP';return fallback;}
async function check(r){if(!r.ok){let d;try{d=await responseJson(r,65536);}catch{}const code=providerCode(d);throw Object.assign(fail(503,mapped(code,[401,403].includes(r.status)?'PROVIDER_AUTH':r.status===429?'PROVIDER_LIMIT':[400,404,422].includes(r.status)?'PROVIDER_INPUT':r.status>=500?'PROVIDER_TEMP':'PROVIDER')),{providerCode:code,http:r.status});}return r;}
function terminal(d){const st=statusOf(d),code=providerCode(d);return Object.assign(fail(503,mapped(code,st==='cancelled'?'PROVIDER_CANCELLED':st==='requires_action'||st==='requires_continuation'?'PROVIDER_ACTION':st==='incomplete'?'PROVIDER_INCOMPLETE':st==='unknown'?'PROVIDER_PROTOCOL':'PROVIDER_RESULT')),{providerStatus:st,providerCode:code});}
async function responseJson(r,max=36*1024*1024){const reader=r.body?.getReader();if(!reader)throw fail(503,'OUTPUT');const parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw fail(503,'OUTPUT_SIZE');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}return JSON.parse(Buffer.concat(parts).toString());}
export function createVideoWorker({open,env=process.env,fetcher=fetch,clock=Date.now,wait=sleep}){
 return async req=>{
 if(!route(req,WORKER)||req.method!=='POST'||!configured(env)||Number(req.headers.get('content-length')||0)>500)return;
 const raw=await req.text();if(raw.length>500||!verify(env.PROMO_STUDIO_BRIDGE_KEY,raw,req.headers.get('X-Video-Signature')))return;
 let b;try{b=JSON.parse(raw);}catch{return;}if(!keyOK(b.key)||!uuid(b.id)||!Number.isFinite(b.at)||Math.abs(clock()-b.at)>AGE)return;
 const s=await open(),k='job-'+b.key;let claimed=false;
 const {job:j}=await change(s,k,empty,x=>{claimed=false;if(x.job?.id!==b.id||x.job.status!=='queued'||!active(x.job,clock()))return false;x.job.status='running';claimed=true;});if(!claimed)return;
 if(uuid(j.previousClipId))try{await s.delete(clipKey(b.key,j.previousClipId));}catch{console.warn('[Studio Video] old clip cleanup pending');}
 let result,err,interactionId,diagnostic={},stage='create',providerStatus='unknown';
 const headers={'x-goog-api-key':env.STUDIO_VIDEO_GEMINI_KEY.trim(),'Content-Type':'application/json','Api-Revision':'2026-05-20'};
 try{
 const payload={model:MODEL,generation_config:{video_config:{task:'image_to_video'}},input:[{type:'image',mime_type:'image/jpeg',data:j.image},{type:'text',text:prompt(j)}],response_format:{type:'video',aspect_ratio:j.aspect,duration:j.duration+'s',resolution:j.resolution},background:true,store:true};
 const start=await fetcher(API,{method:'POST',headers,body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(60000)});
 let d=await responseJson(await check(start));if(typeof d.id==='string'&&/^[A-Za-z0-9_-]{1,250}$/.test(d.id))interactionId=d.id;
 providerStatus=statusOf(d);
 let transient=0,missing=0;
 for(let n=0;;n++){
 providerStatus=statusOf(d);
 if(providerStatus==='completed'){
 const out=d.steps?.filter(x=>x.type==='model_output').flatMap(x=>x.content||[]).find(x=>x.type==='video'&&x.mime_type==='video/mp4')||d.output_video;
 if(out?.data)break;
 if(!interactionId||missing++>=2)throw fail(503,'PROVIDER_EMPTY');
 }else{
 if(!['in_progress','pending','queued','running'].includes(providerStatus))throw terminal(d);
 if(!interactionId)throw fail(503,'PROVIDER_PROTOCOL');
 }
 if(n>=65||clock()-j.created>12*60*1000)throw fail(503,'TIMEOUT');
 stage='poll';await wait(10000);
 try{d=await responseJson(await check(await fetcher(API+'/'+encodeURIComponent(interactionId),{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(20000)})));transient=0;}
 catch(e){if((e.code==='PROVIDER_TEMP'||e.name==='TimeoutError'||e.name==='TypeError')&&transient++<2)continue;throw e;}
 }
 stage='output';
 const video=d.steps?.filter(x=>x.type==='model_output').flatMap(x=>x.content||[]).find(x=>x.type==='video'&&x.mime_type==='video/mp4')||d.output_video;
 const data=video?.data;if(typeof data!=='string'||data.length>Math.ceil(MAX/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/.test(data)))throw fail(503,'OUTPUT_SIZE');
 const bytes=Buffer.from(data,'base64');if(bytes.length<24||bytes.length>MAX||bytes.toString('base64')!==data||bytes.subarray(4,8).toString()!=='ftyp')throw fail(503,'OUTPUT');
 const written=await s.setJSON(clipKey(b.key,j.id),{v:1,id:j.id,data},{onlyIfNew:true});if(written.modified!==true)throw fail(503,'STORAGE');result={bytes:bytes.length,chunks:Math.ceil(data.length/CHUNK)};
 }catch(e){err=e.code||'PROVIDER';diagnostic={stage,providerStatus:e.providerStatus||providerStatus,providerCode:e.providerCode||'UNSPECIFIED'};console.warn('[Studio P18.1] video failure',JSON.stringify({job:j.id,error:err,...diagnostic,...(Number.isInteger(e.http)?{http:e.http}:{})}));}
 // Provider holds background interaction; delete once complete/failure where possible. Never resubmit.
 if(interactionId)try{await fetcher(API+'/'+encodeURIComponent(interactionId),{method:'DELETE',headers,redirect:'error',signal:AbortSignal.timeout(10000)});}catch{}
 let saved=false;await change(s,k,empty,x=>{saved=false;if(x.job?.id!==j.id||x.job.status!=='running')return false;x.job={...pub(x.job),...(result||{}),status:result?'done':'failed',...(err?{error:err,...diagnostic}:{})};saved=true;});if(result&&!saved)await s.delete(clipKey(b.key,j.id));
 };
}
