/** ImamStore R40 — Administrator-managed product promotions.
 * Does not modify regular price, existing harga.promo, stock or Flash Sale.
 * No public writes; a verified admin identity is required for every operation.
 */
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
import {promotionPrice} from '../lib/promotion-price.mjs';
const ORIGINS=new Set(['https://store.imamsales.com','https://imamsales.com']);
const ID=/^[A-Za-z0-9_-]{1,120}$/;
class PromoError extends Error{constructor(code,status=400){super(code);this.code=code;this.status=status}}
const fail=(code,status)=>{throw new PromoError(code,status)};
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
function response(status,data,origin=''){
 const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'});
 if(ORIGINS.has(origin)){headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Methods','POST, OPTIONS');headers.set('Access-Control-Allow-Headers','Authorization, Content-Type')}
 return new Response(status===204?null:JSON.stringify(data),{status,headers});
}
function validate(body){
 if(!plain(body)||!['catalog','preview','save','disable'].includes(body.action))fail('REQUEST_SHAPE_INVALID');
 if(body.action==='catalog'){
  if(Object.keys(body).some(k=>!['action','cursor'].includes(k))||
     body.cursor!==undefined&&(typeof body.cursor!=='string'||!ID.test(body.cursor)))fail('REQUEST_SHAPE_INVALID');
  return {action:'catalog',cursor:body.cursor||null};
 }
 if(Object.keys(body).some(k=>!['action','productIds','variantIds','targets','rule'].includes(k))||
    (body.targets!==undefined&&(body.productIds!==undefined||body.variantIds!==undefined)))fail('REQUEST_SHAPE_INVALID');
 let targets;
 if(body.targets!==undefined){
  if(!Array.isArray(body.targets)||body.targets.length<1||body.targets.length>20)fail('PRODUCT_IDS_INVALID');
  targets=body.targets.map(x=>{
   if(!plain(x)||Object.keys(x).some(k=>!['productId','variantIds'].includes(k))||
      typeof x.productId!=='string'||!ID.test(x.productId)||!Array.isArray(x.variantIds)||
      x.variantIds.length>60||!x.variantIds.every(v=>typeof v==='string'&&ID.test(v))||
      new Set(x.variantIds).size!==x.variantIds.length)fail('VARIANT_IDS_INVALID');
   return {productId:x.productId,variantIds:x.variantIds};
  });
 }else{
  const {productIds,variantIds=[]}=body;
  if(!Array.isArray(productIds)||productIds.length<1||productIds.length>20||
     !productIds.every(v=>typeof v==='string'&&ID.test(v))||!Array.isArray(variantIds)||
     variantIds.length>60||!variantIds.every(v=>typeof v==='string'&&ID.test(v)))fail('PRODUCT_IDS_INVALID');
  targets=productIds.map(productId=>({productId,variantIds}));
 }
 const productIds=targets.map(x=>x.productId);
 if(new Set(productIds).size!==productIds.length||targets.reduce((n,x)=>n+x.variantIds.length,0)>100)fail('VARIANT_IDS_INVALID');
 const {rule}=body;
 if(body.action==='disable'){
  if(rule!==undefined)fail('REQUEST_SHAPE_INVALID');
  return {action:body.action,productIds,targets};
 }
 if(!plain(rule)||Object.keys(rule).some(k=>!['enabled','type','value','cap','startsAt','endsAt'].includes(k))||
    rule.enabled!==true||!['percent','fixed'].includes(rule.type)||!Number.isSafeInteger(rule.value)||rule.value<1||rule.value>1_000_000_000||
    rule.type==='percent'&&rule.value>100||rule.cap!=null&&(!Number.isSafeInteger(rule.cap)||rule.cap<1||rule.cap>1_000_000_000)||
    typeof rule.startsAt!=='string'||typeof rule.endsAt!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(rule.startsAt)||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(rule.endsAt)||
    !Number.isFinite(Date.parse(rule.startsAt))||!Number.isFinite(Date.parse(rule.endsAt))||
    Date.parse(rule.endsAt)<=Date.parse(rule.startsAt)||Date.parse(rule.endsAt)-Date.parse(rule.startsAt)>366*86400000)fail('PROMO_RULE_INVALID');
 if(body.action==='save'&&Date.parse(rule.endsAt)<=Date.now())fail('PROMO_ALREADY_ENDED');
 return {action:body.action,productIds,targets,rule:{enabled:true,type:rule.type,value:rule.value,cap:rule.cap??null,startsAt:rule.startsAt,endsAt:rule.endsAt}};
}
function productPrice(p){
 const n=Number(p?.harga?.normal??p?.hargaNormal??(typeof p?.harga==='number'?p.harga:null));
 return Number.isSafeInteger(n)&&n>0&&n<=1_000_000_000?n:0;
}
function variantPrice(v,base){
 const n=Number(v?.harga?.normal??v?.hargaNormal??v?.normal??v?.priceNormal??v?.price??v?.hargaJual??v?.harga_jual??(typeof v?.harga==='number'?v.harga:null));
 return Number.isSafeInteger(n)&&n>0&&n<=1_000_000_000?n:base;
}
function transformed(data,ids,rule,action){
 const variants=Array.isArray(data.varian)?data.varian:null;
 if(ids.length){
  if(!variants?.length)fail('PRODUCT_VARIANTS_UNAVAILABLE',409);
  const names=new Set(variants.filter(v=>plain(v)).map(v=>v.variantId));
  for(const id of ids)if(!names.has(id))fail('VARIANT_ID_NOT_FOUND',409);
  const next=variants.map(v=>!plain(v)||!ids.includes(v.variantId)?v:
   {...v,promoRule:action==='disable'?{...v.promoRule,enabled:false}:rule});
  return {varian:next};
 }
 return {promoRule:action==='disable'?{...data.promoRule,enabled:false}:rule};
}
function preview(data,ids,rule){
 const normal=productPrice(data);
 const available=Array.isArray(data.varian)?data.varian.filter(v=>plain(v)&&ID.test(v.variantId||'')):[];
 const selected=ids.length?ids:available.map(v=>v.variantId);
 if(normal<=0&&!selected.length)fail('PRODUCT_PRICE_INVALID',409);
 const list=selected.map(id=>{
  const v=available.find(item=>item.variantId===id);
  if(!v)fail('VARIANT_ID_NOT_FOUND',409);
  const price=variantPrice(v,normal);
  if(price<=0)fail('VARIANT_PRICE_INVALID',409);
  const proposed=rule?promotionPrice(price,rule,Date.parse(rule.startsAt)+1000):price;
  if(rule&&proposed>=price)fail('PROMO_DISCOUNT_INVALID',409);
  return {variantId:id,normal:price,proposed};
 });
 const proposed=rule&&normal>0&&!ids.length?promotionPrice(normal,rule,Date.parse(rule.startsAt)+1000):normal;
 if(rule&&normal>0&&!ids.length&&proposed>=normal)fail('PROMO_DISCOUNT_INVALID',409);
 return {id:String(data.id||''),name:String(data.nama||data.name||'Produk').slice(0,180),normal,proposed,variants:list};
}
export default async function handler(request){
 const origin=request.headers.get('origin')||'';
 if(origin&&!ORIGINS.has(origin))return response(403,{success:false,code:'ORIGIN_FORBIDDEN'},origin);
 if(request.method==='OPTIONS')return response(204,null,origin);
 if(request.method!=='POST')return response(405,{success:false,code:'METHOD_NOT_ALLOWED'},origin);
 if(['deploy-preview','branch-deploy'].includes(process.env.CONTEXT||''))return response(503,{success:false,code:'STAGING_NOT_ISOLATED'},origin);
 const bearer=/^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization')||'');
 if(!bearer)return response(401,{success:false,code:'AUTH_REQUIRED'},origin);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return response(415,{success:false,code:'JSON_REQUIRED'},origin);
 let body;
 try{const raw=await request.text();if(Buffer.byteLength(raw,'utf8')>8000)return response(413,{success:false,code:'REQUEST_TOO_LARGE'},origin);body=JSON.parse(raw)}
 catch{return response(400,{success:false,code:'INVALID_JSON'},origin)}
 try{
  const input=validate(body),{auth,db}=getPresenceFirebase();
  let user;try{user=await auth.verifyIdToken(bearer[1],true)}catch{fail('SESSION_INVALID',401)}
  const expected=String(process.env.FIREBASE_ADMIN_UID||'').trim();
  if(!user?.uid||user.firebase?.sign_in_provider==='anonymous'||!(user.admin===true||expected&&user.uid===expected))fail('ADMIN_REQUIRED',403);
  // Admin-only, bounded catalogue pages. No public data export or extra indexes.
  if(input.action==='catalog'){
   let query=db.collection('cms_products').orderBy('__name__').limit(61);
   if(input.cursor){const cursorSnap=await db.collection('cms_products').doc(input.cursor).get();
    if(!cursorSnap.exists)fail('CATALOG_CURSOR_INVALID',400);
    query=query.startAfter(cursorSnap);
   }
   const list=await query.get();const snaps=list.docs.slice(0,60);
   const products=snaps.map(doc=>{
    const d=doc.data()||{};
    if(!plain(d)||d.deleted===true||d.active===false)return null;
    const normal=productPrice(d);
    return {id:doc.id,name:String(d.nama||d.name||'Produk tanpa nama').slice(0,170),normal,
     variants:(Array.isArray(d.varian)?d.varian:[]).filter(v=>plain(v)&&ID.test(v.variantId||''))
      .slice(0,60).map(v=>({id:v.variantId,name:String(v.nama||v.name||v.label||v.value||v.tipe||v.type||v.variantId).slice(0,130),normal:variantPrice(v,normal)}))};
   }).filter(Boolean);
   return response(200,{success:true,products,nextCursor:list.docs.length>60?snaps[snaps.length-1].id:null},origin);
  }
  const refs=input.productIds.map(id=>db.collection('cms_products').doc(id));
  if(input.action==='preview'){
   const docs=await Promise.all(refs.map(ref=>ref.get()));
   const rows=docs.map((snap,i)=>{
    if(!snap.exists)fail('PRODUCT_NOT_IN_CMS',404);
    const d=snap.data();if(!plain(d)||d.active===false||d.deleted===true)fail('PRODUCT_UNAVAILABLE',409);
    const variants=input.targets[i].variantIds;
    const patch=transformed(d,variants,input.rule,'save');
    return preview({...d,...patch,id:input.productIds[i]},variants,input.rule);
   });
   return response(200,{success:true,products:rows},origin);
  }
  let updated=0;
  await db.runTransaction(async tx=>{
   const docs=await Promise.all(refs.map(ref=>tx.get(ref)));
   const patches=docs.map((snap,i)=>{
    if(!snap.exists)fail('PRODUCT_NOT_IN_CMS',404);
    const d=snap.data();if(!plain(d)||d.active===false||d.deleted===true)fail('PRODUCT_UNAVAILABLE',409);
    if(input.action==='disable'){
     const variantIds=input.targets[i].variantIds;
     const records=variantIds.length?d.varian?.filter(x=>variantIds.includes(x?.variantId)):[d];
     if(!records?.length||records.some(x=>!plain(x)||!plain(x.promoRule)))fail('PROMO_NOT_FOUND',409);
    }
    return transformed(d,input.targets[i].variantIds,input.rule,input.action);
   });
   for(let i=0;i<refs.length;i++){
    const d=docs[i].data(),patch=patches[i];
    if(Object.entries(patch).every(([k,v])=>JSON.stringify(d[k])===JSON.stringify(v)))continue;
    tx.update(refs[i],{...patch,promoUpdatedAt:new Date().toISOString()});updated++;
   }
  });
  return response(200,{success:true,updated,action:input.action},origin);
 }catch(err){
  if(err instanceof PromoError)return response(err.status,{success:false,code:err.code},origin);
  console.error('[ImamStore product promotions]',String(err?.code||err?.name||'ERROR').slice(0,60));
  return response(503,{success:false,code:'PROMO_SERVICE_UNAVAILABLE'},origin);
 }
}
