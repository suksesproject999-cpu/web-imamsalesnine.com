/* R87: low-priority, non-modal promotional notices. Native transaction feedback always wins. */
(()=>{'use strict';
 if(window.imamstoreSmartOffers)return;
 const API='/.netlify/functions/store-smart-offers',KEY='imamstore:smart-offers:v1';
 const kinds=['membership','voucher','flash','reward','expiry','ainex'];
 const icons=['crown','ticket','bolt','gift','clock','wand-magic-sparkles'];
 const destinations={membership:'membership',voucher:'voucher',flash:'flash',reward:'membership',expiry:'membership',ainex:'ainex'};
 const labels={membership:'Lihat membership',voucher:'Lihat voucher',flash:'Lihat Flash Sale',ainex:'Tanya AINEX'};
 const get=id=>document.getElementById(id),now=()=>Date.now(),day=t=>new Date(t+25200000).toISOString().slice(0,10);
 const safeInt=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
 function configOK(c){return c&&typeof c.enabled==='boolean'&&safeInt(c.firstDelay,3,30)&&safeInt(c.interval,60,600)&&safeInt(c.duration,5,12)&&safeInt(c.maxPerSession,1,3)&&Array.isArray(c.offers)&&c.offers.length===6&&new Set(c.offers.map(o=>o.id)).size===6&&c.offers.every(o=>kinds.includes(o.id)&&icons.includes(o.icon)&&['auto','guest','signed_in','member','nonmember'].includes(o.target)&&['none',destinations[o.id]].includes(o.destination)&&safeInt(o.priority,0,100)&&typeof o.enabled==='boolean'&&typeof o.title==='string'&&o.title.length<=70&&typeof o.body==='string'&&o.body.length<=180)}
 function readSession(){
  try{const d=JSON.parse(sessionStorage.getItem(KEY)||'{}');return {shown:[...new Set((Array.isArray(d.shown)?d.shown:[]).filter(x=>kinds.includes(x)))].slice(0,3),last:Math.min(now(),Math.max(0,Number(d.last)||0))}}catch{return {shown:[],last:0}}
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
 const visibility=n=>{
  if(!n||!n.isConnected||n.closest('[hidden],[aria-hidden="true"]'))return false;
  const r=n.getBoundingClientRect(),s=getComputedStyle(n);return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0;
 };
 let timer=null,hideTimer=null,card=null,active=null,authReady=false,authBound=false,epoch=0,config=null,configAt=0,attempts=0,lastActivity=now(),pressed=false,flight=false,boot=now(),reward=null,rewardAttempt='',eventChain=Promise.resolve(),dataEpoch=0;
 const auth=()=>{try{return window.firebase?.auth?.()||null}catch{return null}};
 const identity=()=>auth()?.currentUser||null,account=()=>{const u=identity();return u&&!u.isAnonymous?u:null};
 const memberState=()=>{try{return window.imamstoreMembership?.getState()||{}}catch{return {}}};
 function blocked(){
  if(document.hidden||pressed||now()-lastActivity<900||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'))return true;
  if(document.body.matches('.imamstore-original-open,.stage4-detail-open')||document.querySelector(explicit))return true;
  if(/^\/p\//.test(location.pathname)||location.hash==='#flash-sale')return true;
  if(document.body.style.overflow==='hidden'||document.documentElement.style.overflow==='hidden')return true;
  return [...document.querySelectorAll(blockers)].some(visibility);
 }
 function stopTimer(){if(timer!==null)clearTimeout(timer);timer=null}
 function schedule(ms=1000){stopTimer();if(document.hidden||session.shown.length>=3)return;timer=setTimeout(tick,Math.max(0,ms))}
 function close(soft=false){if(hideTimer!==null)clearTimeout(hideTimer);hideTimer=null;if(card&&soft&&!card.classList.contains('is-leaving')){card.classList.add('is-leaving');hideTimer=setTimeout(()=>close(),230);return}observer.disconnect();if(card){card.remove();card=null}active=null}
 function interrupt(){lastActivity=now();if(card)close();if(!flight&&session.shown.length<(config?.maxPerSession||3))schedule(Math.max(1100,session.last+(config?.interval||120)*1000-now()))}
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
 const available=dest=>dest==='none'||dest==='membership'&&typeof window.imamstoreMembership?.open==='function'||dest==='voucher'&&typeof window.imamstoreOpenVoucherSheet==='function'||dest==='flash'&&!!get('flashSaleMore')||dest==='ainex'&&visibility(get('imamstoreAinexOpen'));
 const element=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
 function show(o){
  if(blocked()||session.shown.includes(o.id))return false;
  const u=identity(),host=element('aside','imam-smart-offer');host.id='imamSmartOffer';host.setAttribute('aria-label','Penawaran ImamStore');
  const icon=element('span','imam-smart-offer-icon');icon.append(element('i','fa-solid fa-'+o.icon));icon.setAttribute('aria-hidden','true');
  const content=element('div','imam-smart-offer-content');const status=element('div','imam-smart-offer-status');status.setAttribute('role','status');status.append(element('strong','',o.title),element('span','',o.body));content.append(status);
  if(o.destination!=='none'){const action=element('button','imam-smart-offer-action',labels[o.destination]);action.type='button';action.onclick=()=>{event(o.id,'click',u);close();navigate(o.destination)};content.append(action)}
  const x=element('button','imam-smart-offer-close','×');x.type='button';x.setAttribute('aria-label','Tutup penawaran');x.onclick=()=>close(true);
  host.append(icon,content,x);card=host;active=o;document.body.append(host);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','open','aria-hidden']});
  session.shown.push(o.id);session.last=now();persist();event(o.id,'view',u);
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
   if(!vouchersRead){vouchersRead=true;try{if((await window.imamstoreRefreshVoucherCatalog?.())?.ok===true)vouchers=window.imamstoreVoucherCatalog}catch{}}
   return Array.isArray(vouchers)?vouchers:[];
  }
  async function quotas(){
   if(!balanceRead){balanceRead=true;try{if(u)balance=await window.imamstoreReadVoucherBalance?.(u,false)}catch{}}
   return balance;
  }
  for(const o of opts){
   if(epoch!==e||dataEpoch!==d||blocked())return null;
   if(u&&['membership','reward','expiry','voucher'].includes(o.id)&&typeof window.imamstoreMembership?.status==='function'){try{await window.imamstoreMembership.status(false)}catch{};if(epoch!==e||dataEpoch!==d||blocked())return null}
   m=memberState();if(!targeting(o,u,m))continue;
   let eligible=false;
   switch(o.id){
    case 'membership':eligible=!u||m.known&&m.status==='none';break;
    case 'flash':eligible=confirmedFlash();break;
    case 'ainex':eligible=visibility(get('imamstoreAinexOpen'));break;
    case 'reward':
     if(u&&m.known&&m.active){
      if(rewardAttempt!==u.uid){rewardAttempt=u.uid;try{const r=await request('reward_ready',{},u);if(epoch===e&&dataEpoch===d)reward={uid:u.uid,ready:r?.ready===true,at:now()}}catch{}}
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
  timer=null;if(flight||document.hidden||session.shown.length>=3)return;
  if(card||!authReady||blocked()){schedule(1300);return}
  if(config&&session.shown.length>=config.maxPerSession)return;
  const delay=Math.max(boot+(config?.firstDelay||3)*1000,session.last+(config?.interval||120)*1000)-now();
  if(delay>0){schedule(delay);return}
  flight=true;const e=epoch,d=dataEpoch,u=account();let next=60000;
  try{
   if(!config||now()-configAt>45000){
    if(attempts>=10)return;
    attempts++;const result=await request(null);if(epoch!==e)return;
    if(!configOK(result?.config))throw Error('INVALID_CONFIG');config=result.config;configAt=now();
   }
   if(!config.enabled){next=60000;return}
   if(session.shown.length>=config.maxPerSession)return;
   const due=Math.max(boot+config.firstDelay*1000,session.last+config.interval*1000)-now();if(due>0){next=due;return}
   if(blocked()||epoch!==e||dataEpoch!==d){next=1200;return}
   const offer=await eligibility(config,u,e,d);
   if(epoch!==e||dataEpoch!==d||blocked()){next=1500;return}
   if(offer&&epoch===e&&dataEpoch===d&&show(offer))next=config.interval*1000;
  }catch{next=30000}
  finally{flight=false;if(!config||!config.enabled||session.shown.length<config.maxPerSession){if(attempts<10||now()-configAt<=45000)schedule(next)}}
 }
 function bind(){
  if(authBound)return;const a=auth();if(!a?.onAuthStateChanged){schedule(1100);setTimeout(bind,1100);return}
  authBound=true;a.onAuthStateChanged(()=>{epoch++;reward=null;rewardAttempt='';authReady=true;close();schedule(1000)});
 }
 // Listen without cancelling touch gestures or imposing any scroll physics.
 document.addEventListener('pointerdown',e=>{if(card?.contains(e.target))return;pressed=true;interrupt()},{capture:true,passive:true});
 for(const type of ['pointerup','pointercancel'])window.addEventListener(type,()=>{if(pressed){pressed=false;interrupt()}},{capture:true,passive:true});
 for(const type of ['scroll','wheel'])document.addEventListener(type,e=>{if(!card?.contains(e.target))interrupt()},{capture:true,passive:true});
 document.addEventListener('focusin',e=>{if(!card?.contains(e.target)&&e.target.matches('input,textarea,select,[contenteditable]'))interrupt()},true);
 document.addEventListener('visibilitychange',()=>{pressed=false;close();stopTimer();if(!document.hidden){lastActivity=now();schedule(1100)}});
 window.addEventListener('pagehide',()=>{close();stopTimer()});
 window.addEventListener('pageshow',()=>{pressed=false;lastActivity=now();schedule(1100)});
 window.addEventListener('imamstore:membership-rewards',()=>{dataEpoch++;reward=null;close();if(!flight)schedule(1200)});
 window.addEventListener('imamstore:voucher-wallet-update',()=>{dataEpoch++;close();if(!flight)schedule(1200)});
 // Only examine relevant overlay/transaction mutations while an offer is mounted.
 const observer=new MutationObserver(changes=>{
  if(!card)return;
  for(const m of changes){
   const n=m.target;if(card.contains(n))continue;
   if(n===document.body||n===document.documentElement||n.nodeType===1&&(n.matches(blockers)||n.closest(blockers))||[...m.addedNodes].some(x=>x.nodeType===1&&(x.matches(blockers)||x.querySelector(blockers)))){if(blocked())close();break}
  }
 });
 window.imamstoreSmartOffers=Object.freeze({version:'R87',getSession:()=>({shown:[...session.shown],last:session.last})});
 bind();schedule(3000);
})();
