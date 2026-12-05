import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
export const HOST='https://imamsales.com', COOKIE='__Host-imamsales-admin-shell';
const TTL=5400;
const mac=(key,s)=>createHmac('sha256',key).update('admin-shell-p53\0'+s).digest('base64url');
function key(env){if(!env.JWT_SECRET||!env.ADMIN_USER||!env.ADMIN_PASS)return null;return createHmac('sha256',env.JWT_SECRET).update('admin-shell-key\0'+env.ADMIN_USER+'\0'+env.ADMIN_PASS).digest();}
function equal(a,b){return typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
export function sameOriginAdmin(request){return new URL(request.url).origin===HOST&&request.headers.get('Origin')===HOST&&!['same-site','cross-site'].includes(request.headers.get('Sec-Fetch-Site'));}
export function shellCookie(token='',age=0){return COOKIE+'='+token+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';}
export function issueShell(env=process.env,now=Math.floor(Date.now()/1000)){const k=key(env);if(!k)return null;const b=Buffer.from(JSON.stringify({aud:'admin-shell',iat:now,exp:now+TTL,nonce:randomBytes(18).toString('base64url')})).toString('base64url');return shellCookie('a1.'+b+'.'+mac(k,b),TTL);}
export function verifyShell(request,env=process.env,now=Math.floor(Date.now()/1000)){
 const k=key(env);if(!k||new URL(request.url).origin!==HOST)return false;
 const all=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
 if(all.length!==1)return false;
 try{const token=all[0].slice(COOKIE.length+1);if(token.length>1024)return false;
 const [v,b,s,...rest]=token.split('.');if(v!=='a1'||rest.length||!b||!equal(s,mac(k,b)))return false;
 const p=JSON.parse(Buffer.from(b,'base64url').toString());return p.aud==='admin-shell'&&Number.isSafeInteger(p.iat)&&p.iat<=now+15&&p.exp===p.iat+TTL&&p.exp>now;
 }catch{return false;}
}
