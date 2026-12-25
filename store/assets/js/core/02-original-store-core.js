
'use strict';
const config={apiKey:"AIzaSyBkyMCw47sYQb2BBkGMxgfsXppozWw4Cec",authDomain:"apin-web.firebaseapp.com",projectId:"apin-web",storageBucket:"apin-web.firebasestorage.app",messagingSenderId:"733140414417",appId:"1:733140414417:web:b6967fd053ac462b2ffaf0"};
/* R8: App Check siap terlebih dahulu sebelum layanan lain menggunakan Firebase.
 * Tanpa menunggu fetch /produk.json, dan aktivasi hanya sekali. */
const imamstoreR8Security={appReady:false,appCheckReady:false,bootstrapError:null,appCheckToken:'not-checked'};
function imamstoreBootstrapFirebaseR8(){
 if(!window.firebase){imamstoreR8Security.bootstrapError='sdk-unavailable';return false;}
 try{
  if(!firebase.apps.length)firebase.initializeApp(config);
  imamstoreR8Security.appReady=true;
  if(!imamstoreR8Security.appCheckReady){
   if(firebase.appCheck&&firebase.appCheck.ReCaptchaEnterpriseProvider){
    firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider('6LdyvOktAAAAAPcWRB-_bmuw3Z6wVSzgX1kAG11M'),true);
    imamstoreR8Security.appCheckReady=true;
   }else{
    imamstoreR8Security.bootstrapError='app-check-sdk-unavailable';
    console.warn('[ImamStore R8 developer] App Check provider is not available');
   }
  }
  return true;
 }catch(err){
  imamstoreR8Security.bootstrapError=String(err?.code||err?.message||'bootstrap-failed').slice(0,180);
  console.warn('[ImamStore R8 developer] Bootstrap security check failed',err);
  return false;
 }
}
window.imamstoreR8Security=Object.freeze({status:()=>({...imamstoreR8Security})});
imamstoreBootstrapFirebaseR8();
/* FAVORIT HYBRID — guest stays in browser, signed-in non-anonymous users sync per Firebase UID.
 * Single owner for detail, favorites tab, both cart entry points; no account wishlist in localStorage.
 */
const imamstoreWishlist=(()=>{'use strict';
 const KEY='imamstore_wishlist_v32',VALID=/^[A-Za-z0-9_-]{1,120}$/,LIMIT=500;
 const state={mode:'initializing',uid:'',ready:false,migrating:false,error:''};
 let cloudIds=new Set(),visibleIds=new Set(),docs=null,off=null,generation=0,authOff=null;
 let migrationTask=null;
 const busy=new Set();
 const valid=x=>VALID.test(String(x??''));
 const idsFrom=x=>[...new Set((Array.isArray(x)?x:[]).map(v=>String(v&&typeof v==='object'?v.id:v)).filter(valid))].slice(0,LIMIT);
 function readGuest(){try{return idsFrom(JSON.parse(localStorage.getItem(KEY)||'[]'))}catch{return []}}
 function writeGuest(next){try{const ids=idsFrom(next);if(ids.length)localStorage.setItem(KEY,JSON.stringify(ids));else localStorage.removeItem(KEY);return true}catch(e){console.warn('[Favorit] Penyimpanan tamu tidak tersedia',e?.name||'storage');return false}}
 function recalc(){
  visibleIds=state.mode==='account'?new Set([...cloudIds,...readGuest()]):
    state.mode==='guest'?new Set(readGuest()):new Set();
  document.dispatchEvent(new CustomEvent('nine:wishliststate',{detail:{mode:state.mode,ready:state.ready,migrating:state.migrating,error:state.error}}));
 }
 function stopListener(){if(off){off();off=null}docs=null;cloudIds=new Set();migrationTask=null;busy.clear()}
 function guestMode(message=''){
  ++generation;stopListener();state.mode='guest';state.uid='';state.ready=true;state.migrating=false;state.error=message;recalc();
 }
 function removeGuestIds(removed){
  if(!removed.length)return true;
  const cut=new Set(removed);return writeGuest(readGuest().filter(id=>!cut.has(id)));
 }
 async function mergeGuest(token,uid){
  if(migrationTask)return migrationTask;
  const pending=readGuest();if(!pending.length)return;
  state.migrating=true;state.error='';recalc();
  migrationTask=(async()=>{
   // Each write is idempotent. Guest entries are removed ONLY after acknowledged writes.
   const settled=await Promise.allSettled(pending.map(id=>docs.doc(id).set({productId:id,addedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true})));
   if(token!==generation||state.uid!==uid)return;
   const succeeded=pending.filter((id,i)=>settled[i].status==='fulfilled');
   const failed=settled.length-succeeded.length;
   if(succeeded.length){
    succeeded.forEach(id=>cloudIds.add(id));
    if(!removeGuestIds(succeeded))state.error='Favorit berhasil dikirim, tetapi data tamu belum dapat dibersihkan.';
   }
   if(failed)state.error='Sebagian favorit belum tersinkron. Periksa koneksi dan login ulang untuk mencoba lagi.';
   state.migrating=false;recalc();
  })().finally(()=>{if(token===generation)migrationTask=null});
  return migrationTask;
 }
 function bindAccount(user){
  ++generation;const token=generation;stopListener();
  state.mode='account';state.uid=user.uid;state.ready=false;state.migrating=false;state.error='';recalc();
  try{
   docs=firebase.firestore().collection('users').doc(user.uid).collection('wishlist');
   let initial=true;
   off=docs.onSnapshot(snapshot=>{
    if(token!==generation)return;
    cloudIds=new Set(snapshot.docs.map(doc=>String(doc.id)).filter(valid));
    state.ready=true;if(!readGuest().length)state.error='';
    recalc();
    if(initial){initial=false;if(readGuest().length)void mergeGuest(token,user.uid)}
   },error=>{
    if(token!==generation)return;
    state.ready=false;
    state.error='Gagal membaca favorit akun. Periksa koneksi atau akses Firestore.';
    console.warn('[Favorit] Listener akun gagal',error?.code||error?.message);
    recalc();
   });
  }catch(error){
   state.ready=false;state.error='Firestore belum dapat diakses untuk favorit akun.';
   console.warn('[Favorit] Inisialisasi akun gagal',error?.code||error?.message);recalc();
  }
 }
 async function setFavorite(id,value){
  id=String(id??'');if(!valid(id))return {ok:false,reason:'invalid'};
  if(!state.ready||state.mode==='initializing'||state.migrating)return {ok:false,reason:'loading'};
  if(busy.has(id))return {ok:false,reason:'busy'};
  const liked=visibleIds.has(id),desired=typeof value==='boolean'?value:!liked;
  if(desired===liked)return {ok:true,liked,unchanged:true};
  const session=generation,uid=state.uid;
  busy.add(id);
  try{
   if(state.mode==='guest'){
    const existing=readGuest();const next=desired?[...existing,id]:existing.filter(x=>x!==id);
    if(!writeGuest(next))return {ok:false,reason:'storage'};
   }else if(state.mode==='account'&&docs){
    const documentRef=docs.doc(id);
    if(desired)await documentRef.set({productId:id,addedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
    else await documentRef.delete();
    if(generation!==session||state.uid!==uid)return {ok:false,reason:'session_changed'};
    if(desired)cloudIds.add(id);else cloudIds.delete(id);
    // If this ID was brought in by the guest queue, do not let it reappear after a delete.
    if(readGuest().includes(id)&&!removeGuestIds([id]))return {ok:false,reason:'storage'};
   }else return {ok:false,reason:'loading'};
   recalc();
   document.dispatchEvent(new CustomEvent('nine:wishlistchange',{detail:{id,liked:desired}}));
   return {ok:true,liked:desired};
  }catch(error){
   console.warn('[Favorit] Perubahan belum tersimpan',error?.code||error?.message);
   return {ok:false,reason:'firebase'};
  }finally{busy.delete(id)}
 }
 async function addMany(values){
  const unique=idsFrom(values);let added=0,skipped=0,failed=0;
  if(!state.ready||state.migrating)return {ok:false,added,skipped,failed:unique.length,reason:'loading'};
  const results=await Promise.all(unique.map(id=>setFavorite(id,true)));
  results.forEach(r=>{if(!r.ok)failed++;else if(r.unchanged)skipped++;else added++});
  return {ok:failed===0,added,skipped,failed};
 }
 // Auth can be anonymous for browsing product activity. Anonymous sessions remain guests.
 try{
  const auth=window.firebase?.auth?.();
  if(auth?.onAuthStateChanged)authOff=auth.onAuthStateChanged(user=>{
   if(user&&!user.isAnonymous)bindAccount(user);else guestMode();
  },error=>guestMode('Firebase Authentication belum dapat dibaca. Favorit disimpan di browser ini.'));
  else guestMode('Firebase Authentication belum tersedia. Favorit sementara disimpan di browser ini.');
 }catch(error){guestMode('Koneksi akun belum tersedia. Favorit sementara disimpan di browser ini.')}
 window.addEventListener('storage',event=>{
  if(event.key!==KEY)return;
  recalc();
  if(state.mode==='account'&&state.ready&&!state.migrating&&readGuest().length)void mergeGuest(generation,state.uid);
 });
 return Object.freeze({ids:()=>[...visibleIds],has:id=>visibleIds.has(String(id)),status:()=>({...state}),toggle:id=>setFavorite(id),add:id=>setFavorite(id,true),remove:id=>setFavorite(id,false),addMany});
})();
window.imamstoreWishlist=imamstoreWishlist;


const $=id=>document.getElementById(id);
const money=n=>'Rp '+Number(n||0).toLocaleString('id-ID');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let products=[],sort='populer',tab='toko';
window.imamstoreV29=Object.freeze({products:()=>products});
let storeCategories=[];
// Product results belong to a temporary browse session, not to the other tabs.
let productBrowse={kind:'all',value:''},savedCatalogue=null,pendingBrowseScroll=null,searchGridTimer=0;
$('year').textContent=new Date().getFullYear();
// R82.3: locked header intent + one continuous vertical gesture and momentum engine.
(function(){
 const root=$('storeContent'),hero=document.querySelector('.hero'),top=document.querySelector('.top');
 const normal=document.querySelector('.tabs'),compact=document.querySelector('.store-compact-tabs');
 const search=$('search'),searchBox=search.closest('.search'),clear=$('clearSearch'),compactSearch=$('compactSearch');
 const host=root.parentElement,docStyle=document.documentElement.style;
 const panels={toko:$('panel-toko'),produk:$('panel-produk'),kategori:$('panel-kategori'),favorit:$('panel-favorit')};
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const rails='.store-vouchers,.chips,.sortbar,[data-horizontal-scroll],.store-category-rail,.flash-sale-rail';
 const excluded='textarea,select,[contenteditable],#whOriginDropdown,[role="dialog"],[aria-modal="true"],.purchase-sheet,.v38-overlay,.s5-sheet,#imamstoreMenuDrawer';
 const floating='#s8CartLauncher,#imamstoreBackToTop';
 let ignoreClickUntil=0;
 let nativeList=false;
 // The endpoint is semantic state, not derived from a release velocity or midpoint.
 const TOP_EPS=.5,AXIS_SLOP=8,REVERSE_SLOP=12,GLIDE_TAU=310,MAX_SPEED=5,MAX_GLIDE=1550;
 let compactGoal=false,offset=0,travel=0,expanded=0,viewport=0,toolbar=60;
 let measureFrame=0,dragFrame=0,motionFrame=0,wheelTimer=0,blurTimer=0;
 let gesture=null,wheelSession=null,pending=0,pendingPanel=null,pendingMode=null,searchMode=false,ready=false;
 let paintedOffset=NaN,paintedHeight=NaN,paintedBlend=NaN,paintedProgress=NaN,controlState='';
 function control(compactMode){
  const mode=(compactMode?'compact':'normal')+(searchMode?':search':'');
  if(mode===controlState)return;
  controlState=mode;
  document.body.classList.toggle('store-header-compact-controls',compactMode);
  document.body.classList.toggle('store-search-mode',searchMode);
  // Only the usable copy of the controls is reachable by touch or keyboard.
  normal.inert=compactMode;
  compact.inert=!compactMode||searchMode;
  compactSearch.inert=!compactMode||searchMode;
  searchBox.inert=compactMode&&!searchMode;
  clear.inert=compactMode&&!searchMode;
 }
 const atTop=panel=>Math.max(0,panel.scrollTop)<=TOP_EPS;
 const fullyCompact=()=>travel>0&&offset>=travel-.01;
 function syncNativeList(){
  const next=fullyCompact()&&!atTop(panels[tab]);
  if(next!==nativeList){
   nativeList=next;
   document.body.classList.toggle('store-header-native-list',next);
  }
 }
 function paint(){
  offset=clamp(offset,0,travel);
  const span=Math.min(travel,Math.max(56,toolbar));
  const x=span?clamp((offset-(travel-span))/span,0,1):0;
  const blend=x*x*(3-2*x);
  // A single layout update: no style-write/getBoundingClientRect loop per frame.
  if(offset!==paintedOffset){
   docStyle.setProperty('--store-hero-offset',offset+'px');
   paintedOffset=offset;
  }
  const progress=travel?offset/travel:0;
  if(progress!==paintedProgress){docStyle.setProperty('--store-header-progress',String(progress));paintedProgress=progress}
  if(blend!==paintedBlend){
   docStyle.setProperty('--store-header-blend',String(blend));
   paintedBlend=blend;
  }
  const height=Math.max(160,Math.floor(viewport-expanded+offset-8));
  if(height!==paintedHeight){root.style.height=height+'px';paintedHeight=height}
  document.body.classList.toggle('store-header-condensed',fullyCompact());
  control(blend>=.5);
  syncNativeList();
 }
 function measure(){
  measureFrame=0;
  const oldTravel=travel,oldOffset=offset;
  toolbar=top.offsetHeight||60;
  // Hero already overlaps the toolbar. The expanded content begins after
  // hero + normal tab row; collapsed content begins directly below the toolbar.
  const heroHeight=hero.offsetHeight;
  expanded=heroHeight+normal.offsetHeight;
  travel=Math.max(0,expanded-toolbar);
  if(!ready)offset=0;
  else if(oldTravel<=0)offset=compactGoal?travel:0;
  else if(oldOffset>=oldTravel-.01)offset=travel;
  else offset=clamp(oldOffset,0,travel);
  const vp=window.visualViewport;
  viewport=vp?vp.offsetTop+vp.height:window.innerHeight;
  docStyle.setProperty('--store-top-height',toolbar+'px');
  docStyle.setProperty('--store-hero-height',heroHeight+'px');
  ready=true;paint();
 }
 function scheduleMeasure(){if(!measureFrame)measureFrame=requestAnimationFrame(measure)}
 function stopFrames(){
  if(motionFrame)cancelAnimationFrame(motionFrame);
  motionFrame=0;
 }
 function stopMotion(){
  stopFrames();
  if(wheelTimer)clearTimeout(wheelTimer);
  wheelTimer=0;wheelSession=null;
 }
 function flush(){
  if(dragFrame)cancelAnimationFrame(dragFrame);
  dragFrame=0;
  const delta=pending,panel=pendingPanel,mode=pendingMode;
  pending=0;pendingPanel=null;pendingMode=null;
  if(panel&&delta)consume(panel,delta,mode);
 }
 // Only an explicitly authorized, fresh top-edge pull may consume header space
 // in the opening direction. List scroll and inertial reversal cannot unlock it.
 function consume(panel,delta,mode){
  if(!delta||!Number.isFinite(delta))return 0;
  let moved=0;
  if(delta>0){
   if(mode==='expand')return 0; // a small upward tremor during opening is ignored
   const part=Math.min(delta,Math.max(0,travel-offset));
   if(part){offset+=part;paint();delta-=part;moved+=part}
   if(delta>.001){
    const before=panel.scrollTop;
    panel.scrollTop=before+delta;
    moved+=Math.max(0,panel.scrollTop-before);
   }
  }else{
   const before=Math.max(0,panel.scrollTop),part=Math.min(before,-delta);
   if(part){panel.scrollTop=before-part;const used=before-Math.max(0,panel.scrollTop);delta+=used;moved-=used}
   if(mode==='expand'&&delta<-.001&&offset>0){
    const part=Math.min(-delta,offset);
    offset-=part;paint();moved-=part;
   }
  }
  syncNativeList();
  return moved;
 }
 function queue(panel,delta,mode){
  if(!delta)return;
  // Preserve the order of opposite directions instead of cancelling them in a
  // summed frame. In particular, a short reverse cannot undo header collapse.
  if(pendingPanel&&(pendingPanel!==panel||pendingMode!==mode||Math.sign(pending)!==Math.sign(delta)))flush();
  pendingPanel=panel;pendingMode=mode;pending+=delta;
  if(!dragFrame)dragFrame=requestAnimationFrame(()=>{dragFrame=0;flush()});
 }
 function settleHeader(){
  if(motionFrame)return;
  const target=compactGoal?travel:0;
  if(Math.abs(target-offset)<=.01||reduced.matches){offset=target;paint();return}
  const start=offset,started=performance.now(),duration=clamp(110+Math.abs(target-start)*.30,130,230);
  function frame(now){
   motionFrame=0;
   const t=clamp((now-started)/duration,0,1);
   const end=compactGoal?travel:0;
   offset=clamp(start+(end-start)*(1-Math.pow(1-t,3)),0,travel);paint();
   if(t<1)motionFrame=requestAnimationFrame(frame);
  }
  motionFrame=requestAnimationFrame(frame);
 }
 function canOpen(panel){return compactGoal&&fullyCompact()&&atTop(panel)}
 function selectMode(g,delta){
  // Snapshot top eligibility at input start. Reaching top during this same input
  // (drag, fling or wheel burst) never qualifies; it requires a new downward pull.
  if(!g.mode){
   if(delta>0){g.mode='collapse';compactGoal=true}
   else if(delta<0&&g.canOpen){g.mode='expand';compactGoal=false}
   else g.mode='list';
  }else if(delta>0&&!compactGoal){
   g.upward+=delta;
   if(g.upward>=REVERSE_SLOP){
    flush();g.mode='collapse';compactGoal=true;
   }
   // Do not move the header on a short upward tremor while explicitly opening.
   else return false;
  }else if(delta<0)g.upward=0;
  return true;
 }
 // Recent, ordered finger samples — unlike a single last-delta estimate, these
 // keep release speed stable while avoiding old velocity after a held finger.
 function sample(g,y,now){
  const prev=g.samples.at(-1);
  const direction=prev&&Math.abs(prev.y-y)>=2?Math.sign(prev.y-y):0;
  if(!prev||now-prev.t>105)g.samples=[{y,t:now}];
  else{
   if(direction&&g.sampleDirection&&direction!==g.sampleDirection)g.samples=[prev];
   g.samples.push({y,t:now});
   while(g.samples.length>2&&now-g.samples[0].t>90)g.samples.shift();
  }
  if(direction)g.sampleDirection=direction;
  g.lastY=y;
 }
 function releaseVelocity(g,now){
  const last=g.samples.at(-1),first=g.samples[0];
  if(!last||last===first||last.t-first.t<=0||now-last.t>=105)return 0;
  const age=Math.max(0,now-last.t);
  const speed=(first.y-last.y)/(last.t-first.t);
  return clamp(speed,-MAX_SPEED,MAX_SPEED)*clamp(1-Math.max(0,age-24)/81,0,1);
 }
 function glide(panel,velocity,mode){
  if(reduced.matches||Math.abs(velocity)<.12||(!compactGoal&&velocity>0)){settleHeader();return}
  let last=performance.now(),elapsed=0,v=clamp(velocity,-MAX_SPEED,MAX_SPEED),carry=0;
  const direction=Math.sign(v);
  function frame(now){
   motionFrame=0;
   if(panel!==panels[tab]||now-last>120){settleHeader();return}
   const dt=clamp(now-last,1,64);last=now;elapsed+=dt;
   const decay=Math.exp(-dt/GLIDE_TAU);
   // Integral of the continuous exponential: almost identical travel at 60/90/120 Hz.
   const distance=v*GLIDE_TAU*(1-decay)+carry;
   v*=decay;
   let moved=0;
   if(Math.sign(distance)===direction)moved=consume(panel,distance,mode);
   // Browser scrollTop may be rounded to CSS pixels. Carry only the fractional
   // residual, never bank blocked distance at a list boundary.
   carry=clamp(distance-moved,-1,1);
   const blocked=Math.abs(distance)>=1&&Math.abs(moved)<.01&&Math.sign(distance)===direction;
   if(!blocked&&elapsed<MAX_GLIDE&&Math.abs(v)>.04)motionFrame=requestAnimationFrame(frame);
   else settleHeader();
  }
  motionFrame=requestAnimationFrame(frame);
 }
 function eligible(target){
  if(!target?.closest||target.closest(excluded))return false;
  const input=target.closest('input');
  if(input&& (input!==search||document.activeElement===search))return false;
  return root.contains(target)||hero.contains(target)||normal.contains(target)||top.contains(target)||
    target===host||target===document.body||Boolean(target.closest(floating));
 }
 function mustRoute(panel,target){
  // Native scrolling owns an ordinary compact list (including its hardware
  // momentum). Fixed surfaces/rails and the top-edge transition share this router.
  return !fullyCompact()||atTop(panel)||!panel.contains(target)||Boolean(target.closest(rails));
 }
 function nativeCollapse(delta){
  // Browser already owns this event: never add its scrollTop delta again.
  if(delta>0&&!fullyCompact()){
   compactGoal=true;
   settleHeader();
  }
 }
 document.addEventListener('touchstart',e=>{
  ignoreClickUntil=0;
  flush();stopMotion();gesture=null;
  if(e.touches.length!==1||!eligible(e.target)){settleHeader();return}
  const panel=panels[tab],p=e.touches[0],now=performance.now();
  const route=mustRoute(panel,e.target);
  // A touch on a separate rail/toolbar may not naturally interrupt native list
  // momentum. Stop at its current position before attempting a routed gesture.
  if(route&&!atTop(panel)&&typeof panel.scrollTo==='function')panel.scrollTo({top:panel.scrollTop,behavior:'instant'});
  gesture={panel,route,canOpen:canOpen(panel),x:p.clientX,y:p.clientY,lastY:p.clientY,
   samples:[{y:p.clientY,t:now}],mode:null,axis:null,upward:0,owned:false};
 },{passive:true,capture:true});
 document.addEventListener('touchmove',e=>{
  const g=gesture;
  if(!g)return;
  if(e.touches.length!==1){flush();gesture=null;settleHeader();return}
  const p=e.touches[0],dx=p.clientX-g.x,dy=p.clientY-g.y,now=performance.now();
  if(!g.axis){
   if(Math.hypot(dx,dy)<AXIS_SLOP)return;
   if(Math.abs(dx)>Math.abs(dy)*1.12){gesture=null;settleHeader();return}
   if(Math.abs(dy)<=Math.abs(dx)*1.12&&Math.hypot(dx,dy)<18)return;
   if(Math.abs(dy)<=Math.abs(dx)){gesture=null;settleHeader();return}
   g.axis='y';
  }
  const delta=g.lastY-p.clientY;
  sample(g,p.clientY,now);
  if(!g.route){gesture=null;settleHeader();return}
  if(!e.cancelable){flush();gesture=null;nativeCollapse(delta);settleHeader();return}
  e.preventDefault();g.owned=true;
  if(selectMode(g,delta))queue(g.panel,delta,g.mode);
 },{passive:false,capture:true});
 function end(e,canceled=false){
  const g=gesture;gesture=null;
  if(!g)return;
  if(!g.owned){settleHeader();return}
  ignoreClickUntil=performance.now()+350;
  const now=performance.now();
  if(!canceled&&e.changedTouches?.length===1){
   const y=e.changedTouches[0].clientY,delta=g.lastY-y;
   if(Math.abs(delta)>.01){
    sample(g,y,now);
    if(selectMode(g,delta))queue(g.panel,delta,g.mode);
   }
  }
  flush();
  if(canceled)settleHeader();
  else glide(g.panel,releaseVelocity(g,now),g.mode);
 }
 document.addEventListener('touchend',e=>end(e),{passive:true,capture:true});
 document.addEventListener('touchcancel',e=>end(e,true),{passive:true,capture:true});
 document.addEventListener('click',e=>{
  if(e.detail!==0&&performance.now()<ignoreClickUntil&&eligible(e.target)){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
 document.addEventListener('wheel',e=>{
  if(!eligible(e.target)||Math.abs(e.deltaX)>=Math.abs(e.deltaY)||e.ctrlKey)return;
  const panel=panels[tab],delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?Math.max(1,panel.clientHeight):1);
  if(!delta)return;
  if(!wheelSession||wheelSession.panel!==panel){
   flush();stopMotion();
   wheelSession={panel,canOpen:canOpen(panel),mode:null,upward:0};
  }
  const g=wheelSession;
  // A native wheel burst that has reached the top is still the same input.
  // Keep its initial permission even as the active scrollTop changes.
  if(wheelTimer)clearTimeout(wheelTimer);
  wheelTimer=setTimeout(()=>{wheelTimer=0;wheelSession=null;settleHeader()},160);
  if(!e.cancelable){nativeCollapse(delta);return}
  if(!mustRoute(panel,e.target))return;
  stopFrames();
  e.preventDefault();
  if(selectMode(g,delta))consume(panel,delta,g.mode);
 },{passive:false,capture:true});
 Object.values(panels).forEach(panel=>panel.addEventListener('scroll',()=>{
  if(panel===panels[tab])syncNativeList();
 },{passive:true}));
 // Changing tabs preserves the semantic endpoint and each native scroll position.
 window.storeSyncVerticalHeader=()=>{flush();gesture=null;stopMotion();settleHeader();syncNativeList();scheduleMeasure()};
 window.addEventListener('resize',scheduleMeasure,{passive:true});
 window.addEventListener('orientationchange',scheduleMeasure,{passive:true});
 if(window.visualViewport)window.visualViewport.addEventListener('resize',scheduleMeasure,{passive:true});
 if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(scheduleMeasure);
  observer.observe(hero);observer.observe(top);observer.observe(normal);
 }
 function interrupt(){flush();gesture=null;stopMotion();settleHeader()}
 document.addEventListener('visibilitychange',()=>{if(document.hidden){flush();gesture=null;stopMotion();offset=compactGoal?travel:0;paint()}});
 reduced.addEventListener?.('change',interrupt);
 compactSearch.addEventListener('click',()=>{flush();stopMotion();settleHeader();searchMode=true;control(true);search.focus()});
 search.addEventListener('focus',()=>{clearTimeout(blurTimer);searchMode=true;control(paintedBlend>=.5)});
 search.addEventListener('blur',()=>{
  clearTimeout(blurTimer);
  blurTimer=setTimeout(()=>{if(document.activeElement!==search){searchMode=false;control(paintedBlend>=.5)}},100);
 });
 // Initial synchronous measurement avoids a visible one-frame geometry jump.
 measure();
})();
let voucherCatalogFlight=null;
window.imamstoreRefreshVoucherCatalog=loadStoreVouchers;
loadStoreVouchers();
setInterval(()=>{render()},300000);
const num=x=>Number(x)||0;
const regularPrice=p=>{
 const normal=num(p.harga?.normal),promo=num(p.harga?.promo);
 return window.imamstorePromoPricing.promotionalRegular(normal,promo,p?.promoRule);
};
const flashIsActive=(p,now=Date.now())=>{
 const f=p?.flashSale;
 if(!f||f.enabled!==true)return false;
 const start=Date.parse(f.startAt||""),end=Date.parse(f.endAt||"");
 const special=Number(f.price);
 return Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&Number.isFinite(special)&&special>0&&special<regularPrice(p);
};
const price=p=>flashIsActive(p)?Number(p.flashSale.price):regularPrice(p);
const normal=p=>num(p.harga?.normal);
const sold=p=>num(stats.get(String(p.id))?.terjual ?? p.terjual);
// Samakan resolusi foto dengan index utama yang berada di root domain.
function productImageUrl(value){
 const raw=String(value||'').trim();
 if(!raw)return '/images/no-image.png';
 if(/^(https?:)?\/\//i.test(raw))return raw.startsWith('//')?'https:'+raw:raw;
 if(/^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,/i.test(raw))return raw;
 if(/^(?:javascript|data|blob|file):/i.test(raw))return '/images/no-image.png';
 try{return new URL(raw,location.origin+'/').href}
 catch{return '/images/no-image.png'}
}

const active=p=>p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&p.hidden!==true&&p.public!==false&&
 !['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&
 !['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());
const normalize=p=>({...p,harga:p.harga||{},varian:Array.isArray(p.varian)?p.varian:[]});
// Katalog dari CMS adalah sumber live; produk baru CMS harus terlihat di depan,
// sementara urutan seluruh produk dasar yang sudah ada tetap dipertahankan.
const cmsProductTime=window.ImamStoreCatalogSearch.cmsProductTime;
function merge(seed,docs){
 const map=new Map(seed.map(p=>[String(p.id),normalize(p)])),newCms=[];
 docs.forEach((value,id)=>{
  if(!value||typeof value!=='object')return;
  const key=String(value.id??id).trim();
  if(!key)return;
  const normalized=normalize({...map.get(key),...value,id:key});
  if(map.has(key))map.set(key,normalized);
  else newCms.push(normalized);
 });
 newCms.sort((a,b)=>cmsProductTime(b)-cmsProductTime(a));
 return [...newCms,...map.values()].filter(active);
}
const catalogHealth={seed:0,cms:0,cmsNew:0,visible:0,seedError:'',cmsError:'',updatedAt:''};
window.imamstoreCatalogHealth=()=>({...catalogHealth});
const stats=new Map();
function formatStoreCompact(value){
 const n=Number(value);
 if(!Number.isFinite(n)||n<0)return '—';
 if(n<1000)return Math.floor(n).toLocaleString('id-ID');
 const units=n>=1e9?['M',1e9]:n>=1e6?['JT',1e6]:['RB',1000];
 const scaled=n/units[1];
 const rounded=scaled>=10?Math.floor(scaled):Math.floor(scaled*10)/10;
 return rounded.toLocaleString('id-ID',{maximumFractionDigits:1})+units[0]+(scaled>rounded?'+':'');
}
function refreshStoreSold(){
 const total=products.reduce((sum,p)=>{
  const st=stats.get(String(p.id))||{};
  const value=Number(st.terjual??p.terjual);
  return sum+(Number.isFinite(value)&&value>0?value:0);
 },0);
 $('storeSoldTotal').textContent=formatStoreCompact(total);
}

// Format jumlah produk terjual: 999, 1rb, 1,1rb, ... 9,9rb, 10rb+.
// Tidak membulatkan ke atas: 1.099 tetap 1rb, 1.199 menjadi 1,1rb.
function formatProductSales(value){
 const n=Math.floor(Number(value));
 if(!Number.isFinite(n)||n<0)return '—';
 if(n<1000)return n.toLocaleString('id-ID');
 if(n>=10000)return '10rb+';
 const thousands=Math.floor(n/1000);
 const tenths=Math.floor((n%1000)/100);
 return String(thousands)+(tenths?','+tenths:'')+'rb';
}
window.imamstoreFormatSold=formatProductSales;
function fmt(n){const x=Number(n);if(!Number.isFinite(x)||x<0)return '—';return x>=1000000?(x/1000000).toLocaleString('id-ID',{maximumFractionDigits:1})+'jt':x>=10000?(x/1000).toLocaleString('id-ID',{maximumFractionDigits:1})+'rb':x.toLocaleString('id-ID')}
function featureCandidates(p){
 const src=p.specifications??p.spesifikasi??p.fitur??p.features, result=[];
 const add=(k,v)=>{
  if(Array.isArray(v))v=v.filter(x=>typeof x==='string'||typeof x==='number').join(', ');
  if(typeof v!=='string'&&typeof v!=='number')return;
  const value=String(v).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
  const label=(k?String(k).replace(/[_-]/g,' ')+': ':'')+value;
  if(value&&label.length>=3&&label.length<=85&&!/^(nama|sku|kode|harga|brand|model|id|_)/i.test(label))result.push(label);
 };
 if(Array.isArray(src))src.forEach(x=>{
  if(typeof x==='string'||typeof x==='number')add('',x);
  else if(x&&typeof x==='object'){
   const k=x.label??x.nama??x.name??x.key, v=x.value??x.nilai??x.isi??x.text;
   if(k!=null&&v!=null)add(k,v);
   else Object.entries(x).forEach(([key,value])=>add(key,value));
  }
 });
 else if(src&&typeof src==='object')Object.entries(src).forEach(([k,v])=>add(k,v));
 else if(typeof src==='string')src.split(/[;\n]/).forEach(v=>add('',v));
 return [...new Set(result)];
}
function feature(p){
 const parts=featureCandidates(p);if(!parts.length)return '';
 let hash=0;for(const c of String(p.id))hash=(hash*31+c.charCodeAt(0))>>>0;
 return parts[(Math.floor(Date.now()/300000)+hash)%parts.length];
}
let activeVouchers=[];
function validVoucher(v){
 if(!v||!v.id||!v.name)return false;
 if(v.expired&&new Date(v.expired+'T23:59:59.999+07:00').getTime()<Date.now())return false;
 return true;
}
/* R80: one fresh catalogue loader, shared by Store, voucher sheet and checkout. */
function loadStoreVouchers(){
 if(voucherCatalogFlight)return voucherCatalogFlight;
 voucherCatalogFlight=fetchStoreVoucherCatalog().finally(()=>{voucherCatalogFlight=null});
 return voucherCatalogFlight;
}
async function fetchStoreVoucherCatalog(){
 const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),8000);
 try{
  /* R35_CATALOG_STORE: public catalog is generated from the same policies as checkout. */
  const response=await fetch('/.netlify/functions/voucher-cms',{cache:'no-store',signal:controller.signal});
  if(!response.ok)throw new Error('VOUCHER_CATALOG_UNAVAILABLE');
  const result=await response.json();
  if(result.success!==true||!Array.isArray(result.vouchers))throw new Error('VOUCHER_CATALOG_UNAVAILABLE');
  const codes=new Set();
  for(const v of result.vouchers){
   if(!v||!(/^[A-Z0-9_]{3,40}$/.test(v.code))||codes.has(v.code)||typeof v.name!=='string'||!v.name.trim()||
      !['product_fixed','product_percent','store_fixed','store_percent','shipping_fixed'].includes(v.type)||
      !Number.isSafeInteger(v.discount)||v.discount<=0||!Number.isSafeInteger(v.minimumSubtotal)||v.minimumSubtotal<0)
    throw new Error('VOUCHER_CATALOG_INVALID');
   codes.add(v.code);
  }
  if(JSON.stringify(window.imamstoreVoucherCatalog)===JSON.stringify(result.vouchers))return {ok:true,changed:false};
  const data=result.vouchers.map(v=>({id:v.code,name:v.name,description:v.description||'',
   type:v.type,discount:v.discount,min:v.minimumSubtotal,maxDiscount:v.maxDiscount,
   expired:v.expiresOn,audience:v.audience||'public',limit:'Maks. '+v.maxUsesPerAccount+' kali / akun'}));
  activeVouchers=Array.isArray(data)?data.filter(validVoucher):[];
  const section=$('voucherSection'),rail=$('storeVouchers');
  window.imamstoreVoucherCatalog=result.vouchers;
  window.dispatchEvent(new CustomEvent('imamstore:voucher-catalog-ready',{detail:{vouchers:result.vouchers}}));
  if(section) section.classList.toggle('hidden',!activeVouchers.length);
  if(rail) rail.innerHTML=activeVouchers.map(v=>`<article class="store-voucher" data-voucher-code="${esc(v.id)}"><i class="fa-solid fa-ticket voucher-icon"></i><div><b>${esc(v.name)}</b><small>${v.audience==='member'?'Eksklusif Member ImamStore · ':v.audience==='follower'?'Khusus Pengikut Toko · ':''}${esc(v.description||'')} · Min. ${money(v.min||0)}</small><small>Berlaku sampai ${esc(v.expired||'sesuai ketentuan')}</small><small>Gunakan saat checkout jika memenuhi syarat</small></div></article>`).join('');
  try{render()}catch(e){console.warn('Voucher Store render:',e)}
  return {ok:true,changed:true};
 }catch(e){
  console.warn('Voucher Store:',e);
  if(!Array.isArray(window.imamstoreVoucherCatalog))$('voucherSection').classList.add('hidden');
  return {ok:false,changed:false};
 }finally{clearTimeout(deadline)}
}

function activeFlashProducts(){
 const now=Date.now();
 return products.filter(p=>{
  const f=p.flashSale;
  if(!f||f.enabled!==true)return false;
  const start=Date.parse(f.startAt||""),end=Date.parse(f.endAt||"");
  return Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&flashIsActive(p,now);
 }).sort((a,b)=>Date.parse(a.flashSale.endAt)-Date.parse(b.flashSale.endAt));
}
function flashDuration(ms){
 const secs=Math.max(0,Math.floor(ms/1000));
 const h=Math.floor(secs/3600),m=Math.floor(secs%3600/60),s=secs%60;
 return [h,m,s].map(n=>String(n).padStart(2,"0")).join(":");
}
function flashClockHTML(ms){
 return flashDuration(ms).split(":").map((n,i)=>`${i?'<span>:</span>':''}<b>${n}</b>`).join("");
}
let flashRenderSignature="";
// R69: keep catalogue data/listeners alive, but never mount background product
// grids in a detail document. Restore the normal Store on back/close.
let catalogIsolated=false, pausedScroll=[];
const productRoute=()=>new URLSearchParams(location.search).has('product');
function isolateCatalog(){
 const detail=productRoute();
 if(detail&&!catalogIsolated){
  catalogIsolated=true;
  pausedScroll=[...document.querySelectorAll('#storeContent>.panel')].map(el=>[el,el.scrollTop]);
  for(const id of ['promoGrid','topGrid','homeGrid','allGrid','favoriteGrid','flashSaleRail','flashSaleFullGrid','storeCategoryShelves']){
   const el=$(id);if(el){el.replaceChildren();delete el.dataset.signature;}
  }
  flashRenderSignature='';
 }
 return detail;
}
window.imamstoreSyncCatalogRoute=()=>{
 if(isolateCatalog())return;
 if(catalogIsolated){
  const hasBrowseRestore=!!pendingBrowseScroll;
  catalogIsolated=false;render();
  for(const [el,top] of pausedScroll){
   if(el.id!=='panel-produk'||!hasBrowseRestore)el.scrollTop=top;
  }
  pausedScroll=[];
 }
};
window.addEventListener('popstate',window.imamstoreSyncCatalogRoute);
function renderFlashSale(force=false){
 if(isolateCatalog())return;
 const items=activeFlashProducts();
 const section=$('flashSaleSection'),rail=$('flashSaleRail'),full=$('flashSaleFull');
 // Deep link dari website utama: buka daftar Flash Sale setelah data CMS tersedia.
 if(location.hash==='#flash-sale' && items.length && !full.classList.contains('open')){
  full.classList.add('open');
  full.setAttribute('aria-hidden','false');
  document.body.style.overflow='hidden';
 }

 section.classList.toggle('hidden',!items.length);
 const signature=JSON.stringify(items.map(p=>[p.id,p.nama,p.gambar,p.harga,p.flashSale,p.terjual]));
 if(force||signature!==flashRenderSignature){
  flashRenderSignature=signature;
  rail.innerHTML=items.slice(0,10).map(p=>card(p)).join('');
  $('flashSaleFullGrid').innerHTML=items.map(p=>card(p)).join('');
 }
 const soonest=items.length?Math.min(...items.map(p=>Date.parse(p.flashSale.endAt))):0;
 const html=items.length?flashClockHTML(soonest-Date.now()):'—';
 $('flashSaleClock').innerHTML=html;
 $('flashSaleFullClock').innerHTML=html;
 if(full.classList.contains('open')&&!items.length)closeFlashSale();
}
function closeFlashSale(){
 if(location.hash==='#flash-sale')history.replaceState(null,'',location.pathname+location.search);
 $('flashSaleFull').classList.remove('open');
 $('flashSaleFull').setAttribute('aria-hidden','true');
 document.body.style.overflow='';
}
document.addEventListener('click',e=>{
 if(e.target.closest('#flashSaleMore')){
  renderFlashSale(true);
  $('flashSaleFull').classList.add('open');
  $('flashSaleFull').setAttribute('aria-hidden','false');
  document.body.style.overflow='hidden';
 }
 if(e.target.closest('#flashSaleBack'))closeFlashSale();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('flashSaleFull').classList.contains('open'))closeFlashSale()});
// Card clocks are document-wide, not owned by the Store-only Flash Sale rail.
function flashCardText(endAt,now=Date.now()){
 const left=Date.parse(endAt)-now;
 return left>0?'Berakhir '+flashDuration(left):'Flash Sale berakhir';
}
function syncFlashCards(items,now){
 // Reconcile only cards whose campaign changed (start/end, CMS price or
 // deadline), including cards in detail and cached recommendations.
 const campaigns=new Map(items.map(p=>[String(p.id),p]));
 for(const el of document.querySelectorAll('.product-card.marketplace-card[data-product-id]')){
  const id=el.dataset.productId,live=campaigns.get(id);
  let timer=el.querySelector('[data-flash-end]');
  const mismatch=live
   ? !timer||timer.dataset.flashEnd!==String(live.flashSale.endAt)||timer.dataset.flashPrice!==String(live.flashSale.price)
   : !!timer;
  if(mismatch){
   const latest=live||products.find(p=>String(p.id)===id);
   if(latest){
    const template=document.createElement('template');
    template.innerHTML=card(latest).trim();
    const replacement=template.content.firstElementChild;
    if(replacement){
     replacement.classList.add(...el.classList);
     if(el.dataset.unifiedCard)replacement.dataset.unifiedCard=el.dataset.unifiedCard;
     const focused=document.activeElement===el;
     el.replaceWith(replacement);
     if(focused)replacement.focus({preventScroll:true});
     timer=replacement.querySelector('[data-flash-end]');
    }
   }
  }
  if(timer){
   const value=flashCardText(timer.dataset.flashEnd,now);
   if(timer.textContent!==value)timer.textContent=value;
  }
 }
}
let flashActiveKeys="";
function tickFlashSale(resume=false){
 const items=activeFlashProducts();
 const keys=JSON.stringify(items.map(p=>[String(p.id),p.flashSale.endAt,p.flashSale.price]));
 if(resume||keys!==flashActiveKeys){flashActiveKeys=keys;render();}
 else renderFlashSale();
 // Always run, even when render() and renderFlashSale() exit for ?product.
 syncFlashCards(items,Date.now());
}
setInterval(tickFlashSale,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tickFlashSale(true)});
window.addEventListener('pageshow',e=>{if(e.persisted)tickFlashSale(true)});

window.imamstoreOriginalCardRenderer=card;
function card(p){
 const h=price(p),n=normal(p),disc=n>h&&h>0?Math.round((1-h/n)*100):0;
 const st=stats.get(String(p.id))||{};
 const count=Number(st.ratingCount??p.ratingCount??0);
 const total=Number(st.ratingTotal??p.ratingTotal??0);
 const rating=count>0&&Number.isFinite(total)?(total/count).toFixed(1):'—';
 const sales=st.terjual??p.terjual??0;
 const views=st.views??p.views??p.viewCount;
 const benefit=feature(p);
 const hasVoucher=activeVouchers.some(v=>{const t=String(v.type||"");return t.startsWith("product_")||t.startsWith("store_");});
 const now=Date.now(),isFlash=flashIsActive(p,now);
 return `<a class="product-card marketplace-card" data-product-id="${esc(p.id)}" href="/?product=${encodeURIComponent(String(p.id))}" aria-label="Lihat ${esc(p.nama)}">
 ${disc?`<span class="marketplace-discount-badge">-${disc}%</span>`:''}
 ${isFlash?`<span class="nine-flash-label"><span class="flash-card-title"><i class="fa-solid fa-bolt" aria-hidden="true"></i> FLASH SALE</span><span class="flash-card-timer" data-flash-end="${esc(p.flashSale.endAt)}" data-flash-price="${esc(p.flashSale.price)}">${flashCardText(p.flashSale.endAt,now)}</span></span>`:'' }
 <div class="marketplace-image-wrap"><img src="${esc(productImageUrl(p.gambar||''))}" alt="${esc(p.nama)}" loading="lazy"></div>
 <div class="product-card-body">
 <h3 class="marketplace-product-name">${esc(p.nama)}</h3>
 <div class="marketplace-price">${money(h)}${disc?`<span class="marketplace-price-old">${money(n)}</span>`:''}</div>
 <div class="product-labels">${hasVoucher?'<span class="product-voucher-label"><i class="fa-solid fa-ticket"></i> Voucher</span>':''}${benefit?`<span class="product-feature">${esc(benefit)}</span>`:''}</div>
 <div class="product-meta"><span class="product-rating"><span class="rating-star" aria-hidden="true">★</span> ${rating}</span><span class="meta-sep">|</span><span class="meta-number">${formatProductSales(sales)} terjual</span><span class="meta-sep">|</span><span class="meta-number"><i class="fa-regular fa-eye"></i> ${views==null?'—':fmt(views)}</span></div>
 </div></a>`;
}
function rank(list,mode){
 let a=[...list];
 if(mode==='terbaru'){
  // Produk CMS terbaru lebih dulu; untuk produk dasar tanpa tanggal,
  // pertahankan perilaku 'terbaru' lama (urutan kebalikan katalog dasar).
  const index=new Map(products.map((p,i)=>[String(p.id),i]));
  a.sort((x,y)=>{
   const tx=cmsProductTime(x),ty=cmsProductTime(y);
   if(tx!==ty)return ty-tx;
   return (index.get(String(y.id))??0)-(index.get(String(x.id))??0);
  });
 }
 if(mode==='terlaris')a.sort((x,y)=>sold(y)-sold(x));
 if(mode==='promo')a.sort((x,y)=>((normal(y)-price(y))/Math.max(1,normal(y)))-((normal(x)-price(x))/Math.max(1,normal(x))));
 if(mode==='murah')a.sort((x,y)=>price(x)-price(y));
 if(mode==='mahal')a.sort((x,y)=>price(y)-price(x));
 return a;
}
function paint(id,items){$(id).innerHTML=items.length?items.map(card).join(''):'<p class="empty">Belum ada produk.</p>'}
function favoriteIds(){return window.imamstoreWishlist?.ids()||[];}
function renderFavorites(){
 if(isolateCatalog())return;
 const ids=favoriteIds(),index=new Map(products.map(p=>[String(p.id),p]));
 const items=ids.map(id=>index.get(id)).filter(Boolean);
 const grid=$('favoriteGrid');if(!grid)return;
 const signature=JSON.stringify(items.map(p=>[p.id,p.nama,p.gambar,p.harga,p.flashSale,p.terjual,p.views,stats.get(String(p.id))]));
 if(grid.dataset.signature!==signature){
  grid.dataset.signature=signature;
  grid.innerHTML=items.map(p=>`<div class="favorite-item">${card(p)}<button type="button" class="favorite-remove" data-favorite-toggle="${esc(p.id)}" aria-label="Hapus ${esc(p.nama)} dari favorit" title="Hapus dari favorit"><i class="fa-solid fa-heart" aria-hidden="true"></i></button></div>`).join('');
 }
 const state=window.imamstoreWishlist?.status()||{mode:'initializing',ready:false,migrating:false,error:''};
 const note=document.querySelector('#panel-favorit .favorite-note');
 if(note)note.textContent=state.mode==='account'
  ? (state.migrating?'Menggabungkan favorit dari browser ke akun Firebase…':state.error||'Favorit tersimpan otomatis pada akun anda .')
  :state.mode==='guest'?'Favorit sementara tersimpan di browser ini. Login agar tersinkron ke akun.':'Menyiapkan daftar favorit…';
 $('favoriteCount').textContent=!state.ready?'Memuat…':items.length+' produk';
 $('favoriteEmpty').textContent=state.mode==='account'&&!state.ready
  ?'Favorit akun sedang dimuat…'
  :'Belum ada produk favorit. Buka detail produk dan tekan ikon hati untuk menyimpannya.';
 $('favoriteEmpty').classList.toggle('hidden',items.length!==0);
}
document.addEventListener('nine:wishliststate',renderFavorites);
// R73.2 single search implementation, shared with AINEX.
const {normalize:searchNormalize,matches:searchMatches,relevance:searchRelevance,context:searchContext}=window.ImamStoreCatalogSearch;
// Smart Search Pro 2B: satu API pencarian dari katalog aktif (seed + CMS),
// memakai pencocokan/ranking, foto, dan harga yang sama dengan kartu ImamStore.
window.imamstoreSmartSearchData=Object.freeze({
 find(text,limit=8){
  const needle=searchNormalize(text);
  if(needle.length<2)return [];
  const max=Math.max(1,Math.min(12,Number(limit)||8));
  return window.ImamStoreCatalogSearch.find(products,storeCategories,needle,max)
   .map(p=>({
    id:String(p.id),
    name:String(p.nama||''),
    sku:String(p.sku||p.kode||''),
    image:productImageUrl(p.gambar),
    price:Number(price(p))
   }));
 }
});
// A single selection model for ordinary catalogue, category, brand and text search.
function cancelSearchGrid(){
 clearTimeout(searchGridTimer);searchGridTimer=0;
}
function setProductSort(mode){
 sort=mode;
 document.querySelectorAll('.sort').forEach(x=>x.classList.toggle('active',x.dataset.sort===sort));
}
function beginProductBrowse(kind,value){
 cancelSearchGrid();
 if(productBrowse.kind==='all'){
  savedCatalogue={sort,scrollTop:pendingBrowseScroll?.top??$('panel-produk').scrollTop};
 }
 productBrowse={kind,value};
 pendingBrowseScroll={top:0,deferred:false};
}
function endProductBrowse(deferred=false){
 cancelSearchGrid();
 if(productBrowse.kind==='all')return false;
 const saved=savedCatalogue;
 productBrowse={kind:'all',value:''};savedCatalogue=null;
 $('search').value='';
 sort=saved?.sort||'populer';
 // Keep the departing grid and its sort indicator intact until the transition finishes.
 pendingBrowseScroll={top:saved?.scrollTop??0,deferred};
 return true;
}
function flushProductBrowse(){
 if(!pendingBrowseScroll)return;
 cancelSearchGrid();
 pendingBrowseScroll.deferred=false;
 renderProductResults();
}
function reconcileBrowseCategory(fromCache){
 if(productBrowse.kind!=='category')return;
 const category=storeCategories.find(c=>c.id===productBrowse.value&&c.active!==false);
 if(category){
  if($('search').value!==(category.name||''))$('search').value=category.name||'';
  return;
 }
 if(!fromCache)endProductBrowse();
}
function openStoreFilter(type,value){
 if(type!=='category'&&type!=='brand')return;
 const category=type==='category'?storeCategories.find(c=>c.id===value&&c.active!==false):null;
 if(type==='category'&&!category)return;
 if(!value)return;
 beginProductBrowse(type,value);
 $('search').value=category?category.name||'':value;
 setProductSort('populer');
 renderProductResults();
 changeTab('produk','results');
}
function openProductCatalogue(mode='populer'){
 cancelSearchGrid();
 productBrowse={kind:'all',value:''};savedCatalogue=null;
 $('search').value='';
 setProductSort(mode);
 pendingBrowseScroll={top:0,deferred:false};
 renderProductResults();
 changeTab('produk','results');
}
// Logo brand di root utama /assets/brands/.
// Jika nama file berbeda dari nama brand, dapat dipetakan tanpa menyentuh filter:
// window.IMAMSTORE_BRAND_LOGOS = {'NINE LUXIMOS': 'luximos-logo.webp'};
const brandLogoResolved=new Map();
function brandLogoCandidates(brand){
 const name=String(brand||'').trim();
 const slug=name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const bare=slug.replace(/^nine-/,'');
 const external=window.IMAMSTORE_BRAND_LOGOS||{};
 const mapped=external[name]||external[name.toUpperCase()]||external[slug];
 const filenames=[];
 if(typeof mapped==='string'&&mapped.trim())filenames.push(mapped.trim());
 // Nama lazim di folder brand. Tiap alternatif hanya dicoba bila file sebelumnya gagal.
 for(const base of [...new Set([slug,slug.replace(/-/g,'_'),bare,name])]){
  if(!base)continue;
  for(const ext of ['png','webp','svg'])filenames.push(base+'.'+ext);
 }
 const seen=new Set();
 return filenames.map(file=>{
  const cleaned=file.replace(/^\/?assets\/brands\//i,'').replace(/^\/+/, '');
  return '/assets/brands/'+cleaned.split('/').map(encodeURIComponent).join('/');
 }).filter(url=>{if(seen.has(url))return false;seen.add(url);return true});
}
(function installBrandLogoFallback(){
 const host=$('categoryChips');
 if(!host||host.dataset.logoFallbackInstalled)return;
 host.dataset.logoFallbackInstalled='true';
 host.addEventListener('load',event=>{
  const img=event.target;
  if(!img?.matches?.('.store-brand-logo'))return;
  brandLogoResolved.set(img.dataset.brandName,img.getAttribute('src'));
  img.hidden=false;
  const fallback=img.parentElement?.querySelector('.store-brand-logo-fallback');
  if(fallback)fallback.hidden=true;
 },true);
 host.addEventListener('error',event=>{
  const img=event.target;
  if(!img?.matches?.('.store-brand-logo'))return;
  const name=img.dataset.brandName,paths=brandLogoCandidates(name);
  const next=Number(img.dataset.brandAttempt||0)+1;
  if(next<paths.length){img.dataset.brandAttempt=String(next);img.src=paths[next];return;}
  img.hidden=true;
  const fallback=img.parentElement?.querySelector('.store-brand-logo-fallback');
  if(fallback)fallback.hidden=false;
  brandLogoResolved.set(name,'');
 },true);
})();
// Hanya daftar produk yang perlu dihitung ulang ketika kata pencarian berubah.
// Render area promo, kategori, beranda dan favorit tetap pada jalur render penuh.
function renderProductResults(){
 if(isolateCatalog()||pendingBrowseScroll?.deferred)return;
 const {kind,value}=productBrowse;
 const needle=searchNormalize(kind==='search'?value:'');
 const searchCtx=searchContext(needle,storeCategories);
 const filtered=products.filter(p=>{
  if(kind==='category'&&!(Array.isArray(p.storeCategories)&&p.storeCategories.includes(value)))return false;
  if(kind==='brand'&&String(p.brand||'').toLowerCase()!==value.toLowerCase())return false;
  return searchMatches(p,needle,storeCategories,searchCtx);
 });
 const ordered=rank(filtered,sort);
 if(needle&&sort==='populer'){
  ordered.sort((a,b)=>searchRelevance(b,needle,storeCategories,searchCtx)-searchRelevance(a,needle,storeCategories,searchCtx));
 }
 $('allGrid').innerHTML=ordered.length?ordered.map(card).join(''):'';
 $('productCount').textContent=filtered.length+' produk';
 $('storeProductCount').textContent=products.length;
 $('empty').classList.toggle('hidden',filtered.length!==0);
 if(pendingBrowseScroll){
  const {top}=pendingBrowseScroll;pendingBrowseScroll=null;
  setProductSort(sort);
  $('panel-produk').scrollTop=top;
  window.imamstoreRefreshScrollTop?.();
 }
}
function render(){
 if(isolateCatalog()){ $('storeProductCount').textContent=products.length;refreshStoreSold();return; }
 const discounted=rank(products.filter(p=>normal(p)>price(p)&&price(p)>0),'promo');
 renderFlashSale();
 paint('promoGrid',discounted.slice(0,4));paint('topGrid',rank(products,'terlaris').slice(0,4));paint('homeGrid',products.slice(0,8));
 renderProductResults();
 renderFavorites();
 refreshStoreSold();
 const enabled=storeCategories.filter(c=>c.active!==false);
 $('categoryList').innerHTML=enabled.map(c=>{
  const count=products.filter(p=>Array.isArray(p.storeCategories)&&p.storeCategories.includes(c.id)).length;
  return `<button class="category" data-store-category="${esc(c.id)}"><span class="cat-icon"><i class="fa-solid fa-tags"></i></span><span class="cat-name">${esc(c.name)}</span><span class="count">${count}</span><i class="fa-solid fa-chevron-right" style="color:var(--ist-muted,#aaa)"></i></button>`;
 }).join('')||'<p class="empty">Kategori Store belum tersedia.</p>';
 const brands=new Map();
 products.forEach(p=>{const v=String(p.brand||'').trim();if(v)brands.set(v,(brands.get(v)||0)+1)});
 const brandRows=[...brands].sort((a,b)=>b[1]-a[1]).slice(0,20);
 const brandHost=$('categoryChips');
 const brandSignature=JSON.stringify(brandRows);
 // Hindari membuat ulang gambar/scroll saat render dipicu timer atau statistik produk.
 if(brandHost.dataset.brandSignature!==brandSignature){
  brandHost.dataset.brandSignature=brandSignature;
  brandHost.classList.add('store-brand-logos');
  brandHost.innerHTML=brandRows.map(([k,n])=>{
   const candidates=brandLogoCandidates(k);
   const src=brandLogoResolved.get(k)||candidates[0];
   const index=Math.max(0,candidates.indexOf(src));
   const savedAsMissing=brandLogoResolved.get(k)==='';
   return `<button type="button" class="chip store-brand-logo-card" data-store-brand="${esc(k)}" aria-label="Lihat ${esc(n)} produk ${esc(k)}" title="${esc(k)}">`
    +`<span class="store-brand-logo-wrap"><img class="store-brand-logo" data-brand-name="${esc(k)}" data-brand-attempt="${index}" src="${esc(src)}" alt="Logo ${esc(k)}" loading="lazy" decoding="async" ${savedAsMissing?'hidden':''}>`
    +`<span class="store-brand-logo-fallback" ${savedAsMissing?'':'hidden'}>${esc(k)}</span></span>`
    +`<span class="store-brand-product-count">${n} Produk</span></button>`;
  }).join('');
 }
 const shelves=$('storeCategoryShelves');
 // Jangan rebuild rail saat scroll/sentuh berlangsung: render dipanggil oleh statistik dan timer.
 // Voucher catalog and product specifications arrive asynchronously. Include them in the shelf render fingerprint.
 const shelfVoucherBadge=activeVouchers.some(v=>{const t=String(v.type||'');return t.startsWith('product_')||t.startsWith('store_');});
 const signature=JSON.stringify([shelfVoucherBadge,enabled.map(c=>[c.id,c.name,products.filter(p=>Array.isArray(p.storeCategories)&&p.storeCategories.includes(c.id)).map(p=>[p.id,p.nama,p.gambar,p.harga,p.terjual,p.active,featureCandidates(p)])])]);
 if(shelves.dataset.signature!==signature){
  // Preserve carousel position when asynchronous data causes a legitimate redraw.
  const shelfScroll=new Map([...shelves.querySelectorAll('.section')].map(section=>{
   const id=section.querySelector('[data-store-category]')?.getAttribute('data-store-category');
   const rail=section.querySelector('.store-category-rail');
   return [id,rail?.scrollLeft||0];
  }));
  shelves.dataset.signature=signature;
  shelves.innerHTML=enabled.map(c=>{
   const items=products.filter(p=>Array.isArray(p.storeCategories)&&p.storeCategories.includes(c.id));
   if(!items.length)return '';
   return `<div class="section" data-appearance-category="${esc(c.id)}"><div class="store-category-banner" data-store-category-banner hidden></div><div class="section-head"><h2>${esc(c.name)}</h2><button class="more" data-store-category="${esc(c.id)}">Lihat Semua ›</button></div><div class="store-category-rail" data-horizontal-scroll>${items.map(card).join('')}<button class="store-category-more" data-store-category="${esc(c.id)}"><i class="fa-solid fa-arrow-right"></i><span>Lihat Semua</span></button></div></div>`;
  }).join('');
  shelves.querySelectorAll('.section').forEach(section=>{
   const id=section.querySelector('[data-store-category]')?.getAttribute('data-store-category');
   const rail=section.querySelector('.store-category-rail');
   if(id&&rail&&shelfScroll.has(id))rail.scrollLeft=shelfScroll.get(id);
  });
  document.dispatchEvent(new Event('imamstore:appearance-shelves'));
 }
}

// R82: one navigation controller for header taps, programmatic navigation and swipes.
// Each existing panel remains its own native scroll container.
const storeTabNavigation=(()=>{
 const root=$('storeContent'),dock=$('storeFilterDock'),order=['toko','produk','kategori','favorit'];
 const panels=order.map(t=>$('panel-'+t));
 const navs=[...document.querySelectorAll('.tabs,.store-compact-tabs')];
 const indicators=navs.map(n=>n.querySelector('.store-tab-indicator'));
 const buttons=navs.flatMap(n=>[...n.querySelectorAll('[data-tab]')]);
 const excluded='input,textarea,select,[contenteditable],.store-vouchers,.chips,.sortbar,[data-horizontal-scroll],#whOriginDropdown';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const ease='cubic-bezier(.22,.72,.22,1)';
 let position=order.indexOf(tab),range='',flight=null,gesture=null,dragFrame=0,ignoreClickUntil=0;
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 const panelTransform=(i,p)=>`translate3d(${(i-p)*100}%,0,0)`;
 const indicatorTransform=p=>`translate3d(${p*100}%,0,0)`;
 function syncSelection(){
  const current=order.indexOf(tab);
  buttons.forEach(b=>{
   const selected=b.dataset.tab===tab;
   b.classList.toggle('active',selected);
   b.setAttribute('aria-pressed',String(selected));
  });
  panels.forEach((p,i)=>{
   p.classList.toggle('active',i===current);
   p.inert=i!==current;
  });
  dock.inert=current!==1;
 }
 function setActive(index){
  if(order[index]===tab)return;
  if(tab==='produk'){
   endProductBrowse(true);
   if(document.activeElement===$('search'))$('search').blur();
  }
  if(order[index]==='produk')flushProductBrowse();
  tab=order[index];
  syncSelection();
  window.storeSyncVerticalHeader?.();
  window.imamstoreRefreshScrollTop?.();
 }
 function showRange(a,b){
  const lo=clamp(Math.floor(Math.min(a,b)),0,order.length-1);
  const hi=clamp(Math.ceil(Math.max(a,b)),0,order.length-1);
  const active=order.indexOf(tab),key=lo+':'+hi+':'+active;
  if(range===key)return;
  range=key;
  root.classList.add('swiping');
  panels.forEach((p,i)=>p.classList.toggle('swipe-peer',i>=lo&&i<=hi&&i!==active));
  dock.hidden=!(active===1||lo<=1&&hi>=1);
 }
 function paint(p){
  position=clamp(p,0,order.length-1);
  panels.forEach((el,i)=>{el.style.transform=panelTransform(i,position)});
  if(!dock.hidden)dock.style.transform=panelTransform(1,position);
  indicators.forEach(el=>{el.style.transform=indicatorTransform(position)});
 }
 function clearDragFrame(){
  if(dragFrame){cancelAnimationFrame(dragFrame);dragFrame=0}
 }
 // Sample the current compositor position only when interrupted, never on each frame.
 function stopFlight(){
  if(!flight)return position;
  const f=flight;flight=null;
  clearTimeout(f.timer);
  let p=f.from;
  try{
   const matrix=new DOMMatrixReadOnly(getComputedStyle(panels[f.anchor]).transform);
   if(root.clientWidth)p=f.anchor-matrix.m41/root.clientWidth;
  }catch{}
  f.animations.forEach(a=>a.cancel());
  position=clamp(p,0,order.length-1);
  paint(position);
  return position;
 }
 function finish(){
  clearDragFrame();
  if(flight){const f=flight;flight=null;clearTimeout(f.timer);f.animations.forEach(a=>a.cancel())}
  position=order.indexOf(tab);
  range='';
  panels.forEach(p=>{p.classList.remove('swipe-peer');p.style.transform=''});
  dock.hidden=tab!=='produk';
  dock.style.transform='';
  indicators.forEach(el=>{el.style.transform=indicatorTransform(position)});
  root.classList.remove('swiping');
  flushProductBrowse();
 }
 function animateTo(destination,duration){
  const from=stopFlight();
  if(reduced.matches||!root.clientWidth||Math.abs(destination-from)<.002||typeof root.animate!=='function'){finish();return}
  showRange(from,destination);
  paint(from);
  const animations=[],options={duration,easing:ease,fill:'both'};
  const anchor=clamp(Math.round(from),0,order.length-1);
  try{
   // All animations begin on the same browser timeline; the filter moves in
   // lockstep with the product panel, not by resizing the header.
   const add=(el,start,end)=>animations.push(el.animate([{transform:start},{transform:end}],options));
   panels.forEach((el,i)=>{
    if(el.classList.contains('active')||el.classList.contains('swipe-peer'))
     add(el,panelTransform(i,from),panelTransform(i,destination));
   });
   if(!dock.hidden)add(dock,panelTransform(1,from),panelTransform(1,destination));
   indicators.forEach(el=>add(el,indicatorTransform(from),indicatorTransform(destination)));
   const f={from,anchor,animations,timer:0};
   flight=f;
   const complete=()=>{if(flight===f)finish()};
   f.timer=setTimeout(complete,duration+100);
   animations[0].finished.then(complete,()=>{});
  }catch{
   animations.forEach(a=>a.cancel());finish();
  }
 }
 function go(t,intent='programmatic'){
  const next=order.indexOf(t);
  if(next<0)return;
  if(t===tab){
   if(t==='produk'&&intent==='tab'&&endProductBrowse()){
    if(document.activeElement===$('search'))$('search').blur();
    flushProductBrowse();
   }
   return;
  }
  if(tab!=='produk')flushProductBrowse();
  clearDragFrame();gesture=null;
  const from=stopFlight();
  setActive(next);
  // Serve synchronous callers: active tab is already correct, even during motion.
  animateTo(next,Math.min(330,240+Math.max(0,Math.abs(next-from)-1)*38));
 }
 function cancelGesture(){
  if(!gesture)return;
  const g=gesture;gesture=null;clearDragFrame();
  if(g.axis==='x')animateTo(order.indexOf(tab),160);
 }
 root.addEventListener('touchstart',e=>{
  ignoreClickUntil=0;
  if(e.touches.length!==1||e.target.closest(excluded)){cancelGesture();return}
  if(tab!=='produk')flushProductBrowse();
  const t=e.touches[0],now=performance.now();
  gesture={x:t.clientX,y:t.clientY,lastX:t.clientX,lastTime:now,start:now,
    axis:null,base:order.indexOf(tab),width:root.clientWidth,startPosition:position,dx:0,velocity:0};
 },{passive:true});
 root.addEventListener('touchmove',e=>{
  const g=gesture;
  if(!g)return;
  // Vertical capture already owns this gesture: never start a competing tab swipe.
  if(e.defaultPrevented&&g.axis!=='x'){cancelGesture();return}
  if(e.touches.length!==1){cancelGesture();return}
  const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
  if(!g.axis){
   if(Math.hypot(dx,dy)<8)return;
   if(Math.abs(dx)<=Math.abs(dy)*1.12){
    if(Math.abs(dy)>Math.abs(dx)||Math.hypot(dx,dy)>18)gesture=null;
    return;
   }
   const next=g.base+(dx<0?1:-1);
   if(next<0||next>=order.length||!g.width){gesture=null;return}
   if(!e.cancelable){gesture=null;return}
   g.axis='x';g.startPosition=stopFlight();
  }
  if(e.cancelable)e.preventDefault();
  const now=performance.now(),dt=now-g.lastTime;
  if(dt>0&&dt<120)g.velocity=(t.clientX-g.lastX)/dt;
  else g.velocity=0;
  g.lastX=t.clientX;g.lastTime=now;g.dx=dx;
  if(!dragFrame)dragFrame=requestAnimationFrame(()=>{
   dragFrame=0;if(gesture!==g)return;
   const p=clamp(g.startPosition-g.dx/g.width,Math.min(g.startPosition,Math.max(0,g.base-1)),Math.max(g.startPosition,Math.min(order.length-1,g.base+1)));
   showRange(p,g.base);paint(p);
  });
 },{passive:false});
 root.addEventListener('touchend',e=>{
  const g=gesture;gesture=null;
  if(g?.axis!=='x')return;
  clearDragFrame();
  const t=e.changedTouches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
  const direction=dx<0?1:-1,next=g.base+direction;
  const distance=Math.abs(dx),speed=performance.now()-g.lastTime<100?-g.velocity*direction:0;
  const accepted=next>=0&&next<order.length&&distance>Math.abs(dy)*1.12&&
    (distance>=g.width*.22||(distance>=24&&speed>.38));
  const target=accepted?next:g.base;
  const p=clamp(g.startPosition-dx/g.width,Math.min(g.startPosition,Math.max(0,g.base-1)),Math.max(g.startPosition,Math.min(order.length-1,g.base+1)));
  showRange(p,target);paint(p);
  ignoreClickUntil=performance.now()+350;
  setActive(target);
  animateTo(target,clamp(130+Math.abs(target-p)*120,150,260));
 },{passive:true});
 root.addEventListener('touchcancel',cancelGesture,{passive:true});
 root.addEventListener('click',e=>{
  if(flight||gesture?.axis==='x'||performance.now()<ignoreClickUntil&&e.detail!==0){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
 // Arrow navigation is scoped to the actual header controls.
 navs.forEach(nav=>nav.addEventListener('keydown',e=>{
  const b=e.target.closest('[data-tab]');if(!b)return;
  const i=order.indexOf(b.dataset.tab);
  const next=e.key==='ArrowRight'?Math.min(i+1,3):e.key==='ArrowLeft'?Math.max(i-1,0):e.key==='Home'?0:e.key==='End'?3:-1;
  if(next<0)return;
  e.preventDefault();go(order[next],'tab');nav.querySelector('[data-tab="'+order[next]+'"]')?.focus({preventScroll:true});
 }));
 function resetMotion(){gesture=null;finish()}
 window.addEventListener('resize',resetMotion,{passive:true});
 window.addEventListener('orientationchange',resetMotion,{passive:true});
 reduced.addEventListener?.('change',resetMotion);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)resetMotion()});
 syncSelection();finish();
 return Object.freeze({go});
})();
function changeTab(t,intent){storeTabNavigation.go(t,intent)}

function showEveryStoreProduct(){
 window.nineVisitStore?.(); // menutup detail serta membersihkan parameter ?product
 openProductCatalogue();
}
window.imamstoreShowAllStoreProducts=showEveryStoreProduct;
document.addEventListener('click',e=>{
 const fav=e.target.closest('[data-favorite-toggle]');if(fav){e.preventDefault();e.stopPropagation();window.toggleWishlist?.(fav.dataset.favoriteToggle);return}
 const cardEl=e.target.closest('[data-product-id]');if(cardEl){if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();document.dispatchEvent(new CustomEvent('imamstore:open-product',{detail:{id:String(cardEl.dataset.productId)}}));return}
 const t=e.target.closest('[data-tab]');if(t){changeTab(t.dataset.tab,'tab');return}
 const go=e.target.closest('[data-go]');if(go){if(go.dataset.go==='produk')openProductCatalogue(go.dataset.sort||'populer');else changeTab(go.dataset.go);return}
 const so=e.target.closest('[data-sort]');if(so){cancelSearchGrid();setProductSort(so.dataset.sort);renderProductResults();return}
 const storeCat=e.target.closest('[data-store-category]');
 if(storeCat){openStoreFilter('category',storeCat.dataset.storeCategory);return}
 const brand=e.target.closest('[data-store-brand]');
 if(brand){openStoreFilter('brand',brand.dataset.storeBrand);return}
});
// Delegate so photos added or replaced after a product or SKU change are covered.
const storeProductPhotoSelector=[
 '.marketplace-image-wrap img',
 '.product-card img',
 '#imamstoreLiveOriginalDetail .gallery-column img',
 '#imamstoreLiveOriginalDetail #stickyImage',
 '#imamstoreOriginalPurchase img',
 '#nexaiV57Photo',
 '#nfGalleryImage',
 '#s9LightboxImage'
].join(',');
document.addEventListener('contextmenu',event=>{
 if(event.target.matches?.(storeProductPhotoSelector))event.preventDefault();
},true);
document.addEventListener('dragstart',e=>{if(e.target.closest('img'))e.preventDefault()});
document.addEventListener('keydown',e=>{const c=e.target.closest('[data-product-id]');if(c&&(e.key===' '||e.key==='Enter'&&c.tagName!=='A')){e.preventDefault();c.click()}});
// Manual search uses the same temporary session, with a cancellable result debounce.
$('search').addEventListener('input',e=>{
 const value=e.target.value.trim();
 if(!value){
  if(endProductBrowse())flushProductBrowse();
  return;
 }
 beginProductBrowse('search',value);
 if(tab!=='produk'){
  renderProductResults();
  changeTab('produk','results');
 }else{
  searchGridTimer=setTimeout(()=>{searchGridTimer=0;renderProductResults()},120);
 }
});
$('clearSearch').onclick=()=>{
 const wasText=productBrowse.kind==='search';
 if(endProductBrowse())flushProductBrowse();
 else $('search').value='';
 if(wasText)$('search').focus();
};
(async()=>{
 const seed=[];
 try{
  // Jangan biarkan kegagalan katalog JSON menghentikan CMS Firestore.
  try{
   const r=await fetch('/produk.json',{cache:'no-store'});
   if(!r.ok)throw Error('HTTP '+r.status);
   const data=await r.json();
   if(!Array.isArray(data))throw Error('Format katalog bukan array');
   seed.push(...data.filter(Boolean).map(normalize));
  }catch(error){
   catalogHealth.seedError=String(error?.message||error).slice(0,120);
   console.warn('[ImamStore katalog] Katalog dasar gagal dimuat, CMS tetap dicoba:',error);
  }
  catalogHealth.seed=seed.length;
  products=seed.filter(active);
  catalogHealth.visible=products.length;
  render();
  window.imamstoreDeepLinkCatalogState={phase:'seed',ids:products.map(p=>String(p.id))};
  document.dispatchEvent(new Event('imamstore:catalog-updated'));
  if(!window.firebase){catalogHealth.cmsError='Firebase SDK belum siap';window.imamstoreDeepLinkCatalogState={phase:'cms-error',ids:products.map(p=>String(p.id))};document.dispatchEvent(new Event('imamstore:catalog-updated'));return;}
  if(!imamstoreBootstrapFirebaseR8())console.warn('[ImamStore R8 developer] Bootstrap was not completed');
  const db=firebase.firestore();
  // Statistik sama dengan website utama: statistik_produk.
  db.collection('statistik_produk').onSnapshot(snap=>{
   stats.clear();let ratingTotal=0,ratingCount=0;
   snap.forEach(doc=>{const x=doc.data()||{};stats.set(String(doc.id),x);
    const c=Number(x.ratingCount),t=Number(x.ratingTotal);
    if(Number.isFinite(c)&&Number.isFinite(t)&&c>0&&t>=c&&t<=5*c){ratingCount+=c;ratingTotal+=t}
   });
   $('storeRating').textContent=ratingCount?(ratingTotal/ratingCount).toFixed(1):'—';
   render();
  },e=>console.warn('Statistik produk belum dapat dimuat:',e));
  // R43: one existing Firestore snapshot, two non-overlapping count fields.
  // like = historical visitor_id counter; verifiedFollowCount = UID membership
  // counter maintained atomically by store-follow.mjs. No collection scan.
  const likeRef=db.collection('interaksi_web').doc('landing');
  likeRef.onSnapshot(doc=>{
    const x=doc.data()||{},legacy=Number(x.like);
    const verified=x.verifiedFollowCount===undefined?0:Number(x.verifiedFollowCount);
    const n=legacy+verified;
    $('storeFollowers').textContent=doc.exists&&Number.isSafeInteger(legacy)&&legacy>=0&&
      Number.isSafeInteger(verified)&&verified>=0&&Number.isSafeInteger(n)?n.toLocaleString('id-ID'):'—';
  },e=>console.warn('[Ikuti] Counter belum dapat dimuat',e.code||e.message));

  db.collection('store_categories').onSnapshot(snapshot=>{
   storeCategories=snapshot.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(Number(a.order)||0)-(Number(b.order)||0)||String(a.name).localeCompare(String(b.name)));
   reconcileBrowseCategory(snapshot.metadata?.fromCache===true);
   render();
   document.dispatchEvent(new Event('imamstore:catalog-updated'));
  },error=>console.warn('Kategori Store belum dapat dibaca:',error));
  // R81: an incomplete cache is not permission to resurrect older product data.
  let confirmedCmsIds=null;const removedCmsIds=new Set();
  db.collection('cms_products').onSnapshot({includeMetadataChanges:true},snapshot=>{
   if(snapshot.metadata?.hasPendingWrites)return;
   const prev=window.imamstoreDeepLinkCatalogState;
   if(prev?.phase==='cms'&&prev.fromCache===!!snapshot.metadata?.fromCache&&snapshot.docChanges().length===0)return;
   if(snapshot.metadata?.fromCache&&confirmedCmsIds!==null){
    window.imamstoreDeepLinkCatalogState={...prev,fromCache:true};
    document.dispatchEvent(new Event('imamstore:catalog-updated'));return;
   }
   const docs=new Map();
   snapshot.forEach(doc=>docs.set(doc.id,doc.data()));
   if(!snapshot.metadata?.fromCache){
    const nextIds=new Set([...docs].map(([id,v])=>String(v?.id??id)));
    if(confirmedCmsIds)for(const id of confirmedCmsIds)if(!nextIds.has(id))removedCmsIds.add(id);
    for(const id of nextIds)removedCmsIds.delete(id);
    confirmedCmsIds=nextIds;
   }
   const seedIds=new Set(seed.map(p=>String(p.id)));
   catalogHealth.cms=docs.size;
   catalogHealth.cmsNew=[...docs].filter(([id,v])=>v&&active(v)&&!seedIds.has(String(v.id??id))).length;
   catalogHealth.cmsError='';
   catalogHealth.updatedAt=new Date().toISOString();
   products=merge(seed,docs).filter(p=>!removedCmsIds.has(String(p.id)));
   catalogHealth.visible=products.length;
   render();
   window.imamstoreDeepLinkCatalogState={phase:'cms',ids:products.map(p=>String(p.id)),fromCache:!!snapshot.metadata?.fromCache,explicitVariantIds:[...docs].filter(([id,v])=>v&&String(v.id??id)===id&&Array.isArray(v.varian)&&v.varian.length>0).map(([id])=>id)};
   document.dispatchEvent(new Event('imamstore:catalog-updated'));
   console.info('[ImamStore katalog] Sinkron CMS:',catalogHealth.cms,'dokumen,',catalogHealth.cmsNew,'produk baru,',products.length,'produk tampil.');
  },error=>{
   catalogHealth.cmsError=String(error?.code||error?.message||error).slice(0,120);
   window.imamstoreDeepLinkCatalogState={phase:'cms-error',ids:products.map(p=>String(p.id))};
   document.dispatchEvent(new Event('imamstore:catalog-updated'));
   console.warn('[ImamStore katalog] CMS belum bisa dibaca; katalog dasar tetap ditampilkan:',error);
  });
  // Status admin dikelola oleh satu listener Firestore terpisah.
  
// Admin presence now initializes independently of catalog and Firebase bootstrap.
  // See the single admin presence controller after this script.


 }catch(e){
  console.error('Katalog gagal menyelesaikan inisialisasi:',e);
  // Jangan kosongkan katalog yang sudah berhasil diperoleh dari JSON / CMS.
  catalogHealth.cmsError=String(e?.code||e?.message||e).slice(0,120);
  if(!products.length)render();
  window.imamstoreDeepLinkCatalogState={phase:'cms-error',ids:products.map(p=>String(p.id))};
  document.dispatchEvent(new Event('imamstore:catalog-updated'));
 }
})();
