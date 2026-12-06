/** ImamStore R41 — unified follow controller (Firebase UID + server verification).
 * The old customer-trust module is retained for unrelated features; its follow click
 * is intercepted in capture phase, and the button view is owned by this controller.
 * This is a compatibility bridge: no anonymous visitor flag authorizes vouchers.
 */
(()=>{'use strict';
 const API='/.netlify/functions/store-follow';
 let state={uid:'',following:false,known:false,loading:false},pending=null,seq=0,authBound=false,lastChecked=0;
 const auth=()=>window.firebase?.auth?.();
 const user=()=>{const x=auth()?.currentUser;return x&&!x.isAnonymous?x:null};
 const currentUid=()=>user()?.uid||'';
 let btn=null,channel=null,painting=false;
 function emit(){window.dispatchEvent(new CustomEvent('imamstore:follow-state',{detail:{...state}}))}
 function update(next){state={...next};emit();paint()}
 function repaintButton(){
  const b=document.getElementById('storeFollow');if(!b)return;
  btn=b;const icon=state.known&&state.following?'fa-solid fa-heart':'fa-regular fa-heart';
  const label=state.loading?'Memeriksa…':!state.uid?'Ikuti':!state.known?'Cek status':state.following?'Mengikuti':'Ikuti';
  const html=`<i class="${icon}" aria-hidden="true"></i> ${label}`;
  if(b.innerHTML!==html)b.innerHTML=html;
  const pressed=String(state.known&&state.following);
  if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed);
  if(b.getAttribute('aria-busy')!==String(state.loading))b.setAttribute('aria-busy',String(state.loading));
  // We never claim to follow based on a local counter or stale cached state.
  if(b.disabled!==state.loading)b.disabled=state.loading;
 }
 function paint(){if(painting)return;painting=true;try{repaintButton()}finally{painting=false}}
 function announce(message,kind='success'){
  if(window.Swal?.fire)window.Swal.fire({toast:true,position:'top-end',icon:kind==='success'?'success':'error',title:message,showConfirmButton:false,timer:2600,timerProgressBar:true});
  else{let n=document.getElementById('imamFollowNotice');if(!n){n=document.createElement('div');n.id='imamFollowNotice';n.setAttribute('role','status');n.style.cssText='position:fixed;z-index:2147483500;top:14px;left:16px;right:16px;background:var(--ist-toast,#243a23);color:var(--ist-toast-ink,#fff);border-radius:calc(12px * var(--ist-radius-scale,1));padding:12px;box-shadow:0 3px 15px color-mix(in srgb,var(--ist-scrim,#000000) calc(26.67% * var(--ist-shadow-scale,1)),transparent)';document.body.append(n)}n.textContent=message;}
 }
 async function api(action,following){
  const account=user();if(!account)throw Error('Silakan masuk ke akun ImamStore.');
  const token=await account.getIdToken();const ac=new AbortController();const timeout=setTimeout(()=>ac.abort(),9000);
  try{
   const response=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(action==='set'?{action,following}:{action}),cache:'no-store',credentials:'same-origin',signal:ac.signal});
   const body=await response.json();if(!response.ok||body?.success!==true||typeof body.following!=='boolean')throw Error('Status mengikuti belum berhasil disimpan atau diperiksa.');
   if(currentUid()!==account.uid)throw Error('Sesi akun berubah. Silakan ulangi.');
   return {uid:account.uid,following:body.following,known:true,loading:false};
  }finally{clearTimeout(timeout)}
 }
 function reset(){++seq;pending=null;lastChecked=0;update({uid:currentUid(),following:false,known:false,loading:false})}
 async function status(force=false){
  const uid=currentUid();if(!uid){if(state.uid||state.known)reset();return {...state}}
  if(state.uid!==uid)reset();
  if(!force&&state.known&&Date.now()-lastChecked<45000)return {...state};
  if(pending&&pending.uid===uid)return pending.promise;
  const requestSeq=++seq;
  update({uid,following:false,known:false,loading:true});
  const promise=(async()=>{
   try{const fresh=await api('status');if(seq!==requestSeq||currentUid()!==uid)throw Error('Sesi berubah');lastChecked=Date.now();update(fresh);return {...state}}
   catch(ex){if(seq===requestSeq&&currentUid()===uid)update({uid,following:false,known:false,loading:false});throw ex}
   finally{if(pending?.promise===promise)pending=null}
  })();pending={uid,promise};return promise;
 }
 async function set(following){
  const uid=currentUid();if(!uid)throw Error('Silakan login untuk mengikuti ImamStore.');
  if(pending)try{await pending.promise}catch{}
  const requestSeq=++seq;
  update({uid,following:state.following,known:state.known,loading:true});
  try{
   const fresh=await api('set',Boolean(following));
   if(requestSeq!==seq||currentUid()!==uid)throw Error('Sesi berubah');
   lastChecked=Date.now();update(fresh);
   try{channel?.postMessage({type:'refresh',uid})}catch{}
   return {...fresh};
  }catch(ex){if(requestSeq===seq&&currentUid()===uid)update({uid,following:false,known:false,loading:false});throw ex}
 }
 async function toggle(){
  const account=user();if(!account){
   try{
    if(typeof window.nexaiRequireCustomerLogin==='function')await window.nexaiRequireCustomerLogin();
    if(user())await status(true);
   }catch{announce('Login belum selesai. Silakan coba lagi.','error')}
   return;
  }
  try{
   let verified=state;if(!verified.known||verified.uid!==account.uid)verified=await status(true);
   const fresh=await set(!verified.following);
   announce(fresh.following?'Sekarang mengikuti ImamStore.':'Berhenti mengikuti ImamStore.');
  }catch{announce('Status Ikuti Toko belum bisa diperbarui. Coba lagi.','error')}
 }
 function onStoreClick(e){
  const target=e.target instanceof Element?e.target.closest('#storeFollow'):null;
  if(!target)return;
  // Block old visitor_id based follow writes; do not interfere with other buttons.
  e.preventDefault();e.stopImmediatePropagation();if(!state.loading)void toggle();
 }
 window.addEventListener('click',onStoreClick,true);
 if(typeof MutationObserver==='function'){
  const observe=()=>{const b=document.getElementById('storeFollow');if(!b)return;
   const obs=new MutationObserver(()=>{if(!painting)queueMicrotask(paint)});
   obs.observe(b,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','aria-pressed']});paint();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observe,{once:true});else observe();
 }
 const bind=()=>{
  if(authBound||!auth()?.onAuthStateChanged)return false;
  authBound=true;auth().onAuthStateChanged(()=>{reset();if(currentUid())void status(true).catch(()=>{})});return true;
 };
 if(!bind()){
  let attempts=0;const interval=setInterval(()=>{if(bind()||++attempts>30)clearInterval(interval)},200);
 }
 window.addEventListener('focus',()=>{if(currentUid()&&document.visibilityState!=='hidden')void status(false).catch(()=>{})});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&currentUid())void status(false).catch(()=>{})});
 if(typeof BroadcastChannel==='function'){
  channel=new BroadcastChannel('imamstore-follow-status-v1');channel.onmessage=e=>{if(e?.data?.type==='refresh'&&e.data.uid===currentUid())void status(true).catch(()=>{})};
 }
 window.imamstoreUnifiedFollow=Object.freeze({status,set,getState:()=>({...state})});
})();
