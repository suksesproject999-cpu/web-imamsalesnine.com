/**
 * ImamStore: bounded, per-user cache of server-signed courier offers.
 * Each cache key includes the authenticated UID, verified quote, parcel fingerprint,
 * shipping origin, destination, courier list and insurance policy.
 * No provider keys or unsanitized provider responses are persisted.
 * This is server infrastructure, not a client-side price source.
 */
import {randomUUID} from 'node:crypto';
import {ShippingError} from './shipping-quote.mjs';

const MAX_ENTRIES=6;
const LEASE_MS=12_000;
const WINDOW_MS=5*60_000;
const REQUESTS_PER_WINDOW=30;
const WAIT_SCHEDULE=[350,450,550,650,750,850,950,1050,1150,1200,1200,1200];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const list=x=>Array.isArray(x)?x:[];
const liveEntries=(data,now)=>list(data?.signedOffers).filter(x=>
 typeof x?.key==='string' && Number.isSafeInteger(x.expiresAt) && x.expiresAt>now+15000 &&
 Array.isArray(x.options) && x.options.length>0).slice(-MAX_ENTRIES);
const livePending=(data,now)=>list(data?.pendingOffers).filter(x=>
 typeof x?.key==='string' && typeof x.owner==='string' && Number.isSafeInteger(x.until) && x.until>now).slice(-MAX_ENTRIES);
const cached=(entries,key)=>entries.findLast(x=>x.key===key)?.options||null;

/** Shared between all Netlify function instances by Firestore transactions.
 * A second identical request waits for the original instead of calling Biteship again.
 * Multiple recently visited warehouses remain cached until their signed offers expire.
 */
export async function getSignedOffers({db,ref,uid,key,compute,clock=Date.now,sleep=wait}){
 if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)||typeof uid!=='string'||!uid)
  throw new ShippingError('SHIPPING_UNAVAILABLE',503);
 const direct=await ref.get();
 const initial=cached(liveEntries(direct.exists?direct.data():null,clock()),key);
 if(initial)return initial;
 const owner=randomUUID();
 const ticket=await db.runTransaction(async tx=>{
  const snap=await tx.get(ref),data=snap.exists?snap.data():{};
  const current=clock(),entries=liveEntries(data,current);
  const result=cached(entries,key);if(result)return {type:'cached',options:result};
  const pending=livePending(data,current);
  if(pending.some(p=>p.key===key))return {type:'join'};
  const windowStart=Number(data.windowStart)||0;
  const reset=!windowStart||current-windowStart>=WINDOW_MS||windowStart>current;
  const count=reset?0:Number(data.requestCount)||0;
  if(count>=REQUESTS_PER_WINDOW)return {type:'limited'};
  const updated=[...pending.filter(p=>p.key!==key),{key,owner,until:current+LEASE_MS}].slice(-MAX_ENTRIES);
  tx.set(ref,{uid,windowStart:reset?current:windowStart,requestCount:count+1,
   pendingOffers:updated,signedOffers:entries},{merge:true});
  return {type:'owner'};
 });
 if(ticket.type==='cached')return ticket.options;
 if(ticket.type==='limited')throw new ShippingError('SHIPPING_RATE_LIMITED',429);
 if(ticket.type==='join'){
  for(const milliseconds of WAIT_SCHEDULE){
   await sleep(milliseconds);
   const snap=await ref.get(),data=snap.exists?snap.data():{};
   const result=cached(liveEntries(data,clock()),key);
   if(result)return result;
   if(!livePending(data,clock()).some(p=>p.key===key))break;
  }
  throw new ShippingError('SHIPPING_PROVIDER_UNAVAILABLE',503);
 }
 let completed=false;
 try{
  const options=await compute();
  if(!Array.isArray(options)||!options.length||options.some(o=>!Number.isSafeInteger(o?.expiresAt)))
   throw new ShippingError('SHIPPING_NO_SERVICE',422);
  const expiresAt=Math.min(...options.map(o=>o.expiresAt));
  if(expiresAt<=clock()+15000)throw new ShippingError('SHIPPING_QUOTE_EXPIRED',409);
  try{
   await db.runTransaction(async tx=>{
    const snap=await tx.get(ref),data=snap.exists?snap.data():{};
    const entries=liveEntries(data,clock()).filter(x=>x.key!==key);
    entries.push({key,expiresAt,options});
    const pending=livePending(data,clock()).filter(p=>!(p.key===key&&p.owner===owner));
    tx.set(ref,{uid,signedOffers:entries.slice(-MAX_ENTRIES),pendingOffers:pending},{merge:true});
   });
  }catch{
   // A valid signed quote is still safe even when cache persistence fails.
   console.warn('[ImamStore shipping] signed_cache_write_unavailable');
  }
  completed=true;return options;
 }finally{
  if(!completed){
   try{await db.runTransaction(async tx=>{
    const snap=await tx.get(ref),data=snap.exists?snap.data():{};
    const pending=livePending(data,clock()).filter(p=>!(p.key===key&&p.owner===owner));
    tx.set(ref,{pendingOffers:pending},{merge:true});
   });}catch{console.warn('[ImamStore shipping] pending_cleanup_unavailable')}
  }
 }
}
