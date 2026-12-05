// Two independent proofs, matching Admin V5's current designated Firebase UID.
const ADMIN_UID='U7XnPGpjjUNAYnwuoMh68I8guT33';
const PROJECT_ID='apin-web';
export async function authorizeAdmin(request,{verifyJwt,verifyFirebase}){
 const bearer=/^Bearer ([^\s]+)$/.exec(request.headers.get('Authorization')||'');
 const firebase=request.headers.get('X-Studio-Admin-Identity')||'';
 if(!bearer||bearer[1].length>4096||!firebase||firebase.length>8192)return 401;
 try{
  const user=await verifyJwt(bearer[1]);
  if(user?.role!=='admin'||!Number.isSafeInteger(user.exp)||user.exp<=Math.floor(Date.now()/1000))return 403;
  const identity=await verifyFirebase(firebase);
  if(identity?.uid!==ADMIN_UID||identity?.firebase?.sign_in_provider!=='password'||identity?.vip===true)return 403;
  return 200;
 }catch{return 401;}
}
export async function productionAdmin(request){
 const {default:jwt}=await import('jsonwebtoken');
 if(!process.env.JWT_SECRET)return 503;
 return authorizeAdmin(request,{
  verifyJwt:token=>jwt.verify(token,process.env.JWT_SECRET,{algorithms:['HS256']}),
  verifyFirebase:async token=>{
   const {initializeApp,getApps,cert}=await import('firebase-admin/app');
   const {getAuth}=await import('firebase-admin/auth');
   let app=getApps().find(a=>a.name==='promo-studio-admin-p52');
   if(!app){
    const {FIREBASE_PROJECT_ID:projectId,FIREBASE_CLIENT_EMAIL:clientEmail,FIREBASE_PRIVATE_KEY:privateKey,FIREBASE_SERVICE_ACCOUNT_JSON:raw}=process.env;
    const credentials=projectId&&clientEmail&&privateKey?{projectId,clientEmail,privateKey:privateKey.replace(/\\n/g,'\n')}:JSON.parse(raw||'null');
    if(!credentials||(credentials.projectId||credentials.project_id)!==PROJECT_ID)throw Error('Firebase config');
    app=initializeApp({credential:cert(credentials),projectId:PROJECT_ID},'promo-studio-admin-p52');
   }
   return getAuth(app).verifyIdToken(token,true);
  }
 });
}
