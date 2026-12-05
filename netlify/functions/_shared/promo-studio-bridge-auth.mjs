import {timingSafeEqual} from 'node:crypto';
export function bridgeKey(env=process.env){const k=env.PROMO_STUDIO_BRIDGE_KEY;return typeof k==='string'&&/^[a-f0-9]{96}$/.test(k)?k:null;}
export function bridgeAuthorized(request,env=process.env){const key=bridgeKey(env),header=request.headers.get('Authorization')||'';if(!key||header.length!==103)return false;const expected='Bearer '+key;return Buffer.byteLength(header)===Buffer.byteLength(expected)&&timingSafeEqual(Buffer.from(header),Buffer.from(expected));}
export async function readJson(request,limit=4096){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')||!request.body)throw Error('body');
 const reader=request.body.getReader();let bytes=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw Error('size');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
