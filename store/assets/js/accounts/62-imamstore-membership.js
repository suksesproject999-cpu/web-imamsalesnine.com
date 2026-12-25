/* R86 — one authenticated membership center, real loyalty wallet and private rewards. */
(()=>{'use strict';
 const ENDPOINT='/.netlify/functions/store-membership',PREFIX='IMR86_';
 const $=id=>document.getElementById(id),auth=()=>{try{return window.firebase?.auth?.()}catch{return null}},account=()=>{const u=auth()?.currentUser;return u&&!u.isAnonymous?u:null};
 const blank=uid=>({uid,known:false,active:false,status:'none'});
 let state=blank(''),privateVouchers=[],overview=null,opened=false,epoch=0,request=0,flight=null,overviewFlight=null,lastChecked=0,loading=false,busy=false,reminders=null,originFocus=null,pendingReward=null,consent=false;
 const textError={AUTH_REQUIRED:'Masuk ke akun ImamStore terlebih dahulu.',MEMBERSHIP_HISTORY_REVIEW:'Riwayat belanja perlu diperiksa pengelola. Saldo tidak akan dihitung sebagian.',MEMBERSHIP_ACTIVE_REQUIRED:'Membership aktif diperlukan.',MEMBERSHIP_SUSPENDED:'Membership sedang ditinjau.',POINTS_INSUFFICIENT:'Poin belum mencukupi.',REWARD_WALLET_FULL:'Batas penerbitan voucher reward yang belum kedaluwarsa tercapai.',REWARD_CHANGED:'Ketentuan reward berubah. Periksa dan konfirmasi ulang.',REWARD_UNAVAILABLE:'Reward sudah berubah atau tidak tersedia.',SESSION_INVALID:'Sesi berakhir. Masuk kembali.'};
 const msg=t=>{if($('imemMessage'))$('imemMessage').textContent=t||''};
 const rupiah=n=>'Rp '+Number(n).toLocaleString('id-ID'),digits=n=>Number(n).toLocaleString('id-ID');
 const date=v=>{if(!v)return '—';const d=new Date(v.length===10?v+'T12:00:00+07:00':v);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'})};
 function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n}
 function btn(label,action,primary=false,disabled=false){const b=el('button','imem-action'+(primary?' primary':''),label);b.type='button';b.disabled=busy||disabled;b.onclick=()=>void action();return b}
 function notify(){window.dispatchEvent(new CustomEvent('imamstore:membership-state',{detail:{...state}}));window.dispatchEvent(new Event('imamstore:membership-rewards'))}
 const reminderNotify=()=>window.dispatchEvent(new Event('imamstore:membership-reminders'));
 function set(data,uid,vouchers){
  if(account()?.uid!==uid)return false;
  const prev=state;state={...data,uid,known:true,active:data.active===true};lastChecked=Date.now();
  if(!state.active){privateVouchers=[];reminders=null;reminderNotify()}
  else if(Array.isArray(vouchers))privateVouchers=vouchers.filter(v=>typeof v?.code==='string'&&v.code.startsWith(PREFIX));
  notify();if(prev.uid===uid&&prev.known&&!prev.active&&state.active)msg('Membership aktif! Voucher eksklusif sudah tersedia.');
  return true;
 }
 async function api(action,extra={},user=account()){
  if(!user)throw Error('AUTH_REQUIRED');
  const token=await user.getIdToken(),control=new AbortController(),timeout=setTimeout(()=>control.abort(),20000);
  try{const r=await fetch(ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),signal:control.signal,cache:'no-store',credentials:'same-origin'}),p=await r.json();
   if(!r.ok||p.success!==true)throw Error(p.code||'MEMBERSHIP_SERVICE_UNAVAILABLE');return p.membership;
  }finally{clearTimeout(timeout)}
 }
 async function status(force=false){
  const user=account();if(!user)return blank('');
  if(overviewFlight?.uid===user.uid){await overviewFlight.promise;if(account()?.uid!==user.uid)return blank('');if(overview&&state.uid===user.uid&&state.known)return {...state}}
  if(!force&&state.uid===user.uid&&state.known&&Date.now()-lastChecked<60000)return {...state};
  if(flight?.uid===user.uid)return flight.promise;
  const id=++request,e=epoch;
  const job=(async()=>{try{const d=await api('rewards',{},user);if(e===epoch&&id===request&&set(d.state,user.uid,d.vouchers)){render()}return state.uid===account()?.uid?{...state}:blank('')}
   catch(err){if(e===epoch&&id===request&&account()?.uid===user.uid){state={...state,uid:user.uid,known:false};notify();render()}throw err}
   finally{if(flight?.id===id)flight=null}})();
  flight={id,uid:user.uid,promise:job};return job;
 }
 function reset(){epoch++;request++;flight=null;overviewFlight=null;state=blank(account()?.uid||'');privateVouchers=[];overview=null;loading=false;busy=false;consent=false;pendingReward=null;reminders=null;msg('');notify();reminderNotify();render()}
 function loadOverview(){
  const user=account();if(!user||!opened)return;if(overviewFlight?.uid===user.uid)return overviewFlight.promise;
  const e=epoch,id=++request;flight=null;loading=true;render();
  const job=(async()=>{try{const d=await api('overview',{},user);if(e!==epoch||id!==request||account()?.uid!==user.uid)return;
   if(!d||!d.state||!Number.isSafeInteger(d.completed)||!Array.isArray(d.offers))throw Error('INVALID_OVERVIEW');
   if(!set(d.state,user.uid,d.vouchers))return;overview=d;
   reminders=d.active?{uid:user.uid,active:true,at:Date.now(),offers:d.offers.filter(o=>o.expiresOn<=new Date(Date.now()+7*86400000+7*3600000).toISOString().slice(0,10)).slice(0,5).map(o=>({name:o.name,expiresOn:o.expiresOn}))}:null;
   reminderNotify();
  }catch(err){if(e===epoch&&id===request){msg(textError[err.message]||'Ringkasan belum tersedia. Coba perbarui.');overview=null;state={...state,known:false};notify()}}
  finally{if(e===epoch){loading=false;overviewFlight=null;render()}}})();
  overviewFlight={uid:user.uid,promise:job};return job;
 }
 async function command(action,params={}){
  if(busy||loading)return;const user=account(),e=epoch;if(!user)return;request++;flight=null;busy=true;render();msg('Memeriksa membership…');
  try{const d=await api(action,params,user);if(epoch!==e||account()?.uid!==user.uid)return;set(d,user.uid);msg(d.active?'Membership aktif. Selamat menikmati promo eksklusif!':'Pendaftaran tercatat. Membership aktif setelah pesanan selesai.');}
  catch(err){if(epoch===e)msg(textError[err.message]||'Permintaan belum berhasil. Coba lagi.')}
  finally{if(epoch===e){busy=false;render();void loadOverview()}}
 }
 const nonceKey=(uid,id)=>'imamstore:reward-request:'+uid+':'+id;
 function getNonce(uid,id){
  const k=nonceKey(uid,id);let n=null;try{n=localStorage.getItem(k)}catch{}
  if(!n){n=crypto.randomUUID().replaceAll('-','');try{localStorage.setItem(k,n)}catch{}}
  return n;
 }
 async function redeem(reward){
  if(busy||!overview?.wallet||overview.wallet.balance<reward.cost)return;
  if(pendingReward!==reward.id){pendingReward=reward.id;render();return}
  const user=account(),e=epoch;if(!user)return;request++;flight=null;busy=true;render();msg('Menukar poin…');
  const nonce=getNonce(user.uid,reward.id);
  try{const result=await api('redeem',{id:reward.id,nonce,expected:reward},user);
   if(e!==epoch||account()?.uid!==user.uid)return;
   if(!result?.issued)throw Error('INVALID_REWARD');
   try{localStorage.removeItem(nonceKey(user.uid,reward.id))}catch{}
   privateVouchers=[...privateVouchers.filter(v=>v.code!==result.issued.code),result.issued];notify();
   overview={...overview,wallet:result,vouchers:privateVouchers};pendingReward=null;msg('Voucher reward berhasil diterbitkan untuk akunmu. Gunakan saat checkout.');
  }catch(err){if(e===epoch){if(['REWARD_CHANGED','REWARD_UNAVAILABLE','POINTS_INSUFFICIENT'].includes(err.message))pendingReward=null;msg(textError[err.message]||'Belum dapat memastikan penukaran. Coba kembali dengan tombol yang sama; poin tidak dipotong dua kali.')}}
  finally{if(e===epoch){busy=false;render();void loadOverview()}}
 }
 function mount(){
  if($('imamMembershipDialog'))return;
  const shell=el('div');shell.id='imamMembershipDialog';shell.hidden=true;
  shell.innerHTML='<div class="imem-mask" data-membership-close></div><section class="imem-panel" role="dialog" aria-modal="true" aria-labelledby="imemTitle" tabindex="-1"><header><h2 id="imemTitle">Membership Saya</h2><button type="button" class="imem-close" aria-label="Tutup membership" data-membership-close>×</button></header><div id="imemBody"></div><p id="imemMessage" role="status" aria-live="polite"></p></section>';
  shell.addEventListener('click',e=>{if(e.target.closest('[data-membership-close]'))close()});document.body.append(shell);
 }
 function metric(label,value){const x=el('div','imem-metric');x.append(el('small','',label),el('strong','',value));return x}
 function offerText(v){return (v.type==='shipping_fixed'?'Ongkir ':v.type?.startsWith('product_')?'Produk ':'Belanja ')+(v.type?.endsWith('_percent')?digits(v.discount)+'%':rupiah(v.discount))+' · Min. '+rupiah(v.minimumSubtotal)}
 function render(){
  if(!opened||!$('imemBody'))return;const body=$('imemBody'),user=account(),oldScroll=$('imamMembershipDialog').querySelector('.imem-panel').scrollTop;
  body.replaceChildren();
  if(!user){const hero=el('section','imem-hero');hero.append(el('h3','','Belanja lebih hemat bersama ImamStore'),el('p','','Gabung gratis. Selesaikan pesanan pertama untuk membuka promo member, poin belanja dan voucher reward.'));body.append(hero,btn('Masuk / Daftar',async()=>{close();await window.nexaiRequireCustomerLogin?.()},true));return}
  if(!state.known){body.append(el('p','imem-explain',loading?'Memuat status membership…':'Status membership belum dapat dipastikan.'),btn('Periksa kembali',loadOverview,true,loading));return}
  const labels={active:'Member Reguler Aktif',pending:state.manualReview?'Dalam peninjauan admin':'Menunggu pesanan selesai',none:'Belum menjadi member',suspended:'Membership ditangguhkan',expired:'Membership berakhir',review:'Membership perlu ditinjau'};
  const hero=el('section','imem-hero');hero.append(el('small','imem-eyebrow','IMAMSTORE MEMBERSHIP'),el('h3','',labels[state.status]||'Status membership'),el('p','',state.active?'Keanggotaan gratis • Aktif sejak '+date(state.activatedAt):'Keanggotaan gratis dan terpisah dari Ikuti Toko.'));
  if(state.active){const grid=el('div','imem-metrics'),w=overview?.wallet;grid.append(metric('Saldo poin',w?digits(w.balance):'—'),metric('Pesanan selesai',overview&&!overview.partial?digits(overview.completed):'—'),metric('Penghematan voucher',overview&&!overview.partial&&overview.verified===overview.completed?rupiah(overview.savings):'—'),metric('Penghematan teridentifikasi member',overview&&!overview.partial&&overview.memberSavingsVerified===overview.completed?rupiah(overview.memberSavings):'—'));hero.append(grid)}
  body.append(hero);
  if(loading)body.append(el('p','imem-muted','Memperbarui ringkasan…'));
  if(state.status==='none'){
   body.append(el('p','imem-explain','Daftar sekali. Setelah pesanan selesai, keanggotaan diaktifkan otomatis. Tidak ada biaya atau langganan pesan promosi.'));
   const label=el('label','imem-consent'),check=el('input');check.type='checkbox';check.checked=consent;label.append(check,el('span','','Saya setuju mengikuti program gratis. Poin hanya berasal dari pesanan selesai yang memenuhi syarat; voucher mengikuti ketentuan masing-masing reward.'));
   const join=btn('Gabung gratis',()=>command('enroll',{accept:true}),true,!consent||loading);check.onchange=()=>{consent=check.checked;join.disabled=!consent||busy||loading};body.append(label,join);return;
  }
  if(!state.active){
   body.append(el('p','imem-explain',state.status==='pending'&&!state.manualReview?'Membership akan aktif otomatis setelah pesanan memenuhi syarat.':'Hubungi pengelola untuk pemeriksaan status.'),btn('Perbarui status',loadOverview,false,loading));return;
  }
  const w=overview?.wallet,loyal=el('section','imem-benefits');loyal.append(el('h3','','Poin loyalitas'),el('p','','1 poin per Rp1.000 belanja produk setelah diskon, dari pesanan selesai yang memenuhi syarat. Poin bukan uang.'));
  if(w){loyal.append(el('p','imem-note','Diperoleh '+digits(w.earned)+' · Ditukar '+digits(w.spent)));if(w.adjustmentDebt)loyal.append(el('p','imem-note','Penyesuaian retur/pembatalan: '+digits(w.adjustmentDebt)+' poin perlu dipulihkan sebelum menukar lagi.'));}
  else loyal.append(el('p','','Saldo belum terverifikasi. Penukaran sementara tidak tersedia.'));
  const rewards=overview?.rewards||[];
  loyal.append(el('h4','','Tukar poin dengan voucher'));
  if(!rewards.length)loyal.append(el('p','',overview?'Belum ada reward yang dibuka admin.':'Reward belum dimuat.'));
  for(const r of rewards){const row=el('div','imem-offer');row.append(el('strong','',r.name),el('small','',offerText(r)+' · '+digits(r.cost)+' poin · '+r.validDays+' hari'));
   const confirm=pendingReward===r.id;if(confirm)row.append(el('p','','Tukar '+digits(r.cost)+' poin? Poin yang ditukar tidak dikembalikan jika voucher kedaluwarsa.'));
   row.append(btn(confirm?'Konfirmasi penukaran':'Tukar poin',()=>redeem(r),true,!w||w.balance<r.cost||loading));
   if(confirm)row.append(btn('Batal',()=>{pendingReward=null;render()}));loyal.append(row)}
  body.append(loyal);
  const issued=el('section','imem-benefits');issued.append(el('h3','','Voucher hasil penukaran'));
  if(!privateVouchers.length)issued.append(el('p','','Belum ada voucher reward yang belum kedaluwarsa.'));
  for(const v of privateVouchers){const row=el('div','imem-offer');row.append(el('strong','',v.name),el('small','',offerText(v)+' · Sampai '+date(v.expiresOn)));issued.append(row)}
  if(privateVouchers.length)issued.append(el('p','imem-note','Pilih voucher reward di menu Voucher pada keranjang atau checkout. Jatah penggunaan diperiksa saat memilih voucher.'));
  body.append(issued);
  const benefit=el('section','imem-benefits');benefit.append(el('h3','','Promo eksklusif member'));
  if(!overview?.offers?.length)benefit.append(el('p','','Belum ada promo member yang terverifikasi.'));
  for(const v of overview?.offers||[]){const row=el('div','imem-offer');row.append(el('strong','',v.name),el('small','',offerText(v)+' · Sampai '+date(v.expiresOn)));benefit.append(row)}
  benefit.append(el('p','imem-note','Kuota, jatah, harga dan aturan kombinasi diperiksa kembali saat checkout. Penghematan member dihitung dari kode voucher yang dapat diidentifikasi.'));body.append(benefit);
  const hist=el('section','imem-benefits');hist.append(el('h3','','Riwayat poin terbaru'));
  if(!w?.history?.length)hist.append(el('p','','Belum ada poin tercatat.'));
  for(const h of w?.history||[]){const row=el('div','imem-offer');row.append(el('strong','',h.number),el('small','',date(h.at)+' · '+(h.delta>=0?'+':'')+digits(h.delta)+' poin · Total pesanan '+digits(h.points)));hist.append(row)}
  for(const h of overview?.redemptions||[]){const row=el('div','imem-offer');row.append(el('strong','',h.name),el('small','',date(h.at)+' · −'+digits(h.cost)+' poin · Voucher sampai '+date(h.expiresOn)));hist.append(row)}
  body.append(hist,btn('Perbarui ringkasan',loadOverview,false,loading));
  if(overview?.partial)body.append(el('p','imem-note','Riwayat terlalu besar untuk ringkasan aman. Tidak ada saldo sebagian yang dapat ditukar.'));
  $('imamMembershipDialog').querySelector('.imem-panel').scrollTop=oldScroll;
 }
 function close(){opened=false;pendingReward=null;if($('imamMembershipDialog'))$('imamMembershipDialog').hidden=true;originFocus?.focus?.({preventScroll:true});msg('')}
 async function open(){mount();originFocus=document.activeElement;opened=true;$('imamMembershipDialog').hidden=false;render();$('imamMembershipDialog').querySelector('.imem-panel').focus({preventScroll:true});if(account())await loadOverview()}
 document.addEventListener('click',e=>{if(e.target.closest('#imamstoreMembershipMenu')){document.getElementById('imamstoreMenuClose')?.click();void open()}});
 document.addEventListener('keydown',e=>{if(opened&&e.key==='Escape')close()});
 function refreshOnFocus(){if(account()&&!loading&&!busy&&Date.now()-lastChecked>=60000){if(opened)void loadOverview();else void status(false).catch(()=>{})}}
 function bindAuth(){const a=auth();if(!a?.onAuthStateChanged){setTimeout(bindAuth,350);return}a.onAuthStateChanged(()=>{reset();if(account())void status(true).then(()=>{if(opened)void loadOverview()}).catch(()=>{})})}
 window.addEventListener('focus',refreshOnFocus);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshOnFocus()});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{mount();bindAuth()},{once:true});else{mount();bindAuth()}
 window.imamstoreMembership=Object.freeze({status,open,getState:()=>state.uid===account()?.uid?{...state}:blank(''),getRewardVouchers:()=>state.uid===account()?.uid?privateVouchers.map(v=>({...v})):[],
  getReminderSnapshot:()=>reminders&&state.active&&state.uid===account()?.uid&&reminders.uid===state.uid?{...reminders,offers:reminders.offers.map(o=>({...o}))}:null});
})();
