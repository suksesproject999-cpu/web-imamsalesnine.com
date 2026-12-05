import { createHmac, createHash, randomBytes, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
export const ORIGIN = 'https://imamsales.com';
export const ENTRY = '/promo-by-imamsalesnine/';
export const WORKSPACE = ENTRY+'workspace';
export const LOGIN = ENTRY+'session';
export const MARKER = 'studio-session-p51';
export const COOKIE = '__Host-imamsales-studio-p53';
const TTL=3600;
export const headers={
 'Cache-Control':'private, no-store, max-age=0','Netlify-CDN-Cache-Control':'no-store',
 'Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
 'Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY',
 'Content-Security-Policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
};
export const respond=(status,body,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
export const json=(status,data,extra={})=>respond(status,JSON.stringify(data),{'Content-Type':'application/json; charset=utf-8',...extra});
const b64=s=>Buffer.from(s).toString('base64url');
function decode(s,len){
 if(typeof s!=='string'||!s||!(/^[A-Za-z0-9_-]+$/).test(s))throw Error('encoding');
 const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s||(len!==undefined&&b.length!==len))throw Error('encoding');return b;
}
function same(a,b){return a.length===b.length&&timingSafeEqual(a,b);}
export function configuration(env=process.env){
 try{
  const cfg=JSON.parse(env.PROMO_STUDIO_AUTH_CONFIG||'');
  if(!cfg||typeof cfg.username!=='string'||!(/^[A-Za-z0-9_.-]{3,64}$/).test(cfg.username))return null;
  const parts=typeof cfg.passwordHash==='string'?cfg.passwordHash.split('$'):[];
  if(parts.length!==3||parts[0]!=='scrypt-v1')return null;
  const salt=decode(parts[1],16),hash=decode(parts[2],32),key=decode(cfg.sessionKey,48);
  if(cfg.sessionKey===env.JWT_SECRET||same(key,Buffer.from(env.JWT_SECRET||'')))return null;
  // Changing username/password hash immediately invalidates a previously issued cookie.
  const credential=createHash('sha256').update(cfg.username+'\0'+cfg.passwordHash).digest('base64url');
  return {username:cfg.username,salt,hash,key,credential};
 }catch{return null;}
}
export function route(request,path){try{const url=new URL(request.url);return url.origin===ORIGIN&&url.pathname===path&&url.search===''&&!url.username&&!url.password;}catch{return false;}}
export function sameOriginPost(request){return request.headers.get('Origin')===ORIGIN&&request.headers.get('Sec-Fetch-Site')!=='cross-site'&&request.headers.get('Sec-Fetch-Site')!=='same-site';}
export async function validCredentials(cfg,username,password){
 if(typeof username!=='string'||typeof password!=='string'||Buffer.byteLength(username)>64||Buffer.byteLength(password)>128||Buffer.byteLength(password)<1)return false;
 const actual=await derive(password,cfg.salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024});
 const passwordOK=same(actual,cfg.hash);
 const userOK=same(createHash('sha256').update(username).digest(),createHash('sha256').update(cfg.username).digest());
 return userOK&&passwordOK;
}
const signature=(body,key)=>createHmac('sha256',key).update('imamsales-promo-studio-p53.'+body).digest();
export function issue(cfg,now=Math.floor(Date.now()/1000)){
 const body=b64(JSON.stringify({v:1,aud:'promo-studio',role:'promo_editor',sub:cfg.username,credential:cfg.credential,iat:now,exp:now+TTL,nonce:randomBytes(18).toString('base64url')}));
 return 'v1.'+body+'.'+b64(signature(body,cfg.key));
}
export function verify(request,cfg,now=Math.floor(Date.now()/1000)){
 if(!cfg)return {status:503};
 // No bearer tokens, no URL tokens, no browser role; only the scoped cookie.
 if(request.headers.has('Authorization'))return {status:401};
 const cookies=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
 if(cookies.length!==1)return {status:401};
 const token=cookies[0].slice(COOKIE.length+1);
 if(token.length>2048)return {status:401};
 try{
  const [v,b,s,...other]=token.split('.');
  if(v!=='v1'||other.length||!same(decode(s,32),signature(b,cfg.key)))return {status:401};
  const p=JSON.parse(decode(b).toString('utf8'));
  if(!p||p.v!==1||p.aud!=='promo-studio'||p.role!=='promo_editor'||p.sub!==cfg.username||p.credential!==cfg.credential||!Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>now+30||p.exp!==p.iat+TTL||p.exp<=now)return {status:401};
  decode(p.nonce,18);return {status:200,expires:p.exp};
 }catch{return {status:401};}
}
export function cookie(token,maxAge=TTL){
 return COOKIE+'='+token+'; Path=/; Max-Age='+maxAge+'; Secure; HttpOnly; SameSite=Strict';
}
