import {createHmac} from 'node:crypto';
export const KINDS=Object.freeze(['membership','voucher','flash','reward','expiry','ainex']);
export const DEST={membership:'membership',voucher:'voucher',flash:'flash',reward:'membership',expiry:'membership',ainex:'ainex'};
export const ICONS=['crown','ticket','bolt','gift','clock','wand-magic-sparkles'];
export const TARGETS=['auto','guest','signed_in','member','nonmember'];
const templates=[
 ['membership',70,'Membership ImamStore','Daftar gratis dan nikmati manfaat khusus member.','crown'],
 ['voucher',50,'Voucher Toko','Lihat voucher yang tersedia dan syarat penggunaannya.','ticket'],
 ['flash',80,'Flash Sale sedang berlangsung','Lihat produk dengan harga Flash Sale sebelum berakhir.','bolt'],
 ['reward',100,'Poin membership Anda','Cek reward yang dapat ditukar dengan poin Anda.','gift'],
 ['expiry',95,'Voucher reward segera berakhir','Cek masa berlaku voucher reward yang masih tersedia.','clock'],
 ['ainex',20,'Butuh rekomendasi produk?','Tanyakan kebutuhan kendaraan Anda kepada AINEX.','wand-magic-sparkles']
];
export const defaults=()=>({enabled:true,firstDelay:3,interval:120,duration:6,maxPerSession:3,offers:templates.map(([id,priority,title,body,icon])=>({id,priority,title,body,icon,enabled:true,target:'auto',startAt:null,endAt:null,destination:DEST[id]}))});
export class OfferError extends Error{constructor(code,status=400){super(code);this.code=code;this.status=status}}
const invalid=()=>{throw new OfferError('INVALID_CONFIG')};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const clean=(s,n)=>typeof s==='string'&&!!s.trim()&&s.length<=n&&!/[\u0000-\u001f\u007f]/.test(s);
const date=v=>v===null||typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function validateConfig(c){
 if(!exact(c,['enabled','firstDelay','interval','duration','maxPerSession','offers'])||typeof c.enabled!=='boolean'||!int(c.firstDelay,3,30)||!int(c.interval,60,600)||!int(c.duration,5,12)||!int(c.maxPerSession,1,KINDS.length)||!Array.isArray(c.offers)||c.offers.length!==KINDS.length)invalid();
 const ids=new Set();
 const offers=c.offers.map(o=>{
  if(!exact(o,['id','priority','title','body','icon','enabled','target','startAt','endAt','destination'])||!KINDS.includes(o.id)||ids.has(o.id)||!int(o.priority,0,100)||!clean(o.title,70)||!clean(o.body,180)||!ICONS.includes(o.icon)||typeof o.enabled!=='boolean'||!TARGETS.includes(o.target)||!date(o.startAt)||!date(o.endAt)||(o.startAt&&o.endAt&&o.startAt>=o.endAt)||!['none',DEST[o.id]].includes(o.destination))invalid();
  ids.add(o.id);return {...o,title:o.title.trim(),body:o.body.trim()};
 });
 return {...c,offers};
}
export const scheduled=(o,now=Date.now())=>o.enabled&&(!o.startAt||Date.parse(o.startAt)<=now)&&(!o.endAt||now<Date.parse(o.endAt));
const ref=db=>db.collection('store_smart_offer_config').doc('current');
function decode(s){if(!s.exists)return {revision:0,config:defaults()};const d=s.data();if(!int(d.revision,1,Number.MAX_SAFE_INTEGER))invalid();return {revision:d.revision,config:validateConfig(d.config)}}
export async function loadConfig(db){return decode(await ref(db).get())}
export async function saveConfig(db,revision,config){
 if(!int(revision,0,Number.MAX_SAFE_INTEGER))invalid();config=validateConfig(config);
 return db.runTransaction(async tx=>{const old=decode(await tx.get(ref(db)));if(old.revision!==revision)throw new OfferError('CONFIG_CHANGED',409);
 const next={revision:revision+1,config};tx.set(ref(db),{...next,updatedAt:new Date().toISOString()});return next});
}
const day=t=>new Date(t+25200000).toISOString().slice(0,10);
export async function recordEvent(db,uid,id,event,now=Date.now()){
 if(!KINDS.includes(id)||!['view','click'].includes(event))invalid();
 const key=String(process.env.IMAMSTORE_MEMBERSHIP_SECRET||process.env.FIREBASE_PRIVATE_KEY||'').trim();
 if(key.length<32)throw new OfferError('METRICS_UNAVAILABLE',503);
 const d=day(now),hash=createHmac('sha256',key).update('smart-offers-v1\0'+d+'\0'+uid).digest('hex'),shard=parseInt(hash.slice(0,2),16)%10;
 const seen=db.collection('store_smart_offer_seen').doc(hash),metric=db.collection('store_smart_offer_metrics').doc(d+'-'+shard);
 return db.runTransaction(async tx=>{
  const [cfg,s,m]=await Promise.all([tx.get(ref(db)),tx.get(seen),tx.get(metric)]);
  const {config}=decode(cfg),o=config.offers.find(x=>x.id===id);
  if(!config.enabled||!scheduled(o,now))return false;
  const a=s.exists?s.data():{},flags={...(a.flags||{})},flag=id+':'+event;
  if(flags[flag]||(event==='click'&&!flags[id+':view']))return false;
  flags[flag]=true;
  const counts={...(m.exists?m.data().counts:{})};counts[flag]=(Number(counts[flag])||0)+1;
  tx.set(seen,{flags,expiresAt:new Date(now+8*86400000)});
  tx.set(metric,{day:d,counts,expiresAt:new Date(now+32*86400000)});return true;
 });
}
export async function stats(db,now=Date.now()){
 const days=Array.from({length:7},(_,i)=>day(now-i*86400000)),refs=days.flatMap(d=>Array.from({length:10},(_,i)=>db.collection('store_smart_offer_metrics').doc(d+'-'+i)));
 const docs=await db.getAll(...refs),rows=KINDS.map(id=>({id,views:0,clicks:0}));
 for(const doc of docs)if(doc.exists){const c=doc.data().counts||{};for(const r of rows){r.views+=Number(c[r.id+':view'])||0;r.clicks+=Number(c[r.id+':click'])||0}}
 return {from:days.at(-1),to:days[0],rows};
}
