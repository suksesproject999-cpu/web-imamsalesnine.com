import model from '../../assets/js/core/65-store-theme-model.js';
const bad=(status,code)=>Object.assign(new Error(code),{status,code});
const safeConfig=c=>{try{return model.config(c)}catch(e){throw bad(400,e.message)}};
function readState(data){
 if(!data)return {revision:0,config:model.defaults(),history:[]};
 if(data.version!==66||!Number.isSafeInteger(data.revision)||data.revision<1)throw bad(503,'THEME_DATA_INVALID');
 let config;try{config=model.config(data.config)}catch{throw bad(503,'THEME_DATA_INVALID')}
 const history=Array.isArray(data.history)?data.history.slice(0,8).map(h=>{
  if(!Number.isSafeInteger(h.revision)||!Number.isSafeInteger(h.at))throw bad(503,'THEME_DATA_INVALID');
  try{return {revision:h.revision,at:h.at,config:model.config(h.config)}}catch{throw bad(503,'THEME_DATA_INVALID')}
 }):[];
 return {revision:data.revision,config,history};
}
const result=(state,isAdmin)=>({success:true,version:66,revision:state.revision,config:state.config,serverNow:Date.now(),...(isAdmin?{history:state.history,presets:model.presets}:{})});
export async function handleTheme(request,db,isAdmin){
 const ref=db.collection('store_appearance').doc('theme');
 if(request.method==='GET')return result(readState((await ref.get()).data()),isAdmin);
 if(!isAdmin)throw bad(403,'ADMIN_REQUIRED');
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw bad(415,'JSON_REQUIRED');
 if(Number(request.headers.get('content-length')||0)>8192)throw bad(413,'REQUEST_TOO_LARGE');
 const raw=await request.text();if(Buffer.byteLength(raw)>8192)throw bad(413,'REQUEST_TOO_LARGE');
 let body;try{body=JSON.parse(raw)}catch{throw bad(400,'INVALID_JSON')}
 if(!body||typeof body!=='object'||Array.isArray(body)||body.version!==66||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)throw bad(400,'THEME_INVALID');
 const shape=Object.keys(body).sort().join(',');
 const publish=body.action==='publish'&&shape==='action,config,expectedRevision,version';
 const rollback=body.action==='rollback'&&shape==='action,expectedRevision,revision,version'&&Number.isSafeInteger(body.revision);
 if(!publish&&!rollback)throw bad(400,'THEME_INVALID');
 const planned=publish?safeConfig(body.config):null;
 return db.runTransaction(async tx=>{
  const state=readState((await tx.get(ref)).data());
  if(state.revision!==body.expectedRevision)throw bad(409,'THEME_CONFLICT');
  const next=publish?planned:state.history.find(h=>h.revision===body.revision)?.config;
  if(!next)throw bad(404,'THEME_REVISION_MISSING');
  const at=Date.now();
  const updated={version:66,revision:state.revision+1,config:next,history:[{revision:state.revision,at,config:state.config},...state.history].slice(0,8),updatedAt:at};
  tx.set(ref,updated);
  return result(updated,true);
 });
}
