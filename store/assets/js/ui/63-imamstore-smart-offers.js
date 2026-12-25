/* R87.4: one non-modal promotion scheduler, independent of scroll, with real transaction priority. */
(()=>{'use strict';
 if(window.imamstoreSmartOffers)return;
 const API='/.netlify/functions/store-smart-offers',KEY='imamstore:smart-offers:v1';
 const kinds=['membership','voucher','flash','reward','expiry','ainex'];
 const CONFIG_REFRESH=60000;
 const icons=['crown','ticket','bolt','gift','clock','wand-magic-sparkles'];
 const destinations={membership:'membership',voucher:'voucher',flash:'flash',reward:'membership',expiry:'membership',ainex:'ainex'};
 const labels={membership:'Lihat membership',voucher:'Lihat voucher',flash:'Lihat Flash Sale',ainex:'Tanya AINEX'};
 const get=id=>document.getElementById(id),now=()=>Date.now(),day=t=>new Date(t+25200000).toISOString().slice(0,10);
 const safeInt=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
 function configOK(c){return c&&typeof c.enabled==='boolean'&&safeInt(c.firstDelay,3,30)&&safeInt(c.interval,60,600)&&safeInt(c.duration,5,12)&&safeInt(c.maxPerSession,1,kinds.length)&&Array.isArray(c.offers)&&c.offers.length===kinds.length&&new Set(c.offers.map(o=>o.id)).size===kinds.length&&c.offers.every(o=>kinds.includes(o.id)&&icons.includes(o.icon)&&['auto','guest','signed_in','member','nonmember'].includes(o.target)&&['none',destinations[o.id]].includes(o.destination)&&safeInt(o.priority,0,100)&&typeof o.enabled==='boolean'&&typeof o.title==='string'&&o.title.length<=70&&typeof o.body==='string'&&o.body.length<=180)}
 function readSession(){
  try{const d=JSON.parse(sessionStorage.getItem(KEY)||'{}');return {shown:[...new Set((Array.isArray(d.shown)?d.shown:[]).filter(x=>kinds.includes(x)))].slice(0,kinds.length),last:Math.min(now(),Math.max(0,Number(d.last)||0))}}catch{return {shown:[],last:0}}
 }
 const session=readSession();const persist=()=>{try{sessionStorage.setItem(KEY,JSON.stringify(session))}catch{}};
 const within=(o,t)=>o.enabled&&(!o.startAt||Date.parse(o.startAt)<=t)&&(!o.endAt||t<Date.parse(o.endAt));
 function targeting(o,user,member){
  if(o.target==='guest')return !user;
  if(o.target==='signed_in')return !!user;
  if(o.target==='member')return !!user&&member.known&&member.active;
  if(o.target==='nonmember')return !!user&&member.known&&member.status==='none';
  return o.target==='auto';
 }
 // Generic selectors cover the shared dialog system; explicit guards cover existing
 // sheets that animate off-canvas rather than using role=dialog.
 const blockers='#toast.show,#imamstoreActiveToast,#nexaiScopedToast,#imamVoucherToast.is-visible,#imamstoreWishlistToast,.nine-clean-wishlist-toast,#imamOrderInboxR12 .imam-r12-toast:not([hidden]),.swal2-container,.store-toast-fallback,.store-swal-toast,#s5Cart.open,#s5Draft.open,#s5Checkout.open,#imamstoreLiveOriginalDetail.open,#flashSaleFull.open,#imamstoreMenuDrawer:not([hidden]),#imamMembershipDialog:not([hidden]),#imamstoreAinexDialog[open],#imamstoreOriginalPurchase:not([hidden]),.v38-overlay[aria-hidden="false"],.ref-modal:not([hidden]),#imamOrderInboxR12 .imam-r12-panel:not([hidden]),dialog[open],[aria-modal="true"]:not([hidden]),[role="dialog"]:not([hidden])';
 const explicit='#toast.show,#imamVoucherToast.is-visible,#s5Cart.open,#s5Draft.open,#s5Checkout.open,#flashSaleFull.open,#imamstoreLiveOriginalDetail.open,.v38-overlay[aria-hidden="false"],dialog[open],.swal2-container';
 const visibility=(n,opening=false)=>{
  if(!n||!n.isConnected||n.closest('[hidden],[aria-hidden="true"]'))return false;
  const r=n.getBoundingClientRect(),s=getComputedStyle(n);
  return s.display!=='none'&&s.visibility!=='hidden'&&(opening||Number(s.opacity)>0)&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0;
 };
 let timer=null,hideTimer=null,impressionTimer=null,card=null,active=null,counted=false,authReady=false,authBound=false,epoch=0,config=null,configAt=0,failures=0,retryAt=0,flight=false,boot=now(),reward=null,rewardRetryAt=0,memberRetryAt=0,eventChain=Promise.resolve(),dataEpoch=0,memberFingerprint='';
 const presses=new Set();
 let releaseAt=0;
 const auth=()=>{try{return window.firebase?.auth?.()||null}catch{return null}};
 const identity=()=>auth()?.currentUser||null,account=()=>{const u=identity();return u&&!u.isAnonymous?u:null};
 const memberState=()=>{try{return window.imamstoreMembership?.getState()||{}}catch{return {}}};
 function screenBlocked(){
  if(document.hidden||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'))return true;
  if(document.body.matches('.imamstore-original-open,.stage4-detail-open'))return true;
  if(/^\/p\//.test(location.pathname)||location.hash==='#flash-sale')return true;
  if(document.body.style.overflow==='hidden'||document.documentElement.style.overflow==='hidden')return true;
  // Existing, hidden dialog/toast nodes must not freeze promotional scheduling.
  return [...document.querySelectorAll(explicit)].some(n=>visibility(n,true))||[...document.querySelectorAll(blockers)].some(n=>visibility(n));
 }
 function blocked(){return screenBlocked()||presses.size>0||now()-releaseAt<250;}
 function stopTimer(){if(timer!==null)clearTimeout(timer);timer=null}
 function schedule(ms=1000){stopTimer();if(document.hidden||session.shown.length>=kinds.length)return;timer=setTimeout(tick,Math.max(0,ms))}
 function resume(ms=350){if(!flight&&!card&&session.shown.length<kinds.length)schedule(ms);}
 function close(soft=false){
  if(hideTimer!==null)clearTimeout(hideTimer);hideTimer=null;
  if(impressionTimer!==null)clearTimeout(impressionTimer);impressionTimer=null;
  if(card&&soft&&!card.classList.contains('is-leaving')){card.classList.add('is-leaving');hideTimer=setTimeout(()=>close(),230);return}
  const unseen=!!card&&!counted;observer.disconnect();if(card){card.remove();card=null}active=null;counted=false;
  if(unseen)resume(1000);
 }
 // Ordinary scroll, including kinetic movement, never dismisses an offer or resets its timer.
 function fingerprint(){
  const m=memberState();let owned=[];try{owned=window.imamstoreMembership?.getRewardVouchers?.()||[]}catch{}
  return JSON.stringify([m.uid||'',!!m.known,!!m.active,m.status||'',Array.isArray(owned)?owned.filter(v=>v&&typeof v.code==='string').map(v=>[v.code,v.active,v.discount,v.startsOn,v.expiresOn]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))):[]]);
 }
 async function bounded(work,ms=3000){
  let timer;try{return await Promise.race([Promise.resolve().then(work).catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})])}finally{clearTimeout(timer)}
 }
 async function request(action,extra={},u=null){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
  try{const headers={};if(action){if(!u)throw Error('NO_AUTH');headers.Authorization='Bearer '+await u.getIdToken();headers['Content-Type']='application/json'}
  const res=await fetch(API,{method:action?'POST':'GET',headers,body:action?JSON.stringify({action,...extra}):undefined,cache:'no-store',signal:controller.signal});
  const data=await res.json();if(!res.ok||data.success!==true)throw Error('OFFERS_UNAVAILABLE');return data.data;
  }finally{clearTimeout(timeout)}
 }
 function event(id,type,u){
  if(!u)return;
  const uid=u.uid;eventChain=eventChain.catch(()=>{}).then(()=>identity()?.uid===uid?request('event',{id,event:type},u):null).catch(()=>{});
 }
 function navigate(dest){
  if(dest==='membership')window.imamstoreMembership?.open?.();
  if(dest==='voucher')window.imamstoreOpenVoucherSheet?.();
  if(dest==='flash')get('flashSaleMore')?.click();
  if(dest==='ainex')get('imamstoreAinexOpen')?.click();
 }
 const ainexAvailable=()=>{const button=get('imamstoreAinexOpen');return !!button&&!button.hidden&&!button.disabled;};
 const available=dest=>dest==='none'||dest==='membership'&&typeof window.imamstoreMembership?.open==='function'||dest==='voucher'&&typeof window.imamstoreOpenVoucherSheet==='function'||dest==='flash'&&!!get('flashSaleMore')||dest==='ainex'&&ainexAvailable();
 const hasRoom=()=>!!config?.enabled&&session.shown.length<config.maxPerSession;
 function impression(o,u,host,interacted=false){
  if(card!==host||counted||!hasRoom()||session.shown.includes(o.id)||screenBlocked()||(!interacted&&!visibility(host)))return false;
  counted=true;session.shown.push(o.id);session.last=now();persist();event(o.id,'view',u);return true;
 }
 const element=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
 function show(o){
  if(!hasRoom()||blocked()||session.shown.includes(o.id))return false;
  const u=identity(),host=element('aside','imam-smart-offer');host.id='imamSmartOffer';host.setAttribute('aria-label','Penawaran ImamStore');
  const icon=element('span','imam-smart-offer-icon');icon.append(element('i','fa-solid fa-'+o.icon));icon.setAttribute('aria-hidden','true');
  const content=element('div','imam-smart-offer-content');const status=element('div','imam-smart-offer-status');status.setAttribute('role','status');status.append(element('strong','',o.title),element('span','',o.body));content.append(status);
  if(o.destination!=='none'){const action=element('button','imam-smart-offer-action',labels[o.destination]);action.type='button';action.onclick=()=>{if(card!==host||screenBlocked())return;impression(o,u,host,true);if(counted)event(o.id,'click',u);close();navigate(o.destination)};content.append(action)}
  const x=element('button','imam-smart-offer-close','×');x.type='button';x.setAttribute('aria-label','Tutup penawaran');x.onclick=()=>{impression(o,u,host,true);close(true)};
  host.append(icon,content,x);card=host;active=o;counted=false;document.body.append(host);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','open','aria-hidden']});
  // Count a real visible impression, not an insertion immediately interrupted by a modal.
  impressionTimer=setTimeout(()=>{impressionTimer=null;if(!impression(o,u,host))close()},650);
  // Focused CTA can be read/activated with assistive technology before dismissal.
  const finish=()=>{if(card!==host)return;if(host.matches(':focus-within')){hideTimer=setTimeout(finish,1500);return}close(true)};
  hideTimer=setTimeout(finish,config.duration*1000);return true;
 }
 function goodVoucher(v,t){return v&&v.active!==false&&(!v.startsOn||v.startsOn<=day(t))&&(!v.expiresOn||v.expiresOn>=day(t))&&Number(v.discount)>0}
 const remaining=(balance,v)=>Number(balance?.[v.code]?.remaining)>0&&!['expired','unverified'].includes(balance?.[v.code]?.status);
 const confirmedFlash=()=>{try{return window.imamstoreUnifiedPrice?.confirmed?.()===true&&(window.imamstoreV29?.products?.()||[]).some(p=>window.imamstoreUnifiedPrice.quote(p).flash===true)}catch{return false}};
 async function eligibility(c,u,e,d){
  const opts=c.offers.filter(o=>!session.shown.includes(o.id)&&within(o,now())&&available(o.destination)).sort((a,b)=>b.priority-a.priority||kinds.indexOf(a.id)-kinds.indexOf(b.id));
  let m=memberState(),vouchers=null,balance=null,vouchersRead=false,balanceRead=false;
  async function catalog(){
   if(!vouchersRead){vouchersRead=true;try{if((await bounded(()=>window.imamstoreRefreshVoucherCatalog?.()))?.ok===true)vouchers=window.imamstoreVoucherCatalog}catch{}}
   return Array.isArray(vouchers)?vouchers:[];
  }
  async function quotas(){
   if(!balanceRead){balanceRead=true;try{if(u)balance=await bounded(()=>window.imamstoreReadVoucherBalance?.(u,false))}catch{}}
   return balance;
  }
  for(const o of opts){
   if(epoch!==e||dataEpoch!==d||blocked())return null;
   // While Firebase identity is unresolved, only non-personalized offers are safe.
   if(!authReady&&!(o.target==='auto'&&['flash','ainex'].includes(o.id)))continue;
   if(u&&['membership','reward','expiry','voucher'].includes(o.id)&&typeof window.imamstoreMembership?.status==='function'&&now()>=memberRetryAt){
    memberRetryAt=now()+30000;await bounded(()=>window.imamstoreMembership.status(false));if(epoch!==e||dataEpoch!==d||blocked())return null;
   }
   m=memberState();if(!targeting(o,u,m))continue;
   let eligible=false;
   switch(o.id){
    case 'membership':eligible=!u||m.known&&m.status==='none';break;
    case 'flash':eligible=confirmedFlash();break;
    case 'ainex':eligible=ainexAvailable();break;
    case 'reward':
     if(u&&m.known&&m.active){
      if((reward?.uid!==u.uid||now()-reward.at>=90000)&&now()>=rewardRetryAt){
       rewardRetryAt=now()+30000;try{const r=await bounded(()=>request('reward_ready',{},u));if(r&&epoch===e&&dataEpoch===d)reward={uid:u.uid,ready:r.ready===true,at:now()}}catch{}
      }
      eligible=reward?.uid===u.uid&&reward.ready&&now()-reward.at<90000;
     }break;
    case 'expiry':
     if(u&&m.known&&m.active){
      const owned=(window.imamstoreMembership?.getRewardVouchers?.()||[]).filter(v=>goodVoucher(v,now())&&v.expiresOn&&v.expiresOn<=day(now()+7*86400000));
      if(owned.length){const q=await quotas();eligible=owned.some(v=>remaining(q,v))}
     }break;
    case 'voucher':{
     const vs=(await catalog()).filter(v=>goodVoucher(v,now())&&(v.audience==='public'||(!v.audience)||v.audience==='member'&&m.known&&m.active));
     if(vs.length&&!u)eligible=true;
     if(vs.length&&u){const q=await quotas();eligible=vs.some(v=>remaining(q,v))}
     break;
    }
   }
   // Never use a result from the previous account, a changed reward wallet,
   // or after the shopper moved into another screen during the request.
   if(epoch!==e||dataEpoch!==d||blocked())return null;
   if(eligible&&within(o,now())&&targeting(o,u,memberState())&&available(o.destination))return o;
  }
  return null;
 }
 async function tick(){
  timer=null;if(flight||document.hidden||session.shown.length>=kinds.length)return;
  if(card||blocked()||(!authReady&&now()-boot<5000)){schedule(700);return}
  if(now()<retryAt){schedule(retryAt-now());return}
  // The six unique types are the absolute cap. The configured cap can change.
  // Recheck configuration at most once a minute while this tab can show more.
  const refreshDue=!config||now()-configAt>=CONFIG_REFRESH;
  if(!refreshDue){
   const refreshIn=Math.max(1,configAt+CONFIG_REFRESH-now());
   if(!hasRoom()){schedule(refreshIn);return}
   const due=Math.max(boot+config.firstDelay*1000,session.last+config.interval*1000)-now();
   if(due>0){schedule(Math.min(due,refreshIn));return}
  }else if(!config&&now()-boot<3000){schedule(boot+3000-now());return}
  flight=true;const e=epoch,d=dataEpoch,u=account();let next=15000;
  try{
   if(refreshDue){
    const result=await request(null);if(epoch!==e){next=700;return}
    if(!configOK(result?.config))throw Error('INVALID_CONFIG');config=result.config;configAt=now();failures=0;retryAt=0;
   }
   if(!hasRoom()){next=CONFIG_REFRESH;return}
   const due=Math.max(boot+config.firstDelay*1000,session.last+config.interval*1000)-now();if(due>0){next=Math.min(due,Math.max(1,configAt+CONFIG_REFRESH-now()));return}
   if(blocked()||epoch!==e||dataEpoch!==d){next=1200;return}
   const offer=await eligibility(config,u,e,d);
   if(epoch!==e||dataEpoch!==d||blocked()){next=1500;return}
   if(offer&&epoch===e&&dataEpoch===d&&show(offer))next=Math.min(config.interval*1000,Math.max(1,configAt+CONFIG_REFRESH-now()));
  }catch{failures++;next=Math.min(300000,30000*2**Math.min(4,failures-1));retryAt=now()+next}
  finally{flight=false;schedule(next)}
 }
 function bind(){
  if(authBound)return;const a=auth();if(!a?.onAuthStateChanged){setTimeout(bind,1100);return}
  try{authBound=true;a.onAuthStateChanged(()=>{epoch++;reward=null;rewardRetryAt=0;memberRetryAt=0;memberFingerprint=fingerprint();authReady=true;close();if(!flight)schedule(700)})}catch{authBound=false;setTimeout(bind,5000)}
 }
 // Only defer *new* offers until an active pointer is released. Neither scrolling nor
 // pointer movement dismisses a visible offer, consumes its time early or resets the interval.
 document.addEventListener('pointerdown',e=>{if(!card?.contains(e.target))presses.add(e.pointerId)},{capture:true,passive:true});
 for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{if(presses.delete(e.pointerId)){releaseAt=now();if(!presses.size)resume()}},{capture:true,passive:true});
 window.addEventListener('blur',()=>{presses.clear();resume()});
 document.addEventListener('focusin',e=>{if(!card?.contains(e.target)&&e.target.matches('input,textarea,select,[contenteditable]')){close();resume(700)}},true);
 document.addEventListener('focusout',()=>resume(700),true);
 document.addEventListener('visibilitychange',()=>{presses.clear();close();stopTimer();if(!document.hidden)schedule(350)});
 window.addEventListener('pagehide',()=>{presses.clear();close();stopTimer()});
 window.addEventListener('pageshow',()=>{presses.clear();schedule(350)});
 window.addEventListener('imamstore:membership-rewards',()=>{
  const key=fingerprint();if(key===memberFingerprint)return;memberFingerprint=key;dataEpoch++;reward=null;rewardRetryAt=0;
  if(active&&['reward','expiry','membership','voucher'].includes(active.id))close();
  resume(700);
 });
 window.addEventListener('imamstore:voucher-wallet-update',()=>{dataEpoch++;reward=null;rewardRetryAt=0;if(active&&['voucher','expiry','reward'].includes(active.id))close();resume(700)});
 // Only examine relevant overlay/transaction mutations while an offer is mounted.
 const observer=new MutationObserver(changes=>{
  if(!card)return;
  for(const m of changes){
   const n=m.target;if(card.contains(n))continue;
   if(n===document.body||n===document.documentElement||n.nodeType===1&&(n.matches(blockers)||n.closest(blockers))||[...m.addedNodes].some(x=>x.nodeType===1&&(x.matches(blockers)||x.querySelector(blockers)))){if(screenBlocked())close();break}
  }
 });
 window.imamstoreSmartOffers=Object.freeze({version:'R87.4',getSession:()=>({shown:[...session.shown],last:session.last})});
 bind();schedule(3000);
})();
