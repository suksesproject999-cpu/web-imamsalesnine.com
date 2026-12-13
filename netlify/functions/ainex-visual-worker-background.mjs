import {authenticate,validId,reply,fail,VisualError,dependencies,ownedJob,claim,finish,policyStatus,generate,getReference,imageMime} from './_shared/ainex-visual.mjs';
import {ainexVisualReference} from './chat.mjs';

export function makeWorker(deps=dependencies,provider=generate,resolver=ainexVisualReference){
 return async request=>{
  let db,store,id,claimed=false,identity;
  try{
   if(request.method!=='POST')throw new VisualError('INPUT',405);
   const url=new URL(request.url);identity=authenticate(request,url.searchParams.get('audience'));
   if(Number(request.headers.get('content-length')||0)>1024)throw new VisualError('INPUT',413);
   const raw=await request.text();if(raw.length>1024)throw new VisualError('INPUT',413);
   let payload;try{payload=JSON.parse(raw);}catch{throw new VisualError('INPUT');}
   id=validId(payload?.id);({db,store}=await deps());
   const j=await claim(db,identity,id);if(!j)return reply({ok:true});
   claimed=true;
   if(!(await policyStatus(db,identity)).enabled)throw new VisualError('LOCKED');
   const d=await store.get(id+'/request',{type:'json'});if(!d||d.mode!==j.mode||d.size!==j.size)throw new VisualError('STORAGE');
   let reference=null,prompt=d.prompt;
   if(d.upload){reference=await store.get(id+'/input',{type:'arrayBuffer'});if(!reference)throw new VisualError('REFERENCE');}
   else if(d.sourceJob){const src=await ownedJob(db,identity,d.sourceJob);if(src.status!=='done')throw new VisualError('REFERENCE');reference=await store.get(d.sourceJob+'/output',{type:'arrayBuffer'});if(!reference)throw new VisualError('REFERENCE');}
   else if(d.sku){const result=await getReference(d.sku,resolver);reference=result.bytes;prompt='Gunakan foto katalog produk '+result.name+' sebagai referensi visual. Pertahankan bentuk fisik, logo, warna asli, dan detail produk sejauh memungkinkan. Jangan tambahkan klaim spesifikasi atau harga yang tidak diberikan. Instruksi pengguna: '+prompt;}
   if(reference&&!imageMime(reference))throw new VisualError('REFERENCE');
   const output=await provider({...d,prompt},reference);
   if(imageMime(output)!=='image/jpeg')throw new VisualError('PROVIDER');
   await store.set(id+'/output',new Blob([output],{type:'image/jpeg'}));
   if(!await finish(db,id,'done'))await store.delete(id+'/output');
   return reply({ok:true});
  }catch(e){
   if(claimed){await finish(db,id,'failed',{error:e instanceof VisualError?e.code:'INTERNAL'}).catch(()=>{});await store.delete(id+'/output').catch(()=>{});}
   return fail(e);
  }finally{
   if(claimed)await Promise.allSettled([store.delete(id+'/input'),store.delete(id+'/request')]);
  }
 };
}
export default makeWorker();
export const config={background:true};
