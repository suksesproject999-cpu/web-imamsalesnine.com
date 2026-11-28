/* ImamStore R12 — one global order listener. No additional modal-only listener.
 * Persisted order status is the notification source of truth; localStorage only
 * remembers whether THIS browser dismissed an invitation. No push permission.
 */
(()=>{'use strict';
 const KEY='imamsales:r12:reviewed:';
 const root=document.createElement('section');root.id='imamOrderInboxR12';root.innerHTML=`
  <button type="button" class="imam-r12-bell" aria-label="Lihat notifikasi pesanan" aria-expanded="false">🔔 <span class="imam-r12-count" hidden>0</span></button>
  <div class="imam-r12-panel" hidden><div class="imam-r12-head"><strong>Notifikasi Pesanan</strong><button class="imam-r12-x" type="button" aria-label="Tutup notifikasi">×</button></div>
  <p class="imam-r12-sub">Perkembangan pesanan terbaru dari akunmu.</p><div class="imam-r12-items" role="list"></div></div>
  <div class="imam-r12-toast" role="status" hidden></div>`;
 const css=document.createElement('style');css.textContent=`
 #imamOrderInboxR12{position:fixed;left:14px;bottom:calc(105px + env(safe-area-inset-bottom,0px));z-index:2147482400;font-family:inherit;color:#233025}
 #imamOrderInboxR12 button{font:inherit;cursor:pointer}
 #imamOrderInboxR12 .imam-r12-bell{width:49px;height:49px;border-radius:50%;border:1px solid #abc98f;background:#f5faef;box-shadow:0 8px 24px #0b1b1333;color:#3b6f1b;font-size:26px;position:relative}
 #imamOrderInboxR12 .imam-r12-count{position:absolute;right:-3px;top:-5px;font-size:11px;font-weight:800;color:#fff;background:#cf5038;border:2px solid white;padding:2px 6px;border-radius:999px}
 #imamOrderInboxR12 [hidden]{display:none!important}
 #imamOrderInboxR12 .imam-r12-panel{position:absolute;left:0;bottom:60px;width:min(360px,calc(100vw - 28px));max-height:60dvh;overflow:auto;background:white;border:1px solid #e0e9d9;border-radius:17px;box-shadow:0 15px 48px #0b221844;padding:16px;box-sizing:border-box}
 #imamOrderInboxR12 .imam-r12-head{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:16px}
 #imamOrderInboxR12 .imam-r12-x{border:0;background:#f0f5e9;border-radius:50%;width:35px;height:35px;font-size:21px}
 #imamOrderInboxR12 .imam-r12-sub{font-size:12px;color:#677663;line-height:1.5;margin:4px 0 12px}
 #imamOrderInboxR12 .imam-r12-item{border-top:1px solid #e8eddf;padding:12px 0;display:grid;gap:7px;font-size:13px}
 #imamOrderInboxR12 .imam-r12-item p{margin:0;color:#52604b;line-height:1.5}
 #imamOrderInboxR12 .imam-r12-actions{display:flex;gap:8px}
 #imamOrderInboxR12 .imam-r12-actions button{min-height:42px;border-radius:10px;padding:8px 12px;border:1px solid #8cc63f;font-size:13px;font-weight:700;background:#8cc63f;color:#22330c;flex:1}
 #imamOrderInboxR12 .imam-r12-actions button:last-child{background:#fff;color:#466d2c}
 #imamOrderInboxR12 .imam-r12-toast{position:absolute;left:0;bottom:62px;width:min(350px,calc(100vw - 28px));border:1px solid #dce9cf;border-left:4px solid #8cc63f;border-radius:14px;background:#fff;box-shadow:0 11px 36px #08130d33;padding:15px;box-sizing:border-box;font-size:13px;line-height:1.5}
 #imamOrderInboxR12 button:active{transform:scale(.97)}
 #imamOrderInboxR12 button:focus-visible{outline:3px solid #8cc63f;outline-offset:2px}`;
 document.head.append(css);document.body.append(root);
 const bell=root.querySelector('.imam-r12-bell'),panel=root.querySelector('.imam-r12-panel'),count=root.querySelector('.imam-r12-count'),items=root.querySelector('.imam-r12-items'),toast=root.querySelector('.imam-r12-toast');
 let activeUid='',stop=null,unread=[],lastStatus=new Map(),started=false;
 function read(key){try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}}
 function save(key,data){try{localStorage.setItem(key,JSON.stringify(data))}catch{}}
 const docKey=d=>String(d.orderId||'');
 const validId=x=>/^[A-Za-z0-9_-]{1,120}$/.test(String(x||''));
 function done(order){return String(order.status||'').toLowerCase()==='completed'}
 function firstReview(order){return (order.items||[]).find(x=>validId(x.productId))||null}
 function markRead(order){const key=KEY+activeUid;const d=read(key);d[docKey(order)]='read';save(key,d);render();}
 function openReview(order){
  markRead(order);panel.hidden=true;bell.setAttribute('aria-expanded','false');
  const item=firstReview(order);
  if(item&&typeof window.imamstoreCustomerTrust?.openFromOrder==='function'){
   try{window.imamstoreCustomerTrust.openFromOrder(String(item.productId),docKey(order))}catch{window.nexaiOpenOrders?.()}
  }else window.nexaiOpenOrders?.();
 }
 function render(){
  const seen=read(KEY+activeUid);unread=unread.filter(o=>done(o));
  const pending=unread.filter(o=>seen[docKey(o)]!=='read');count.hidden=!pending.length;count.textContent=pending.length>9?'9+':String(pending.length);
  items.replaceChildren();
  if(!unread.length){const p=document.createElement('p');p.textContent='Belum ada pesanan selesai dalam daftar terbaru.';items.append(p)}
  for(const order of unread){
   const item=firstReview(order),card=document.createElement('article');card.className='imam-r12-item';card.setAttribute('role','listitem');
   const title=document.createElement('strong');title.textContent='Pesanan selesai'+(seen[docKey(order)]==='read'?' · dibaca':' · baru');
   const p=document.createElement('p');p.textContent=item?'Yuk, beri ulasan untuk '+String(item.nama||'produk ini')+'.':'Lihat perkembangan pesananmu.';
   const actions=document.createElement('div');actions.className='imam-r12-actions';
   const review=document.createElement('button');review.textContent=item?'Beri Ulasan':'Lihat Pesanan';review.onclick=()=>openReview(order);
   const later=document.createElement('button');later.textContent='Tandai Dibaca';later.onclick=()=>markRead(order);
   actions.append(review,later);card.append(title,p,actions);items.append(card);
  }
 }
 function showToast(order){
  const item=firstReview(order);toast.replaceChildren();
  const title=document.createElement('strong');title.textContent='Pesananmu sudah selesai! 🎉';
  const p=document.createElement('p');p.textContent=item?'Ingin mengulas '+String(item.nama||'produk ini')+'?':'Lihat rincian pesanan.';
  const actions=document.createElement('div');actions.className='imam-r12-actions';
  const a=document.createElement('button');a.textContent='Beri Ulasan';a.onclick=()=>{toast.hidden=true;openReview(order)};
  const b=document.createElement('button');b.textContent='Nanti Saja';b.onclick=()=>{toast.hidden=true;render()};
  actions.append(a,b);toast.append(title,p,actions);toast.hidden=false;
 }
 function reset(){if(stop){try{stop()}catch{}}stop=null;activeUid='';unread=[];lastStatus.clear();items.replaceChildren();count.hidden=true;panel.hidden=true;toast.hidden=true;bell.hidden=true;bell.setAttribute('aria-expanded','false');}
 function subscribe(user){
  reset();if(!user||user.isAnonymous||!window.firebase?.firestore)return;
  activeUid=user.uid;bell.hidden=false;const uid=activeUid;started=false;
  const query=firebase.firestore().collection('orders').where('uid','==',uid).orderBy('createdAt','desc').limit(10);
  stop=query.onSnapshot({includeMetadataChanges:true},snap=>{
   if(activeUid!==uid||firebase.auth().currentUser?.uid!==uid||snap.metadata?.fromCache)return;
   const seen=read(KEY+uid),docs=snap.docs.map(x=>({...x.data(),orderId:x.data().orderId||x.id}));
   const newly=[];
   for(const d of docs){const prev=lastStatus.get(docKey(d)),st=String(d.status||'').toLowerCase();
    if(st==='completed'&&seen[docKey(d)]!=='read'&&(prev!==st))newly.push(d);
    lastStatus.set(docKey(d),st);
    window.dispatchEvent(new CustomEvent('imamstore:order-update',{detail:{uid,order:d}}));
   }
   unread=docs.filter(d=>done(d));render();
   if(started && newly.length)showToast(newly[0]);
   else if(!started && newly.length){
    // On a new visit show one gentle reminder, never multiple old-order popups.
    const alertKey='imamsales:r12:initial:'+uid,shown=read(alertKey);
    const fresh=newly.find(x=>!shown[docKey(x)]);
    if(fresh){shown[docKey(fresh)]=1;save(alertKey,shown);showToast(fresh)}
   }
   started=true;
  },()=>{count.hidden=true;});
 }
 bell.onclick=()=>{panel.hidden=!panel.hidden;bell.setAttribute('aria-expanded',String(!panel.hidden));toast.hidden=true};
 root.querySelector('.imam-r12-x').onclick=()=>{panel.hidden=true;bell.setAttribute('aria-expanded','false')};
 bell.hidden=true;
 const connect=()=>{if(window.firebase?.auth?.()){firebase.auth().onAuthStateChanged(subscribe)}else setTimeout(connect,600)};
 connect();
 window.imamstoreNotificationCenterR12=Object.freeze({open:()=>bell.click(),refresh:render});
})();
