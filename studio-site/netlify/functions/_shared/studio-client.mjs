export const ORIGIN='https://studio.imamsales.com',ENTRY='/promo-by-imamsalesnine/',LOGIN=ENTRY+'session',WORKSPACE=ENTRY+'workspace',MARKER='studio-session-p51',COOKIE='__Host-imamsales-studio-p53';
const BASE='https://imamsales.com/api/private/studio-bridge';
export const headers={'Cache-Control':'private, no-store, max-age=0','Netlify-CDN-Cache-Control':'no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"};
export const respond=(status,body,extra={})=>new Response(body,{status,headers:{...headers,...extra}});
export const json=(status,data,extra={})=>respond(status,JSON.stringify(data),{'Content-Type':'application/json; charset=utf-8',...extra});
export function route(request,path){const u=new URL(request.url);return u.origin===ORIGIN&&u.pathname===path&&!u.search&&!u.username&&!u.password;}
export function sameOriginPost(request){return request.headers.get('Origin')===ORIGIN&&!['same-site','cross-site'].includes(request.headers.get('Sec-Fetch-Site'));}
export function cookie(t='',age=0){return COOKIE+'='+t+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';}
export function session(request){if(request.headers.has('Authorization'))return null;const items=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));if(items.length!==1)return null;const t=items[0].slice(COOKIE.length+1);return t.length<=2048&&/^(v1|v2)\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t)?t:null;}
export async function bridge(payload,{env=process.env,fetcher=fetch}={}){
 const key=env.PROMO_STUDIO_BRIDGE_KEY;if(!/^[a-f0-9]{96}$/.test(key||''))return {status:503};
 try{const r=await fetcher(BASE,{method:'POST',headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
 if(!r.ok)return {status:[400,401,403,429].includes(r.status)?r.status:503};
 const data=await r.json();if(data?.success!==true)return {status:503};return {status:200,data};}catch{return {status:503};}
}
export async function readJson(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')||!request.body)throw Error('body');
 const reader=request.body.getReader();let bytes=0;const chunks=[];try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2048){await reader.cancel();throw Error('size');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
