import {createHash,randomUUID} from 'node:crypto';
import {route,session,sameOriginPost,json,respond,bridge} from './studio-client.mjs';
const PATH='/promo-by-imamsalesnine/profile';
export const pageBinding=t=>createHash('sha256').update('studio-page-p9\0'+t).digest('hex');
export function principal(t,verified,now=Math.floor(Date.now()/1000)){
 if(verified?.status!==200||verified.data?.success!==true)return null;
 try{
  const [v,b]=t.split('.'),p=JSON.parse(Buffer.from(b,'base64url').toString('utf8'));
  if(p.exp!==verified.data.expires||!Number.isSafeInteger(p.exp)||p.exp<=now||p.exp>now+3630)return null;
  if(v==='v2'&&p.v===2&&p.aud==='promo-studio-vip'&&/^[a-f0-9]{64}$/.test(p.id))return {role:'vip',key:'vip-'+p.id};
  if(v==='v1'&&p.v===1&&p.aud==='promo-studio'&&p.role==='promo_editor'&&typeof p.sub==='string'&&p.sub.length<=64)return {role:'owner',key:'owner-'+createHash('sha256').update(p.sub).digest('hex')};
 }catch{}return null;
}
const FLAGS=['instant','pack','recommendations','projects'];
const defaults=()=>Object.fromEntries(FLAGS.map(k=>[k,true]));
const empty=()=>({v:1,brand:{name:'',phone:''},projects:[],usage:{packs:0,posters:0,last:null}});
const validText=(x,max)=>typeof x==='string'&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
function brand(b){
 if(!b||!validText(b.name,40)||!validText(b.phone,24))throw Error('brand');
 const phone=b.phone.replace(/[\s()+-]/g,'').replace(/^0/,'62');
 if(phone&&!/^[1-9][0-9]{7,14}$/.test(phone))throw Error('phone');
 return {name:b.name.trim(),phone};
}
function project(p){
 if(!p||p.schemaVersion!==6||!p.campaign||!p.creative||!p.products||!p.video||!Array.isArray(p.products.selectedIds)||p.products.selectedIds.length>250||JSON.stringify(p).length>24000)throw Error('project');
 // Persist JSON only, never HTML or arbitrary keys in the Blob namespace.
 return JSON.parse(JSON.stringify(p));
}
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||'')||!req.body)throw Error('body');
 const r=req.body.getReader(),c=[];let size=0;
 try{for(;;){const {done,value}=await r.read();if(done)break;size+=value.byteLength;if(size>65536){await r.cancel();throw Error('size');}c.push(Buffer.from(value));}}finally{r.releaseLock();}
 const v=JSON.parse(Buffer.concat(c).toString('utf8'));if(!v||typeof v!=='object'||Array.isArray(v))throw Error('body');return v;
}
async function read(store,key,fallback){
 const r=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
 if(r===null)return {data:fallback(),etag:null};
 if(!r.etag||r.data?.v!==1)throw Error('state');return r;
}
async function change(store,key,init,fn){
 for(let i=0;i<5;i++){const {data,etag}=await read(store,key,init);fn(data);const r=await store.setJSON(key,data,etag?{onlyIfMatch:etag}:{onlyIfNew:true});if(r.modified===true)return data;if(r.modified!==false)throw Error('write');}
 throw Error('conflict');
}
export function handler({open,call=bridge}){
 return async req=>{
  if(!route(req,PATH))return respond(404,null);
  if(!['GET','POST'].includes(req.method))return respond(405,null,{'Allow':'GET, POST'});
  if(req.method==='POST'&&!sameOriginPost(req))return json(403,{success:false});
  const t=session(req);if(!t||req.headers.get('X-Studio-Page')!==pageBinding(t))return json(401,{success:false});
  try{
   const auth=await call({action:'verify',token:t}),who=principal(t,auth);
   if(!who)return json(auth.status===503?503:401,{success:false});
   const store=await open(),configKey='owner-feature-config';
   const configInit=()=>({v:1,flags:defaults()});
   let flags=(await read(store,configKey,configInit)).data.flags;
   if(!FLAGS.every(k=>typeof flags?.[k]==='boolean'))throw Error('flags');
   const effective=()=>who.role==='owner'?defaults():flags;
   let data;
   if(req.method==='POST'){
    let b;try{b=await body(req);}catch{return json(400,{success:false});}
    const action=b.action;
    if(action==='features'){
     if(who.role!=='owner')return json(403,{success:false});
     if(!FLAGS.every(k=>typeof b.flags?.[k]==='boolean'))return json(400,{success:false});
     flags=(await change(store,configKey,configInit,d=>{d.flags=Object.fromEntries(FLAGS.map(k=>[k,b.flags[k]]));})).flags;
    }else{
     const feature=({save:'projects',remove:'projects',poster:'instant',pack:'pack',brand:'instant'})[action];
     if(!feature)return json(400,{success:false});
     if(!effective()[feature]||(action==='pack'&&!effective().instant))return json(403,{success:false});
     let normalized;try{
      if(action==='brand')normalized=brand(b.brand);
      if(action==='save'){if(!validText(b.title,80)||!b.title.trim())throw Error('title');normalized=project(b.project);}
      if(action==='remove'&&!(typeof b.id==='string'&&/^[a-f0-9-]{36}$/.test(b.id)))throw Error('id');
     }catch{return json(400,{success:false});}
     data=await change(store,who.key,empty,d=>{
      if(action==='brand')d.brand=normalized;
      if(action==='save'){d.projects.unshift({id:randomUUID(),title:b.title.trim(),at:new Date().toISOString(),project:normalized});d.projects=d.projects.slice(0,12);}
      if(action==='remove')d.projects=d.projects.filter(p=>p.id!==b.id);
      if(action==='pack'||action==='poster'){const k=action==='pack'?'packs':'posters';d.usage[k]=Math.min(1000000,(d.usage[k]||0)+1);d.usage.last=new Date().toISOString();}
     });
    }
   }
   if(!data)data=(await read(store,who.key,empty)).data;
   return json(200,{success:true,role:who.role,flags:effective(),managedFlags:who.role==='owner'?flags:undefined,brand:data.brand,projects:effective().projects?data.projects:[],usage:data.usage});
  }catch{return json(503,{success:false});}
 };
}
