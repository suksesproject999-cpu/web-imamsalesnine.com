/* R86: admin membership and reward configuration, same authenticated endpoint. */
(()=>{'use strict';
 const API='https://store.imamsales.com/.netlify/functions/store-membership';
 const node=(tag,c,t)=>{const n=document.createElement(tag);if(c)n.className=c;if(t!=null)n.textContent=t;return n};
 const auth=()=>{try{return window.firebase?.auth?.().currentUser||null}catch{return null}};
 const session=()=>{try{return localStorage.getItem('imamsales:session:admin')||(localStorage.getItem('role')==='admin'?localStorage.getItem('token'):null)}catch{return null}};
 let shell,body,msg,opened=false,serial=0,working=false,tab='members',originFocus;
 const statusText={active:'Aktif',pending:'Menunggu',suspended:'Ditangguhkan',expired:'Kedaluwarsa',review:'Perlu ditinjau',none:'Belum mendaftar'};
 const errors={ACCOUNT_NOT_FOUND:'Akun tidak ditemukan.',ADMIN_REQUIRED:'Akses Admin V5 diperlukan.',REWARD_INVALID:'Periksa seluruh pengaturan reward.',REWARD_ID_EXISTS:'ID sudah digunakan. Edit reward yang ada atau pilih ID baru.',REWARD_CATALOG_LIMIT:'Kapasitas katalog reward tercapai.',MEMBERSHIP_REASON_REQUIRED:'Alasan perubahan wajib diisi.'};
 async function api(action,extra={}){
  const user=auth(),key=session();if(!user||user.isAnonymous||!key)throw Error('ADMIN_REQUIRED');
  const token=await user.getIdToken(),abort=new AbortController(),timer=setTimeout(()=>abort.abort(),20000);
  try{const res=await fetch(API,{method:'POST',cache:'no-store',signal:abort.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','X-Imam-Admin-Session':key},body:JSON.stringify({action,...extra})}),result=await res.json();
   if(!res.ok||result.success!==true)throw Error(result.code||'UNAVAILABLE');return result.membership;
  }finally{clearTimeout(timer)}
 }
 function button(label,fn,cls=''){const b=node('button',cls,label);b.type='button';b.onclick=()=>void fn();return b}
 function message(t){msg.textContent=t||''}
 const same=(id,uid,key)=>opened&&serial===id&&auth()?.uid===uid&&session()===key;
 async function run(action,extra,apply){
  if(!opened||working)return;working=true;const id=serial,uid=auth()?.uid,key=session();
  body.setAttribute('aria-busy','true');message('Memproses…');
  try{const result=await api(action,extra);if(same(id,uid,key)){message('');apply(result)}}
  catch(e){if(same(id,uid,key))message(errors[e.message]||'Permintaan belum berhasil. Periksa sesi admin dan coba lagi.')}
  finally{if(same(id,uid,key)){working=false;body.removeAttribute('aria-busy')}}
 }
 function field(label,type,value='',opts={}){const l=node('label','imac-field',label),i=node('input');i.type=type;i.value=value;Object.assign(i,opts);l.append(i);return [l,i]}
 function select(label,options,value){const l=node('label','imac-field',label),s=node('select');for(const [v,t] of options){const o=node('option','',t);o.value=v;s.append(o)}s.value=value;l.append(s);return [l,s]}
 function money(n){return 'Rp '+Number(n).toLocaleString('id-ID')}
 function memberDetail(data,host){host.replaceChildren();const card=node('article','imac-member');card.append(node('strong','',data.email||data.uid),node('p','',statusText[data.status]||'—'),node('p','',data.manualReview?'Aktivasi otomatis ditahan sampai admin meninjau.':'Status berdasarkan data server.'));
  if(data.wallet)card.append(node('p','',data.wallet.balance.toLocaleString('id-ID')+' poin tersedia · '+data.wallet.earned.toLocaleString('id-ID')+' diperoleh · '+data.wallet.spent.toLocaleString('id-ID')+' ditukar'));
  const [l,r]=field('Alasan perubahan status','text','',{maxLength:200,placeholder:'Wajib diisi'});card.append(l);const actions=node('div','imac-actions');
  if(data.email)for(const [status,label] of [['active','Aktifkan'],['pending','Tahan untuk ditinjau'],['suspended','Tangguhkan']]){
   const b=button(label,()=>{if(r.value.trim().length<3){message('Isi alasan perubahan status terlebih dahulu.');r.focus();return}
    run('admin_set',{email:data.email,status,reason:r.value.trim()},updated=>{memberDetail(updated,host);message('Status tersimpan dan tercatat dalam audit.')})});b.disabled=data.status===status&&(status!=='pending'||data.manualReview);actions.append(b)}
  card.append(actions);host.append(card);
 }
 function members(){body.replaceChildren();const [l,email]=field('Cari pelanggan berdasarkan email','email','',{maxLength:254,placeholder:'email@contoh.com'}),result=node('div'),list=node('div','imac-list');
  const lookup=()=>{if(!email.checkValidity()||!email.value.trim()){message('Masukkan email pelanggan yang valid.');return}run('admin_lookup',{email:email.value.trim().toLowerCase()},d=>memberDetail(d,result))};
  body.append(l,button('Cari akun',lookup,'primary'),result);
  const [fl,filter]=select('Daftar member',[['','Semua status'],['active','Tercatat aktif'],['pending','Menunggu'],['suspended','Ditangguhkan']],'');
  body.append(fl,list);let cursor=null;const fetchPage=(next=false)=>run('admin_list',{cursor:next?cursor:null,status:filter.value||null},d=>{
   if(!next)list.replaceChildren();cursor=d.next;list.querySelector('.imac-next')?.remove();
   if(!d.rows.length&&!next)list.append(node('p','imac-note','Belum ada akun dalam daftar.'));
   for(const r of d.rows){const item=button((r.email||r.uid)+' · '+(statusText[r.status]||'—'),()=>{if(r.email){email.value=r.email;lookup()}else memberDetail(r,result)},'imac-row');list.append(item)}
   if(cursor)list.append(button('Muat berikutnya',()=>fetchPage(true),'imac-next'));
  });filter.onchange=()=>fetchPage();fetchPage();
 }
 function rewards(){body.replaceChildren(node('p','imac-note','Pelanggan menukar poin untuk voucher privat. Atur biaya poin dan potongan; tidak ada konversi rupiah otomatis. Perubahan template hanya berlaku pada penukaran baru.'));
  const form=node('div','imac-form'),list=node('div','imac-list');body.append(form,list);
  function edit(d=null){form.replaceChildren();const val=(k)=>d?.[k]??'';
   const [il,id]=field('ID reward (permanen)','text',val('id'),{maxLength:30,placeholder:'REWARD_01',disabled:!!d});
   const [nl,name]=field('Nama voucher','text',val('name'),{maxLength:90,placeholder:'Voucher reward'});
   const [tl,type]=select('Jenis potongan',[['store_fixed','Belanja (Rp)'],['product_fixed','Produk (Rp)'],['shipping_fixed','Ongkir (Rp)']],val('type')||'store_fixed');
   const [cl,cost]=field('Biaya poin','number',val('cost'),{min:1,max:10000000,step:1});
   const [dl,discount]=field('Nominal potongan (Rp)','number',val('discount'),{min:1,max:100000000,step:1});
   const [ml,min]=field('Minimal belanja (Rp)','number',val('minimumSubtotal')||0,{min:0,max:1000000000,step:1});
   const [vl,days]=field('Masa berlaku (hari, termasuk hari penukaran)','number',val('validDays'),{min:1,max:365,step:1});
   const [al,active]=select('Status publikasi',[['no','Nonaktif'],['yes','Aktif']],d?.active?'yes':'no');
   form.append(node('h3','',d?'Edit reward':'Buat reward'),il,nl,tl,cl,dl,ml,vl,al);
   form.append(button('Simpan reward',()=>{const reward={id:id.value.trim().toUpperCase(),name:name.value.trim(),type:type.value,cost:Number(cost.value),discount:Number(discount.value),minimumSubtotal:Number(min.value),validDays:Number(days.value),active:active.value==='yes'};
    if(!cost.value||!discount.value||!days.value){message('Isi biaya poin, potongan, dan masa berlaku.');return}
    run('admin_reward_save',{reward,createOnly:!d},()=>{message('Reward tersimpan.');edit();queueMicrotask(load)})},'primary'));
   if(d)form.append(button('Buat reward lain',()=>edit()))
  }
  function load(){run('admin_rewards',{},d=>{list.replaceChildren(node('h3','','Katalog reward'));if(!d.length)list.append(node('p','imac-note','Belum ada reward.'));
   for(const r of d){const card=node('article','imac-member');card.append(node('strong','',r.name),node('p','',r.id+' · '+(r.active?'Aktif':'Nonaktif')+' · '+money(r.discount)+' · '+r.cost.toLocaleString('id-ID')+' poin'),button('Edit',()=>edit(r)));list.append(card)}})}
  edit();load()
 }
 function analytics(){body.replaceChildren();run('admin_analytics',{},d=>{const grid=node('div','imac-metrics');
  for(const [label,v] of [['Member tercatat',d.registered],['Member aktif',d.active],['Menunggu',d.pending],['Ditangguhkan',d.suspended],['Perlu ditinjau',d.unverified],['Pelanggan berulang',d.repeat],['Pesanan memenuhi syarat',d.eligible],['Penghematan voucher',money(d.savings)],['Poin diperoleh (pesanan diperiksa)',d.points]]){const cell=node('div','imac-metric');cell.append(node('small','',label),node('strong','',typeof v==='number'?v.toLocaleString('id-ID'):v));grid.append(cell)}
  body.append(grid,node('p','imac-note',d.memberScanned+' member dan '+d.orderScanned+' pesanan diperiksa. '+(d.partial?'Data terbatas; bukan total toko. ':'')+'Penghematan meliputi seluruh voucher pada pesanan member aktif; poin adalah poin diperoleh, bukan saldo.'))
 })}
 function show(next){serial++;working=false;tab=next;message('');body.removeAttribute('aria-busy');for(const b of shell.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',String(b.dataset.tab===tab));({members,rewards,analytics})[tab]()}
 function mount(){if(shell)return;shell=node('div');shell.id='imamMembershipAdmin';shell.hidden=true;
  shell.innerHTML='<section class="imac-panel" role="dialog" aria-modal="true" aria-labelledby="imacTitle" tabindex="-1"><header><h2 id="imacTitle">Kelola Membership</h2><button type="button" data-close aria-label="Tutup">×</button></header><p class="imac-note">Keanggotaan gratis, terpisah dari fitur Ikuti Toko.</p><nav class="imac-tabs" aria-label="Membership"><button type="button" data-tab="members">Member</button><button type="button" data-tab="rewards">Reward</button><button type="button" data-tab="analytics">Analitik</button></nav><div id="imacResult"></div><p id="imacMessage" role="status" aria-live="polite"></p></section>';
  body=shell.querySelector('#imacResult');msg=shell.querySelector('#imacMessage');shell.addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)show(b.dataset.tab);else if(e.target===shell||e.target.closest('[data-close]'))close()});shell.addEventListener('keydown',e=>{if(e.key==='Escape')close()});document.body.append(shell)}
 function open(){mount();originFocus=document.activeElement;opened=true;shell.hidden=false;document.getElementById('site-menu-dropdown')?.classList.remove('is-open');show('members');shell.querySelector('.imac-panel').focus({preventScroll:true})}
 function close(){opened=false;serial++;working=false;if(shell){shell.hidden=true;body.replaceChildren();message('')}originFocus?.focus?.({preventScroll:true})}
 function bind(){document.getElementById('imamMembershipAdminOpen')?.addEventListener('click',open);try{window.firebase?.auth?.().onAuthStateChanged(()=>{if(opened)close()})}catch{}}
 window.imamstoreMembershipAdmin=Object.freeze({reconcileOrder:orderId=>api('admin_reconcile_order',{orderId})});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind()
})();
