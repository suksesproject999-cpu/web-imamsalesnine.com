/* R68: only active Store tabs report; existing identity helper shares Firebase auth.
   No login UI, per-product presence, admin status, or checkout state is modified. */
(()=>{
 'use strict';
 const badge=document.getElementById('storeVisitorPresence'),label=document.getElementById('storeVisitorCount');
 if(!badge||!label||location.origin!=='https://store.imamsales.com')return;
 const endpoint='/.netlify/functions/store-visitor-presence';
 const HEARTBEAT=60000,COUNT_INTERVAL=30000,MAX_AGE=60000;
 let pageActive=true,heartbeatTimer=null,countTimer=null,heartbeatBusy=false,countBusy=false;
 let lastWriteAt=0,lastUid='',epoch=0,heartbeatJob=null,countJob=null,authOff=null;
 const working=()=>pageActive&&!document.hidden&&navigator.onLine!==false;
 const hide=()=>{badge.hidden=true;label.textContent=''};
 const auth=()=>{try{return window.firebase?.auth?.()}catch{return null}};
 const countFormat=new Intl.NumberFormat('id-ID');
 async function bounded(promise){
  let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),8000)})])}finally{clearTimeout(timer)}
 }
 function controller(){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
  return {ctrl,done:()=>clearTimeout(timer)};
 }
 async function refresh(){
  if(!working()||countBusy)return;
  countBusy=true;const token=epoch,job=controller();countJob=job;
  try{
   const res=await fetch(endpoint,{credentials:'omit',signal:job.ctrl.signal});
   if(!res.ok)throw Error('count-unavailable');
   const data=await res.json();
   if(token!==epoch||!working())return;
   if(data.ok!==true||!Number.isSafeInteger(data.count)||data.count<0||
     !Number.isFinite(data.asOf)||Math.abs(Date.now()-data.asOf)>MAX_AGE||data.windowSeconds!==120)throw Error('invalid-count');
   label.textContent=countFormat.format(data.count)+' pengunjung aktif';badge.hidden=false;
  }catch{if(token===epoch)hide()}
  finally{job.done();if(countJob===job){countJob=null;countBusy=false}}
 }
 async function heartbeat(){
  if(!working()||heartbeatBusy)return;
  heartbeatBusy=true;const token=epoch;
  try{
   const identity=window.imamstoreRealtime?.identity;
   if(typeof identity!=='function')return;
   const user=await bounded(identity());
   if(!user||token!==epoch||!working()||auth()?.currentUser?.uid!==user.uid)return;
   if(user.uid===lastUid&&Date.now()-lastWriteAt<HEARTBEAT-1000)return;
   const [idToken,appToken]=await bounded(Promise.all([user.getIdToken(),window.firebase.appCheck().getToken(false)]));
   if(token!==epoch||!working()||auth()?.currentUser?.uid!==user.uid||!idToken||!appToken?.token)return;
   const job=controller();heartbeatJob=job;
   try{
    const res=await fetch(endpoint,{method:'POST',credentials:'omit',signal:job.ctrl.signal,
     headers:{Authorization:'Bearer '+idToken,'X-Firebase-AppCheck':appToken.token}});
    if(res.ok&&token===epoch){lastWriteAt=Date.now();lastUid=user.uid;void refresh()}
   }finally{job.done();if(heartbeatJob===job)heartbeatJob=null}
  }catch{/* Presence failures must never block the storefront. */}
  finally{if(token===epoch)heartbeatBusy=false}
 }
 function stop(){
  epoch++;clearInterval(heartbeatTimer);clearInterval(countTimer);
  heartbeatTimer=countTimer=null;heartbeatBusy=false;
  heartbeatJob?.ctrl.abort();countJob?.ctrl.abort();countJob=null;countBusy=false;
  hide();
 }
 function start(){
  if(!working())return;
  if(heartbeatTimer===null)heartbeatTimer=setInterval(heartbeat,HEARTBEAT);
  if(countTimer===null)countTimer=setInterval(refresh,COUNT_INTERVAL);
  if(!authOff&&auth()?.onAuthStateChanged)authOff=auth().onAuthStateChanged(()=>{if(working())void heartbeat()},()=>{});
  void heartbeat();void refresh();
 }
 document.addEventListener('visibilitychange',()=>document.hidden?stop():start());
 window.addEventListener('offline',stop);
 window.addEventListener('online',start);
 window.addEventListener('pagehide',()=>{pageActive=false;stop()});
 window.addEventListener('pageshow',()=>{pageActive=true;start()});
 start();
})();
