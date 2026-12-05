import {registry,VIP_ACCESS_ENABLED} from './_shared/promo-studio-registry.mjs';
import {LOGIN,route,sameOriginPost,configuration,validCredentials,issue,cookie,json,respond} from './_shared/promo-studio-session.mjs';
// Netlify applies the IP+domain limit on the ONLY accepted login path.
export const config={path:'/promo-by-imamsalesnine/session',rateLimit:{windowLimit:6,windowSize:60,aggregateBy:['ip','domain']}};
async function readSmallJson(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))throw Error('content-type');
 if(Number(request.headers.get('Content-Length')||0)>2048||!request.body)throw Error('size');
 const reader=request.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw Error('size');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export default async function handler(request){
 if(!route(request,LOGIN))return respond(404,null);
 if(request.method!=='POST')return respond(405,null,{'Allow':'POST'});
 if(!sameOriginPost(request))return json(403,{success:false});
 const cfg=configuration();if(!cfg)return json(503,{success:false});
 let body;try{body=await readSmallJson(request);}catch{return json(400,{success:false});}
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='password,username')return json(400,{success:false});
 try{
  if(body.username!==cfg.username && VIP_ACCESS_ENABLED){
   const access=await (await registry(cfg)).login(body.username,body.password);
   if(!access)return json(401,{success:false});
   return json(200,{success:true},{'Set-Cookie':cookie(access.token,access.maxAge)});
  }
  if(!await validCredentials(cfg,body.username,body.password))return json(401,{success:false});
  // The owner must not reuse the password of an existing administrative or VIP account.
  let vip=[];try{vip=JSON.parse(process.env.VIP_ACCOUNTS||'[]');}catch{return json(503,{success:false});}
  if(!Array.isArray(vip)||[process.env.ADMIN_PASS,process.env.PRODUCT_ADMIN_PASS,...vip.map(x=>x?.password)].some(x=>typeof x==='string'&&x===body.password))return json(503,{success:false});
  return json(200,{success:true},{'Set-Cookie':cookie(issue(cfg))});
 }catch{return json(503,{success:false});}
}
