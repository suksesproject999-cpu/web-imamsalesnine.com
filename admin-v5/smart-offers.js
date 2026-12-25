/* R87.4 admin: configuration and actual deduplicated impression/click metrics. */
(()=>{'use strict';
 const API='https://store.imamsales.com/.netlify/functions/store-smart-offers';
 const user=()=>{try{return window.firebase?.auth?.().currentUser}catch{return null}};
 const key=()=>{try{return localStorage.getItem('imamsales:session:admin')||(localStorage.getItem('role')==='admin'?localStorage.getItem('token'):null)}catch{return null}};
 const names={membership:'Membership',voucher:'Voucher toko',flash:'Flash Sale',reward:'Reward poin',expiry:'Voucher reward segera berakhir',ainex:'AINEX'};
 const maxTypes=Object.keys(names).length;
 const icons=[['crown','Mahkota'],['ticket','Voucher'],['bolt','Kilat'],['gift','Hadiah'],['clock','Jam'],['wand-magic-sparkles','AINEX']];
 const targets=[['auto','Otomatis (sesuai kelayakan)'],['guest','Pengunjung belum login'],['signed_in','Pelanggan login'],['member','Member aktif'],['nonmember','Belum mendaftar membership']];
 const dest={membership:'membership',voucher:'voucher',flash:'flash',reward:'membership',expiry:'membership',ainex:'ainex'};
 const el=(t,c,txt)=>{const e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e};
 let root,body,msg,opened=false,serial=0,busy=false,previous,dirty=false;
 async function api(action,extra={}){
  const u=user(),s=key();if(!u||u.isAnonymous||!s)throw Error('ADMIN_REQUIRED');
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try{const res=await fetch(API,{method:'POST',headers:{Authorization:'Bearer '+await u.getIdToken(),'Content-Type':'application/json','X-Imam-Admin-Session':s},body:JSON.stringify({action,...extra}),cache:'no-store',signal:controller.signal});
  const d=await res.json();if(!res.ok||d.success!==true)throw Error(d.code||'UNAVAILABLE');return d.data}finally{clearTimeout(timeout)}
 }
 const errors={CONFIG_CHANGED:'Pengaturan diubah admin lain. Tutup, buka kembali, lalu tinjau versi terbaru.',INVALID_CONFIG:'Periksa jadwal, isi pesan dan nilai pengaturan.',ADMIN_REQUIRED:'Sesi Admin V5 diperlukan.'};
 async function run(action,extra,onSuccess){
  if(busy||!opened)return;busy=true;const e=serial,u=user()?.uid,s=key();msg.textContent='Memproses…';body.setAttribute('aria-busy','true');body.inert=true;
  const same=()=>opened&&e===serial&&user()?.uid===u&&key()===s;
  try{const d=await api(action,extra);if(same()){msg.textContent='';onSuccess(d)}}
  catch(err){if(same())msg.textContent=errors[err.message]||'Layanan belum tersedia. Coba lagi.'}
  finally{if(same()){busy=false;body.removeAttribute('aria-busy');body.inert=false}}
 }
 function btn(t,f,cls){const b=el('button',cls,t);b.type='button';b.onclick=f;return b}
 function field(host,label,type,value,options={}){
  const l=el('label','iso-field'),i=el('input');l.append(el('span','',label));i.type=type;
  if(type==='checkbox')i.checked=!!value;else i.value=value??'';
  Object.assign(i,options);l.append(i);host.append(l);return i;
 }
 function select(host,label,options,value){
  const l=el('label','iso-field'),s=el('select');l.append(el('span','',label));
  for(const [v,t] of options){const o=el('option','',t);o.value=v;s.append(o)}s.value=value;l.append(s);host.append(l);return s;
 }
 const local=v=>v?new Date(Date.parse(v)+25200000).toISOString().slice(0,16):'';
 const utc=v=>v?new Date(v+':00+07:00').toISOString():null;
 function render(data){
  const {revision,config:c}=data;body.replaceChildren();dirty=false;
  const f=el('form','iso-form');body.append(f);f.addEventListener('input',()=>dirty=true);
  const general=el('section','iso-summary');f.append(general);general.append(el('h3','','Pengaturan tampilan'));
  const enabled=field(general,'Aktifkan penawaran','checkbox',c.enabled);
  const fields=el('div','iso-grid');general.append(fields);
  const first=field(fields,'Jeda awal (detik)','number',c.firstDelay,{min:3,max:30,required:true,step:1});
  const gap=field(fields,'Jeda antar pesan (detik)','number',c.interval,{min:60,max:600,required:true,step:1});
  const duration=field(fields,'Durasi (detik)','number',c.duration,{min:5,max:12,required:true,step:1});
  const cap=field(fields,'Maksimal per sesi tab (1–'+maxTypes+')','number',c.maxPerSession,{min:1,max:maxTypes,required:true,step:1});
  general.append(el('p','iso-note','Maksimal 1–'+maxTypes+' jenis berbeda per sesi tab, sesuai kelayakan dan prioritas. Pesan tetap tampil saat menggulir. Pesan baru menunggu jari dilepas; tidak tampil saat mengisi data, membuka dialog, atau bertransaksi.'));
  const reads=[];
  for(const o of c.offers){
   const details=el('details','iso-campaign'),summary=el('summary','',names[o.id]+' · '+(o.enabled?'Aktif':'Nonaktif'));details.append(summary);f.append(details);
   const inner=el('section','iso-inner');details.append(inner);
   const on=field(inner,'Aktifkan jenis pesan','checkbox',o.enabled);
   const title=field(inner,'Judul','text',o.title,{required:true,maxLength:70});
   const copy=field(inner,'Isi pesan','text',o.body,{required:true,maxLength:180});
   const icon=select(inner,'Ikon',icons,o.icon);
   const target=select(inner,'Target pelanggan',targets,o.target);
   const p=field(inner,'Prioritas (0–100)','number',o.priority,{min:0,max:100,required:true,step:1});
   const start=field(inner,'Mulai (WIB, opsional)','datetime-local',local(o.startAt));
   const end=field(inner,'Berakhir (WIB, opsional)','datetime-local',local(o.endAt));
   const destination=select(inner,'Tombol tujuan',[[dest[o.id],'Buka fitur terkait'],['none','Tanpa tombol']],o.destination);
   reads.push(()=>({id:o.id,enabled:on.checked,title:title.value.trim(),body:copy.value.trim(),icon:icon.value,target:target.value,priority:Number(p.value),startAt:utc(start.value),endAt:utc(end.value),destination:destination.value}));
  }
  const footer=el('div','iso-actions'),save=el('button','iso-primary','Simpan pengaturan');save.type='submit';footer.append(save);f.append(footer);
  f.onsubmit=e=>{e.preventDefault();if(!f.reportValidity())return;let offers;
   try{offers=reads.map(fn=>fn());if(offers.some(o=>!o.title||!o.body||o.startAt&&o.endAt&&o.startAt>=o.endAt))throw Error()}catch{msg.textContent='Isi judul, informasi, dan jadwal yang benar.';return}
   run('admin_save',{revision,config:{enabled:enabled.checked,firstDelay:Number(first.value),interval:Number(gap.value),duration:Number(duration.value),maxPerSession:Number(cap.value),offers}},d=>{render(d);msg.textContent='Pengaturan tersimpan.'});
  };
  const stats=el('section','iso-summary');body.append(stats);stats.append(el('h3','','Interaksi 7 hari terakhir'),el('p','iso-note','Satu tayangan dan klik per jenis pesan, per akun Firebase, per hari WIB. Bukan jumlah penjualan atau pengguna unik 7 hari.'));
  const results=el('div','iso-stats');stats.append(btn('Muat statistik',()=>run('admin_stats',{},d=>{results.replaceChildren(el('small','',d.from+' – '+d.to));
   for(const r of d.rows){const row=el('div','iso-stat');row.append(el('strong','',names[r.id]),el('span','',r.views+' tampil · '+r.clicks+' klik'));results.append(row)}})),results);
 }
 function close(force=false){if(busy&&!force){msg.textContent='Tunggu sampai permintaan selesai.';return}if(dirty&&!force&&!window.confirm('Tutup tanpa menyimpan perubahan?'))return;opened=false;dirty=false;serial++;busy=false;if(root.open)root.close();root.hidden=true;body.inert=false;body.removeAttribute('aria-busy');body.replaceChildren();previous?.focus?.({preventScroll:true})}
 function open(){
  if(!root){root=el('dialog','iso-dialog');root.id='imamSmartOffersAdmin';root.hidden=true;root.setAttribute('aria-labelledby','isoTitle');const header=el('header','iso-header'),title=el('h2','','Penawaran Pintar');title.id='isoTitle';header.append(title,btn('Tutup',()=>close()));body=el('div','iso-body');msg=el('p','iso-message');msg.setAttribute('role','status');root.append(header,body,msg);root.addEventListener('cancel',e=>{e.preventDefault();close()});document.body.append(root)}
  if(opened)return;opened=true;dirty=false;serial++;previous=document.activeElement;document.getElementById('site-menu-dropdown')?.classList.remove('is-open');root.hidden=false;if(!root.open)root.showModal();body.replaceChildren();run('admin_get',{},render);
 }
 const bind=()=>{document.getElementById('imamSmartOffersOpen')?.addEventListener('click',open);try{window.firebase?.auth?.().onAuthStateChanged(()=>{if(opened){dirty=false;root.close();close(true)}})}catch{}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();
