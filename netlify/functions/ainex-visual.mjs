import {chatDashboard,saveChatPolicy,vipChatPolicy,ChatQuotaError,chatQuotaMessage} from './_shared/ainex-chat-policy.mjs';
import {authenticate,validId,reply,fail,VisualError,dependencies,validateDetails,imageMime,ownedJob,reserve,finish,jobView,quotaDashboard,saveQuotaPolicy,saveVipQuota,requestQuota,decideQuota,JOBS,LIMIT,modelName,masterEnabled} from './_shared/ainex-visual.mjs';

export function makeVisualHandler(deps=dependencies){
 return async request=>{
  try{
   const url=new URL(request.url),action=url.searchParams.get('action')||'status',role=url.searchParams.get('audience')||'',identity=authenticate(request,role);
   const {db,store}=await deps();
   if(action==='chat-vip'){
    if(identity.role!=='admin')throw new VisualError('FORBIDDEN',403);
    const folder=url.searchParams.get('id')||'';
    if(request.method==='GET')return reply(await vipChatPolicy(db,identity,folder));
    if(request.method!=='POST')throw new VisualError('INPUT',405);
    const raw=await request.text();if(raw.length>2048)throw new VisualError('QUOTA_INPUT',413);
    return reply(await vipChatPolicy(db,identity,folder,JSON.parse(raw)));
   }
   if(action==='chat-policy'){
    if(request.method==='GET')return reply(await chatDashboard(db,identity));
    if(request.method!=='POST'||identity.role!=='admin')throw new VisualError('FORBIDDEN',403);
    const raw=await request.text();if(raw.length>8192)throw new VisualError('QUOTA_INPUT',413);
    let value;try{value=JSON.parse(raw);}catch{throw new VisualError('QUOTA_INPUT');}
    await saveChatPolicy(db,identity,value);return reply(await chatDashboard(db,identity));
   }
   if(['policy','quota-account','quota-request','quota-decision'].includes(action)){
    if(action==='policy'&&request.method==='GET')return reply(await quotaDashboard(db,identity));
    if(request.method!=='POST'||(action==='quota-request'?identity.role!=='vip':identity.role!=='admin'))throw new VisualError('FORBIDDEN',403);
    if(Number(request.headers.get('content-length')||0)>2048)throw new VisualError('QUOTA_INPUT',413);
    const raw=await request.text();if(raw.length>2048)throw new VisualError('QUOTA_INPUT',413);
    let parsed;try{parsed=JSON.parse(raw);}catch{throw new VisualError('QUOTA_INPUT');}
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new VisualError('QUOTA_INPUT');
    if(action==='policy')await saveQuotaPolicy(db,identity,parsed);
    else if(action==='quota-account')await saveVipQuota(db,identity,parsed);
    else if(action==='quota-request')await requestQuota(db,identity,parsed);
    else await decideQuota(db,identity,parsed);
    return reply(await quotaDashboard(db,identity));
   }
   if(action==='start'){
    if(request.method!=='POST')throw new VisualError('INPUT',405);
    if(!masterEnabled())throw new VisualError('LOCKED',403);
    modelName();
    if(Number(request.headers.get('content-length')||0)>LIMIT+65536)throw new VisualError('FORMAT',413);
    if(!/^multipart\/form-data;/i.test(request.headers.get('content-type')||''))throw new VisualError('INPUT',415);
    const form=await request.formData(),id=validId(form.get('id'));
    const d=validateDetails(form);let bytes=null;
    if(d.image){bytes=Buffer.from(await d.image.arrayBuffer());if(!imageMime(bytes)||imageMime(bytes)!==d.image.type)throw new VisualError('FORMAT',415);}
    if(d.sourceJob){const source=await ownedJob(db,identity,d.sourceJob);if(source.status!=='done')throw new VisualError('REFERENCE');}
    const reserved=await reserve(db,identity,id,d);
    if(reserved.existing)return reply(jobView(id,reserved.job));
    try{
      if(bytes)await store.set(id+'/input',new Blob([bytes]));
      await store.setJSON(id+'/request',{prompt:d.prompt,mode:d.mode,size:d.size,sourceJob:d.sourceJob,sku:d.sku,upload:!!bytes});
      await db.collection(JOBS).doc(id).update({status:'queued'});
      return reply({...jobView(id,reserved.job),status:'queued'},202);
    }catch{
      await finish(db,id,'failed',{error:'STORAGE'});
      await Promise.allSettled([store.delete(id+'/input'),store.delete(id+'/request')]);
      throw new VisualError('STORAGE',503);
    }
   }
   if(request.method!=='GET')throw new VisualError('INPUT',405);
   const id=validId(url.searchParams.get('id')),job=await ownedJob(db,identity,id);
   if(action==='status'){
    if(!['done','failed'].includes(job.status)&&job.deadline<=Date.now()){
      await finish(db,id,'failed',{error:'TIMEOUT'});
      return reply(jobView(id,await ownedJob(db,identity,id)));
    }
    return reply(jobView(id,job));
   }
   if(action==='image'){
    if(job.status!=='done')throw new VisualError('MISSING',404);
    const bytes=await store.get(id+'/output',{type:'arrayBuffer'});
    if(!bytes||imageMime(bytes)!=='image/jpeg')throw new VisualError('EXPIRED',410);
    return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline; filename="ainex-'+id+'.jpg"'}});
   }
   throw new VisualError('INPUT');
  }catch(e){if(e instanceof ChatQuotaError)return reply({error:e.code,reply:chatQuotaMessage(e.code)},e.status);return fail(e);}
 };
}
export default makeVisualHandler();
