/* ImamStore R12B — clean global order notification inbox.
 * A single existing Firestore listener, no extra document writes, no auto-opening
 * old notifications, and "read" never changes order status or review state.
 */
(()=>{
 'use strict';
 if(window.imamstoreNotificationCenterR12) return;
 const ID='imamOrderInboxR12';
 const STORAGE='imamsales:r12:reviewed:'; // keep existing R12A read flags
 const root=document.createElement('section');
 root.id=ID;
 root.setAttribute('aria-label','Notifikasi ImamStore');
 root.innerHTML=`
  <button type="button" class="imam-r12-bell" hidden aria-label="Notifikasi ImamStore" aria-haspopup="dialog" aria-expanded="false">
   <i class="fa-solid fa-bell" aria-hidden="true"></i>
   <span class="imam-r12-count" hidden></span>
  </button>
  <section class="imam-r12-panel" role="dialog" aria-label="Notifikasi ImamStore" hidden>
   <div class="imam-r12-head"><strong>Notifikasi</strong><button class="imam-r12-x" type="button" aria-label="Tutup notifikasi"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
   <p class="imam-r12-sub">Kabar pesanan dan pengingat promo member.</p>
   <div class="imam-r12-items" role="list"></div>
  </section>
  <div class="imam-r12-toast" role="status" aria-live="polite" hidden></div>`;
 const style=document.createElement('style');
 style.id='imamOrderInboxStyleR12';
 style.textContent=`
 #imamOrderInboxR12{position:fixed;left:16px;bottom:calc(92px + env(safe-area-inset-bottom,0px));z-index:2147482400;font-family:inherit;color:var(--ist-text,#233025)}
  #imamOrderInboxR12 button{font:inherit;cursor:pointer;transition:background-color .14s ease,transform .14s ease,box-shadow .14s ease}
 #imamOrderInboxR12 .imam-r12-bell{width:44px;height:44px;border-radius:calc(14px * var(--ist-radius-scale,1));border:1px solid var(--ist-line,#a5cc80);background:var(--ist-surface,#fff);color:var(--ist-strong,#4d7f2b);box-shadow:0 5px 16px color-mix(in srgb,var(--ist-scrim,#12220e) calc(15.29% * var(--ist-shadow-scale,1)),transparent);display:grid;place-items:center;position:relative;font-size:calc(19px * var(--ist-type-scale,1))}
 #imamOrderInboxR12 .imam-r12-bell:hover{background:var(--ist-surface,#f4faed)}
 #imamOrderInboxR12 .imam-r12-count{position:absolute;right:-6px;top:-7px;min-width:19px;height:19px;padding:0 4px;border-radius:999px;background:var(--ist-danger-fill,#c83c29);color:var(--ist-danger-ink,#fff);border:2px solid var(--ist-border,#fff);display:grid;place-items:center;font-size:calc(10px * var(--ist-type-scale,1));font-weight:700;line-height:1;box-sizing:content-box}
 #imamOrderInboxR12 .imam-r12-panel{position:absolute;bottom:54px;left:0;background:var(--ist-surface,#fff);width:min(358px,calc(100vw - 32px));max-height:min(66dvh,590px);overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;padding:18px;border:1px solid var(--ist-border,#e0e8d9);border-radius:calc(18px * var(--ist-radius-scale,1));box-shadow:0 16px 42px color-mix(in srgb,var(--ist-scrim,#091b10) calc(21.96% * var(--ist-shadow-scale,1)),transparent)}
 #imamOrderInboxR12 .imam-r12-head{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:calc(17px * var(--ist-type-scale,1))}
 #imamOrderInboxR12 .imam-r12-x{width:34px;height:34px;border:0;border-radius:50%;background:var(--ist-surface,#f1f5eb);color:var(--ist-strong,#344c29);display:grid;place-items:center}
 #imamOrderInboxR12 .imam-r12-sub{font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-muted,#687466);line-height:1.55;margin:6px 0 10px}
 #imamOrderInboxR12 .imam-r12-item{border-top:1px solid var(--ist-border,#e8eddf);display:grid;gap:8px;padding:14px 0;font-size:calc(13px * var(--ist-type-scale,1))}
 #imamOrderInboxR12 .imam-r12-item strong{font-size:calc(14px * var(--ist-type-scale,1))}
 #imamOrderInboxR12 .imam-r12-item p{margin:0;color:var(--ist-text,#4c5f4b);line-height:1.5;overflow-wrap:anywhere}
 #imamOrderInboxR12 .imam-r12-actions{display:flex;gap:8px}
 #imamOrderInboxR12 .imam-r12-actions button{flex:1;min-height:44px;padding:9px 10px;border-radius:calc(11px * var(--ist-radius-scale,1));border:1px solid var(--ist-line,#87ba4c);background:var(--ist-accent,#8cc63f);color:var(--ist-ink,#1b300d);font-size:calc(13px * var(--ist-type-scale,1));font-weight:700}
 #imamOrderInboxR12 .imam-r12-actions button:last-child{background:var(--ist-surface,#fff);color:var(--ist-strong,#466a30)}
 #imamOrderInboxR12 .imam-r12-empty{color:var(--ist-muted,#667465);font-size:calc(13px * var(--ist-type-scale,1));padding:13px 0;line-height:1.6}
 #imamOrderInboxR12 .imam-r12-toast{position:absolute;bottom:55px;left:0;width:min(352px,calc(100vw - 32px));box-sizing:border-box;background:var(--ist-surface,#fff);border:1px solid var(--ist-border,#dbe9d0);border-left:4px solid var(--ist-line,#8cc63f);border-radius:calc(15px * var(--ist-radius-scale,1));box-shadow:0 12px 34px color-mix(in srgb,var(--ist-scrim,#102010) calc(21.96% * var(--ist-shadow-scale,1)),transparent);padding:16px;line-height:1.55;font-size:calc(13px * var(--ist-type-scale,1))}
 #imamOrderInboxR12 .imam-r12-toast p{margin:7px 0 12px;color:var(--ist-text,#52614d)}
 #imamOrderInboxR12 button:active{transform:scale(.96)}
 #imamOrderInboxR12 button:focus-visible{outline:3px solid var(--ist-line,#8cc63f);outline-offset:2px}
 @media(prefers-reduced-motion:reduce){#imamOrderInboxR12 button{transition:none}}
 @media(max-width:390px){#imamOrderInboxR12{left:12px}#imamOrderInboxR12 .imam-r12-panel,#imamOrderInboxR12 .imam-r12-toast{width:calc(100vw - 24px)}}
 #imamOrderInboxR12 .imam-r61c-label{display:inline-flex;align-items:center;gap:6px;font-size:calc(11px * var(--ist-type-scale,1));font-weight:700;letter-spacing:.02em;color:var(--ist-strong,#527b30);background:var(--ist-surface,#eff6e5);border-radius:calc(7px * var(--ist-radius-scale,1));padding:5px 8px;justify-self:start}
 #imamOrderInboxR12 .imam-r61c-meta{font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-muted,#667465)}
 #imamOrderInboxR12 [hidden]{display:none}`;
 document.head.append(style);
 document.body.append(root);
 const bell=root.querySelector('.imam-r12-bell');
 const panel=root.querySelector('.imam-r12-panel');
 const count=root.querySelector('.imam-r12-count');
 const items=root.querySelector('.imam-r12-items');
 const toast=root.querySelector('.imam-r12-toast');
 const close=root.querySelector('.imam-r12-x');
 let uid='',unsubscribe=null,history=[],statuses=new Map(),bootstrapped=false,listenerAuth=null;
 let verifiedPage=null,feedError=null,generation=0,progress=null;
 const volatileReads=new Map(); // fallback if storage is unavailable
 const validId=x=>/^[A-Za-z0-9_-]{1,120}$/.test(String(x||''));
 const orderId=o=>String(o?.orderId||'');
 const completed=o=>String(o?.status||'').toLowerCase()==='completed';
 // R61C pure helpers: store status codes only, never customer or item details.
 const PROGRESS='imamsales:r61c:progress:',PROMO_READ='imamsales:r61c:promo-read:';
 const PROGRESS_LABELS=Object.freeze({confirmed:'Pesanan dikonfirmasi',processing:'Pesanan diproses',packed:'Pesanan dikemas',shipped:'Pesanan dikirim',delivered:'Pesanan tercatat terkirim',cancelled:'Pesanan dibatalkan',expired:'Batas pembayaran berakhir'});
 const canonicalStatus=value=>{const x=String(value||'').toLowerCase();return x==='canceled'?'cancelled':x;};
 const KNOWN=new Set(['checkout_created','pending','completed',...Object.keys(PROGRESS_LABELS)]);
 const isoDay=now=>new Date(now+7*3600000).toISOString().slice(0,10);
 function cleanProgress(value){
  const result=Object.create(null);
  if(!value||typeof value!=='object'||Array.isArray(value))return result;
  for(const [id,v] of Object.entries(value).slice(0,11))if(validId(id)&&v&&KNOWN.has(v.status))result[id]={status:v.status,unread:v.unread===true&&Object.hasOwn(PROGRESS_LABELS,v.status)};
  return result;
 }
 function nextProgress(prior,latest,owner){
  const result=Object.create(null);const old=cleanProgress(prior);
  for(const o of latest.slice(0,11)){
   const id=orderId(o),status=canonicalStatus(o.status);if(o.uid!==owner||!validId(id)||!KNOWN.has(status))continue;
   const before=old[id];result[id]={status,unread:!!(Object.hasOwn(PROGRESS_LABELS,status)&&before&&(before.status!==status||before.unread))};
  }
  return result;
 }
 function cleanOffers(snapshot,owner,now=Date.now()){
  if(!snapshot||snapshot.uid!==owner||snapshot.active!==true||!Number.isSafeInteger(snapshot.at)||snapshot.at>now||now-snapshot.at>15*60000||!Array.isArray(snapshot.offers))return [];
  const today=isoDay(now),until=isoDay(now+7*86400000),seen=new Set(),result=[];
  for(const o of snapshot.offers.slice(0,5)){
   if(typeof o?.name!=='string'||!o.name.trim()||o.name.length>200||typeof o.expiresOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(o.expiresOn)||o.expiresOn<today||o.expiresOn>until)continue;
   const key=JSON.stringify([o.name,o.expiresOn]);if(seen.has(key))continue;seen.add(key);result.push({key,name:o.name,expiresOn:o.expiresOn});
  }return result;
 }
 // R61C.1: public number is presentation only; the stored ID remains the key.
 function noticeOrderNumber(o){
  const number=typeof o?.orderNumber==='string'?o.orderNumber.trim():'';
  if(number&&/^[A-Za-z0-9_-]{1,100}$/.test(number)&&!/^ORD-[a-f0-9]{20,}$/i.test(number))return number;
  const legacy=orderId(o);return /^IS-[A-Za-z0-9]{1,20}$/.test(legacy)?legacy:'';
 }
 // End R61C pure helpers.
 function verifiedOrder(id,owner){
  if(owner!==uid||owner!==currentOwner()||!verifiedPage||!validId(id))return null;
  const matches=verifiedPage.docs.map(doc=>({...doc.data(),orderId:doc.data().orderId||doc.id})).filter(o=>o.uid===owner&&orderId(o)===id);
  return matches.length===1?matches[0]:null;
 }
 async function goToOrder(id,owner,onOpened){
  if(!verifiedOrder(id,owner))return;
  if(typeof window.nexaiOpenOrderFromNotice!=='function'){
   closePanel();window.nexaiOpenOrders?.();return;
  }
  closePanel();
  try{if(await window.nexaiOpenOrderFromNotice(id,owner)&&owner===uid&&owner===currentOwner())onOpened();}
  catch(e){console.warn('[ImamStore] Rincian pesanan belum dapat dibuka',e);}
 }
 const currentOwner=()=>{try{const u=window.firebase?.auth?.()?.currentUser;return u&&!u.isAnonymous?u.uid:''}catch{return ''}};
 const readLocal=key=>{try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}};
 const writeLocal=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
 let promoSeen=new Set();
 const promoRead=()=>{const x=readLocal(PROMO_READ+uid);return new Set([...(Array.isArray(x)?x.filter(v=>typeof v==='string'&&v.length<=500).slice(-40):[]),...promoSeen]);};
 function promoItems(){const seen=promoRead();return cleanOffers(window.imamstoreMembership?.getReminderSnapshot?.(),uid).filter(x=>!seen.has(x.key));}
 function progressItems(){return Object.entries(progress||{}).filter(([,v])=>v.unread);}
 function closePanel(){panel.hidden=true;bell.setAttribute('aria-expanded','false');hideToast();}
 function addNotice(label,title,copy,actionLabel,action,dismiss){
  const card=document.createElement('article');card.className='imam-r12-item';card.setAttribute('role','listitem');
  const tag=document.createElement('span');tag.className='imam-r61c-label';tag.textContent=label;
  const heading=document.createElement('strong');heading.textContent=title;
  const text=document.createElement('p');text.textContent=copy;
  const actions=document.createElement('div');actions.className='imam-r12-actions';
  const a=document.createElement('button');a.type='button';a.textContent=actionLabel;a.onclick=action;
  const b=document.createElement('button');b.type='button';b.textContent='Tandai dibaca';b.onclick=dismiss;
  actions.append(a,b);card.append(tag,heading,text,actions);items.append(card);
 }
 function seeProgress(id,owner){if(owner!==uid||owner!==currentOwner()||!progress?.[id])return;progress[id].unread=false;writeLocal(PROGRESS+uid,progress);render();}
 function seePromo(key,owner){if(owner!==uid||owner!==currentOwner())return;promoSeen.add(key);writeLocal(PROMO_READ+uid,[...promoRead()].slice(-40));render();}

 const firstProduct=o=>Array.isArray(o?.items)?o.items.find(x=>validId(x?.productId))||null:null;
 function readMap(id){
  let disk={};try{const data=JSON.parse(localStorage.getItem(STORAGE+id)||'{}');if(data&&typeof data==='object'&&!Array.isArray(data))disk=data}catch{}
  return {...disk,...(volatileReads.get(id)||{})};
 }
 function writeMap(id,data){volatileReads.set(id,{...data});try{localStorage.setItem(STORAGE+id,JSON.stringify(data))}catch{}}
 function pendingItems(){const read=readMap(uid);return history.filter(o=>completed(o)&&read[orderId(o)]!=='read')}
 function hideToast(){toast.hidden=true;toast.replaceChildren();toast.dataset.orderId=''}
 function render(){
  if(!uid||currentOwner()!==uid){items.replaceChildren();bell.hidden=true;count.hidden=true;closePanel();return;}
  const pending=pendingItems(),updates=progressItems(),promos=promoItems(),total=pending.length+updates.length+promos.length;
  count.hidden=!total;
  count.textContent=total>9?'9+':String(total);
  bell.setAttribute('aria-label',total?`${total} notifikasi baru`:'Notifikasi ImamStore');
  // The bell is an unread indicator, not a permanent floating widget.
  bell.hidden=!uid||!total;
  items.replaceChildren();
  if(!total){
   closePanel();
   const empty=document.createElement('p');empty.className='imam-r12-empty';empty.textContent='Semua pemberitahuan sudah dilihat. Riwayat pesanan tetap tersedia di Pesanan Saya.';items.append(empty);return;
  }
  const owner=uid;
  for(const [id,v] of updates){
   const number=noticeOrderNumber(verifiedOrder(id,owner));
   addNotice('PESANAN',PROGRESS_LABELS[v.status],(number?'Pesanan #'+number+'. ':'')+'Lihat status terakhir pesanan Anda.','Lihat pesanan',()=>goToOrder(id,owner,()=>{if(progress?.[id]?.status===v.status)seeProgress(id,owner);}),()=>seeProgress(id,owner));
  }
  for(const offer of promos)addNotice('MEMBERSHIP',offer.name,'Promo tercatat berlaku sampai '+offer.expiresOn.split('-').reverse().join('/')+'. Kuota dan kelayakan tetap diperiksa saat digunakan.','Lihat membership',()=>{if(owner!==currentOwner())return;seePromo(offer.key,owner);closePanel();window.imamstoreMembership?.open?.();},()=>seePromo(offer.key,owner));
  for(const order of pending){
   const product=firstProduct(order);
   const card=document.createElement('article');card.className='imam-r12-item';card.setAttribute('role','listitem');
   const title=document.createElement('strong');title.textContent='Pesanan selesai';
   const body=document.createElement('p');body.textContent=product?'Bagaimana pengalamanmu dengan '+String(product.nama||'produk ini')+'? Yuk, beri ulasan.':'Pesanan telah selesai. Lihat rinciannya di Pesanan Saya.';
   const actions=document.createElement('div');actions.className='imam-r12-actions';
   const action=document.createElement('button');action.type='button';action.textContent=product?'Beri Ulasan':'Lihat Pesanan';
   action.onclick=()=>openReview(order);
   const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Nanti Saja';
   dismiss.title='Sembunyikan pengingat tanpa mengubah status pesanan atau ulasan';
   dismiss.onclick=()=>markSeen(order);
   actions.append(action,dismiss);card.append(title,body,actions);items.append(card);
  }
 }
 function markSeen(order){if(!uid||uid!==currentOwner()||order.uid!==uid)return;const key=orderId(order);if(!key)return;
  const map=readMap(uid);map[key]='read';writeMap(uid,map);
  if(toast.dataset.orderId===key)hideToast();
  render();
 }
 function openReview(order){
  if(!uid||uid!==currentOwner()||order.uid!==uid)return;
  const product=firstProduct(order);
  if(product&&typeof window.imamstoreCustomerTrust?.openFromOrder==='function'){
   try{closePanel();window.imamstoreCustomerTrust.openFromOrder(String(product.productId),orderId(order));markSeen(order);return}catch(e){console.warn('[ImamStore] Review UI unavailable',e)}
  }
  return goToOrder(orderId(order),uid,()=>markSeen(order));
 }
 function showToast(order){
  const id=orderId(order);if(!id||readMap(uid)[id]==='read')return;
  hideToast();toast.dataset.orderId=id;
  const product=firstProduct(order);
  const title=document.createElement('strong');title.textContent='Pesananmu sudah selesai!';
  const copy=document.createElement('p');copy.textContent=product?'Beri ulasan untuk '+String(product.nama||'produk ini')+' jika berkenan.':'Kamu dapat memeriksa rincian pesanan sekarang.';
  const actions=document.createElement('div');actions.className='imam-r12-actions';
  const review=document.createElement('button');review.type='button';review.textContent=product?'Beri Ulasan':'Lihat Pesanan';review.onclick=()=>openReview(order);
  const later=document.createElement('button');later.type='button';later.textContent='Nanti Saja';later.onclick=()=>markSeen(order);
  actions.append(review,later);toast.append(title,copy,actions);toast.hidden=false;
 }
 function reset(){
  if(unsubscribe){try{unsubscribe()}catch{}}unsubscribe=null;
  ++generation;uid='';history=[];statuses.clear();bootstrapped=false;verifiedPage=null;feedError=null;progress=null;promoSeen=new Set();
  hideToast();items.replaceChildren();count.hidden=true;bell.hidden=true;panel.hidden=true;bell.setAttribute('aria-expanded','false');
 }
 function subscribe(user){
  if(user?.uid&&user.uid===uid&&unsubscribe)return;
  reset();if(!user||user.isAnonymous||!window.firebase?.firestore||!window.firebase?.auth)return;
  uid=user.uid;const subscribedUid=uid,epoch=generation;progress=null; // wait for a server-confirmed page
  // Shared, server-confirmed newest page for both the inbox and Pesanan Saya.
  // One look-ahead document supports accurate ten-at-a-time pagination.
  const query=firebase.firestore().collection('orders').where('uid','==',uid).orderBy('createdAt','desc').limit(11);
  unsubscribe=query.onSnapshot({includeMetadataChanges:false},snapshot=>{
   if(epoch!==generation||uid!==subscribedUid||currentOwner()!==subscribedUid||snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites)return;
   verifiedPage={docs:Array.from(snapshot.docs),receivedAt:Date.now()};feedError=null;
   const latest=snapshot.docs.map(doc=>({...doc.data(),orderId:doc.data().orderId||doc.id})).filter(o=>o.uid===subscribedUid);
   progress=nextProgress(progress??readLocal(PROGRESS+uid),latest,uid);writeLocal(PROGRESS+uid,progress);
   const transitions=[];
   for(const data of latest){
    const key=orderId(data),now=String(data.status||'').toLowerCase(),previous=statuses.get(key);
    // Initial server snapshot is baseline. Previously completed orders never trigger an automatic toast.
    if(bootstrapped&&previous!==undefined&&previous!=='completed'&&now==='completed'&&readMap(uid)[key]!=='read')transitions.push(data);
    statuses.set(key,now);
    window.dispatchEvent(new CustomEvent('imamstore:order-update',{detail:{uid,order:data}}));
   }
   const currentIds=new Set(latest.map(orderId));
   for(const key of statuses.keys())if(!currentIds.has(key))statuses.delete(key);
   history=latest.filter(completed);render();
   // Notify only the authenticated customer's in-page consumers; never put order data in the event.
   window.dispatchEvent(new CustomEvent('imamstore:order-feed',{detail:{uid:subscribedUid}}));
   if(transitions.length){if(!panel.hidden)hideToast();else showToast(transitions[0]);}
   bootstrapped=true;
  },error=>{
   if(epoch!==generation||uid!==subscribedUid||currentOwner()!==subscribedUid)return;
   feedError=String(error?.code||'unknown');verifiedPage=null;progress=null;history=[];
   console.warn('[ImamStore] order feed error',feedError);
   window.dispatchEvent(new CustomEvent('imamstore:order-feed-error',{detail:{uid:subscribedUid,code:feedError}}));
   hideToast();render();
  });
 }
 bell.onclick=()=>{if(bell.hidden)return;render();if(bell.hidden)return;panel.hidden=!panel.hidden;bell.setAttribute('aria-expanded',String(!panel.hidden));hideToast()};
 close.onclick=()=>{panel.hidden=true;bell.setAttribute('aria-expanded','false')};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){panel.hidden=true;bell.setAttribute('aria-expanded','false');if(!bell.hidden)bell.focus()}});
 window.addEventListener('storage',e=>{if(!uid||uid!==currentOwner())return;if(e.key===STORAGE+uid){volatileReads.delete(uid);render();if(!pendingItems().length)hideToast()}else if(e.key===PROGRESS+uid&&verifiedPage&&progress){const incoming=cleanProgress(readLocal(PROGRESS+uid));for(const [id,v] of Object.entries(progress))if(incoming[id]?.status===v.status&&incoming[id].unread===false)v.unread=false;render();}else if(e.key===PROMO_READ+uid)render();});
 window.addEventListener('imamstore:membership-reminders',()=>render());
 window.addEventListener('imamstore:membership-state',()=>render());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});
 function connect(){
  if(window.firebase?.auth?.())listenerAuth=firebase.auth().onAuthStateChanged(subscribe);
  else setTimeout(connect,600);
 }
 connect();
 window.imamstoreNotificationCenterR12=Object.freeze({
  open:()=>{if(!bell.hidden)bell.click()},refresh:render,
  // Returns only this currently authenticated UID's last server-confirmed page.
  // Firestore documents are deliberately not put in a public DOM event.
  getLatestPage:requestedUid=>{
   const current=window.firebase?.auth?.()?.currentUser;
   if(!verifiedPage||!uid||requestedUid!==uid||!current||current.isAnonymous||current.uid!==uid)return null;
   return {docs:verifiedPage.docs.slice(),receivedAt:verifiedPage.receivedAt};
  },
  lastError:requestedUid=>requestedUid===uid?feedError:null
 });
})();
