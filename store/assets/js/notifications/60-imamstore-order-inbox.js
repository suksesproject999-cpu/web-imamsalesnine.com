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
 root.setAttribute('aria-label','Notifikasi pesanan');
 root.innerHTML=`
  <button type="button" class="imam-r12-bell" hidden aria-label="Notifikasi pesanan" aria-haspopup="dialog" aria-expanded="false">
   <i class="fa-solid fa-bell" aria-hidden="true"></i>
   <span class="imam-r12-count" hidden></span>
  </button>
  <section class="imam-r12-panel" role="dialog" aria-label="Notifikasi Pesanan" hidden>
   <div class="imam-r12-head"><strong>Notifikasi Pesanan</strong><button class="imam-r12-x" type="button" aria-label="Tutup notifikasi"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
   <p class="imam-r12-sub">Kabar pesanan yang belum kamu lihat. Kamu bisa memberikan ulasan kapan saja lewat Pesanan Saya.</p>
   <div class="imam-r12-items" role="list"></div>
  </section>
  <div class="imam-r12-toast" role="status" aria-live="polite" hidden></div>`;
 const style=document.createElement('style');
 style.id='imamOrderInboxStyleR12';
 style.textContent=`
 #imamOrderInboxR12{position:fixed;left:16px;bottom:calc(92px + env(safe-area-inset-bottom,0px));z-index:2147482400;font-family:inherit;color:#233025}
  #imamOrderInboxR12 button{font:inherit;cursor:pointer;transition:background-color .14s ease,transform .14s ease,box-shadow .14s ease}
 #imamOrderInboxR12 .imam-r12-bell{width:44px;height:44px;border-radius:14px;border:1px solid #a5cc80;background:#fff;color:#4d7f2b;box-shadow:0 5px 16px #12220e27;display:grid;place-items:center;position:relative;font-size:19px}
 #imamOrderInboxR12 .imam-r12-bell:hover{background:#f4faed}
 #imamOrderInboxR12 .imam-r12-count{position:absolute;right:-6px;top:-7px;min-width:19px;height:19px;padding:0 4px;border-radius:999px;background:#c83c29;color:#fff;border:2px solid #fff;display:grid;place-items:center;font-size:10px;font-weight:700;line-height:1;box-sizing:content-box}
 #imamOrderInboxR12 .imam-r12-panel{position:absolute;bottom:54px;left:0;background:#fff;width:min(358px,calc(100vw - 32px));max-height:min(66dvh,590px);overflow-y:auto;overscroll-behavior:contain;box-sizing:border-box;padding:18px;border:1px solid #e0e8d9;border-radius:18px;box-shadow:0 16px 42px #091b1038}
 #imamOrderInboxR12 .imam-r12-head{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:17px}
 #imamOrderInboxR12 .imam-r12-x{width:34px;height:34px;border:0;border-radius:50%;background:#f1f5eb;color:#344c29;display:grid;place-items:center}
 #imamOrderInboxR12 .imam-r12-sub{font-size:12px;color:#687466;line-height:1.55;margin:6px 0 10px}
 #imamOrderInboxR12 .imam-r12-item{border-top:1px solid #e8eddf;display:grid;gap:8px;padding:14px 0;font-size:13px}
 #imamOrderInboxR12 .imam-r12-item strong{font-size:14px}
 #imamOrderInboxR12 .imam-r12-item p{margin:0;color:#4c5f4b;line-height:1.5;overflow-wrap:anywhere}
 #imamOrderInboxR12 .imam-r12-actions{display:flex;gap:8px}
 #imamOrderInboxR12 .imam-r12-actions button{flex:1;min-height:44px;padding:9px 10px;border-radius:11px;border:1px solid #87ba4c;background:#8cc63f;color:#1b300d;font-size:13px;font-weight:700}
 #imamOrderInboxR12 .imam-r12-actions button:last-child{background:#fff;color:#466a30}
 #imamOrderInboxR12 .imam-r12-empty{color:#667465;font-size:13px;padding:13px 0;line-height:1.6}
 #imamOrderInboxR12 .imam-r12-toast{position:absolute;bottom:55px;left:0;width:min(352px,calc(100vw - 32px));box-sizing:border-box;background:#fff;border:1px solid #dbe9d0;border-left:4px solid #8cc63f;border-radius:15px;box-shadow:0 12px 34px #10201038;padding:16px;line-height:1.55;font-size:13px}
 #imamOrderInboxR12 .imam-r12-toast p{margin:7px 0 12px;color:#52614d}
 #imamOrderInboxR12 button:active{transform:scale(.96)}
 #imamOrderInboxR12 button:focus-visible{outline:3px solid #8cc63f;outline-offset:2px}
 @media(prefers-reduced-motion:reduce){#imamOrderInboxR12 button{transition:none}}
 @media(max-width:390px){#imamOrderInboxR12{left:12px}#imamOrderInboxR12 .imam-r12-panel,#imamOrderInboxR12 .imam-r12-toast{width:calc(100vw - 24px)}}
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
 let verifiedPage=null,feedError=null;
 const volatileReads=new Map(); // fallback if storage is unavailable
 const validId=x=>/^[A-Za-z0-9_-]{1,120}$/.test(String(x||''));
 const orderId=o=>String(o?.orderId||'');
 const completed=o=>String(o?.status||'').toLowerCase()==='completed';
 const firstProduct=o=>Array.isArray(o?.items)?o.items.find(x=>validId(x?.productId))||null:null;
 function readMap(id){
  let disk={};try{const data=JSON.parse(localStorage.getItem(STORAGE+id)||'{}');if(data&&typeof data==='object'&&!Array.isArray(data))disk=data}catch{}
  return {...disk,...(volatileReads.get(id)||{})};
 }
 function writeMap(id,data){volatileReads.set(id,{...data});try{localStorage.setItem(STORAGE+id,JSON.stringify(data))}catch{}}
 function pendingItems(){const read=readMap(uid);return history.filter(o=>completed(o)&&read[orderId(o)]!=='read')}
 function hideToast(){toast.hidden=true;toast.replaceChildren();toast.dataset.orderId=''}
 function render(){
  const pending=pendingItems();
  count.hidden=!pending.length;
  count.textContent=pending.length>9?'9+':String(pending.length);
  bell.setAttribute('aria-label',pending.length?`${pending.length} notifikasi pesanan baru`:'Notifikasi pesanan');
  // The bell is an unread indicator, not a permanent floating widget.
  bell.hidden=!uid||!pending.length;
  items.replaceChildren();
  if(!pending.length){
   const empty=document.createElement('p');empty.className='imam-r12-empty';empty.textContent='Semua pemberitahuan sudah dilihat. Riwayat pesanan tetap tersedia di Pesanan Saya.';items.append(empty);return;
  }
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
 function markSeen(order){if(!uid)return;const key=orderId(order);if(!key)return;
  const map=readMap(uid);map[key]='read';writeMap(uid,map);
  if(toast.dataset.orderId===key)hideToast();
  render();
 }
 function openReview(order){
  const product=firstProduct(order);
  markSeen(order);
  panel.hidden=true;bell.setAttribute('aria-expanded','false');hideToast();
  if(product&&typeof window.imamstoreCustomerTrust?.openFromOrder==='function'){
   try{window.imamstoreCustomerTrust.openFromOrder(String(product.productId),orderId(order));return}catch(e){console.warn('[ImamStore] Review UI unavailable',e)}
  }
  if(typeof window.nexaiOpenOrders==='function')window.nexaiOpenOrders();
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
  uid='';history=[];statuses.clear();bootstrapped=false;verifiedPage=null;feedError=null;
  hideToast();items.replaceChildren();count.hidden=true;bell.hidden=true;panel.hidden=true;bell.setAttribute('aria-expanded','false');
 }
 function subscribe(user){
  if(user?.uid&&user.uid===uid&&unsubscribe)return;
  reset();if(!user||user.isAnonymous||!window.firebase?.firestore||!window.firebase?.auth)return;
  uid=user.uid;const subscribedUid=uid;
  // Shared, server-confirmed newest page for both the inbox and Pesanan Saya.
  // One look-ahead document supports accurate ten-at-a-time pagination.
  const query=firebase.firestore().collection('orders').where('uid','==',uid).orderBy('createdAt','desc').limit(11);
  unsubscribe=query.onSnapshot({includeMetadataChanges:false},snapshot=>{
   if(uid!==subscribedUid||firebase.auth().currentUser?.uid!==subscribedUid||snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites)return;
   verifiedPage={docs:Array.from(snapshot.docs),receivedAt:Date.now()};feedError=null;
   const latest=snapshot.docs.map(doc=>({...doc.data(),orderId:doc.data().orderId||doc.id}));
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
   feedError=String(error?.code||'unknown');verifiedPage=null;
   console.warn('[ImamStore] order feed error',feedError);
   window.dispatchEvent(new CustomEvent('imamstore:order-feed-error',{detail:{uid:subscribedUid,code:feedError}}));
   hideToast();count.hidden=true;bell.hidden=true;
  });
 }
 bell.onclick=()=>{if(bell.hidden)return;panel.hidden=!panel.hidden;bell.setAttribute('aria-expanded',String(!panel.hidden));hideToast()};
 close.onclick=()=>{panel.hidden=true;bell.setAttribute('aria-expanded','false')};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){panel.hidden=true;bell.setAttribute('aria-expanded','false');if(!bell.hidden)bell.focus()}});
 window.addEventListener('storage',e=>{if(uid&&e.key===STORAGE+uid){volatileReads.delete(uid);render();if(!pendingItems().length)hideToast()}});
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
