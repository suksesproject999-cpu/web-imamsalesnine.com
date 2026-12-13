/* R71: verified audiences and deterministic, read-only summaries. Never forward private documents to an AI model. */
import jwt from 'jsonwebtoken';
import {initializeApp,getApps,cert as firebaseCert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
export function authorizeAudience(role,header,env=process.env,now=Date.now()){
  if(!role||role==='public')return {role:'public'};
  if(!['admin','vip'].includes(role))return null;
  const match=/^Bearer\s+([^\s]+)$/i.exec(header||'');if(!match||!env.JWT_SECRET)return null;
  try{
    const user=jwt.verify(match[1],env.JWT_SECRET,{algorithms:['HS256'],clockTimestamp:Math.floor(now/1000)});
    if(user.role!==role||!Number.isFinite(user.exp)||user.exp*1000<=now||user.exp*1000>now+91*60000)return null;
    if(role==='admin')return {role};
    if(typeof user.folder!=='string'||! /^[a-z0-9][a-z0-9-]{1,64}$/.test(user.folder)||typeof user.nama!=='string')return null;
    const accounts=JSON.parse(env.VIP_ACCOUNTS||'[]');
    if(!Array.isArray(accounts)||!accounts.some(a=>a&&a.username===user.username&&a.folder===user.folder&&a.nama===user.nama))return null;
    return {role,folder:user.folder};
  }catch{return null;}
}
let db;
export function firestore(){
  if(db)return db;
  const projectId='apin-web',env=process.env;
  const existing=getApps().find(a=>a.name==='ainex-r71');
  if(existing){if(existing.options.projectId!==projectId)throw Error('PROJECT_MISMATCH');db=getFirestore(existing);return db;}
  let cert;
  if(env.FIREBASE_PROJECT_ID&&env.FIREBASE_CLIENT_EMAIL&&env.FIREBASE_PRIVATE_KEY){
    if(env.FIREBASE_PROJECT_ID!==projectId)throw Error('PROJECT_MISMATCH');
    cert={projectId,clientEmail:env.FIREBASE_CLIENT_EMAIL,privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')};
  }else if(env.FIREBASE_SERVICE_ACCOUNT_JSON){
    cert=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);if(cert.project_id!==projectId)throw Error('PROJECT_MISMATCH');
  }else throw Error('NOT_CONFIGURED');
  const app=initializeApp({credential:firebaseCert(cert),projectId},'ainex-r71');
  db=getFirestore(app);return db;
}
export function visible(p){return p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&p.hidden!==true&&p.public!==false&&!['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&!['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());}
export function safePublic(p){
  const out={};for(const k of ['id','sku','kode','nama','name','brand','subbrand','kategori','category','alias','aliases','varian','variants','deskripsi','description','keunggulan','features','spesifikasi','visual','gambar','image','foto','foto_utama','full_page','catalog_page','whatsapp','harga','price','harga_normal','regular_price','harga_promo','promo_price','stok','stock','availability']){
    if(p[k]!==undefined)out[k]=p[k];
  }
  // Commercial values may differ by warehouse, variant, promotion or membership.
  // Do not send raw stock tables, wholesale pricing, supplier or internal metadata.
  for(const key of ['harga','price','harga_normal','regular_price','harga_promo','promo_price','stok','stock','availability'])delete out[key];
  return out;
}
export async function deadline(p,ms=5500){let timer;try{return await Promise.race([p,new Promise((_,rej)=>timer=setTimeout(()=>rej(Error('TIMEOUT')),ms))]);}finally{clearTimeout(timer);}}
export function workspaceIntent(text,role){
  const q=String(text||'').trim().toLowerCase().replace(/[?!.]+$/,'');
  if(role==='admin'&&/^(ringkasan katalog|jumlah produk|berapa jumlah produk)$/.test(q))return 'catalog';
  if(role==='admin'&&/^(ringkasan dokumen|jumlah dokumen vip|ringkasan pesanan vip)$/.test(q))return 'documents';
  if(role==='vip'&&/^(ringkasan dokumen saya|ringkasan pesanan saya|jumlah pesanan saya|jumlah klaim saya)$/.test(q))return 'documents';
  return null;
}
export async function workspaceSummary(identity,intent,getDb=firestore){
  if(!identity||!['admin','vip'].includes(identity.role))throw Error('FORBIDDEN');
  const db=getDb();
  if(intent==='catalog'&&identity.role==='admin'){
    const snap=await deadline(db.collection('cms_products').get());
    const count=snap.docs.filter(x=>visible(x.data())).length;
    return '**Ringkasan katalog CMS**\n\n- Produk tercatat: '+snap.size.toLocaleString('id-ID')+'\n- Produk berstatus publik/aktif: '+count.toLocaleString('id-ID')+'\n\nSumber: CMS saat ini. Ini bukan jumlah stok fisik.';
  }
  if(intent!=='documents')throw Error('FORBIDDEN');
  let query=db.collection('invoice');if(identity.role==='vip')query=query.where('vip_folder','==',identity.folder);
  const [order,claim,pending]=await deadline(Promise.all([
    query.where('type','==','order').count().get(),query.where('type','==','klaim').count().get(),query.where('status','==','pending').count().get()
  ]));
  const f=x=>Number(x.data().count).toLocaleString('id-ID');
  return '**Ringkasan '+(identity.role==='vip'?'dokumen akun Anda':'dokumen VIP')+'**\n\n- Pesanan: '+f(order)+'\n- Klaim: '+f(claim)+'\n- Dokumen berstatus pending: '+f(pending)+'\n\nSumber: dokumen invoice terdaftar'+(identity.role==='vip'?' dengan identitas akun terverifikasi. Dokumen lama tanpa identitas folder tidak termasuk.':'.')+' Tidak ada perubahan data.';
}
