/* ImamStore R10 — Store voucher saving UI (clean replacement of R9).
 * Save/unsave is optional. Checkout redemption and 5-use quota are separate.
 * No duplicate DOM handlers, no localStorage claims, no raw backend errors.
 */
(()=>{'use strict';
 const section=document.getElementById('voucherSection');
 const rail=document.getElementById('storeVouchers');
 if(!section||!rail||window.imamstoreVoucherWallet)return;
 const API='/.netlify/functions/checkout-security';
 let CODES=new Set();
 /* R35_DYNAMIC_WALLET */
 let LIMITS={};
 let balance=null,version=0,pending='',loading=false,savedOnly=false,timer=0;
 /* R28 VOUCHER CACHE */
 let verifiedUid='',verifiedAt=0,statusRequest=null;
 const user=()=>{const u=window.firebase?.auth?.()?.currentUser;return u&&!u.isAnonymous?u:null};
 const create=(tag,cls,value)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=String(value);return el};
 const isValid=(v,code)=>v&&Number.isSafeInteger(v.limit)&&v.limit>0&&v.limit===Number(LIMITS[code])&&['used','reserved','remaining'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)
  &&v.remaining===Math.max(0,v.limit-v.used-v.reserved)&&typeof v.saved==='boolean';
 const errors={AUTH_REQUIRED:'Masuk ke akun ImamStore untuk menyimpan voucher.',SESSION_INVALID:'Sesi akun berakhir. Silakan masuk lagi.',
  CUSTOMER_REQUIRED:'Gunakan akun pelanggan untuk menyimpan voucher.',VOUCHER_EXPIRED:'Masa berlaku voucher telah berakhir.',
  VOUCHER_UNAVAILABLE:'Voucher ini sudah tidak tersedia.',QUOTE_RATE_LIMITED:'Terlalu banyak percobaan. Coba sebentar lagi.',
  VOUCHER_WALLET_NOT_READY:'Fitur simpan voucher belum tersedia. Silakan coba lagi.',WALLET_UNAVAILABLE:'Daftar voucher tersimpan belum bisa diperbarui.',
  STAGING_NOT_ISOLATED:'Penyimpanan voucher belum tersedia di pratinjau.',
  TIMEOUT:'Koneksi terlalu lama. Silakan coba lagi.'};
 const readable=e=>errors[e?.code]||'Koneksi sedang terganggu. Periksa internet dan coba lagi.';
 function notice(message='',kind='info'){
  const p=document.getElementById('iwcMessage');if(!p)return;
  p.textContent=message;p.hidden=!message;p.dataset.kind=kind;
 }
 function toast(message,kind='success'){
  let el=document.getElementById('iwcToast');
  if(!el){el=create('div');el.id='iwcToast';el.setAttribute('role','status');el.setAttribute('aria-live','polite');document.body.append(el)}
  el.textContent=message;el.dataset.kind=kind;el.classList.add('visible');
  clearTimeout(timer);timer=setTimeout(()=>el.classList.remove('visible'),2900);
 }
 function header(){
  const head=section.querySelector('.section-head');if(!head)return;
  if(!document.getElementById('iwcMyVouchers')){
   const btn=create('button','iwc-my-vouchers','Voucher Saya');btn.type='button';btn.id='iwcMyVouchers';
   btn.setAttribute('aria-pressed','false');head.append(btn);
   btn.addEventListener('click',async()=>{
    if(!user()){
     if(typeof window.nexaiRequireCustomerLogin==='function'){
      const ok=await window.nexaiRequireCustomerLogin();
      if(ok){savedOnly=true;btn.setAttribute('aria-pressed','true');btn.textContent='Semua Voucher';await refresh();}
     }else toast('Masuk untuk melihat voucher tersimpan.','error');
     return;
    }
    savedOnly=!savedOnly;btn.setAttribute('aria-pressed',String(savedOnly));
    btn.textContent=savedOnly?'Semua Voucher':'Voucher Saya';render();
   });
  }
  if(!document.getElementById('iwcMessage')){
   const p=create('p','iwc-message');p.id='iwcMessage';p.hidden=true;p.setAttribute('role','status');p.setAttribute('aria-live','polite');head.after(p);
  }
 }
 function setupCards(){
  header();
  for(const card of [...rail.children]){
   if(!card.matches('article.store-voucher')||card.classList.contains('iwc-card'))continue;
   const code=card.dataset.voucherCode;if(!code)continue;
   const copy=card.querySelector('div');if(!copy)continue;
   card.classList.add('iwc-card');card.dataset.walletCode=code;
   const info=create('div','iwc-info');const icon=card.querySelector('.voucher-icon');if(icon)info.append(icon);
   copy.classList.add('iwc-copy');info.append(copy);
   for(const small of copy.querySelectorAll('small'))if(/Gunakan saat checkout/i.test(small.textContent))small.remove();
   if(code==='DISKON10'&&!copy.querySelector('.iwc-offer'))copy.append(create('small','iwc-offer','Maks. potongan Rp500'));
   card.prepend(info);
   const state=create('div','iwc-usage','Memuat status…');state.setAttribute('aria-live','polite');card.append(state);
   const action=create('button','iwc-action','Memuat…');action.type='button';action.dataset.code=code;action.disabled=true;card.append(action);
  }
  render();
 }
 function updateCard(card,status,action,mode,disabled=false,kind='info'){
  const state=card.querySelector('.iwc-usage'),button=card.querySelector('.iwc-action');
  if(state){state.textContent=status;state.dataset.kind=kind}
  if(button){button.textContent=action;button.dataset.state=mode;button.disabled=disabled;
   const name=card.querySelector('b')?.textContent||'voucher';
   button.setAttribute('aria-label',mode==='unsave'?`Hapus ${name} dari Voucher Saya`:mode==='save'?`Simpan ${name} untuk nanti`:action+' '+name);
   button.setAttribute('aria-pressed',String(mode==='unsave'));
  }
 }
 function render(){
  let visible=0;
  for(const card of rail.querySelectorAll('.iwc-card')){
   const logged=user(),b=logged&&logged.uid===verifiedUid?balance?.[card.dataset.walletCode]:null;
   const isSaved=!!logged&&logged.uid===verifiedUid&&b?.saved===true;
   card.hidden=savedOnly&&!isSaved;if(card.hidden)continue;visible++;
   if(!logged){updateCard(card,'Simpan untuk nanti · gunakan langsung di checkout.','Simpan','save');continue}
   if(pending===card.dataset.walletCode){updateCard(card,'Memperbarui daftar voucher…','Menyimpan…','loading',true);continue}
   if(loading&&!isValid(b,card.dataset.walletCode)){updateCard(card,'Memuat voucher…','Memuat…','loading',true);continue}
   if(!isValid(b,card.dataset.walletCode)){updateCard(card,'Sisa pemakaian belum tersedia.','Coba lagi','retry',false,'error');continue}
   const held=b.reserved,remaining=b.remaining;
   let status=b.status==='expired'?'Masa berlaku berakhir':remaining===0?
    (held>0?`Jatah masih dipakai pada ${held} pesanan`:`Jatah ${b.limit} kali telah habis`):
    `Sisa ${remaining}/${b.limit}${held>0?` · ${held} dalam pesanan aktif`:''}`;
   if(isSaved)status='Tersimpan · '+status;
   if(isSaved){updateCard(card,status,'Hapus','unsave');continue}
   if(b.status==='expired'||remaining===0){updateCard(card,status,'Tidak tersedia','disabled',true,'used');continue}
   updateCard(card,status,'Simpan','save');
  }
  let empty=document.getElementById('iwcEmpty');
  if(savedOnly&&visible===0){
   if(!empty){empty=create('p','iwc-empty','Belum ada voucher yang disimpan. Pilih Semua Voucher untuk melihat promo.');empty.id='iwcEmpty';rail.after(empty)}
   const complete=balance&&[...CODES].every(code=>typeof balance[code]?.saved==='boolean');
   empty.textContent=loading?'Memuat voucher tersimpan…':complete?'Belum ada voucher yang disimpan. Pilih Semua Voucher untuk melihat promo.':'Voucher tersimpan belum bisa dimuat.';
   if(!loading&&!complete){const retry=create('button','iwc-action','Coba lagi');retry.type='button';retry.onclick=()=>void refresh(true);empty.append(' ',retry);}
   empty.hidden=false;
  }else if(empty)empty.hidden=true;
 }
 async function api(action,code,account){
  const timeout=15000;
  let tokenTimer;
  const token=await Promise.race([account.getIdToken(),new Promise((_,reject)=>{tokenTimer=setTimeout(()=>{const e=new Error('TIMEOUT');e.code='TIMEOUT';reject(e)},timeout)})]).finally(()=>clearTimeout(tokenTimer));
  const controller=new AbortController();const id=setTimeout(()=>controller.abort(),timeout);
  try{
   const response=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(code?{action,code}:{action}),credentials:'same-origin',cache:'no-store',signal:controller.signal});
   const data=await response.json();
   if(!response.ok||data.success!==true){const err=new Error('API_ERROR');err.code=data.code||'UNKNOWN';throw err}
   return data;
  }finally{clearTimeout(id)}
 }
 async function refresh(force=false){
  const account=user(),current=account?.uid||'';
  if(statusRequest?.uid===current&&statusRequest.version===version)return statusRequest.promise;
  const validCache=current&&current===verifiedUid&&balance&&
    [...CODES].every(code=>isValid(balance[code],code));
  // Display previously verified counts instantly. Never cache them across users
  // or store them as a redemption claim; checkout server remains authoritative.
  if(!force&&validCache&&Date.now()-verifiedAt<45000){loading=false;render();return;}
  const myVersion=++version;
  if(current!==verifiedUid){balance=null;verifiedAt=0;verifiedUid='';}
  loading=!!account;notice('');render();
  if(!account||!CODES.size){loading=false;render();return;}
  const promise=(async()=>{
   try{
    const result=await window.imamstoreReadVoucherBalance(account,force);
    if(myVersion!==version||user()?.uid!==current)return;
    balance=result;verifiedUid=current;verifiedAt=Date.now();
   }catch(e){if(myVersion===version&&user()?.uid===current){
    balance=null;verifiedAt=0;
    notice(errors[e?.code]||'Voucher akunmu belum bisa dimuat. Ketuk Coba lagi.','error');
   }}finally{if(myVersion===version){loading=false;render();}}
  })();
  statusRequest={uid:current,promise,version:myVersion};
  try{await promise}finally{if(statusRequest?.promise===promise)statusRequest=null;}
 }
 async function changeSaved(code,wantSaved){
  if(pending)return;
  if(loading&&statusRequest)await statusRequest.promise;
  let account=user();
  if(!account){
   if(typeof window.nexaiRequireCustomerLogin!=='function'){toast('Masuk untuk menyimpan voucher.','error');return}
   const ok=await window.nexaiRequireCustomerLogin();if(!ok)return;
   await refresh();account=user();if(!account)return;
  }
  let old=balance?.[code];if(!isValid(old,code)){await refresh();return}
  if(old.saved===wantSaved)return;
  if(wantSaved&&(old.remaining===0||old.status==='expired'))return;
  const current=account.uid,myVersion=version;
  pending=code;render();
  try{
   const result=await api(wantSaved?'voucher_save':'voucher_unsave',code,account);
   if(myVersion!==version||user()?.uid!==current)return;
   if(result.code!==code||result.saved!==wantSaved)throw new Error('RESULT_INVALID');
   balance={...balance,[code]:{...old,saved:wantSaved}};
   const msg=wantSaved?'Voucher disimpan untuk nanti.':'Voucher dihapus dari Voucher Saya. Tetap bisa digunakan saat checkout.';
   const displayedName=[...rail.querySelectorAll('.iwc-card')].find(card=>card.dataset.walletCode===code)?.querySelector('b')?.textContent?.trim()||'Voucher';
   notice(msg,'success');toast(wantSaved?displayedName+' berhasil disimpan.':displayedName+' dihapus dari simpanan.');
   window.dispatchEvent(new CustomEvent('imamstore:voucher-wallet-update',{detail:{code}}));
  }catch(e){if(myVersion===version){const msg=readable(e);notice(msg,'error');toast(msg,'error')}}
  finally{pending='';if(myVersion===version)render()}
 }
 rail.addEventListener('click',event=>{
  const button=event.target.closest('.iwc-action');if(!button||button.disabled)return;
  const mode=button.dataset.state,code=button.dataset.code;
  if(!CODES.has(code))return;
  if(mode==='retry')void refresh(true);
  if(mode==='save'||mode==='unsave')void changeSaved(code,mode==='save');
 });
 // Only direct card replacements, not mutations to card internals.
 new MutationObserver(()=>setupCards()).observe(rail,{childList:true});
 try{
  const auth=window.firebase?.auth?.();
  if(auth?.onAuthStateChanged)auth.onAuthStateChanged(()=>{
   savedOnly=false;const btn=document.getElementById('iwcMyVouchers');
   if(btn){btn.setAttribute('aria-pressed','false');btn.textContent='Voucher Saya'}
   void refresh();
  });
 }catch(_){/* Login and refresh buttons remain accessible. */}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user())void refresh()});
 window.addEventListener('imamstore:voucher-wallet-update',()=>{if(user()&&!pending)void refresh()});
 window.addEventListener('imamstore:voucher-catalog-ready',e=>{
  const list=e.detail?.vouchers;
  if(!Array.isArray(list))return;
  CODES=new Set(list.map(v=>v.code));
  LIMITS=Object.fromEntries(list.map(v=>[v.code,v.maxUsesPerAccount]));
  setupCards();void refresh(true);
 });
 if(Array.isArray(window.imamstoreVoucherCatalog)){
  CODES=new Set(window.imamstoreVoucherCatalog.map(v=>v.code));
  LIMITS=Object.fromEntries(window.imamstoreVoucherCatalog.map(v=>[v.code,v.maxUsesPerAccount]));
 }
 window.imamstoreVoucherWallet=Object.freeze({refresh});
 setupCards();void refresh();
})();
