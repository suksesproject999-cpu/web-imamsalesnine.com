/* R70: a user-initiated install flow, integrated in the existing Store drawer. */
(()=>{
 'use strict';
 const trusted=location.origin==='https://store.imamsales.com'||['localhost','127.0.0.1'].includes(location.hostname);
 if(!trusted||!window.isSecureContext||window.top!==window.self)return;
 const display=matchMedia('(display-mode: standalone)');
 const fullscreen=matchMedia('(display-mode: fullscreen)');
 const standalone=()=>display.matches||fullscreen.matches||navigator.standalone===true;
 let promptEvent=null,installed=false,busy=false;
 let entry,group,panel,copy,steps,status,meta;
 const ua=navigator.userAgent||'';
 const ios=/iPad|iPhone|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const android=/Android/i.test(ua);
 function setExpanded(open){
  if(!entry||!panel)return;
  entry.setAttribute('aria-expanded',String(open));
  panel.hidden=!open;
 }
 function instructions(message=''){
  if(!steps||!status)return;
  steps.replaceChildren();
  const instructions=ios
   ? ['Buka store.imamsales.com di Safari.','Ketuk Bagikan, lalu pilih Tambah ke Layar Utama.','Jika tersedia, aktifkan Buka sebagai App Web, lalu ketuk Tambah.']
   : android
    ? ['Buka store.imamsales.com di Chrome.','Ketuk menu tiga titik (⋮).','Pilih Instal aplikasi atau Tambahkan ke layar utama, jika tersedia.']
    : ['Buka store.imamsales.com di Chrome atau Edge.','Cari ikon instalasi di bilah alamat atau pada menu browser.','Pilih Instal ImamStore jika tersedia.'];
  for(const step of instructions){const li=document.createElement('li');li.textContent=step;steps.append(li)}
  status.textContent=message||'Ikuti petunjuk sesuai browser Anda.';
  setExpanded(true);
 }
 function paint(){
  if(!entry||!group)return;
  const hidden=standalone()||installed;
  if(hidden&&group.contains(document.activeElement))document.getElementById('imamstoreMenuClose')?.focus({preventScroll:true});
  group.hidden=hidden;
  entry.disabled=busy;
  copy.textContent=promptEvent?'Pasang langsung dari browser':'Akses cepat dari layar utama';
  if(hidden)setExpanded(false);
 }
 function theme(){
  const color=document.documentElement.style.getPropertyValue('--ist-header').trim();
  if(meta&&/^#[a-f\d]{6}$/i.test(color))meta.content=color;
 }
 window.addEventListener('beforeinstallprompt',event=>{
  // No unsolicited browser install promotion. The customer chooses from the menu.
  event.preventDefault();
  promptEvent=event;
  paint();
 });
 window.addEventListener('appinstalled',()=>{
  installed=true;promptEvent=null;paint();
 });
 for(const media of [display,fullscreen]){
  if(media.addEventListener)media.addEventListener('change',paint);
  else media.addListener?.(paint);
 }
 window.addEventListener('pageshow',()=>{paint();theme()});
 window.addEventListener('imamstore:themechange',theme);
 function ready(){
  entry=document.getElementById('imamstoreInstallApp');
  group=document.getElementById('imamstoreInstallGroup');
  panel=document.getElementById('imamstoreInstallHelp');
  copy=document.getElementById('imamstoreInstallCopy');
  steps=document.getElementById('imamstoreInstallSteps');
  status=document.getElementById('imamstoreInstallStatus');
  meta=document.querySelector('meta[name="theme-color"]');
  if(!entry||!group||!panel||!copy||!steps||!status)return;
  entry.addEventListener('click',async()=>{
   if(busy||standalone()||installed)return;
   const native=promptEvent;
   if(!native){
    if(panel.hidden)instructions();else setExpanded(false);
    return;
   }
   promptEvent=null;busy=true;paint();
   try{
    // The prompt MUST be invoked inside the click's user activation.
    await native.prompt();
    const result=await native.userChoice;
    if(result?.outcome==='accepted'){
     // Acceptance isn't proof that the operating system completed installation.
     setExpanded(false);
    }else instructions('Instalasi dibatalkan. Anda dapat mencoba lagi kapan saja.');
   }catch{instructions('Instalasi langsung belum tersedia. Gunakan menu browser.')}
   finally{busy=false;paint()}
  });
  paint();theme();
  if('serviceWorker' in navigator){
   navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{
    // Installation/normal browsing is still available when SW registration fails.
    console.warn('[ImamStore] Dukungan offline belum tersedia.');
   });
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
