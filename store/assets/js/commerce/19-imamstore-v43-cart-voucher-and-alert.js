(()=>{'use strict';
const $=id=>document.getElementById(id),KEY='imamstore_cart_stage5',SEL='imamstore_cart_selection_v43',fmt=n=>'Rp'+Math.round(Number(n)||0).toLocaleString('id-ID');
const read=()=>{try{const x=window.imamstoreCartBridge?.getLines?.()||JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(x)?x:[]}catch{return []}};
const selection=()=>{try{return JSON.parse(localStorage.getItem(SEL)||'{}')||{}}catch{return {}}};
const isSelected=k=>selection()[String(k)]!==false;
const writeSelection=map=>{try{localStorage.setItem(SEL,JSON.stringify(map))}catch{};sync()};
const selected=()=>read().filter(x=>isSelected(x.key));
// One unobtrusive in-sheet notice replaces blocking browser and SweetAlert dialogs.
// Only fixed customer-facing copy is passed here; backend and SDK messages stay in logs.
function voucherUiStyle(){
 if(document.getElementById('imamVoucherUxStyle'))return;
 const style=document.createElement('style');style.id='imamVoucherUxStyle';
 style.textContent=`
 .v43-voucher-sheet #v43VoucherFeedback{margin:0 0 12px;padding:12px 14px;border-radius:calc(12px * var(--ist-radius-scale,1));background:var(--ist-surface,#fff6ec);border:1px solid var(--ist-voucher-line,#f3d6b9);color:var(--ist-voucher,#76441d);font-size:calc(13px * var(--ist-type-scale,1));line-height:1.5;outline-offset:2px}
 .v43-voucher-sheet #v43VoucherFeedback[data-kind="success"]{background:var(--ist-surface,#f2f9e9);border-color:var(--ist-voucher-line,#bcdba3);color:var(--ist-voucher,#395e20)}
 .v43-voucher-sheet #v43VoucherFeedback[hidden]{display:none}
 #imamVoucherToast{position:fixed;left:50%;bottom:calc(98px + env(safe-area-inset-bottom,0px));transform:translate(-50%,12px);width:max-content;max-width:min(92vw,460px);padding:11px 15px;border-radius:calc(13px * var(--ist-radius-scale,1));background:var(--ist-toast,#29352a);color:var(--ist-toast-ink,#fff);box-shadow:0 10px 28px color-mix(in srgb,var(--ist-scrim,#000000) calc(22% * var(--ist-shadow-scale,1)),transparent);z-index:2147483200;font-size:calc(13px * var(--ist-type-scale,1));font-weight:600;line-height:1.45;opacity:0;pointer-events:none;transition:transform .2s ease,opacity .2s ease;text-align:center}
 #imamVoucherToast.is-visible{opacity:1;transform:translate(-50%,0)}
 #imamVoucherToast[data-kind="error"]{background:var(--ist-voucher-fill,#493523)}
 #imamVoucherToast::before{content:"✓";display:inline-block;margin-right:7px}
 #imamVoucherToast[data-kind="error"]::before{content:"!"}
 .v43-voucher-sheet .ref-v43-choose,.v43-voucher-sheet #v43VoucherApply,.v43-voucher-sheet #v43VoucherDone,.v43-voucher-sheet .ref-v43-terms{min-height:42px;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:background-color .16s ease,transform .12s ease,box-shadow .16s ease,opacity .16s ease}
 @media(hover:hover){.v43-voucher-sheet .ref-v43-choose:not(:disabled):hover,.v43-voucher-sheet #v43VoucherApply:not(:disabled):hover,.v43-voucher-sheet #v43VoucherDone:not(:disabled):hover{filter:brightness(.96);box-shadow:0 2px 10px color-mix(in srgb,var(--ist-scrim,#284613) calc(14% * var(--ist-shadow-scale,1)),transparent)}}
 .v43-voucher-sheet .ref-v43-choose:not(:disabled):active,.v43-voucher-sheet #v43VoucherApply:not(:disabled):active,.v43-voucher-sheet #v43VoucherDone:not(:disabled):active{transform:scale(.96);filter:brightness(.91)}
 .v43-voucher-sheet button:focus-visible{outline:3px solid var(--ist-voucher-line,#8cc63f);outline-offset:3px}
 .v43-voucher-sheet button:disabled{cursor:not-allowed;opacity:.65}
 .v43-voucher-sheet .v43-voucher-state{display:block;line-height:1.45;max-width:100%;overflow-wrap:anywhere}
 .v43-voucher-sheet .v43-follower-card{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px;margin-bottom:14px;background:var(--ist-surface,#f4faed);border:1px solid var(--ist-voucher-line,#d8e8c1);border-radius:calc(14px * var(--ist-radius-scale,1))}
 .v43-follower-card strong{font-size:calc(14px * var(--ist-type-scale,1))}.v43-follower-card p{font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-strong,#52713a);margin:5px 0 0;line-height:1.4}
 .v43-follower-card button{flex:0 0 auto;padding:10px 12px;border-radius:calc(12px * var(--ist-radius-scale,1));background:var(--ist-accent,#8cc63f);color:var(--ist-ink,#fff);border:0;font-weight:700;font-size:calc(12px * var(--ist-type-scale,1))}
 .v43-follower-card button[aria-pressed="true"]{background:var(--ist-surface,#fff);color:var(--ist-strong,#447120);border:1px solid var(--ist-line,#8cc63f)}
 @media(max-width:400px){.v43-voucher-sheet .v43-follower-card{align-items:stretch;flex-direction:column}}
 .v43-voucher-sheet .ref-v43-choose.is-verifying,.v43-voucher-sheet #v43VoucherApply.is-verifying{display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap}
 .v43-voucher-sheet .is-verifying::before{content:"";display:inline-block;width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:imamVoucherSpin .8s linear infinite}
 @keyframes imamVoucherSpin{to{transform:rotate(360deg)}}
 @media(prefers-reduced-motion:reduce){.v43-voucher-sheet button{transition:none}.v43-voucher-sheet .is-verifying::before{animation-duration:1.6s}}
 `;
 (document.head||document.documentElement).append(style);
}
let voucherToastTimer=null;
function voucherFeedback(text,kind='error'){
 const node=document.getElementById('v43VoucherFeedback');
 if(!node)return;
 node.textContent=String(text||'');node.dataset.kind=kind;node.hidden=!text;
 node.setAttribute('role',kind==='error'?'alert':'status');
 if(!text)return;
 if(kind==='error'){node.setAttribute('tabindex','-1');node.focus({preventScroll:true})}
 let toast=document.getElementById('imamVoucherToast');
 if(!toast){toast=document.createElement('div');toast.id='imamVoucherToast';toast.setAttribute('aria-hidden','true');document.body.append(toast)}
 toast.textContent=String(text);toast.dataset.kind=kind;
 if(voucherToastTimer)clearTimeout(voucherToastTimer);
 toast.classList.add('is-visible');
 voucherToastTimer=setTimeout(()=>{toast.classList.remove('is-visible');voucherToastTimer=null},3600);
}
function alertUI(text){voucherFeedback(text,'error')}
const voucherLabel=v=>String(v?.name||'Voucher').trim().slice(0,100)||'Voucher';
// Read-only per-account balance; checkout quote/create remain authoritative.
// No quota is stored in localStorage and no technical backend message reaches customers.
let voucherUsageSequence=0;
/* R36.1: one non-authoritative 25-second balance read per account; server validates use. */
const voucherQuotaCache=new Map();
async function loadVoucherBalance(user,force=false){
 const key=String(user.uid),old=voucherQuotaCache.get(key);
 if(old?.promise)return old.promise;
 if(!force&&old?.until>Date.now())return old.vouchers;
 const request=async renew=>{
  const token=await voucherDeadline(user.getIdToken(renew));
  if(!token)throw new Error('NO_TOKEN');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(voucherApi,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
    body:JSON.stringify({action:'voucher_status'}),cache:'no-store',credentials:'same-origin',signal:controller.signal});
   const body=await response.json();
   if(response.status===401&&!renew&&body.code==='SESSION_INVALID')return request(true);
   if(!response.ok||body?.success!==true||!body.vouchers||typeof body.vouchers!=='object'||Array.isArray(body.vouchers)){
    throw Object.assign(new Error('STATUS_UNAVAILABLE'),{code:body?.code});
   }
   return body.vouchers;
  }finally{clearTimeout(timer)}
 };
 const entry={promise:request(false)};
 voucherQuotaCache.set(key,entry);
 try{
  const vouchers=await entry.promise;
  if(voucherQuotaCache.get(key)===entry)voucherQuotaCache.set(key,{until:Date.now()+25000,vouchers});
  return vouchers;
 }catch(error){if(voucherQuotaCache.get(key)===entry)voucherQuotaCache.delete(key);throw error}
}
window.imamstoreReadVoucherBalance=loadVoucherBalance;
window.addEventListener('imamstore:voucher-wallet-update',()=>{const uid=window.firebase?.auth?.()?.currentUser?.uid;if(uid)voucherQuotaCache.delete(String(uid));});
async function refreshVoucherUsage(root,subtotal,selectedVouchers){
 const id=++voucherUsageSequence;
 const rows=[...root.querySelectorAll('[data-voucher-code]')];
 const auth=window.firebase?.auth?.(),user=auth?.currentUser;
 const update=(row,text,enabled)=>{
  if(!root.isConnected||id!==voucherUsageSequence)return;
  const label=row.querySelector('.v43-voucher-state'),btn=row.querySelector('.ref-v43-choose');
  if(label)label.textContent=text;
  if(btn){btn.disabled=!enabled;btn.dataset.allowed=String(enabled)}
 };
 if(!user||user.isAnonymous){
  for(const row of rows){
   const active=row.dataset.isActive==='true',canTry=row.dataset.eligible==='true';
   update(row,active?'✓ Dipilih':'Masuk untuk melihat jatah voucher',active||canTry);
  }
  return;
 }
 try{
  const quotas=await loadVoucherBalance(user);
  for(const row of rows){
   const v=vouchers.find(x=>x.id===row.dataset.voucherCode);if(!v)continue;
   const quota=quotas[v.id],selected=row.dataset.isActive==='true';
   const minOk=subtotal>=v.min;
   const timeOk=!v.expired||Date.now()<=Date.parse(v.expired+'T23:59:59.999+07:00');
   if(!quota||!Number.isSafeInteger(quota.remaining)){
    update(row,(selected?'✓ Dipilih · ':'')+'Ketersediaan diperiksa saat digunakan',selected||row.dataset.eligible==='true');continue;
   }
   const available=Math.max(0,quota.remaining),limit=Math.max(0,quota.limit);
   const used=Math.max(0,quota.used),held=Math.max(0,quota.reserved);
   let actionAllowed=selected||(available>0&&minOk&&timeOk);
   let label;
   if(!timeOk||quota.status==='expired')label='Masa berlaku voucher berakhir';
   else if(available===0&&held>0)label='Jatah penuh · '+used+' sudah dipakai, '+held+' sedang digunakan pada pesanan';
   else if(available===0)label='Sudah digunakan '+used+' dari '+limit+' kali';
   else if(!minOk)label='Tambah belanja '+money(v.min-subtotal)+' · Sisa '+available+' dari '+limit;
   else if(held>0)label='Sedang digunakan pada '+held+' pesanan · Sisa '+available+' dari '+limit;
   else label='Tersedia '+available+' dari '+limit+' penggunaan';
   if(v.requiresMembership&&!membershipInfo()?.active){label='Khusus Member ImamStore aktif';actionAllowed=false;}
   if(quota.saved===true)label='✓ Disimpan · '+label;
   if(selected)label='✓ Dipilih · '+label;
   update(row,label,actionAllowed);
  }
 }catch(err){
  // A read-only status failure never freezes a voucher button. Redemption is server-validated.
  for(const row of rows){
   const active=row.dataset.isActive==='true',canTry=row.dataset.eligible==='true';
   update(row,(active?'✓ Dipilih · ':'')+'Jatah diperiksa saat digunakan',active||canTry);
  }
 }
}
const money=n=>fmt(n);
let vouchers=[];
const slotOf=v=>v?.type==='shipping_fixed'?'shipping':String(v?.type||'').startsWith('store_')?'store':'product';
const voucherState={cart:{product:null,store:null,shipping:null},checkout:{product:null,store:null,shipping:null}};
const checkoutActive=()=>!!($('s5Draft')?.classList.contains('open')&&Array.isArray(window.__nexaiCheckoutLines));
const currentScope=()=>checkoutActive()?'checkout':'cart';
const activeVouchers=()=>voucherState[currentScope()];
const resetCheckoutVouchers=()=>{voucherState.checkout={product:null,store:null,shipping:null};};

// A quote is advisory and not a payment commitment. Checkout always validates again.
const voucherApi='/.netlify/functions/checkout-security';
const voucherError=Object.freeze({
 VOUCHER_LEDGER_NOT_READY:'Voucher belum dapat digunakan sementara. Coba lagi nanti atau lanjut tanpa voucher.',
 VOUCHER_HISTORY_UNAVAILABLE:'Riwayat penggunaan voucher sedang tidak tersedia. Silakan coba lagi.',
 VOUCHER_HISTORY_TOO_LARGE:'Voucher pada akun ini perlu bantuan toko. Hubungi layanan pelanggan.',
 VOUCHER_ALREADY_USED:'Jatah voucher untuk akun kamu sudah habis.',
 VOUCHER_LIMIT_REACHED:'Batas penggunaan voucher ini sudah tercapai.',
 VOUCHER_RESERVED:'Voucher ini masih digunakan pada pesanan lain yang aktif.',
 VOUCHER_MINIMUM_NOT_MET:'Total belanja belum memenuhi minimum penggunaan voucher.',
 VOUCHER_EXPIRED:'Masa berlaku voucher sudah berakhir.',
 VOUCHER_FOLLOW_REQUIRED:'Ikuti ImamStore terlebih dahulu untuk memakai voucher khusus pengikut.',
 VOUCHER_MEMBER_REQUIRED:'Voucher ini khusus Member ImamStore aktif. Buka Membership Saya untuk melihat syaratnya.',
 VOUCHER_COMBINATION_FORBIDDEN:'Dua voucher ini tidak dapat digabungkan.',
 VOUCHER_NOT_FOUND:'Voucher tidak ditemukan. Pilih promo lain yang tersedia.',
 VOUCHER_UNAVAILABLE:'Voucher sudah tidak tersedia. Pilih promo lain.',
 VOUCHER_USAGE_UNVERIFIED:'Jatah voucher belum dapat diperiksa. Coba lagi.',
 VOUCHER_FOLLOW_POLICY_INVALID:'Ketentuan voucher berubah. Pilih kembali promo yang tersedia.',
 VOUCHER_INACTIVE:'Voucher belum tersedia saat ini.',
 STOCK_UNVERIFIED:'Ketersediaan produk belum dapat dipastikan. Coba lagi nanti.',
 STOCK_INSUFFICIENT:'Jumlah produk melebihi stok yang tersedia. Periksa kembali keranjang.',
 VARIANT_ID_REQUIRED:'Varian produk ini perlu diperbarui. Silakan hubungi toko.',
 QUOTE_CHANGED:'Harga atau potongan telah berubah. Periksa total belanja terbaru.',
 QUOTE_RATE_LIMITED:'Terlalu banyak percobaan. Coba lagi beberapa saat.',
 SESSION_INVALID:'Sesi akun kamu berakhir. Silakan masuk kembali.',
 AUTH_REQUIRED:'Masuk ke akun pelanggan untuk menggunakan voucher.'
});
function customerError(message){const error=new Error(message);error.customerSafe=true;return error}
function voucherErrorMessage(err){
 if(err?.customerSafe===true)return err.message;
 const code=String(err?.code||'').toLowerCase(),message=String(err?.message||'');
 if(code==='auth/network-request-failed'||/network-request-failed|failed to fetch|networkerror|load failed|timeout|timed out|aborterror/i.test(message)||['unavailable','deadline-exceeded'].includes(code))
  return 'Koneksi sedang terganggu. Voucher belum diterapkan. Periksa internet lalu coba lagi.';
 if(['auth/user-token-expired','auth/id-token-expired','auth/invalid-user-token','auth/requires-recent-login','auth/user-disabled'].includes(code))
  return 'Sesi akun perlu diperbarui. Silakan masuk kembali, lalu coba voucher.';
 if(['auth/too-many-requests','resource-exhausted'].includes(code))
  return 'Terlalu banyak percobaan. Silakan coba beberapa saat lagi.';
 return 'Voucher belum dapat diperiksa saat ini. Silakan coba lagi.';
}
function voucherDeadline(promise,millis=15000){
 let timer;
 return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(customerError('Koneksi terlalu lama merespons. Periksa internet, lalu coba lagi.')),millis)})]).finally(()=>clearTimeout(timer));
}
function voucherRequestItems(lines){
 if(!Array.isArray(lines)||!lines.length||lines.length>10)throw customerError('Pilih 1–10 produk sebelum menggunakan voucher.');
 return lines.map(line=>{
  const p=window.imamstoreCartBridge?.getProduct?.(line.id),identity=p?window.imamstoreVariantIdentity?.forLine?.(p,line):null;
  if(!p||!identity)throw customerError('Produk atau varian sudah berubah. Perbarui keranjang, lalu coba lagi.');
  const qty=Number(line.qty);
  if(!Number.isSafeInteger(qty)||qty<1||qty>999)throw customerError('Jumlah produk perlu diperbaiki sebelum memakai voucher.');
  const item={productId:String(p.id),qty};
  if(Array.isArray(p.varian)&&p.varian.length){
   if(!/^[A-Za-z0-9_-]{1,120}$/.test(identity.variantId)||identity.variantId.startsWith('legacy-'))
    throw customerError('Varian produk belum siap untuk pembayaran. Hubungi toko.');
   item.variantId=identity.variantId;
  }
  return item;
 });
}
async function verifyVoucherChoice(scope,chosen,lines){
 // A frozen combination is verified as ONE server quote, never a moving selection.
 const items=voucherRequestItems(lines);
 const auth=window.firebase?.auth?.(),user=auth?.currentUser;
 if(!user||user.isAnonymous)throw customerError('Masuk ke akun pelanggan untuk menggunakan voucher.');
 // Firebase may reject token refresh with network AuthError; never display its raw message.
 const token=await voucherDeadline(user.getIdToken());
 if(!token)throw customerError('Sesi akun berakhir. Silakan masuk kembali.');
 const codes={product:chosen.product?.id||'',store:chosen.store?.id||'',shipping:chosen.shipping?.id||''};
 let response,body;
 try{
  response=await voucherDeadline(fetch(voucherApi,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
   body:JSON.stringify({action:'quote',items,voucherCodes:codes}),cache:'no-store',credentials:'same-origin'}));
 }catch(err){
  if(err?.customerSafe)throw err;
  throw customerError('Koneksi sedang terganggu. Voucher belum diterapkan. Periksa internet lalu coba lagi.');
 }
 try{body=await voucherDeadline(response.json())}
 catch(_){throw customerError('Voucher belum dapat diperiksa saat ini. Silakan coba lagi.')}
 if(!response.ok||body?.success!==true){
  // Server error text is for diagnostics only: never render body.message.
  const code=typeof body?.code==='string'?body.code:'';
  const friendly=Object.prototype.hasOwnProperty.call(voucherError,code)?voucherError[code]:
   (response.status===401?'Sesi akun berakhir. Silakan masuk kembali.':
    response.status===429?'Terlalu banyak percobaan. Silakan coba beberapa saat lagi.':
    response.status>=500?'Layanan voucher sedang terganggu. Silakan coba lagi.':
    'Voucher belum dapat digunakan. Silakan periksa pilihan kamu.');
  throw Object.assign(customerError(friendly),{code});
 }
 const local=calculateQuote(lines,chosen);
 if(body?.totals?.subtotal!==local.subtotal||body?.totals?.productDiscount!==local.productDiscount||
    body?.totals?.totalBayar!==local.total||body?.shippingPotential!==local.shippingPotential||
    body?.totals?.productVoucherDiscount!==local.productVoucherDiscount||
    body?.totals?.storeVoucherDiscount!==local.storeVoucherDiscount||
    (body?.totals?.productVoucherName??null)!==(local.productVoucher?.name??null)||
    (body?.totals?.storeVoucherName??null)!==(local.storeVoucher?.name??null)||
    (body?.totals?.shippingVoucherName??null)!==(local.shippingVoucher?.name??null))
  throw Object.assign(customerError('Harga atau potongan telah berubah. Periksa total belanja, lalu coba lagi.'),{code:'VOUCHER_POLICY_MISMATCH'});
 return {items,scope};
}
/* IMAMSTORE_R36_UX_CLEAN: immediate choice, no blocking spinner or sheet reopening. */
const voucherAttempt={cart:{product:0,store:0,shipping:0},checkout:{product:0,store:0,shipping:0}};
const verifiedVoucher={cart:{product:null,store:null,shipping:null},checkout:{product:null,store:null,shipping:null}};
// One explicit follower action; never follow automatically on login or voucher click.
let followState={uid:'',following:false,known:false,checkedAt:0},followSeq=0;
async function followCall(action,following){
 const source=window.imamstoreUnifiedFollow;
 if(!source)throw customerError('Status Ikuti Toko belum siap. Silakan coba lagi.');
 const result=action==='set'?await source.set(following):await source.status(false);
 if(!result.known)throw customerError('Status Ikuti Toko belum dapat diperiksa. Coba lagi.');
 return {uid:result.uid,following:result.following,known:true,checkedAt:Date.now()};
}
async function refreshFollow(force=false){
 const uid=window.firebase?.auth?.()?.currentUser?.uid||'';
 if(!uid){followState={uid:'',following:false,known:false,checkedAt:0};paintFollow();return false}
 if(!force&&followState.uid===uid&&followState.known&&Date.now()-followState.checkedAt<30000){paintFollow();return followState.following}
 const seq=++followSeq;
 try{const state=await followCall('status');if(seq!==followSeq)return false;followState=state;paintFollow();return state.following}
 catch{if(seq===followSeq){followState={uid,following:false,known:false,checkedAt:0};paintFollow()}return false}
}
function paintFollow(){
 const btn=document.querySelector('#v43FollowToggle');if(!btn)return;
 const auth=window.firebase?.auth?.(),user=auth?.currentUser;
 const signed=!!user&&!user.isAnonymous;
 const verified=signed&&followState.uid===user.uid&&followState.known===true;
 const following=verified&&followState.following;
 btn.textContent=!signed?'Masuk untuk mengikuti':!verified?'Periksa status Ikuti Toko':following?'✓ Mengikuti ImamStore':'Ikuti ImamStore';
 btn.setAttribute('aria-pressed',String(following));
 const memberName=voucherLabel(vouchers.find(v=>slotOf(v)==='store')||{name:'voucher khusus pengikut'});
 const info=document.querySelector('#v43FollowInfo');if(info)info.textContent=!signed?'Masuk untuk melihat '+memberName+'.':!verified?'Status pengikut belum dapat diperiksa. Coba lagi.':following?memberName+' terbuka sesuai syarat promo.':'Ikuti toko untuk membuka '+memberName+'.';
}
async function toggleFollow(){
 const btn=document.querySelector('#v43FollowToggle');if(!btn||btn.disabled)return;
 const account=window.firebase?.auth?.()?.currentUser;
 if(!account||account.isAnonymous){
  if(typeof window.nexaiRequireCustomerLogin==='function')await window.nexaiRequireCustomerLogin();
  await refreshFollow(true);return;
 }
 btn.disabled=true;
 try{
  // A tap labelled 'Periksa status' must verify first, not follow blindly.
  if(!followState.known||followState.uid!==account.uid){
   await refreshFollow(true);
   if(!followState.known)throw customerError('Status Ikuti Toko belum dapat diperiksa. Coba lagi.');
   return;
  }
  const target=!followState.following;
  const state=await followCall('set',target);
  if(window.firebase?.auth?.()?.currentUser?.uid!==account.uid)return;
  followState=state;
  if(!target){for(const scope of ['cart','checkout']){
   voucherState[scope].store=null;verifiedVoucher[scope].store=null;++voucherAttempt[scope].store;
   cancelVoucherQuote(scope);
  }applyVoucherSelection(currentScope())}
  voucherFeedback(target?'Sekarang kamu mengikuti ImamStore.':'Berhenti mengikuti ImamStore.','success');
 }catch(e){voucherFeedback(voucherErrorMessage(e),'error')}
 finally{btn.disabled=false;paintFollow()}
}


// R41: both store button and voucher sheet consume the same confirmed server state.
window.addEventListener('imamstore:follow-state',event=>{
 const item=event.detail||{},uid=window.firebase?.auth?.()?.currentUser?.uid||'';
 if(String(item.uid||'')!==String(uid))return;
 ++followSeq;
 // Unknown/loading status does not mean a confirmed unfollow (R51 + R52).
 const verified=item.known===true&&typeof item.following==='boolean';
 followState={uid,following:verified&&item.following===true,known:verified,checkedAt:verified?Date.now():0};
 if(verified&&item.following===false){
  let hadStore=false;
  for(const scope of ['cart','checkout']){
   if(voucherState[scope].store||verifiedVoucher[scope].store){
    voucherState[scope].store=null;verifiedVoucher[scope].store=null;
    ++voucherAttempt[scope].store;hadStore=true;
   }
  }
  if(hadStore){for(const scope of ['cart','checkout'])cancelVoucherQuote(scope);applyVoucherSelection(currentScope());}
 }
 paintFollow();paintVoucherSelection(currentScope());
});

function membershipInfo(){const u=window.firebase?.auth?.()?.currentUser;
 const s=window.imamstoreMembership?.getState?.();
 return u&&!u.isAnonymous&&s?.uid===u.uid?s:null}
window.addEventListener('imamstore:membership-state',()=>{
 const info=membershipInfo();
 // An unknown membership state during refresh/network failure must not revoke a selected voucher.
 if(info?.known===true&&info.active===false){let changed=false;
  for(const scope of ['cart','checkout'])for(const slot of ['product','store','shipping']){
   if(voucherState[scope][slot]?.requiresMembership||verifiedVoucher[scope][slot]?.requiresMembership){
    voucherState[scope][slot]=null;verifiedVoucher[scope][slot]=null;++voucherAttempt[scope][slot];changed=true;
   }
  }if(changed){for(const scope of ['cart','checkout'])cancelVoucherQuote(scope);applyVoucherSelection(currentScope());}
 }
 paintVoucherSelection(currentScope());
});
function paintVoucherSelection(scope){
 const root=document.querySelector('#refModalContent .v43-voucher-sheet');
 if(!root||scope!==currentScope())return;
 const chosen=voucherState[scope];
 for(const row of root.querySelectorAll('[data-voucher-code]')){
  const v=vouchers.find(x=>x.id===row.dataset.voucherCode);if(!v)continue;
  const slot=slotOf(v),active=chosen[slot]?.id===v.id,ok=row.dataset.eligible==='true';
  row.classList.toggle('is-selected',active);row.dataset.isActive=String(active);
  const btn=row.querySelector('.ref-v43-choose');
  if(btn){
   btn.textContent=active?'Batalkan':ok?'Gunakan':'Belum sesuai';
   btn.disabled=!active&&!ok;btn.dataset.allowed=String(active||ok);
   btn.classList.remove('is-verifying');btn.setAttribute('aria-pressed',String(active));
   btn.setAttribute('aria-label',(active?'Batalkan':'Gunakan')+' '+v.name);
   btn.onclick=()=>chooseVoucher(v,currentScope(),active,btn);
  }
  const label=row.querySelector('.v43-voucher-state');
  if(label){
   const known=followState.known&&followState.uid===(window.firebase?.auth?.()?.currentUser?.uid||'');
   label.textContent=active?'✓ Dipilih':!ok?'Belum memenuhi minimum belanja':v.requiresMembership&&!membershipInfo()?.active?'Khusus Member ImamStore aktif':v.requiresFollow&&!known?'Status mengikuti belum diperiksa':v.requiresFollow&&!followState.following?'Ikuti toko untuk membuka voucher':'Siap digunakan';
  }
 }
 const n=Object.values(chosen).filter(Boolean).length;
 const count=root.querySelector('#v43SelectionCount');
 if(count)count.textContent=n?n+' voucher dipilih':'Belum ada voucher dipilih';
}
function applyVoucherSelection(scope){
 sync();window.imamstoreReferenceV38?.refresh?.();
 document.dispatchEvent(new Event('imamstore:quote-refresh'));
 paintVoucherSelection(scope);
}
/* IMAMSTORE_R52_VOUCHER_BATCH_VALIDATION */
// Single stable quote per burst. No extra checkout pricing engine or Firestore listener.
const voucherQuoteGeneration={cart:0,checkout:0};
const voucherQuoteTimers={cart:null,checkout:null};
const voucherQuotePreflight={cart:0,checkout:0};
const voucherQuoteLastChoice={cart:null,checkout:null};
const voucherQuoteSlots=['product','store','shipping'];
const voucherOwner=()=>String(window.firebase?.auth?.()?.currentUser?.uid||'');
const voucherLines=scope=>(scope==='checkout'?checkoutLines():selected())||[];
const voucherLinesKey=scope=>JSON.stringify(voucherLines(scope).map(x=>[x.id,x.variantId,x.key,x.qty,x.harga,x.catalogRevision,x.catalogIssue]));
// Normalized catalogue objects have fixed key order. Include every policy
// field, not only the permanent voucher ID, in asynchronous identity checks.
const voucherPolicyKey=v=>v?JSON.stringify(v):'';
const voucherCodesKey=s=>JSON.stringify(voucherQuoteSlots.map(k=>voucherPolicyKey(s[k])));
const latestVoucher=(v,slot)=>vouchers.find(x=>x.id===v?.id&&slotOf(x)===slot)||null;
const clearVerified=scope=>{for(const slot of voucherQuoteSlots)verifiedVoucher[scope][slot]=null};
async function refreshVoucherCatalog(){
 try{return await window.imamstoreRefreshVoucherCatalog?.()||{ok:false,changed:false}}
 catch{return {ok:false,changed:false}}
}
function notifyVoucherPolicyChanged(scope){
 window.dispatchEvent(new CustomEvent('imamstore:voucher-policy-changed',{detail:{scope}}));
}
function cancelVoucherQuote(scope){
 ++voucherQuoteGeneration[scope];
 if(voucherQuoteTimers[scope]!==null){clearTimeout(voucherQuoteTimers[scope]);voucherQuoteTimers[scope]=null}
}
function scheduleVoucherQuote(scope,choice=null,silent=false){
 cancelVoucherQuote(scope);
 if(choice)voucherQuoteLastChoice[scope]=choice;
 const serial=voucherQuoteGeneration[scope];
 voucherQuoteTimers[scope]=setTimeout(async()=>{
  voucherQuoteTimers[scope]=null;
  if(serial!==voucherQuoteGeneration[scope])return;
  if(voucherQuotePreflight[scope]>0){scheduleVoucherQuote(scope,null,true);return}
  const owner=voucherOwner(),lines=voucherLines(scope).map(x=>({...x}));
  const linesKey=voucherLinesKey(scope),chosen={...voucherState[scope]},codeKey=voucherCodesKey(chosen);
  const stillCurrent=()=>serial===voucherQuoteGeneration[scope]&&owner===voucherOwner()&&
   linesKey===voucherLinesKey(scope)&&codeKey===voucherCodesKey(voucherState[scope]);
  if(!voucherQuoteSlots.some(slot=>chosen[slot])){
   if(stillCurrent())for(const slot of voucherQuoteSlots)verifiedVoucher[scope][slot]=null;
   return;
  }
  try{
   await verifyVoucherChoice(scope,chosen,lines);
   if(!stillCurrent()){
    if(serial===voucherQuoteGeneration[scope]&&owner===voucherOwner())scheduleVoucherQuote(scope,null,true);
    return; // stale response cannot update or roll back a newer choice
   }
   for(const slot of voucherQuoteSlots)verifiedVoucher[scope][slot]=chosen[slot];
   if(!silent&&scope===currentScope()&&voucherQuoteLastChoice[scope]&&
      voucherQuoteSlots.some(slot=>chosen[slot]?.id===voucherQuoteLastChoice[scope]?.id))
    voucherFeedback(voucherLabel(voucherQuoteLastChoice[scope])+' berhasil dipilih.','success');
   voucherQuoteLastChoice[scope]=null;
  }catch(err){
   if(!stillCurrent()){
    if(serial===voucherQuoteGeneration[scope]&&owner===voucherOwner())scheduleVoucherQuote(scope,null,true);
    return;
   }
   // A server rejection is not permission to resurrect an old verified voucher.
   const policyRejected=/^VOUCHER_/.test(String(err?.code||''))||err?.code==='QUOTE_CHANGED';
   if(policyRejected){
    await refreshVoucherCatalog();
    if(!stillCurrent())return; // a changed catalogue has already reconciled/requeued
   }
   const prior={...verifiedVoucher[scope]};
   const safePrior=!policyRejected&&voucherQuoteSlots.every(slot=>!prior[slot]||
    voucherPolicyKey(prior[slot])===voucherPolicyKey(latestVoucher(prior[slot],slot)));
   for(const slot of voucherQuoteSlots)voucherState[scope][slot]=safePrior?prior[slot]:null;
   if(!safePrior)clearVerified(scope);
   reconcileVoucher(scope,voucherLines(scope));
   voucherQuoteLastChoice[scope]=null;
   applyVoucherSelection(scope);
   if(policyRejected)notifyVoucherPolicyChanged(scope);
   console.warn('[ImamStore voucher quote]',String(err?.code||'verification-failed'));
   if(scope===currentScope())voucherFeedback(voucherErrorMessage(err),'error');
  }
 },400);
}
async function chooseVoucher(v,scope,active,target){
 if(!v||!['cart','checkout'].includes(scope))return;
 const slot=slotOf(v),serial=++voucherAttempt[scope][slot];
 if(active&&voucherState[scope][slot]?.id===v.id){
  voucherState[scope][slot]=null;clearVerified(scope);
  applyVoucherSelection(scope);scheduleVoucherQuote(scope,null,true);
  voucherFeedback(voucherLabel(v)+' dibatalkan.','success');return;
 }
 // A pending login or membership check must not start premature verification.
 ++voucherQuotePreflight[scope];
 try{
  const user=window.firebase?.auth?.()?.currentUser;
  if(!user||user.isAnonymous){
   if(typeof window.nexaiRequireCustomerLogin!=='function'){
    voucherFeedback('Masuk ke akun ImamStore untuk menggunakan '+voucherLabel(v)+'.','error');return;
   }
   const ok=await window.nexaiRequireCustomerLogin();
   if(!ok||serial!==voucherAttempt[scope][slot])return;
  }
  const refreshed=await refreshVoucherCatalog();
  if(serial!==voucherAttempt[scope][slot]||scope!==currentScope())return;
  if(!refreshed.ok){voucherFeedback('Voucher belum dapat diperiksa. Coba lagi.','error');return}
  const live=latestVoucher(v,slot);
  if(!live||voucherPolicyKey(live)!==voucherPolicyKey(v)){
   voucherFeedback('Voucher telah diperbarui. Pilih kembali promo yang tersedia.','error');return;
  }
  v=live;
  if(v.requiresMembership){
   try{
    const result=await window.imamstoreMembership?.status(true);
    if(serial!==voucherAttempt[scope][slot])return;
    if(!result?.active){
     voucherFeedback('Voucher '+voucherLabel(v)+' hanya untuk Member ImamStore aktif.','error');
     await window.imamstoreMembership?.open();return;
    }
   }catch{voucherFeedback('Status Membership belum dapat diperiksa. Coba lagi.','error');return}
  }
  if(serial!==voucherAttempt[scope][slot]||scope!==currentScope())return;
  if(voucherPolicyKey(latestVoucher(v,slot))!==voucherPolicyKey(v)||
     !eligible(v,calculateQuote(voucherLines(scope),{}).subtotal)){
   voucherFeedback('Syarat voucher telah berubah. Periksa kembali pilihan.','error');return;
  }
  voucherState[scope][slot]=v;
  applyVoucherSelection(scope);
  // Fast product/store/shipping taps converge to one verified three-slot quote.
  scheduleVoucherQuote(scope,v);
 }finally{
  voucherQuotePreflight[scope]=Math.max(0,voucherQuotePreflight[scope]-1);
 }
}
const eligible=(v,sum)=>!!v&&sum>=Number(v.min||0)&&(!v.startsOn||Date.now()>=Date.parse(v.startsOn+'T00:00:00+07:00'))&&(!v.expired||Date.now()<=Date.parse(v.expired+'T23:59:59.999+07:00'));
const voucherValue=(v,sum,minBasis=sum)=>{if(!eligible(v,minBasis))return 0;let d=v.type?.endsWith('_percent')?Math.floor(sum*Number(v.discount||0)/100):Number(v.discount||0);if(v.maxDiscount!=null)d=Math.min(d,Number(v.maxDiscount));return Math.max(0,Math.min(sum,Math.floor(d)))};
// Pricing Engine 5K: satu quote immutable untuk setiap permukaan transaksi.
const checkoutLines=()=>checkoutActive()?window.__nexaiCheckoutLines:null;
const validLines=lines=>(Array.isArray(lines)?lines:[]).map(x=>({
 ...x,qty:Math.max(1,Math.floor(Number(x.qty)||1)),
 harga:Math.max(0,Math.round(Number(x.harga)||0))
}));
function regularEligibleAmount(lines){
 let sum=0;
 for(const x of lines){
  const p=window.imamstoreCartBridge?.getProduct?.(x.id);
  if(!p)continue;
  const identity=window.imamstoreVariantIdentity?.forLine?.(p,x);
  const q=identity?window.imamstoreUnifiedPrice?.variantQuote?.(p,identity.name):window.imamstoreUnifiedPrice?.quote?.(p);
  if(q?.verified&&q.normal<=q.price)sum+=Number(x.harga||0)*Number(x.qty||0);
 }
 return sum;
}
const calculateQuote=(lines,voucherSelection)=>{
 const items=validLines(lines),count=items.reduce((n,x)=>n+x.qty,0);
 const subtotal=items.reduce((n,x)=>n+x.harga*x.qty,0);
 const pv=eligible(voucherSelection?.product,subtotal)?voucherSelection.product:null;
 const sv=eligible(voucherSelection?.shipping,subtotal)?voucherSelection.shipping:null;
 const candidate=eligible(voucherSelection?.store,subtotal)?voucherSelection.store:null;
 const storeVoucher=candidate&&(!pv||candidate.canCombineWithProductVoucher!==false)?candidate:null;
 const eligibleProduct=regularEligibleAmount(items);
 const productBase=Math.min(subtotal,voucherValue(pv,pv?.allowOnDiscounted===false?eligibleProduct:subtotal,subtotal));
 const storeDiscount=storeVoucher?Math.min(subtotal-productBase,voucherValue(storeVoucher,subtotal-productBase,subtotal)):0;
 const productDiscount=productBase+storeDiscount;
 // Ongkir belum diketahui: voucher ongkir bukan pengurang subtotal produk.
 const shippingDiscount=0;
 const shippingPotential=sv?voucherValue(sv,subtotal):0;
 return Object.freeze({count,subtotal,discount:productDiscount,productDiscount,
 productVoucherDiscount:productBase,storeVoucherDiscount:storeDiscount,storeDiscount,
 shippingDiscount,shippingPotential,total:Math.max(0,subtotal-productDiscount),totalBayar:Math.max(0,subtotal-productDiscount),
 voucher:pv||storeVoucher||sv,productVoucher:pv,storeVoucher,shippingVoucher:sv,
 shippingPending:true});
};
const scopedQuote=(lines,scope)=>calculateQuote(lines,voucherState[scope]);
const reconcileVoucher=(scope,lines)=>{
 const state=voucherState[scope],quote=calculateQuote(lines,state);
 const removed=[];
 for(const slot of ['product','store','shipping']){
  if(state[slot]&&!quote[slot+'Voucher']){removed.push(state[slot].name||state[slot].id);state[slot]=null}
 }
 if(removed.length){clearVerified(scope);cancelVoucherQuote(scope)}
 if(removed.length&&scope==='checkout'){
  const note=document.getElementById('nineVoucherReconcileNotice');
  if(note){note.textContent='Voucher tidak berlaku setelah perubahan pesanan: '+removed.join(', ');note.hidden=false}
 }
 return removed;
};
const cartTotals=()=>scopedQuote(selected(),'cart');
const checkoutTotals=()=>scopedQuote(checkoutLines()||[],'checkout');
const totals=(linesOverride)=>Array.isArray(linesOverride)?
 calculateQuote(linesOverride,checkoutActive()?voucherState.checkout:voucherState.cart):cartTotals();
function publishQuote(){
 const quote=checkoutActive()?checkoutTotals():cartTotals();
 window.__nineLatestQuote=quote;
 const n=Number(!!quote.productVoucher)+Number(!!quote.storeVoucher)+Number(!!quote.shippingVoucher);
 const label=n>1?n+' voucher dipilih ›':quote.storeVoucher?voucherLabel(quote.storeVoucher)+' dipilih ›':quote.shippingVoucher?voucherLabel(quote.shippingVoucher)+' dipilih ›':quote.productVoucher?voucherLabel(quote.productVoucher)+' dipilih ›':'Pilih voucher ›';
 const trigger=checkoutActive()?$('refCheckoutVoucherValue'):$('refVoucherSaved');
 if(trigger)trigger.textContent=label;
 window.dispatchEvent(new CustomEvent('imamstore:quote-updated',{detail:{scope:currentScope(),quote}}));
 return quote;
}
function modal(html,init){const m=document.querySelector('.ref-modal'),body=$('refModalContent');if(!m||!body)return;body.innerHTML=html;m.hidden=false;document.body.style.overflow='hidden';init?.(body)}
function close(){window.imamstoreReferenceV38?.closeModal?.()}
function terms(v){
 const amount=v.type?.endsWith('_percent')?v.discount+'%':money(v.discount);
 const shipping=slotOf(v)==='shipping';
 const validUntil=v.expired?new Date(v.expired+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):'Tidak dibatasi';
 modal('<div class="v43-compact-sheet v43-terms-sheet">'+
 '<header class="v43-compact-head"><h2>Syarat & Ketentuan Voucher</h2><p>Rincian penggunaan voucher</p></header>'+
 '<div class="v43-compact-scroll"><div class="v43-terms-identity"><span class="v43-terms-icon"><i class="fa-solid '+v.icon+'" aria-hidden="true"></i></span><div><b id="v43TermsTitle"></b><small id="v43TermsDesc"></small></div></div>'+
 '<div class="v43-terms-grid"><div><small>Minimal belanja</small><strong id="v43TermsMinimum"></strong></div><div><small>Berlaku sampai</small><strong id="v43TermsExpiry"></strong></div><div><small>Potongan</small><strong id="v43TermsValue"></strong></div><div><small>Batas potongan</small><strong id="v43TermsMaximum"></strong></div></div>'+
 '<section class="v43-terms-notes"><h3>Ketentuan penggunaan</h3><p id="v43TermsLimit"></p><p id="v43TermsStart"></p><p id="v43TermsQuota"></p><p id="v43TermsCategory"></p><p id="v43TermsAudience"></p><p id="v43TermsCombination"></p><p id="v43TermsShipping"></p></section></div>'+
 '<footer class="v43-compact-foot"><button class="ref-green" id="v43TermsOk" type="button">Kembali ke Voucher</button></footer></div>',root=>{
  root.querySelector('#v43TermsTitle').textContent=v.name;
  root.querySelector('#v43TermsDesc').textContent=v.description||'Ketentuan promo mengikuti rincian di bawah.';
  root.querySelector('#v43TermsMinimum').textContent=money(v.min);
  root.querySelector('#v43TermsExpiry').textContent=validUntil;
  root.querySelector('#v43TermsValue').textContent=amount;
  root.querySelector('#v43TermsMaximum').textContent=v.maxDiscount==null?(v.type?.endsWith('_percent')?'Tidak ditetapkan':money(v.discount)):money(v.maxDiscount);
  root.querySelector('#v43TermsLimit').textContent=v.limit||'Batas penggunaan tidak dicantumkan.';
  root.querySelector('#v43TermsStart').textContent=v.startsOn?'Mulai berlaku '+new Date(v.startsOn+'T00:00:00+07:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'})+' (WIB).':'Berlaku sesuai periode dan status promo.';
  root.querySelector('#v43TermsQuota').textContent=Number.isSafeInteger(v.maxTotalUses)&&v.maxTotalUses>0?'Kuota total promo: '+v.maxTotalUses.toLocaleString('id-ID')+' penggunaan. Ketersediaan diperiksa oleh server.':'Kuota dan ketersediaan mengikuti kebijakan promo saat digunakan.';
  const slot=slotOf(v);
  const category=slot==='product'?'Produk':slot==='store'?'Belanja Toko':'Ongkir';
  root.querySelector('#v43TermsCategory').textContent='Kategori: '+category+'. Maksimal satu voucher untuk kategori ini dalam satu pesanan. Memilih voucher lain pada kategori yang sama menggantikan voucher sebelumnya.';
  root.querySelector('#v43TermsAudience').textContent=v.requiresMembership?'Khusus Member ImamStore aktif. Status membership diperiksa kembali saat pesanan dibuat.':v.requiresFollow?'Khusus akun yang sedang mengikuti ImamStore. Berhenti mengikuti menyebabkan voucher ini tidak berlaku untuk pesanan baru.':'Voucher untuk pelanggan yang memenuhi syarat promo dan ketentuan akun.';
  root.querySelector('#v43TermsCombination').textContent=slot==='product'?('Tidak dapat digabung dengan voucher Produk lain, termasuk voucher Membership Produk. '+(v.allowOnDiscounted===false?'Hanya berlaku pada produk dengan harga reguler; Flash Sale atau produk promo tidak termasuk.':'Kelayakan pada barang promo mengikuti pengaturan voucher.')):slot==='store'?('Tidak dapat digabung dengan voucher Belanja Toko lain. '+(v.canCombineWithProductVoucher===false?'Tidak dapat digabung dengan voucher Produk.':'Dapat digabung dengan satu voucher Produk bila memenuhi syarat.')):'Tidak dapat digabung dengan voucher Ongkir lain. Dapat dipadukan dengan voucher kategori Produk dan Belanja Toko yang memenuhi syarat.';
  root.querySelector('#v43TermsShipping').textContent=shipping?'Potongan ongkir maksimal sebesar biaya pengiriman yang memenuhi syarat, dihitung setelah kurir dipilih.':'Nilai potongan aktual tergantung subtotal yang memenuhi syarat, batas maksimum, dan hasil verifikasi server. Harga total tidak boleh negatif.';
  root.querySelector('#v43TermsOk').onclick=openVoucher;
 });
}
// R57B: explicit read-only recommendation. Never mutate voucher selection.
async function showVoucherRecommendation(root,button,output){
 const scope=currentScope(),user=window.firebase?.auth?.()?.currentUser;
 if(!user||user.isAnonymous){output.textContent='Masuk ke akun untuk memeriksa rekomendasi voucher.';return}
 const uid=user.uid,linesKey=voucherLinesKey(scope),codesKey=voucherCodesKey(voucherState[scope]);
 const current=()=>output.isConnected&&root.contains(output)&&currentScope()===scope&&voucherOwner()===uid&&voucherLinesKey(scope)===linesKey&&voucherCodesKey(voucherState[scope])===codesKey;
 button.disabled=true;output.textContent='Memeriksa rekomendasi voucher…';
 try{
  const items=voucherRequestItems(voucherLines(scope));
  const token=await voucherDeadline(user.getIdToken());
  if(!current())return;
  if(!token)throw new Error('AUTH_REQUIRED');
  const response=await voucherDeadline(fetch(voucherApi,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({action:'recommend_vouchers',items}),cache:'no-store',credentials:'same-origin'}));
  const body=await voucherDeadline(response.json());
  if(!current())return;
  const r=body?.recommendation;
  if(!response.ok||body?.success!==true||!r||![r.discount,r.shippingPotential,r.subtotal,r.merchandiseTotal].every(n=>Number.isSafeInteger(n)&&n>=0)||r.discount>r.subtotal||r.merchandiseTotal!==r.subtotal-r.discount||body.shippingFinal!==false)throw new Error('RECOMMENDATION_UNAVAILABLE');
  if(r.subtotal!==calculateQuote(voucherLines(scope),{}).subtotal){output.textContent='Harga berubah. Perbarui keranjang dan coba lagi.';return}
  if(!r.discount&&!r.shippingPotential){output.textContent='Belum ada voucher yang cocok saat diperiksa. Pilihan kamu tidak berubah.';return}
  const names=['product','store','shipping'].map(k=>r.names?.[k]).filter(n=>typeof n==='string'&&n.trim());
  output.textContent='Rekomendasi: '+names.join(' + ')+'. Potongan produk dan belanja '+money(r.discount)+'. Potensi potongan ongkir hingga '+money(r.shippingPotential)+'. Pilih voucher di daftar untuk menggunakannya. Ongkir dan kelayakan diperiksa kembali saat checkout.';
 }catch(err){if(current())output.textContent='Rekomendasi belum dapat diperiksa. Kamu tetap bisa memilih voucher seperti biasa.';}
 finally{if(button.isConnected){button.disabled=false;if(!current())output.textContent='Belanja atau pilihan berubah. Periksa kembali rekomendasi.';}}
}
function openVoucher(){
 renderVoucherSheet();
 void refreshVoucherCatalog().then(result=>{
  if(!result.ok&&document.querySelector('.ref-modal:not([hidden]) .v43-voucher-sheet'))
   voucherFeedback('Daftar voucher belum dapat diperbarui. Coba lagi.','error');
 });
}
function renderVoucherSheet(){
 voucherUiStyle();
 const lines=checkoutActive()?checkoutLines():selected(),chosen=activeVouchers();
 const sum=lines.reduce((a,x)=>a+Number(x.harga||0)*Number(x.qty||0),0);
 modal('<div class="v43-compact-sheet v43-voucher-sheet">'+
 '<header class="v43-compact-head"><h2>Voucher & Promo</h2><p>Pilih maksimal satu voucher produk, satu voucher belanja dan satu voucher ongkir.</p></header>'+
 '<div class="v43-compact-scroll"><div id="v43FollowerCard" class="v43-follower-card"><div><strong>Promo khusus pengikut</strong><p id="v43FollowInfo"></p></div><button type="button" id="v43FollowToggle">Ikuti ImamStore</button></div><div class="ref-v43-voucher-input"><input id="v43VoucherCode" placeholder="Masukkan kode voucher" autocomplete="off" aria-label="Kode voucher"><button type="button" id="v43VoucherApply">Gunakan</button></div><p id="v43VoucherFeedback" role="status" aria-live="polite" hidden></p>'+
 '<div class="v43-follower-card"><div><strong>Rekomendasi hemat</strong><p id="v43BestVoucherResult" role="status" aria-live="polite">Periksa kombinasi voucher sesuai belanja kamu.</p></div><button type="button" id="v43BestVoucher">Cari voucher</button></div><div id="v43VoucherList"></div></div>'+
 '<footer class="v43-compact-foot"><span id="v43SelectionCount" role="status"></span><button class="ref-green" type="button" id="v43VoucherDone">Selesai</button></footer></div>',root=>{
  const selectedCount=Object.values(chosen).filter(Boolean).length;
  root.querySelector('#v43SelectionCount').textContent=selectedCount?selectedCount+' voucher dipilih':'Belum ada voucher dipilih';
  root.querySelector('#v43VoucherDone').onclick=close;
  const recommendButton=root.querySelector('#v43BestVoucher');
  recommendButton.onclick=()=>showVoucherRecommendation(root,recommendButton,root.querySelector('#v43BestVoucherResult'));
  root.querySelector('#v43FollowToggle').onclick=toggleFollow;void refreshFollow();
  if(vouchers.some(v=>v.requiresMembership)){
   const memberRow=document.createElement('div');memberRow.className='v43-follower-card';
   const info=document.createElement('div');
   const title=document.createElement('strong');title.textContent='Promo Eksklusif Member';
   const hint=document.createElement('p');hint.textContent='Membership berbeda dari Ikuti Toko. Cek status dan keuntungan di Membership Saya.';
   info.append(title,hint);
   const link=document.createElement('button');link.type='button';link.textContent='Membership Saya';
   link.onclick=()=>window.imamstoreMembership?.open?.();
   memberRow.append(info,link);root.querySelector('#v43FollowerCard')?.after(memberRow);
   void window.imamstoreMembership?.status(false).catch(()=>{});
  }
  const code=root.querySelector('#v43VoucherCode');
  const applyCode=async()=>{
   const input=code.value.trim().toUpperCase(),scope=currentScope();
   if(!input){alertUI('Masukkan kode voucher terlebih dahulu.');return}
   const result=await refreshVoucherCatalog();
   if(!result.ok){voucherFeedback('Voucher belum dapat diperiksa. Coba lagi.','error');return}
   if(scope!==currentScope()||!document.querySelector('.ref-modal:not([hidden]) .v43-voucher-sheet'))return;
   const v=vouchers.find(x=>x.id.toUpperCase()===input);
   if(!v){alertUI('Kode voucher tidak dikenal. Silakan pilih voucher yang tersedia.');return}
   const currentSubtotal=calculateQuote(voucherLines(scope),{}).subtotal;
   if(!eligible(v,currentSubtotal)){alertUI('Syarat voucher belum terpenuhi. Periksa masa berlaku dan minimum belanja.');return}
   await chooseVoucher(v,scope,voucherState[scope][slotOf(v)]?.id===v.id,document.querySelector('#v43VoucherApply'));
  };
  root.querySelector('#v43VoucherApply').onclick=applyCode;
  code.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applyCode()}});
  const list=root.querySelector('#v43VoucherList');
  vouchers.forEach(v=>{
   const slot=slotOf(v),active=chosen[slot]?.id===v.id,ok=eligible(v,sum);
   const row=document.createElement('div');row.className='ref-v43-voucher v43-voucher-item'+(active?' is-selected':'')+(!ok?' is-disabled':'');row.dataset.voucherCode=v.id;row.dataset.isActive=String(active);row.dataset.eligible=String(ok);
   row.innerHTML='<span class="ref-v43-voucher-icon"></span><div class="ref-v43-voucher-main"><b></b><small></small><span class="v43-voucher-state" aria-live="polite"></span></div><div class="ref-v43-voucher-actions"><button type="button" class="ref-v43-choose"></button><button type="button" class="ref-v43-terms">S&K</button></div>';
   row.querySelector('.ref-v43-voucher-icon').innerHTML='<i class="fa-solid '+v.icon+'" aria-hidden="true"></i>';
   const title=row.querySelector('b'); title.textContent=v.name+' · '+(v.type?.endsWith('_percent')?v.discount+'%':money(v.discount));
   const expiry=v.expired?new Date(v.expired+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'}):'Tidak dibatasi';
   const limitPerAccount=Number(v.maxUsesPerAccount);
row.querySelector('small').textContent='Min. '+money(v.min)+' · Sampai '+expiry+(Number.isSafeInteger(limitPerAccount)&&limitPerAccount>0?' · Maks. '+limitPerAccount+' kali/akun':'');
   const stateLabel=row.querySelector('.v43-voucher-state');
   stateLabel.textContent=active?'✓ Dipilih':v.requiresMembership&&!membershipInfo()?.active?'Khusus Member Aktif':v.requiresFollow&&!followState.known?'Status pengikut belum diperiksa':v.requiresFollow&&!(followState.following&&followState.uid===window.firebase?.auth?.()?.currentUser?.uid)?'Ikuti toko untuk membuka voucher':ok?'Siap digunakan':'Belum memenuhi minimum belanja';
   const btn=row.querySelector('.ref-v43-choose');
   btn.textContent=active?'Batalkan':ok?'Gunakan':'Belum sesuai';btn.disabled=!active&&!ok;btn.dataset.allowed=String(active||ok);
   btn.setAttribute('aria-pressed',String(active));
   btn.setAttribute('aria-label',(active?'Batalkan':'Gunakan')+' '+v.name);
   btn.onclick=()=>chooseVoucher(v,currentScope(),active,btn);
   row.querySelector('.ref-v43-terms').onclick=()=>terms(v);
   list.append(row);
  });
  refreshVoucherUsage(root,sum,chosen);
 });
}
function openProduct(line){const id=String(line.id);const cart=$('s5Cart');cart?.classList.remove('open');document.body.classList.remove('stage4-detail-open');document.dispatchEvent(new CustomEvent('imamstore:open-product',{detail:{id}}));}
function sync(){const lines=read(),sel=selected(),all=lines.length>0&&sel.length===lines.length,count=sel.reduce((n,x)=>n+(Number(x.qty)||0),0);reconcileVoucher('cart',sel);const pricing=cartTotals();
 const wrap=$('s5CartItems');if(wrap){const rows=[...wrap.querySelectorAll('.imam-cart-product')];rows.forEach((row,i)=>{const c=row.querySelector('.ref-v42-select');const rowKey=c?.dataset.cartKey||row.dataset.cartKey;const x=(rowKey?lines.find(item=>String(item.key)===String(rowKey)):null)||lines[i];if(!x)return;if(c){c.checked=isSelected(x.key);c.dataset.cartKey=String(x.key);
 c.onchange=event=>{
  event.stopPropagation();
  const map=selection();
  map[String(x.key)]=c.checked;
  writeSelection(map);
 };
 c.onclick=event=>event.stopPropagation();}row.classList.toggle('ref-v43-unchecked',!isSelected(x.key));const image=row.querySelector(':scope > img'),name=row.querySelector('h3');for(const target of [image,name])if(target){target.tabIndex=0;target.setAttribute('role','link');target.onclick=()=>openProduct(x);target.onkeydown=e=>{if(e.key==='Enter')openProduct(x)}}})}
 const allBox=$('refCartSelectAll');if(allBox){allBox.checked=all;allBox.indeterminate=sel.length>0&&!all;allBox.onchange=()=>{const m=selection();lines.forEach(x=>m[String(x.key)]=allBox.checked);writeSelection(m)}};
 const total=$('s5CartTotal');if(total)total.textContent='Subtotal '+money(pricing.total);const totalQty=lines.reduce((n,x)=>n+Math.max(0,Number(x.qty)||0),0);const badge=$('refCartCount');if(badge)badge.textContent='('+totalQty+')';/* ImamStore badge single-writer R2: badge header/floating belongs only to module 42. */window.imamstoreRefreshCartBadge?.();const savings=$('refCartSavings');if(savings)savings.textContent=[pricing.discount?'Hemat '+money(pricing.discount):'',pricing.shippingVoucher?'Voucher ongkir dipilih':''].filter(Boolean).join(' · ');const btn=$('s5Checkout');if(btn){btn.textContent='Checkout ('+count+')';btn.disabled=count===0}publishQuote(); }
// Selection events are handled exclusively by the checkbox onchange in sync().
// Cart, checkout and detail route to this voucher sheet; original voucher policy is not yet restored.
/* R35_DYNAMIC_CART_VOUCHERS */
function useVoucherCatalog(data){
 if(!Array.isArray(data))return;
 const owned=window.imamstoreMembership?.getRewardVouchers?.()||[];
 const list=[...data.filter(v=>!String(v?.code||'').startsWith('IMR86_')),...owned].filter(v=>v&&/^[A-Z0-9_]{3,40}$/.test(v.code)).map(v=>({
  id:v.code,name:v.name,description:v.description||'',type:v.type,
  discount:Number(v.discount),min:Number(v.minimumSubtotal),maxDiscount:v.maxDiscount,
  startsOn:v.startsOn||null,maxTotalUses:v.maxTotalUses??null,expired:v.expiresOn,icon:v.type==='shipping_fixed'?'fa-truck':v.type?.endsWith('_percent')?'fa-percent':'fa-tags',
  requiresFollow:v.requiresFollow===true,requiresMembership:v.requiresMembership===true||v.audience==='member',audience:v.audience||'public',canCombineWithProductVoucher:v.canCombineWithProductVoucher!==false,allowOnDiscounted:v.allowOnDiscounted!==false,
  maxUsesPerAccount:Number(v.maxUsesPerAccount),limit:'Maksimal '+Number(v.maxUsesPerAccount)+' kali per akun'
 }));
 if(JSON.stringify(vouchers)===JSON.stringify(list))return;
 vouchers=list;
 voucherQuotaCache.clear();
 ++voucherUsageSequence;
 const changedScopes=[];
 for(const scope of ['cart','checkout']){
  let changed=false,verifiedChanged=false;
  for(const slot of voucherQuoteSlots){
   const old=voucherState[scope][slot],next=latestVoucher(old,slot);
   if(voucherPolicyKey(old)!==voucherPolicyKey(next)){
    voucherState[scope][slot]=next;++voucherAttempt[scope][slot];changed=true;
   }
   const prior=verifiedVoucher[scope][slot];
   if(voucherPolicyKey(prior)!==voucherPolicyKey(latestVoucher(prior,slot)))verifiedChanged=true;
  }
  if(changed||verifiedChanged){
   clearVerified(scope);cancelVoucherQuote(scope);voucherQuoteLastChoice[scope]=null;
   reconcileVoucher(scope,voucherLines(scope));
   if(voucherQuoteSlots.some(slot=>voucherState[scope][slot]))scheduleVoucherQuote(scope,null,true);
   if(changed)changedScopes.push(scope);
  }
 }
 if(changedScopes.length){
  applyVoucherSelection(currentScope());
  for(const scope of changedScopes)notifyVoucherPolicyChanged(scope);
 }else publishQuote();
 if(document.querySelector('.ref-modal:not([hidden]) .v43-voucher-sheet')){
  const oldInput=document.querySelector('#v43VoucherCode'),input=oldInput?.value||'';
  const oldScroll=document.querySelector('.v43-voucher-sheet .v43-compact-scroll')?.scrollTop||0;
  const focused=document.activeElement===oldInput;
  renderVoucherSheet();
  const next=document.querySelector('#v43VoucherCode');if(next){next.value=input;if(focused)next.focus({preventScroll:true})}
  const scroll=document.querySelector('.v43-voucher-sheet .v43-compact-scroll');if(scroll)scroll.scrollTop=oldScroll;
  if(changedScopes.includes(currentScope()))voucherFeedback('Promo diperbarui. Periksa kembali pilihan dan total belanja.','info');
 }
}
window.addEventListener('imamstore:voucher-catalog-ready',e=>useVoucherCatalog(e.detail?.vouchers));
window.addEventListener('imamstore:membership-rewards',()=>{if(Array.isArray(window.imamstoreVoucherCatalog))useVoucherCatalog(window.imamstoreVoucherCatalog)});
if(Array.isArray(window.imamstoreVoucherCatalog))queueMicrotask(()=>useVoucherCatalog(window.imamstoreVoucherCatalog));

/* IMAMSTORE_R37_VOUCHER_AUTH_SCOPE: choices and verified discounts are account-scoped.
   Do not modify wallet history, shopping cart, shipping quote, or server redemption. */
let voucherOwnerAuth=null;
let voucherOwnerUnsubscribe=null;
let voucherOwnerUid='';
function activeVoucherOwner(user){return user&&!user.isAnonymous?String(user.uid||''):''}
function updateVoucherOwner(user){
 const next=activeVoucherOwner(user);
 if(next===voucherOwnerUid)return;
 const previous=voucherOwnerUid;
 voucherOwnerUid=next;
 ++followSeq;followState={uid:next,following:false,known:false,checkedAt:0};paintFollow();
 let hadSelection=false;
 for(const scope of ['cart','checkout']){
  cancelVoucherQuote(scope);
  for(const slot of ['product','store','shipping']){
   const selected=Boolean(voucherState[scope][slot]||verifiedVoucher[scope][slot]);
   hadSelection=hadSelection||selected;
   voucherState[scope][slot]=null;
   verifiedVoucher[scope][slot]=null;
   // Prevent responses started for the old account from restoring discounts.
   // A fresh guest->login tap is not invalidated when no previous choice exists.
   if(previous||selected)++voucherAttempt[scope][slot];
  }
 }
 voucherQuotaCache.clear();
 ++voucherUsageSequence;
 if(hadSelection){
  sync();
  window.imamstoreReferenceV38?.refresh?.();
  document.dispatchEvent(new Event('imamstore:quote-refresh'));
 }
 paintVoucherSelection(currentScope());
 // Do not display old-account quota labels after logout/account change.
 const sheet=document.querySelector('#refModalContent .v43-voucher-sheet');
 if(sheet){
  for(const row of sheet.querySelectorAll('[data-voucher-code]')){
   const label=row.querySelector('.v43-voucher-state');
   if(label)label.textContent=next?'Periksa jatah voucher akun ini':'Masuk untuk melihat jatah voucher';
  }
 }
}
function bindVoucherOwner(){
 let a;
 try{a=window.firebase?.auth?.()}catch{return}
 if(!a?.onAuthStateChanged||voucherOwnerAuth===a)return;
 if(typeof voucherOwnerUnsubscribe==='function')voucherOwnerUnsubscribe();
 voucherOwnerAuth=a;
 voucherOwnerUid=activeVoucherOwner(a.currentUser);
 voucherOwnerUnsubscribe=a.onAuthStateChanged(updateVoucherOwner,err=>{
  console.warn('[ImamStore voucher auth]',String(err?.code||'auth-unavailable'));
  // A transient auth read error is not a confirmed logout.
 });
}
bindVoucherOwner();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindVoucherOwner,{once:true});
window.addEventListener('load',bindVoucherOwner,{once:true});
window.addEventListener('imamstore:customer-auth',()=>{
 bindVoucherOwner();
 if(voucherOwnerAuth)updateVoucherOwner(voucherOwnerAuth.currentUser);
});

window.nineOpenOriginalVoucher=openVoucher;window.imamstoreOpenVoucherSheet=openVoucher;
for(const id of ['refCartVoucher','refCheckoutVoucher']){const el=$(id);if(el)el.onclick=e=>{e.preventDefault();openVoucher()}}
// Voucher notices stay inside the voucher sheet; global dialogs remain unchanged.
const cart=$('s5CartItems');if(cart){new MutationObserver(()=>queueMicrotask(sync)).observe(cart,{childList:true});}
window.addEventListener('storage',sync);document.addEventListener('imamstore:open-product',()=>queueMicrotask(sync));document.addEventListener('imamstore:cart-changed',sync);
document.addEventListener('imamstore:product-lines-reconciled',e=>{
 for(const scope of ['cart','checkout']){
  if(!e.detail?.[scope])continue;
  cancelVoucherQuote(scope);clearVerified(scope);
  reconcileVoucher(scope,voucherLines(scope));
  if(voucherQuoteSlots.some(slot=>voucherState[scope][slot]))scheduleVoucherQuote(scope,null,true);
 }
 sync();publishQuote();
});
window.imamstoreV43=Object.freeze({
 isSelected,selected,openVoucher,sync,cartVoucherSelection:()=>({...voucherState.cart}),
 getVoucher:()=>checkoutActive()?checkoutTotals().voucher:cartTotals().voucher,
 getVouchers:()=>{const q=checkoutActive()?checkoutTotals():cartTotals();return {product:q.productVoucher,store:q.storeVoucher,shipping:q.shippingVoucher}},
 totals:cartTotals,cartTotals,checkoutTotals,calculateQuote,
 resetCheckoutVouchers,beginCheckout:(mode)=>{cancelVoucherQuote('checkout');resetCheckoutVouchers();
  verifiedVoucher.checkout={product:null,store:null,shipping:null};
 if(mode==='cart'){
  const quote=cartTotals();
  voucherState.checkout={product:quote.productVoucher,store:quote.storeVoucher,shipping:quote.shippingVoucher};
 }
 reconcileVoucher('checkout',window.__nexaiCheckoutLines||[]);
 if(voucherQuoteSlots.some(slot=>voucherState.checkout[slot]))void refreshVoucherCatalog();
 return calculateQuote(window.__nexaiCheckoutLines||[],voucherState.checkout);
},
 commitCheckoutItems:(lines)=>{
  if(!checkoutActive()||!Array.isArray(lines)||!lines.length)return false;
  // Jangan commit sebagian bila ada harga/qty tidak sah.
  if(lines.some(x=>!Number.isSafeInteger(Number(x.qty))||Number(x.qty)<1||Number(x.qty)>999||
    !Number.isSafeInteger(Number(x.harga))||Number(x.harga)<=0||
    !String(x.id||'').trim()||!String(x.varian||'').trim()))return false;
  const snapshot=lines.map(x=>({...x,qty:Number(x.qty),harga:Number(x.harga)}));
  // Cart-origin checkout must update the same cart line, not leave an obsolete variant behind.
  // Direct Buy Now checkout must never insert its item into the cart.
  if(window.__nexaiCheckoutMode==='cart'){
   const cartBefore=read();
   const selectedBefore=checkoutLines()||[];
   const nextCart=cartBefore.map(x=>({...x}));
   const selectionMap=selection();
   for(let i=0;i<snapshot.length;i++){
    const before=selectedBefore[i],after=snapshot[i];
    if(!before||String(before.id)!==String(after.id))return false;
    const oldIndex=nextCart.findIndex(x=>String(x.key)===String(before.key));
    if(oldIndex<0)return false;
    const p=window.imamstoreCartBridge?.getProduct?.(after.id);
    const canonical=p?window.imamstoreVariantIdentity?.forLine(p,after):null;
    if(!canonical)return false;
    const newKey=canonical.key;
    const duplicate=nextCart.findIndex((x,j)=>j!==oldIndex&&String(x.key)===newKey);
    // Do not silently merge selected and unselected lines, which changes checkout quantities.
    if(duplicate>=0)return false;
    nextCart[oldIndex]={...nextCart[oldIndex],variantId:canonical.variantId,varian:canonical.name,qty:after.qty,harga:after.harga,key:newKey};
    if(String(before.key)!==newKey){
     selectionMap[newKey]=selectionMap[String(before.key)]!==false;
     delete selectionMap[String(before.key)];
    }
   }
   try{
    localStorage.setItem(KEY,JSON.stringify(nextCart));
    localStorage.setItem(SEL,JSON.stringify(selectionMap));
    window.__nexaiCoreRenderCart?.();
    window.imamstoreV43?.sync?.();
    document.dispatchEvent(new CustomEvent('nine:cartchange',{detail:{source:'checkout-variant-sync'}}));
   }catch(err){console.error('Checkout/cart sync failed',err);return false}
  }
  window.__nexaiCheckoutLines=snapshot;
  reconcileVoucher('checkout',snapshot);
  document.dispatchEvent(new CustomEvent('imamstore:checkout-variant-updated',{detail:{items:snapshot}}));
  window.dispatchEvent(new CustomEvent('imamstore:checkout-variant-updated',{detail:{items:snapshot}}));
  return true;
 },
 endCheckout:()=>{cancelVoucherQuote('checkout');resetCheckoutVouchers();
  verifiedVoucher.checkout={product:null,store:null,shipping:null};publishQuote()},
 publishQuote,transactionsActive:true
});sync();
})();