import {configuration,validCredentials,issue,verify,COOKIE,json,respond,route} from './_shared/promo-studio-session.mjs';
import {registry,VIP_ACCESS_ENABLED} from './_shared/promo-studio-registry.mjs';
import {bridgeAuthorized,readJson} from './_shared/promo-studio-bridge-auth.mjs';
const PATH='/api/private/studio-bridge';
export const config={path:'/api/private/studio-bridge'};
export function createHandler({open=registry,configFn=configuration,enabled=()=>VIP_ACCESS_ENABLED,env=process.env}={}){
 return async request=>{
  if(!route(request,PATH))return respond(404,null);
  if(request.method!=='POST')return respond(405,null,{'Allow':'POST'});
  // No browser origin or CORS, and service credentials must match exactly.
  if(request.headers.has('Origin')||request.headers.has('Sec-Fetch-Site')||!bridgeAuthorized(request,env))return json(403,{success:false});
  const cfg=configFn();if(!cfg)return json(503,{success:false});
  let b;try{b=await readJson(request);}catch{return json(400,{success:false});}
  if(!b||Array.isArray(b)||typeof b!=='object')return json(400,{success:false});
  const keys=Object.keys(b).sort().join(',');
  try{
   if(b.action==='login'&&keys==='action,password,username'){
    if(typeof b.username!=='string'||typeof b.password!=='string'||Buffer.byteLength(b.username)>64||Buffer.byteLength(b.password)>128||!b.password)return json(400,{success:false});
    if(b.username===cfg.username){
     if(!await validCredentials(cfg,b.username,b.password))return json(401,{success:false});
     const vp=JSON.parse(env.VIP_ACCOUNTS||'[]');
     if(!Array.isArray(vp)||[env.ADMIN_PASS,env.PRODUCT_ADMIN_PASS,...vp.map(x=>x?.password)].some(x=>typeof x==='string'&&x===b.password))return json(503,{success:false});
     return json(200,{success:true,token:issue(cfg),maxAge:3600});
    }
    if(!enabled())return json(401,{success:false});
    const access=await (await open(cfg)).login(b.username,b.password);
    return access?json(200,{success:true,...access}):json(401,{success:false});
   }
   if(['verify','logout'].includes(b.action)&&keys==='action,token'){
    if(typeof b.token!=='string'||b.token.length>2048||!/^[A-Za-z0-9_.-]+$/.test(b.token))return json(401,{success:false});
    const candidate=new Request('https://imamsales.com/',{headers:{Cookie:COOKIE+'='+b.token}});
    if(b.action==='logout'){
     if(enabled()&&b.token.startsWith('v2.'))await (await open(cfg)).logout(candidate);
     return json(200,{success:true});
    }
    let auth=verify(candidate,cfg);
    if(auth.status===401&&enabled()&&b.token.startsWith('v2.'))auth=await (await open(cfg)).verify(candidate);
    return auth.status===200?json(200,{success:true,expires:auth.expires}):json(auth.status,{success:false});
   }
   return json(400,{success:false});
  }catch{return json(503,{success:false});}
 };
}
export default createHandler();
