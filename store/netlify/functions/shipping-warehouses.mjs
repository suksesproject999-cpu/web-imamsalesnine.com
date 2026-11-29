/** R22 — publicly selectable locations. Server only returns active, valid warehouses. */
import {getPresenceFirebase} from '../lib/firebase-admin.mjs';
const WID=/^[A-Za-z0-9_-]{2,40}$/;
const POSTAL=/^\d{5}$/;
const ORIGINS=new Set(['https://store.imamsales.com','https://store.imamsalesnine.com']);
function response(status,data){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}})}
export default async function handler(request){
 if(request.method!=='GET')return response(405,{success:false,code:'METHOD_NOT_ALLOWED'});
 const url=new URL(request.url),origin=request.headers.get('origin');
 if(origin&&origin!==url.origin&&!ORIGINS.has(origin))return response(403,{success:false,code:'ORIGIN_FORBIDDEN'});
 try{
  const {db}=getPresenceFirebase();
  const snapshot=await db.collection('store_warehouses').where('active','==',true).limit(30).get();
  const warehouses=snapshot.docs.map(doc=>({...doc.data(),id:doc.id})).filter(w=>
   WID.test(w.id)&&w.active===true&&POSTAL.test(String(w.originPostal||'')))
   .map(w=>({id:w.id,name:String(w.name||w.city||'Lokasi pengiriman').slice(0,70),
    city:String(w.city||'').slice(0,70)}))
   .sort((a,b)=>a.name.localeCompare(b.name,'id'));
  return response(200,{success:true,warehouses});
 }catch(e){console.warn('[R22 warehouse list]',String(e?.code||'unavailable'));
  return response(503,{success:false,code:'WAREHOUSE_LIST_UNAVAILABLE'});}
}
