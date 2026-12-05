import {LOGIN,route,sameOriginPost,readJson,bridge,cookie,json,respond} from './_shared/studio-client.mjs';
export const config={path:'/promo-by-imamsalesnine/session',rateLimit:{windowLimit:6,windowSize:60,aggregateBy:['ip','domain']}};
export function createHandler(call=bridge){return async request=>{
 if(!route(request,LOGIN))return respond(404,null);
 if(request.method!=='POST')return respond(405,null,{'Allow':'POST'});
 if(!sameOriginPost(request))return json(403,{success:false});
 let b;try{b=await readJson(request);}catch{return json(400,{success:false});}
 if(!b||Array.isArray(b)||Object.keys(b).sort().join(',')!=='password,username'||typeof b.username!=='string'||typeof b.password!=='string'||Buffer.byteLength(b.username)>64||Buffer.byteLength(b.password)>128||!b.password)return json(400,{success:false});
 const r=await call({action:'login',username:b.username,password:b.password});
 if(r.status!==200)return json(r.status,{success:false});
 const {token,maxAge}=r.data;if(typeof token!=='string'||token.length>2048||! /^(v1|v2)\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)||!Number.isInteger(maxAge)||maxAge<1||maxAge>3600)return json(503,{success:false});
 return json(200,{success:true},{'Set-Cookie':cookie(token,maxAge)});
};}
export default createHandler();
