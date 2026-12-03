/* ImamStore R44 — explicit, free membership. Never equates Follow with Membership. */
(()=>{'use strict';
 const ENDPOINT='/.netlify/functions/store-membership';
 let current={uid:'',known:false,active:false,status:'none'},requestSerial=0,busy=false,opened=false,overview=null,overviewLoading=false,overviewSerial=0,reminders=null;
 const $=id=>document.getElementById(id);
 const auth=()=>{try{return window.firebase?.auth?.()}catch{return null}};
 const account=()=>{const u=auth()?.currentUser;return u&&!u.isAnonymous?u:null};
 const errorText=Object.freeze({AUTH_REQUIRED:'Masuk ke akun ImamStore terlebih dahulu.',CUSTOMER_REQUIRED:'Silakan gunakan akun pelanggan.',
  SESSION_INVALID:'Sesi berakhir. Masuk kembali.',MEMBERSHIP_CONSENT_REQUIRED:'Setujui ketentuan program terlebih dahulu.',
  MEMBERSHIP_ENROLL_FIRST:'Gabung membership terlebih dahulu.',MEMBERSHIP_SUSPENDED:'Membership sedang ditinjau. Hubungi toko.',
  ORDER_NOT_ELIGIBLE:'Pesanan belum selesai atau bukan milik akun ini.',ORDER_NUMBER_INVALID:'Nomor pesanan belum sesuai.',
  MEMBERSHIP_SERVICE_UNAVAILABLE:'Layanan membership belum tersedia. Silakan coba lagi.'});
 const initial=uid=>({uid,known:false,active:false,status:'none'});
 function notify(){window.dispatchEvent(new CustomEvent('imamstore:membership-state',{detail:{...current}}));}
 function clearReminders(){reminders=null;window.dispatchEvent(new Event('imamstore:membership-reminders'));}
 function set(status,uid){if(account()?.uid!==uid)return false;current={...status,uid,known:true,active:status.active===true};if(!current.active)clearReminders();notify();render();return true}
 function invalidate(){++requestSerial;++overviewSerial;overview=null;overviewLoading=false;clearReminders();message('');current=initial(account()?.uid||'');notify();render()}
 async function api(action,extra={}){
  const user=account();if(!user)throw new Error('AUTH_REQUIRED');
  const token=await user.getIdToken();
  const control=new AbortController();const timeout=setTimeout(()=>control.abort(),12000);
  try{
   const response=await fetch(ENDPOINT,{method:'POST',headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({action,...extra}),signal:control.signal,cache:'no-store',credentials:'same-origin'});
   const payload=await response.json();if(!response.ok||payload.success!==true)throw new Error(payload?.code||'MEMBERSHIP_SERVICE_UNAVAILABLE');
   return payload.membership;
  }finally{clearTimeout(timeout)}
 }
 async function status(force=false){
  const user=account();if(!user){invalidate();return {...current}}
  if(!force&&current.uid===user.uid&&current.known)return {...current};
  const serial=++requestSerial,uid=user.uid;
  try{const result=await api('status');if(serial===requestSerial)set(result,uid);return {...current}}
  catch(e){if(serial===requestSerial){current=initial(uid);notify();render()}throw e}
 }
 function mount(){if($('imamMembershipDialog'))return;
  const shell=document.createElement('div');shell.id='imamMembershipDialog';shell.hidden=true;
  shell.innerHTML='<div class="imem-mask" data-membership-close></div><section class="imem-panel" role="dialog" aria-modal="true" aria-labelledby="imemTitle" tabindex="-1"><header><div><small>IMAMSTORE LOYALTY</small><h2 id="imemTitle">Membership Saya</h2></div><button type="button" class="imem-close" aria-label="Tutup membership" data-membership-close>×</button></header><main id="imemBody"></main><p id="imemMessage" role="status" aria-live="polite"></p></section>';
  shell.addEventListener('click',e=>{if(e.target.closest('[data-membership-close]'))close()});
  document.body.append(shell);
 }
 function message(text=''){const p=$('imemMessage');if(p)p.textContent=text}
 function act(label,callback,primary=false){const b=document.createElement('button');b.type='button';b.className='imem-action'+(primary?' primary':'');b.textContent=label;
  b.disabled=busy;b.onclick=()=>{void callback()};return b}
 async function command(action,extra={}){
  if(busy)return;busy=true;render();message('Memeriksa membership…');const uid=account()?.uid;
  try{const result=await api(action,extra);if(uid!==account()?.uid)return;set(result,uid);message(result.active?'Membership sudah aktif. Selamat menikmati promo eksklusif!':'Pengajuan tercatat. Aktifkan setelah memiliki pesanan selesai.')}
  catch(e){if(uid===account()?.uid)message(errorText[e.message]||'Membership belum bisa diperiksa. Coba lagi.')}
  finally{busy=false;render()}
 }
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const rupiah=n=>'Rp'+n.toLocaleString('id-ID');
 async function loadOverview(){
  const uid=account()?.uid;if(!uid||overviewLoading||!opened)return;
  const serial=++overviewSerial;overviewLoading=true;overview=null;render();
  try{const data=await api('overview');if(serial!==overviewSerial||uid!==account()?.uid||!opened)return;
   if(!data||![data.completed,data.verified,data.scanned,data.savings].every(v=>Number.isSafeInteger(v)&&v>=0)||data.verified>data.completed||data.completed>data.scanned||data.scanned>100)throw Error('INVALID_OVERVIEW');overview=data;
   reminders=data.active===true&&current.active&&current.uid===uid&&Array.isArray(data.offers)?{uid,active:true,at:Date.now(),offers:data.offers.slice(0,5).map(o=>({name:o?.name,expiresOn:o?.expiresOn}))}:null;
   window.dispatchEvent(new Event('imamstore:membership-reminders'));
  }catch{if(serial===overviewSerial&&uid===account()?.uid&&opened){overview={error:true};clearReminders()}}
  finally{if(serial===overviewSerial){overviewLoading=false;render()}}
 }
 function renderOverview(body){
  const hero=el('section','imem-hero');hero.append(el('small','imem-eyebrow','IMAMSTORE • LOYALTY'),el('h3','',current.active?'Member Reguler Aktif':'Penghematan belanja'),el('p','','Ringkasan voucher dari pesanan yang tercatat selesai.'));
  if(overviewLoading)hero.append(el('p','imem-muted','Memuat ringkasan…'));
  else if(!overview||overview.error)hero.append(el('p','imem-muted',overview?.error?'Ringkasan belum tersedia.':'Periksa penghematan akun kamu.'));
  else{const grid=el('div','imem-metrics');for(const [label,value] of [['Penghematan voucher',overview.verified?rupiah(overview.savings):overview.completed?'Belum tersedia':rupiah(0)],['Pesanan selesai',String(overview.completed)]]){const cell=el('div','');cell.append(el('small','',label),el('strong','',value));grid.append(cell)}hero.append(grid);
   hero.append(el('p','imem-muted',(overview.partial?'Ringkasan terbatas pada 100 pesanan yang diperiksa. ':'')+overview.verified+' dari '+overview.completed+' pesanan memiliki rincian pembayaran yang konsisten.'));
  }
  body.append(hero);
  if(current.active){const card=el('section','imem-loyalty');card.append(el('small','imem-loyalty-label','LOYALTY • PROGRAM PERSIAPAN'),el('h3','','Poin loyalitas estimasi'));
   const l=overview?.loyalty;
   if(overview?.active===true&&l&&l.redeemable===false&&Number.isSafeInteger(l.points)&&l.points>=0&&Number.isSafeInteger(l.eligible)&&l.eligible>=0&&l.eligible<=100){card.append(el('strong','imem-points',l.points.toLocaleString('id-ID')+' Poin'),el('p','',l.eligible+' pesanan memenuhi pemeriksaan.'+(l.partial?' Riwayat yang diperiksa terbatas.':'')));}
   else card.append(el('p','','Perbarui ringkasan untuk melihat estimasi poin.'));
   card.append(el('p','imem-loyalty-note','Simulasi 1 poin per Rp1.000 belanja produk setelah diskon. Bukan saldo, belum dapat ditukar dan dapat berubah jika status pesanan berubah.'));body.append(card);
  }
  const b=act(overview?'Perbarui ringkasan':'Lihat penghematan',loadOverview);b.disabled=overviewLoading||busy;body.append(b);
  if(current.active){const box=el('section','imem-benefits');box.append(el('h3','','Benefit membership'),el('p','','Akses promo eksklusif sesuai ketentuan voucher.'));
   if(overview&&!overview.error&&overview.active===true){box.append(el('h4','','Promo berakhir dalam 7 hari'));
    if(!Array.isArray(overview.offers))box.append(el('p','','Informasi promo belum tersedia.'));
    else if(!overview.offers.length)box.append(el('p','','Tidak ada promo member yang segera berakhir dalam katalog.'));
    else for(const offer of overview.offers.slice(0,5)){const row=el('div','imem-offer');row.append(el('strong','',String(offer.name||'')),el('small','','Berlaku sampai '+String(offer.expiresOn||'')));box.append(row)}
    box.append(el('p','imem-note','Kuota, jatah akun dan minimum belanja tetap diperiksa saat memilih voucher.'));
   }body.append(box);
  }
 }
 function render(){if(!opened||!$('imemBody'))return;
  const body=$('imemBody');body.replaceChildren();const user=account();
  const p=document.createElement('p');p.className='imem-explain';
  if(!user){p.textContent='Masuk ke akun untuk melihat keanggotaan ImamStore.';body.append(p);body.append(act('Masuk / Daftar',async()=>{close();await window.nexaiRequireCustomerLogin?.()} ,true));return}
  if(!current.known){p.textContent='Status membership perlu diperiksa melalui akun kamu.';body.append(p);body.append(act('Periksa status',async()=>{try{await status(true);message('Status membership berhasil diperiksa.')}catch{message('Status membership belum tersedia. Coba lagi.')}},true));return}
  const st=document.createElement('div');st.className='imem-status';
  st.textContent=current.active?'✓ Member Reguler Aktif':current.status==='suspended'?'Membership dalam peninjauan':current.status==='pending'?'Menunggu pesanan selesai':'Belum menjadi Member';
  body.append(st);
  renderOverview(body);
  p.textContent='Membership gratis dan terpisah dari tombol Ikuti Toko. Voucher khusus member baru dapat digunakan setelah keanggotaan aktif.';
  body.append(p);
  if(current.active){const done=document.createElement('p');done.className='imem-explain';done.textContent='Akses voucher eksklusif Member Reguler sudah terbuka. Tetap perhatikan kuota, minimal belanja, dan masa berlaku voucher.';body.append(done);return}
  if(current.status==='suspended')return;
  if(current.status==='none'){
   const lab=document.createElement('label');lab.className='imem-consent';const check=document.createElement('input');check.type='checkbox';const copy=document.createElement('span');copy.textContent='Saya mendaftar program Membership ImamStore gratis. Saya memahami bahwa keanggotaan aktif setelah minimal satu pesanan berstatus selesai. Program ini tidak otomatis berlangganan pesan promosi.';
   lab.append(check,copy);body.append(lab);const b=act('Gabung Gratis',()=>command('enroll',{accept:true}),true);b.disabled=true;check.addEventListener('change',()=>b.disabled=!check.checked||busy);body.append(b);return;
  }
  const instruction=document.createElement('p');instruction.className='imem-explain';instruction.textContent='Jika pesananmu sudah selesai, periksa kelayakan. Untuk pesanan lama, kamu juga bisa memasukkan nomor pesanan dari Pesanan Saya.';body.append(instruction);
  const input=document.createElement('input');input.className='imem-order';input.placeholder='Nomor pesanan (opsional)';input.maxLength=100;input.autocomplete='off';input.setAttribute('aria-label','Nomor pesanan selesai');body.append(input);
  body.append(act('Periksa & Aktifkan',()=>command('refresh',input.value.trim()?{orderNumber:input.value.trim()}:{}),true));
 }
 function close(){opened=false;++overviewSerial;overview=null;overviewLoading=false;if($('imamMembershipDialog'))$('imamMembershipDialog').hidden=true;message('')}
 async function open(){mount();opened=true;$('imamMembershipDialog').hidden=false;render();
  // Focus only a non-input dialog (never summon mobile keyboard).
  $('imamMembershipDialog').querySelector('.imem-panel').focus({preventScroll:true});
  if(account()&&!current.known){try{await status(true)}catch{message('Status membership belum tersedia. Coba lagi.')}}
 }
 document.addEventListener('click',e=>{if(e.target.closest('#imamstoreMembershipMenu')){
  document.getElementById('imamstoreMenuClose')?.click();void open();}});
 document.addEventListener('keydown',e=>{if(opened&&e.key==='Escape')close()});
 function bindAuth(){const a=auth();if(!a?.onAuthStateChanged){setTimeout(bindAuth,350);return}
  a.onAuthStateChanged(()=>invalidate());}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{mount();bindAuth()},{once:true});else{mount();bindAuth()}
 window.imamstoreMembership=Object.freeze({status,open,getState:()=>({...current}),getReminderSnapshot:()=>reminders&&current.active&&current.uid===account()?.uid&&reminders.uid===current.uid?{...reminders,offers:reminders.offers.map(o=>({...o}))}:null});
})();
