
(function(){
 'use strict';
 const drawer=document.getElementById('imamstoreMenuDrawer');
 const trigger=document.getElementById('imamstoreMenuOpen');
 if(!drawer||!trigger)return;
 const pane=drawer.querySelector('.ism-panel'),scrim=drawer.querySelector('.ism-scrim');
 const closeButton=document.getElementById('imamstoreMenuClose');
 const track=document.getElementById('imamstoreTracking'),account=document.getElementById('imamstoreAccountStatus');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 let state='closed',lastFocus=null,trackFocus=null,motionReady=false;
 let exitTimer=0,focusTimer=0,gesture=null,dragFrame=0,ignoreClickUntil=0;
 let onClosed=[];
 const isOpen=()=>state==='open';
 function lockScroll(){document.body.classList.add('ism-scroll-locked')}
 function unlockScroll(){document.body.classList.remove('ism-scroll-locked')}
 function stopTimers(){clearTimeout(exitTimer);clearTimeout(focusTimer);exitTimer=focusTimer=0}
 function focusSafe(element){if(element?.isConnected)try{element.focus({preventScroll:true})}catch{element.focus()}}
 function flushCallbacks(){const callbacks=onClosed.splice(0);for(const fn of callbacks)try{fn()}catch(error){console.error('[ImamStore menu]',error)}}
 function stopDrag(){
  if(dragFrame){cancelAnimationFrame(dragFrame);dragFrame=0}
  gesture=null;drawer.classList.remove('ism-dragging');
  pane.style.removeProperty('transform');scrim.style.removeProperty('opacity');
 }
 function finishClose(){
  if(state!=='closing')return;
  stopTimers();state='closed';motionReady=false;drawer.classList.remove('ism-active');
  if(track.hidden){unlockScroll();if(drawer.contains(document.activeElement)||document.activeElement===document.body)focusSafe(lastFocus||trigger)}
  drawer.inert=true;drawer.setAttribute('aria-hidden','true');
  flushCallbacks();
 }
 function show(){
  if(state==='open')return;
  const wasClosed=state==='closed';
  stopTimers();stopDrag();
  if(wasClosed){lastFocus=document.activeElement;lockScroll()}
  onClosed.length=0;
  // Keep the drawer mounted offscreen at all times. Avoid display:none -> layout -> double rAF.
  drawer.inert=false;drawer.removeAttribute('aria-hidden');
  motionReady=false;drawer.classList.add('ism-active','ism-open');
  state='open';trigger.setAttribute('aria-expanded','true');
  if(reduced.matches)finishOpen();
  else focusTimer=setTimeout(finishOpen,560);
 }
 function finishOpen(){
  if(!isOpen()||motionReady||gesture?.dragging)return;
  clearTimeout(focusTimer);focusTimer=0;motionReady=true;
  if(!drawer.contains(document.activeElement))focusSafe(closeButton);
 }
 function close(afterClose){
  if(typeof afterClose==='function')onClosed.push(afterClose);
  if(state==='closed'){flushCallbacks();return}
  if(state==='closing')return;
  stopTimers();stopDrag();
  state='closing';motionReady=false;drawer.classList.remove('ism-open');
  trigger.setAttribute('aria-expanded','false');
  if(reduced.matches){finishClose();return}
  // transitionend is the primary signal; timeout handles background tabs / cancelled motion.
  exitTimer=setTimeout(finishClose,560);
 }
 pane.addEventListener('transitionend',event=>{
  if(event.target!==pane||event.propertyName!=='transform')return;
  if(state==='closing')finishClose();
  else if(isOpen())finishOpen();
 });
 function loginUser(){const u=window.firebase?.auth?.()?.currentUser;return u&&!u.isAnonymous?u:null}
 function syncAccount(){
  const u=loginUser(),inButton=document.getElementById('imamstoreMenuLogin'),outButton=document.getElementById('imamstoreMenuLogout');
  if(!u){account.textContent='Belanja tanpa login. Masuk hanya untuk membuat pesanan dan melihat riwayat akun.';inButton.hidden=false;outButton.hidden=true}
  else{account.textContent='Masuk sebagai '+(u.email||u.displayName||'Pelanggan ImamStore');inButton.hidden=true;outButton.hidden=false}
 }
 // Initially remove HTML's hidden flag once, keeping the closed panel offscreen and inert.
 drawer.inert=true;drawer.setAttribute('aria-hidden','true');drawer.hidden=false;
 trigger.setAttribute('aria-expanded','false');
 trigger.addEventListener('click',show);
 closeButton.addEventListener('click',()=>close());
 scrim.addEventListener('click',()=>close());
 // One pointer engine: vertical scrolling stays native; only horizontal right intent grabs the panel.
 // An implicit TOUCH capture starts on a child button. Transferring it to pane fires
 // lostpointercapture on that child; that is not a cancel of our new pane capture.
 function readOffset(width){
  const transform=window.getComputedStyle(pane).transform;
  const match=/^matrix(3d)?\(([^)]+)\)$/.exec(transform);
  if(!match)return 0;
  const values=match[2].split(',').map(Number),x=values[match[1]?12:4];
  return Math.min(width,Math.max(0,Number.isFinite(x)?x:0));
 }
 function renderDrag(){
  dragFrame=0;if(!gesture?.dragging)return;
  const dx=Math.min(gesture.width,Math.max(0,gesture.dx));
  pane.style.transform='translate3d('+dx+'px,0,0)';
  scrim.style.opacity=String(Math.max(0,1-dx/gesture.width));
 }
 function updateDrag(g,x){
  g.travel=x-g.x;
  g.dx=Math.min(g.width,Math.max(0,g.origin+g.travel-g.anchorDx));
 }
 const pointerOptions={passive:true,capture:true};
 pane.addEventListener('pointerdown',event=>{
  if(!isOpen()||gesture?.dragging||gesture?.settling||!event.isPrimary||(event.pointerType==='mouse'&&event.button!==0))return;
  gesture={id:event.pointerId,x:event.clientX,y:event.clientY,at:performance.now(),dx:0,travel:0,origin:0,anchorDx:0,width:Math.max(1,pane.getBoundingClientRect().width),dragging:false,settling:false};
 },pointerOptions);
 pane.addEventListener('pointermove',event=>{
  const g=gesture;if(!g||event.pointerId!==g.id||!isOpen()||g.settling)return;
  const dx=event.clientX-g.x,dy=event.clientY-g.y;
  if(!g.dragging){
   if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){gesture=null;return}
   if(dx<-10&&Math.abs(dx)>Math.abs(dy)){gesture=null;return}
   if(dx<10||dx<Math.abs(dy)*1.15)return;
   // When grabbed mid-opening, freeze the *visual* position, not the open target.
   if(!motionReady){g.origin=readOffset(g.width);g.anchorDx=dx}
   g.dragging=true;
   clearTimeout(focusTimer);focusTimer=0;
   drawer.classList.add('ism-dragging');
   updateDrag(g,event.clientX);renderDrag();
   try{pane.setPointerCapture(g.id)}catch{}
   return;
  }
  updateDrag(g,event.clientX);
  if(!dragFrame)dragFrame=requestAnimationFrame(renderDrag);
 },pointerOptions);
 function settleDrag(event,cancelled=false){
  const g=gesture;if(!g||event.pointerId!==g.id)return;
  if(!g.dragging){gesture=null;return}
  if(g.settling)return;g.settling=true;
  if(!cancelled&&Number.isFinite(event.clientX))updateDrag(g,event.clientX);
  ignoreClickUntil=performance.now()+320;
  if(dragFrame){cancelAnimationFrame(dragFrame);dragFrame=0}
  renderDrag();
  const elapsed=Math.max(1,performance.now()-g.at);
  const shouldClose=!cancelled&&(g.travel>=Math.min(88,g.width*.25)||(g.travel>36&&g.travel/elapsed>.45));
  // Commit the exact last finger position before returning to the original R64.2 transition.
  requestAnimationFrame(()=>{
   if(gesture!==g)return;
   void pane.offsetWidth;
   drawer.classList.remove('ism-dragging');
   pane.style.removeProperty('transform');scrim.style.removeProperty('opacity');
   gesture=null;
   if(shouldClose)close();
   else if(!motionReady){
    if(reduced.matches)finishOpen();
    else focusTimer=setTimeout(finishOpen,560);
   }
  });
 }
 pane.addEventListener('pointerup',event=>settleDrag(event),pointerOptions);
 pane.addEventListener('pointercancel',event=>settleDrag(event,true),pointerOptions);
 pane.addEventListener('lostpointercapture',event=>{
  // Ignore the descendant's implicit capture loss during transfer, but recover on a real loss.
  if(event.target===pane)settleDrag(event,true);
 },pointerOptions);
 pane.addEventListener('click',event=>{
  if(performance.now()<ignoreClickUntil){event.preventDefault();event.stopImmediatePropagation()}
 },true);
 function navigateTab(tab){
  window.nineVisitStore?.();
  if(tab==='produk'&&typeof window.imamstoreShowAllStoreProducts==='function')window.imamstoreShowAllStoreProducts();
  else{document.querySelector('.tabs [data-tab="'+tab+'"]')?.click();window.storeResetVerticalHeader?.();document.getElementById('panel-'+tab)?.scrollTo({top:0,behavior:'instant'});window.imamstoreRefreshScrollTop?.()}
 }
 drawer.querySelectorAll('[data-ism-action]').forEach(btn=>btn.addEventListener('click',async()=>{
  if(!isOpen())return;
  const action=btn.dataset.ismAction;
  if(['toko','produk','kategori','favorit'].includes(action)){close(()=>navigateTab(action));return}
  if(action==='keranjang'){close(()=>window.imamstoreCartBridge?.openCart?.());return}
  if(action==='pesanan'){close(()=>window.nexaiOpenOrders?.());return}
  if(action==='lacak'){close(()=>{trackFocus=trigger;track.hidden=false;lockScroll();focusSafe(document.getElementById('imamstoreTrackingCarrier'))});return}
  // Actions that need user activation (window.open, auth) start during the click.
  close();
  if(action==='login'){await window.nexaiRequireCustomerLogin?.();syncAccount();return}
  if(action==='logout'){
   const a=window.firebase?.auth?.();if(!loginUser())return;
   try{await a.signOut();syncAccount();window.imamstoreToast?.('Anda berhasil keluar dari akun','success')}catch(e){console.warn('Logout ImamStore gagal',String(e?.code||'unknown'));alert('Belum berhasil keluar. Silakan coba lagi.')}
   return;
  }
  if(action==='chat'){window.open('https://imamsales.com/contact.html#wa','_blank','noopener,noreferrer');return}
  if(action==='website'){if(!window.imamSiteNavigate?.('https://imamsales.com/'))location.href='https://imamsales.com/'}
 }));
 function closeTrack(){
  if(track.hidden)return;track.hidden=true;
  if(state==='closed')unlockScroll();
  focusSafe(trackFocus);
 }
 document.getElementById('imamstoreTrackingClose').addEventListener('click',closeTrack);
 track.addEventListener('click',event=>{if(event.target===track)closeTrack()});
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
   if(!track.hidden){event.preventDefault();closeTrack()}
   else if(state!=='closed'){event.preventDefault();close()}
   return;
  }
  if(event.key==='Tab'&&isOpen()&&track.hidden){
   const focusable=Array.from(pane.querySelectorAll('button:not([hidden]):not([disabled]),a[href],input:not([disabled]),select:not([disabled])')).filter(el=>el.getClientRects().length);
   if(!focusable.length)return;
   const first=focusable[0],last=focusable[focusable.length-1];
   if(!drawer.contains(document.activeElement)){event.preventDefault();focusSafe(event.shiftKey?last:first)}
   else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  }
 },true);
 document.getElementById('imamstoreTrackingForm').addEventListener('submit',async event=>{
  event.preventDefault();const resi=document.getElementById('imamstoreTrackingResi').value.trim(),carrier=document.getElementById('imamstoreTrackingCarrier').value;
  const sites={jne:'https://www.jne.co.id/tracking-package',jnt:'https://www.jet.co.id/track',sicepat:'https://www.sicepat.com/',pos:'https://www.posindonesia.co.id/id/tracking'};
  const url=sites[carrier];if(!url||!resi)return;
  const status=document.getElementById('imamstoreTrackingMessage');
  const copying=navigator.clipboard?.writeText?.(resi);
  window.open(url,'_blank','noopener,noreferrer');
  try{if(!copying)throw Error('clipboard-unavailable');await copying;status.textContent='Nomor resi disalin. Tempel di halaman pelacakan ekspedisi.'}catch{status.textContent='Salin nomor resi secara manual, lalu tempel di halaman ekspedisi.'}
 });
 const a=window.firebase?.auth?.();a?.onAuthStateChanged?.(syncAccount);window.addEventListener('imamstore:customer-auth',syncAccount);syncAccount();
})();
