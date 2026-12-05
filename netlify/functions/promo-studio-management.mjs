import {route,sameOriginPost,configuration,json,respond} from './_shared/promo-studio-session.mjs';
import {registry,RegistryError} from './_shared/promo-studio-registry.mjs';
import {productionAdmin} from './_shared/promo-studio-admin-auth.mjs';
const PATH='/admin-v5/studio-access';
export const config={path:'/admin-v5/studio-access',rateLimit:{windowLimit:30,windowSize:60,aggregateBy:['ip','domain']}};
async function smallJson(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')||!request.body)throw new RegistryError(400);
 const reader=request.body.getReader();const chunks=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw new RegistryError(400);}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new RegistryError(400);}
}
export function createHandler({admin=productionAdmin,open=registry,configFn=configuration}={}){
 return async request=>{
  if(!route(request,PATH))return respond(404,null);
  if(request.method!=='POST')return respond(405,null,{'Allow':'POST'});
  if(!sameOriginPost(request))return json(403,{success:false});
  try{
   const auth=await admin(request);if(auth!==200)return json(auth,{success:false});
   const cfg=configFn();if(!cfg)return json(503,{success:false});
   const body=await smallJson(request);
   if(!body||typeof body!=='object'||Array.isArray(body))return json(400,{success:false});
   const keys=Object.keys(body).sort().join(',');
   if(body.action==='list'&&keys==='action')return json(200,{success:true,...await (await open(cfg)).list()});
   if((body.action==='grant'&&keys==='action,days,id')||(body.action==='revoke'&&keys==='action,id')){
    return json(200,await (await open(cfg)).manage(body.action,body.id,body.days));
   }
   return json(400,{success:false});
  }catch(e){return json(e instanceof RegistryError?e.status:503,{success:false});}
 };
}
export default createHandler();
