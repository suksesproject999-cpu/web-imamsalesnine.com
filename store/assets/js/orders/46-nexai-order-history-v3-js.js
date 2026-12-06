
document.addEventListener('DOMContentLoaded',function(){
'use strict';
const dialog=document.getElementById('nexaiOrdersDialog'),message=document.getElementById('nexaiOrdersMessage'),list=document.getElementById('nexaiOrdersList');
const invoice=document.getElementById('nexaiInvoiceDialog'),invoiceBody=document.getElementById('nexaiInvoiceBody');
if(!dialog||!message||!list||!invoice||!invoiceBody)return;
let previousFocus=null,detailFocus=null,loadToken=0;
const el=(tag,cls,content)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(content!==undefined)e.textContent=String(content??'');return e};
const val=v=>v===null||v===undefined||String(v).trim()===''?'Belum tersedia':String(v);
const rupiah=n=>Number.isFinite(Number(n))?'Rp'+Math.round(Number(n)).toLocaleString('id-ID'):'Belum tersedia';
const date=v=>{try{const d=v?.toDate?.()||(v?.seconds?new Date(v.seconds*1000):v?new Date(v):null);return d&&!isNaN(d.getTime())?d.toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'Belum tersedia'}catch{return 'Belum tersedia'}};
const statuses={expired:'Kedaluwarsa',checkout_created:'Menunggu konfirmasi',pending:'Menunggu konfirmasi',confirmed:'Dikonfirmasi',processing:'Diproses',packed:'Dikemas',shipped:'Dikirim',delivered:'Terkirim',completed:'Selesai',cancelled:'Dibatalkan',canceled:'Dibatalkan'};
const status=v=>statuses[String(v||'').toLowerCase()]||val(v);
// Premium Order Center R7: actions and messages are based only on recorded fields.
function paymentState(d){
 const st=String(d.status||'').toLowerCase();
 if(st==='checkout_created'&&d.paymentReportedAt)return 'Laporan pembayaran diterima. Penjual sedang memeriksa pembayaran; belum dinyatakan lunas.';
 if(st==='checkout_created'){
  const due=d.paymentDueAt?.toDate?.()|| (d.paymentDueAt?new Date(d.paymentDueAt):null);
  if(due&&Number.isFinite(due.getTime())&&due.getTime()<=Date.now())return 'Batas pembayaran telah lewat. Buka rincian atau hubungi toko untuk bantuan.';
  return 'Pesanan berhasil dibuat. Jika sudah membayar, laporkan melalui rincian pesanan agar penjual dapat memeriksanya.';
 }
 if(st==='expired')return 'Batas pembayaran telah berakhir. Pesanan ini tidak dapat diproses kembali tanpa konfirmasi penjual.';
 if(st==='cancelled'||st==='canceled')return 'Pesanan dibatalkan. Hubungi toko jika memerlukan penjelasan lebih lanjut.';
 if(st==='confirmed')return 'Pesanan sudah dikonfirmasi. Pantau perkembangan penyiapan dan pengirimannya di sini.';
 if(st==='processing'||st==='packed')return 'Pesanan sedang disiapkan untuk pengiriman.';
 if(st==='shipped')return 'Pesanan sedang dalam pengiriman. Nomor resi tersedia bila sudah dicatat penjual.';
 if(st==='delivered')return 'Pesanan tercatat telah diterima. Periksa barang dan rincian pesanan.';
 if(st==='completed')return 'Pesanan telah selesai. Terima kasih sudah berbelanja di ImamStore.';
 return 'Buka rincian untuk melihat informasi terbaru yang tercatat pada pesanan.';
}
function orderGroup(d){
 const st=String(d.status||'').toLowerCase();
 if(st==='checkout_created'||st==='pending')return d.paymentReportedAt?'action':'payment';
 if(st==='confirmed'||st==='processing'||st==='packed')return 'process';
 if(st==='shipped'||st==='delivered')return 'shipping';
 if(st==='completed')return 'done';
 return 'other';
}
// R58: recorded order status, not carrier scan history.
function recordedTimeline(d){
 const st=String(d.status||'').toLowerCase();
 const steps=[{label:'Pesanan dibuat',at:d.createdAt,current:false}];
 if(d.paymentReportedAt&&date(d.paymentReportedAt)!=='Belum tersedia')steps.push({label:'Pembayaran dilaporkan',at:d.paymentReportedAt,current:false});
 const chain=[['confirmed','Pesanan dikonfirmasi','confirmedAt'],['processing','Sedang diproses','processingAt'],['packed','Sedang dikemas','packedAt'],['shipped','Dikirim','shippedAt'],['delivered','Terkirim','deliveredAt'],['completed','Selesai','completedAt']];
 const index=chain.findIndex(x=>x[0]===st);
 if(index>=0){for(const [k,label,field] of chain.slice(0,index))if(d[field]&&date(d[field])!=='Belum tersedia')steps.push({label,at:d[field],current:false});}
 const current=chain.find(x=>x[0]===st);
 const label=current?current[1]:st==='expired'?'Batas pembayaran berakhir':st==='cancelled'||st==='canceled'?'Pesanan dibatalkan':st==='checkout_created'||st==='pending'?(d.paymentReportedAt?'Menunggu verifikasi pembayaran':'Menunggu pembayaran atau konfirmasi'):'Status pesanan: '+status(st);
 steps.push({label,at:current?d[current[2]]:null,current:true});return steps;
}
function addTimeline(d){
 const box=el('section','nexai-premium-timeline');
 box.append(el('h3','','Perjalanan pesanan'),el('p','nexai-premium-timeline-intro',paymentState(d)));
 const timeline=el('ol','nexai-premium-steps');
 for(const step of recordedTimeline(d)){
  const li=el('li',step.current?'is-current':'is-done');li.append(el('strong','',step.label));
  if(step.at&&date(step.at)!=='Belum tersedia')li.append(el('span','',date(step.at)));
  if(step.current)li.append(el('span','','Status terakhir yang tercatat'));
  timeline.append(li);
 }
 box.append(timeline,el('p','nexai-premium-timeline-footnote','Status berasal dari catatan toko, bukan pelacakan langsung kurir. Waktu ditampilkan hanya jika tercatat.'));return box;
}
function trackingInfo(d){
 const values=[d.resi,d.awb,d.trackingNumber,d.shipping?.awb,d.shipping?.resi,d.shipping?.trackingNumber].filter(x=>typeof x==='string').map(x=>x.trim()).filter(Boolean);
 const unique=[...new Set(values)];
 if(unique.length>1)return {number:'',message:'Nomor resi perlu dikonfirmasi oleh toko.'};
 const n=unique[0]||'';
 if(!n||n.length>120||/[\x00-\x1f\x7f]/.test(n)||/^(?:-|—|n\/a|null|undefined|belum.*|tidak.*)$/i.test(n))return {number:'',message:'Nomor resi belum tersedia.'};
 return {number:n,message:'Gunakan nomor resi untuk memeriksa pengiriman melalui layanan resmi ekspedisi.'};
}
function safeOrderContact(d,support=false){
 try{
  const raw=window.imamstoreOrderWhatsAppURL?.({...d,orderId:d.orderNumber||d.orderId});
  if(typeof raw!=='string')return '';
  const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  const wa=u.hostname==='wa.me'&&/^\/\d{8,16}\/?$/.test(u.pathname);
  const api=u.hostname==='api.whatsapp.com'&&u.pathname==='/send'&&/^\d{8,16}$/.test(u.searchParams.get('phone')||'');
  if(!wa&&!api)return '';
  if(!support)return u.href;
  const id=String(d.orderNumber||d.orderId||'');if(!/^[A-Za-z0-9_-]{1,100}$/.test(id))return '';
  const target=new URL(wa?u.origin+u.pathname:u.origin+u.pathname+'?phone='+u.searchParams.get('phone'));
  target.searchParams.set('text','Halo ImamStore, saya membutuhkan bantuan terkait pesanan '+id+'.');return target.href;
 }catch{}return '';
}
function ownsVisibleOrder(d){
 const user=window.firebase?.auth?.()?.currentUser;
 return !!(user&&!user.isAnonymous&&user.uid===historyUid&&d.uid===user.uid&&!dialog.hidden);
}
async function copyTracking(d,button){
 if(!ownsVisibleOrder(d))return;
 const number=trackingInfo(d).number;if(!number)return;
 try{await navigator.clipboard.writeText(number);button.textContent='Resi berhasil disalin';}
 catch{button.textContent='Salin manual nomor resi di atas';}
}
function afterSales(d){
 const box=section('Bantuan pesanan & purnajual');
 const st=String(d.status||'').toLowerCase();
 const text=['delivered','completed'].includes(st)?'Jika barang tidak sesuai, rusak, atau memerlukan bantuan garansi, hubungi toko dengan nomor pesanan. Pengajuan akan diperiksa sesuai ketentuan yang berlaku.':'Jika memerlukan bantuan terkait pembayaran, pengiriman, atau pesanan ini, hubungi toko dengan nomor pesanan.';
 box.append(el('p','nexai-invoice-footnote',text));
 const url=safeOrderContact(d,true);
 if(url){const a=el('a','nexai-detail-btn','Hubungi toko via WhatsApp');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.addEventListener('click',e=>{if(!ownsVisibleOrder(d))e.preventDefault()});box.append(a);}
 else box.append(el('p','nexai-invoice-footnote','Kontak toko belum tersedia pada rincian ini. Gunakan menu bantuan ImamStore.'));
 if(st==='completed'){
  const unique=new Map((Array.isArray(d.items)?d.items:[]).filter(x=>/^[A-Za-z0-9_-]{1,120}$/.test(String(x.productId||''))).map(x=>[String(x.productId),x]));
  for(const [pid,item] of unique){const b=el('button','nexai-detail-btn','Beri ulasan '+String(item.nama||'produk'));b.type='button';b.addEventListener('click',()=>{if(ownsVisibleOrder(d))window.imamstoreCustomerTrust?.openFromOrder(pid,String(d.orderId))});box.append(b);}
 }
}
function moneyValue(n){return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:null}
function recordedPayment(d){
 const t=d.totals||{}, subtotal=moneyValue(t.subtotal), discount=moneyValue(t.productDiscount), total=moneyValue(t.totalBayar);
 const fee=moneyValue(t.shippingFee),shipDiscount=moneyValue(t.shippingDiscount);
 const pd=moneyValue(t.productVoucherDiscount),sd=moneyValue(t.storeVoucherDiscount);
 const split=pd!==null&&sd!==null&&discount!==null&&pd+sd===discount;
 const merchandise=subtotal!==null&&discount!==null&&discount<=subtotal?subtotal-discount:null;
 const final=fee!==null&&shipDiscount!==null&&shipDiscount<=fee&&merchandise!==null&&total===merchandise+fee-shipDiscount;
 const legacy=fee===null&&t.shippingFee==null&&d.shipping==null&&shipDiscount===0&&merchandise!==null&&total===merchandise;
 return {subtotal,discount,total,fee,shipDiscount,pd,sd,split,merchandise,final,legacy};
}
function appendRecordedPayment(d){
 const t=d.totals||{},p=recordedPayment(d),items=Array.isArray(d.items)?d.items:[];
 const box=section('Ringkasan pembayaran');
 const amount=(name,value)=>line(box,name,value===null?'Belum tersedia':rupiah(value));
 line(box,'Jumlah item',t.totalItem??items.reduce((a,x)=>a+(Number(x.qty)||0),0));amount('Subtotal produk',p.subtotal);
 if(p.split){amount('Voucher produk',p.pd);amount('Voucher toko',p.sd);}else amount('Total potongan produk & toko',p.discount);
 if(typeof t.productVoucherName==='string'&&t.productVoucherName)line(box,'Nama voucher produk',t.productVoucherName);
 if(typeof t.storeVoucherName==='string'&&t.storeVoucherName)line(box,'Nama voucher toko',t.storeVoucherName);
 const ship=d.vouchers?.shipping;const shipName=t.shippingVoucherName||(typeof ship==='object'?ship?.name:ship);
 if(typeof shipName==='string'&&shipName)line(box,'Voucher ongkir',shipName);
 if(p.final){amount('Ongkos kirim',p.fee);amount('Potongan ongkir',p.shipDiscount);}
 else if(p.legacy){line(box,'Ongkos kirim final','Belum tercatat pada pesanan ini');const legacyFee=moneyValue(d.shippingCost);if(legacyFee!==null)amount('Ongkos kirim (catatan lama)',legacyFee);const potential=moneyValue(ship?.potentialDiscount);if(potential!==null&&shipName)line(box,'Potensi potongan ongkir','Hingga '+rupiah(potential));}
 else line(box,'Ongkos kirim','Rincian perlu dikonfirmasi oleh toko');
 const total=el('div','nexai-invoice-line nexai-invoice-total');total.append(el('span','',p.final?'Total pembayaran':p.legacy?'Total produk setelah diskon':'Total yang tercatat'),el('strong','',p.total===null?'Belum tersedia':rupiah(p.total)));box.append(total);
 return p.final?'Nominal sesuai catatan pesanan, termasuk ongkos kirim dan potongan yang tercatat. Ini bukan bukti pembayaran.':p.legacy?'Total produk belum termasuk ongkos kirim final. Ini bukan bukti pembayaran.':'Rincian nominal perlu dikonfirmasi dengan toko. Ini bukan bukti pembayaran.';
}
const line=(parent,label,value)=>{const row=el('div','nexai-invoice-line');row.append(el('span','',label),el('strong','',val(value)));parent.append(row)};
const section=(heading)=>{const node=el('section','nexai-invoice-section');node.append(el('h3','',heading));invoiceBody.append(node);return node};
function closeInvoice(){invoice.hidden=true;invoiceBody.replaceChildren();delete invoice.dataset.orderId;detailFocus?.focus?.()}
function close(){loadToken++;historyRecoverOnFeed=false;stopHistoryRecovery();stopLiveOrders();closeInvoice();dialog.hidden=true;document.body.style.removeProperty('overflow');list.replaceChildren();historyCount=0;historyCursor=null;hasMoreOrders=false;historyUid='';dialog.removeAttribute('data-owner-uid');renderHistoryPager();searchInput.value='';activeFilter='all';chips.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.filter==='all')));applyPremiumFilter();previousFocus?.focus?.()}
function showInvoice(data,{preservePosition=false}={}){
 if(!ownsVisibleOrder(data))return;
 const panel=invoice.querySelector('.nexai-invoice-panel');
 const formerScroll=preservePosition?panel?.scrollTop||0:0;
 if(!preservePosition)detailFocus=document.activeElement;
 invoiceBody.replaceChildren();invoice.dataset.orderId=String(data.orderId||'');
 const id=val(data.orderNumber||data.orderId),customer=data.customer||{},totals=data.totals||{},items=Array.isArray(data.items)?data.items:[];
 invoiceBody.append(addTimeline(data));
 const heading=section('Informasi pesanan');
 line(heading,'Nomor pesanan',id);line(heading,'Dibuat',date(data.createdAt));line(heading,'Diperbarui',date(data.updatedAt));
 line(heading,'Status pesanan',status(data.status));
 if(data.paymentDueAt&&String(data.status||'')==='checkout_created')line(heading,'Selesaikan pembayaran sebelum',date(data.paymentDueAt));line(heading,'Metode pemesanan',data.channel==='whatsapp'?'Konfirmasi via WhatsApp':val(data.channel));
 const productSection=section('Produk yang dipesan');
 if(!items.length)productSection.append(el('p','nexai-invoice-footnote','Rincian produk belum tersedia.'));
 items.forEach(x=>{
  const card=el('div','nexai-invoice-product'),info=el('div','nexai-invoice-product-info');
  info.append(el('strong','',val(x.nama||x.name||x.title)),el('small','','Varian: '+val(x.varian||x.variant)+' · Jumlah: '+val(x.qty)));
  info.append(el('strong','',rupiah(Number(x.harga)*Number(x.qty))));
  // Gambar hanya dari URL HTTPS yang sudah tersimpan dalam pesanan; tidak ditebak.
  const src=String(x.image||x.gambar||'');
  if(/^https:\/\/[^ ]+$/i.test(src)){const img=el('img');img.src=src;img.alt='Foto produk';img.loading='lazy';img.referrerPolicy='no-referrer';card.append(img)}
  card.append(info);productSection.append(card);
 });
 const ship=section('Penerima & pengiriman');
 line(ship,'Nama penerima',customer.nama||customer.name);line(ship,'WhatsApp',customer.wa||customer.phone);
 line(ship,'Alamat',customer.alamat||customer.address);line(ship,'Kota',customer.kota||customer.city);
 line(ship,'Provinsi',customer.provinsi||customer.province);line(ship,'Kode pos',customer.kodepos||customer.postal);
 line(ship,'Ekspedisi',data.ekspedisi||data.shipping?.courier);
 const tracking=trackingInfo(data);
 line(ship,'Nomor resi / AWB',tracking.number||'Belum tersedia');
 ship.append(el('p','nexai-invoice-footnote',tracking.message));
 if(tracking.number){const b=el('button','nexai-detail-btn','Salin nomor resi');b.type='button';b.addEventListener('click',()=>copyTracking(data,b));ship.append(b);}
 const paymentNote=appendRecordedPayment(data);
 if(data.catatan){const notes=section('Catatan pelanggan');notes.append(el('p','nexai-invoice-footnote',data.catatan))}
 const foot=el('p','nexai-invoice-footnote',paymentNote+' Nomor pesanan bukan nomor resi.');
 invoiceBody.append(foot);
 const copy=el('button','nexai-invoice-primary','Salin nomor pesanan');copy.type='button';copy.addEventListener('click',()=>{if(ownsVisibleOrder(data))copyId(id,copy)});invoiceBody.append(copy);reportAction(data,invoiceBody);afterSales(data);
 invoice.hidden=false;
 if(panel)panel.scrollTop=formerScroll;
 if(!preservePosition)document.getElementById('nexaiInvoiceClose')?.focus();
}
async function copyId(id,button){try{await navigator.clipboard.writeText(id);button.textContent='Nomor berhasil disalin'}catch{if(window.Swal?.fire){await window.Swal.fire({title:'Nomor pesanan',text:id,confirmButtonColor:'var(--ist-accent,#8cc63f)'});}else{button.textContent='Salin manual: '+id;}}}
function liveRevision(d){
 const stamp=v=>v?.seconds??v?.toMillis?.()??String(v||'');
 return [String(d.status||''),stamp(d.updatedAt),stamp(d.paymentReportedAt),
  String(d.awb||d.resi||d.trackingNumber||'')].join('|');
}
function renderOrder(data){
 const card=el('article','nexai-order-card nexai-premium-order-card');
 const id=val(data.orderNumber||data.orderId),group=orderGroup(data);
 card.dataset.premiumGroup=group;
 card.dataset.orderId=String(data.orderId||'');
 card.dataset.rawStatus=String(data.status||'').toLowerCase();
 card.dataset.liveRevision=liveRevision(data);
 card.dataset.premiumSearch=[id,...(Array.isArray(data.items)?data.items:[]).map(x=>x.nama||x.name||x.title||'')].join(' ').toLocaleLowerCase('id-ID');
 const top=el('div','nexai-order-top');const left=el('div','nexai-premium-order-id');
 left.append(el('strong','',id),el('span','nexai-premium-order-date',date(data.createdAt)));
 const badge=el('span','nexai-status nexai-premium-status is-'+group, data.paymentReportedAt&&data.status==='checkout_created'?'Menunggu verifikasi':status(data.status));
 top.append(left,badge);card.append(top);
 const items=Array.isArray(data.items)?data.items:[];
 const names=items.map(x=>x.nama||x.name||x.title).filter(Boolean);
 const product=el('div','nexai-premium-product');
 product.append(el('strong','',names.length?names.slice(0,2).join(' · ')+(names.length>2?' +'+(names.length-2)+' produk':''):'Rincian produk belum tersedia'));
 const qty=items.reduce((n,x)=>n+(Number(x.qty)||0),0);
 product.append(el('small','',qty+' item'+(items.length>1?' · '+items.length+' jenis produk':'')));
 card.append(product);
 const total=el('div','nexai-order-money');total.append(el('span','','Total pesanan'),el('strong','',rupiah(data.totals?.totalBayar)));card.append(total);
 const context=el('p','nexai-premium-next-step',paymentState(data));card.append(context);
 const actions=el('div','nexai-order-actions nexai-premium-actions');
 const waUrl=safeOrderContact(data);
 const detail=el('button','nexai-premium-primary','Lihat Rincian');detail.type='button';detail.addEventListener('click',()=>showInvoice(data));
 const reported=data.status==='checkout_created'&&Boolean(data.paymentReportedAt);
 const due=data.paymentDueAt?.toDate?.()||(data.paymentDueAt?new Date(data.paymentDueAt):null);
 const canReport=data.status==='checkout_created'&&!reported&&due&&Number.isFinite(due.getTime())&&due.getTime()>Date.now();
 if(reported)detail.textContent='Pantau Verifikasi';
 else if(data.status==='shipped')detail.textContent='Lihat Pengiriman';
 else if(['confirmed','processing','packed','delivered'].includes(data.status))detail.textContent='Lihat Perkembangan';
 else if(data.status==='completed')detail.textContent='Lihat Pesanan Selesai';
 if(canReport){
  detail.textContent='Laporkan Pembayaran';
  const report=el('button','nexai-premium-primary','Laporkan Pembayaran');report.type='button';report.addEventListener('click',()=>reportPaid(data,report));actions.append(report);
 }else actions.append(detail);
 const secondary=el('details','nexai-premium-more');
 const summary=el('summary','', 'Opsi lainnya');secondary.append(summary);
 const menu=el('div','nexai-premium-menu');
 if(canReport){const moreDetail=el('button','','Lihat rincian pesanan');moreDetail.type='button';moreDetail.addEventListener('click',()=>showInvoice(data));menu.append(moreDetail)}
 const copy=el('button','','Salin nomor pesanan');copy.type='button';copy.addEventListener('click',()=>{if(ownsVisibleOrder(data))copyId(id,copy)});menu.append(copy);
 if(waUrl){const wa=el('a','', 'Hubungi toko via WhatsApp');wa.href=waUrl;wa.target='_blank';wa.rel='noopener noreferrer';wa.addEventListener('click',e=>{if(!ownsVisibleOrder(data))e.preventDefault()});menu.append(wa)}
 if(data.status==='completed'){
  const unique=new Map(items.filter(x=>/^[A-Za-z0-9_-]{1,120}$/.test(String(x.productId||''))).map(x=>[String(x.productId),x]));
  for(const [pid,item] of unique){
   const review=el('button','','Beri ulasan '+String(item.nama||'produk'));review.type='button';
   review.addEventListener('click',()=>{if(ownsVisibleOrder(data))window.imamstoreCustomerTrust?.openFromOrder(pid,String(data.orderId))});menu.append(review);
  }
 }
 secondary.append(menu);actions.append(secondary);card.append(actions);
 return card;
}
// R3: payment report is accessible from Pesanan Saya even after checkout/WhatsApp.
// It never marks the order as paid: Admin still verifies actual bank settlement.
async function reportPaid(data,button){
 if(!ownsVisibleOrder(data))return;
 if(data.status!=='checkout_created'||!data.paymentDueAt)return;
 const due=data.paymentDueAt?.toDate?.()||new Date(data.paymentDueAt);
 if(!Number.isFinite(due.getTime())||due.getTime()<=Date.now()){
  button.textContent='Batas pembayaran telah lewat';button.disabled=true;return;
 }
 if(!window.Swal?.fire){
  message.textContent='Konfirmasi pembayaran belum siap. Silakan hubungi toko melalui WhatsApp.';return;
 }
 const decision=await Swal.fire({title:'Sudah melakukan pembayaran?',
  text:'Laporan akan dikirim ke toko untuk diperiksa. Laporan ini bukan bukti pembayaran berhasil.',
  icon:'question',showCancelButton:true,confirmButtonText:'Ya, laporkan',cancelButtonText:'Batal',
  confirmButtonColor:'var(--ist-accent,#8cc63f)'});
 if(!decision.isConfirmed||!ownsVisibleOrder(data))return;
 const user=window.firebase?.auth?.()?.currentUser;
 if(!user||user.isAnonymous){await Swal.fire({icon:'warning',title:'Silakan masuk kembali'});return}
 button.disabled=true;const original=button.textContent;button.textContent='Mengirim laporan…';
 try{
  const token=await user.getIdToken();
  const response=await fetch('/.netlify/functions/checkout-security',{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
   cache:'no-store',body:JSON.stringify({action:'report_payment',orderId:data.orderId})});
  const result=await response.json();
  if(!response.ok||result?.success!==true)throw Error(result?.code||'REPORT_FAILED');
  await Swal.fire({icon:'success',title:'Laporan diterima',
   text:'Toko akan memeriksa pembayaranmu. Kamu dapat memantau pesanan di sini.',confirmButtonColor:'var(--ist-accent,#8cc63f)'});
  await open();
 }catch(err){button.textContent=original;button.disabled=false;
  await Swal.fire({icon:'error',title:'Laporan belum terkirim',
   text:'Coba beberapa saat lagi atau hubungi toko melalui WhatsApp.',confirmButtonColor:'var(--ist-accent,#8cc63f)'});
 }
}
function reportAction(data,actions){
 if(data.status!=='checkout_created'||!data.paymentDueAt||data.paymentReportedAt)return;
 const due=data.paymentDueAt?.toDate?.()||new Date(data.paymentDueAt);
 if(!Number.isFinite(due.getTime())||Date.now()>=due.getTime())return;
 const btn=el('button','nexai-detail-btn','Laporkan Pembayaran');btn.type='button';
 btn.addEventListener('click',()=>reportPaid(data,btn));actions.append(btn);
}
// R12A: a single global order listener handles notifications and updated cards.
let r12OrderUpdate=null;
function stopLiveOrders(){
 if(r12OrderUpdate){window.removeEventListener('imamstore:order-update',r12OrderUpdate);r12OrderUpdate=null}
}
function startLiveOrders(uid){
 stopLiveOrders();
 if(dialog.hidden||historyUid!==uid)return;
 r12OrderUpdate=event=>{
  if(dialog.hidden||historyUid!==uid||event.detail?.uid!==uid)return;
  const data=event.detail.order;
  if(!data||!data.orderId)return;
  const card=Array.from(list.querySelectorAll('article[data-order-id]')).find(x=>x.dataset.orderId===data.orderId);
  if(card){const replacement=renderOrder(data);card.replaceWith(replacement);applyPremiumFilter()}
  if(!invoice.hidden&&invoice.dataset.orderId===data.orderId)showInvoice(data,{preservePosition:true});
 };
 window.addEventListener('imamstore:order-update',r12OrderUpdate);
}
// R6: Firestore-side newest-first pagination; never sort a random limited set.
// Privacy remains enforced by the Firebase Auth UID and /orders security rules.
const HISTORY_PAGE_SIZE=10;
const pager=el('div','nexai-orders-pager-r6');pager.id='nexaiOrdersPagerR6';pager.hidden=true;
const pagerCount=el('p','nexai-orders-count-r6');pagerCount.setAttribute('aria-live','polite');
const moreOrders=el('button','nexai-orders-more-r6','Muat 10 Pesanan Lagi');moreOrders.type='button';
const pagerDone=el('p','nexai-orders-done-r6','Semua pesanan dari akun ini sudah ditampilkan.');
pager.append(pagerCount,moreOrders,pagerDone);list.insertAdjacentElement('afterend',pager);
if(!document.getElementById('nexaiOrdersPaginationStyleR6')){
 const css=el('style');css.id='nexaiOrdersPaginationStyleR6';css.textContent=`
  #nexaiOrdersPagerR6[hidden]{display:none}
  #nexaiOrdersPagerR6{padding:14px 12px 20px;text-align:center;border-top:1px solid var(--ist-border,#e8eddf);margin-top:10px}
  #nexaiOrdersPagerR6 .nexai-orders-count-r6{font-size:calc(13px * var(--ist-type-scale,1));line-height:1.55;color:var(--ist-text,#566154);margin:0 0 12px}
  #nexaiOrdersPagerR6 .nexai-orders-more-r6{width:100%;max-width:400px;min-height:49px;border:1px solid var(--ist-line,#8cc63f);border-radius:calc(13px * var(--ist-radius-scale,1));background:var(--ist-accent,#8cc63f);color:var(--ist-ink,#1c2c13);font-weight:700;font-size:calc(14px * var(--ist-type-scale,1));font-family:inherit;cursor:pointer;transition:background .15s ease,transform .15s ease,opacity .15s ease}
  #nexaiOrdersPagerR6 .nexai-orders-more-r6:active{transform:scale(.975);background:var(--ist-accent,#a2d85d)}
  #nexaiOrdersPagerR6 .nexai-orders-more-r6:focus-visible{outline:3px solid var(--ist-line,#577f29);outline-offset:3px}
  #nexaiOrdersPagerR6 .nexai-orders-more-r6:disabled{opacity:.65;cursor:progress;transform:none}
  #nexaiOrdersPagerR6 .nexai-orders-done-r6{color:var(--ist-muted,#647263);font-size:calc(12px * var(--ist-type-scale,1));line-height:1.5;margin:4px 0}
  @media(prefers-reduced-motion:reduce){#nexaiOrdersPagerR6 .nexai-orders-more-r6{transition:none}}
 `;document.head.append(css);
}
// R7: premium search & filters apply ONLY to already loaded pages; no false global search claims.
const premiumTools=el('section','nexai-premium-toolbar');premiumTools.setAttribute('aria-label','Cari dan saring pesanan yang dimuat');
const searchLabel=el('label','nexai-premium-search-label','Cari nomor atau produk');
const searchInput=el('input','nexai-premium-search');searchInput.type='search';searchInput.placeholder='Contoh: IS- atau nama produk';searchInput.autocomplete='off';
searchLabel.append(searchInput);premiumTools.append(searchLabel);
const chips=el('div','nexai-premium-filters');chips.setAttribute('aria-label','Filter status pesanan');
const filterDefs=[['all','Semua'],['payment','Menunggu'],['action','Verifikasi'],['process','Diproses'],['shipping','Dikirim'],['done','Selesai'],['other','Lainnya']];
let activeFilter='all';
filterDefs.forEach(([key,title])=>{
 const b=el('button','nexai-premium-chip',title);b.type='button';b.dataset.filter=key;
 b.setAttribute('aria-pressed',String(key===activeFilter));
 b.addEventListener('click',()=>{activeFilter=key;chips.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));applyPremiumFilter();});chips.append(b);
});premiumTools.append(chips);
const filterInfo=el('p','nexai-premium-filter-info');filterInfo.setAttribute('aria-live','polite');premiumTools.append(filterInfo);
list.insertAdjacentElement('beforebegin',premiumTools);
function applyPremiumFilter(){
 const term=searchInput.value.trim().toLocaleLowerCase('id-ID');let visible=0;
 list.querySelectorAll('.nexai-premium-order-card').forEach(card=>{
  const matches=(activeFilter==='all'||card.dataset.premiumGroup===activeFilter) && (!term||card.dataset.premiumSearch.includes(term));
  card.hidden=!matches;if(matches)visible++;
 });
 filterInfo.textContent='Menampilkan '+visible+' dari '+historyCount+' pesanan yang sudah dimuat. '+(hasMoreOrders?'Muat halaman berikutnya untuk melihat pesanan lebih lama.':'');
}
searchInput.addEventListener('input',applyPremiumFilter);
const premiumCss=el('style');premiumCss.id='imamstorePremiumOrdersR7Css';premiumCss.textContent=`
#nexaiOrdersDialog .nexai-orders-panel{box-sizing:border-box;width:min(100%,740px);max-width:100%;max-height:min(94dvh,940px);overflow-y:auto;overscroll-behavior:contain;padding:22px clamp(15px,4vw,28px);background:var(--ist-popup,#f9fbf7)}
#nexaiOrdersDialog .nexai-orders-head{position:sticky;top:-22px;z-index:3;background:var(--ist-surface,#f9fbf7);padding:12px 0;border-bottom:1px solid var(--ist-border,#e4ebdd)}
#nexaiOrdersDialog #nexaiOrdersTitle{font-size:clamp(calc(23px * var(--ist-type-scale,1)),calc(5vw * var(--ist-type-scale,1)),calc(30px * var(--ist-type-scale,1)));letter-spacing:-.03em}
#nexaiOrdersDialog #nexaiOrdersMessage{font-size:calc(13px * var(--ist-type-scale,1));line-height:1.55;color:var(--ist-muted,#677263);margin:12px 0}
#nexaiOrdersDialog .nexai-premium-toolbar{margin:10px 0 18px;display:grid;gap:11px}
#nexaiOrdersDialog .nexai-premium-search-label{font-size:calc(12px * var(--ist-type-scale,1));font-weight:700;color:var(--ist-strong,#4a603c);display:grid;gap:6px}
#nexaiOrdersDialog .nexai-premium-search{width:100%;min-height:48px;padding:11px 14px;border:1px solid var(--ist-border,#d8e5d0);border-radius:calc(13px * var(--ist-radius-scale,1));background:var(--ist-surface,#fff);color:var(--ist-text,#243123);font:inherit;font-size:calc(15px * var(--ist-type-scale,1));box-sizing:border-box}
#nexaiOrdersDialog .nexai-premium-search:focus-visible{outline:3px solid var(--ist-line,#a9d67c);outline-offset:1px}
#nexaiOrdersDialog .nexai-premium-filters{display:flex;gap:8px;overflow-x:auto;padding:2px 0 6px;scrollbar-width:thin}
#nexaiOrdersDialog .nexai-premium-chip{border:1px solid var(--ist-border,#d4e3c8);background:var(--ist-surface,#fff);border-radius:999px;padding:9px 15px;white-space:nowrap;min-height:40px;color:var(--ist-strong,#4c6140);font-size:calc(13px * var(--ist-type-scale,1));font-weight:700;flex:none}
#nexaiOrdersDialog .nexai-premium-chip[aria-pressed=true]{background:var(--ist-soft,#e8f6d5);border-color:var(--ist-line,#8cc63f);color:var(--ist-strong,#31550f)}
#nexaiOrdersDialog .nexai-premium-chip:active{transform:scale(.975)}
#nexaiOrdersDialog .nexai-premium-filter-info{margin:0;color:var(--ist-muted,#6a7565);font-size:calc(12px * var(--ist-type-scale,1));line-height:1.45}
#nexaiOrdersDialog .nexai-premium-order-card{padding:17px;border-radius:calc(20px * var(--ist-radius-scale,1));border:1px solid var(--ist-border,#e2e9dc);background:var(--ist-surface,#fff);box-shadow:0 5px 22px color-mix(in srgb,var(--ist-scrim,#1c2b11) calc(3.14% * var(--ist-shadow-scale,1)),transparent);display:grid;gap:13px;margin-bottom:13px}
#nexaiOrdersDialog .nexai-premium-order-card[hidden]{display:none}
#nexaiOrdersDialog .nexai-premium-order-card .nexai-order-top{display:flex;align-items:start;justify-content:space-between;gap:12px;border:0;padding:0;margin:0}
#nexaiOrdersDialog .nexai-premium-order-id{display:grid;gap:5px;min-width:0;overflow-wrap:anywhere}
#nexaiOrdersDialog .nexai-premium-order-id strong{font-size:calc(15px * var(--ist-type-scale,1));color:var(--ist-text,#202d1b)}
#nexaiOrdersDialog .nexai-premium-order-date{font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-muted,#768070)}
#nexaiOrdersDialog .nexai-premium-status{border-radius:999px;padding:7px 10px;font-size:calc(11px * var(--ist-type-scale,1));font-weight:800;white-space:normal;text-align:center;max-width:43%;flex:none}
#nexaiOrdersDialog .nexai-premium-status.is-payment{background:var(--ist-soft,#fff2d6);color:var(--ist-danger,#85570c)}
#nexaiOrdersDialog .nexai-premium-status.is-action{background:var(--ist-surface,#e9f2ff);color:var(--ist-strong,#275e91)}
#nexaiOrdersDialog .nexai-premium-status.is-process{background:var(--ist-surface,#f2ecff);color:var(--ist-strong,#5d448a)}
#nexaiOrdersDialog .nexai-premium-status.is-shipping{background:var(--ist-surface,#e8f3ff);color:var(--ist-strong,#225d87)}
#nexaiOrdersDialog .nexai-premium-status.is-done{background:var(--ist-surface,#e8f7e8);color:var(--ist-strong,#246b3a)}
#nexaiOrdersDialog .nexai-premium-status.is-other{background:var(--ist-surface,#f4eee9);color:var(--ist-danger,#805449)}
#nexaiOrdersDialog .nexai-premium-product{display:grid;gap:5px;padding:0 0 12px;border-bottom:1px solid var(--ist-border,#edf1e9);color:var(--ist-text,#263125)}
#nexaiOrdersDialog .nexai-premium-product strong{font-size:calc(15px * var(--ist-type-scale,1));line-height:1.45}
#nexaiOrdersDialog .nexai-premium-product small{font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-muted,#7c8576)}
#nexaiOrdersDialog .nexai-premium-order-card .nexai-order-money{display:flex;justify-content:space-between;align-items:center;padding:0;margin:0;border:0;gap:10px}
#nexaiOrdersDialog .nexai-premium-order-card .nexai-order-money strong{font-size:calc(20px * var(--ist-type-scale,1));color:var(--ist-price,#d65439)}
#nexaiOrdersDialog .nexai-premium-next-step{margin:0;background:var(--ist-surface,#f5f9ef);border-radius:calc(12px * var(--ist-radius-scale,1));padding:11px 13px;line-height:1.5;font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-text,#4f5e48)}
#nexaiOrdersDialog .nexai-premium-actions{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:9px;margin:0;padding:0}
#nexaiOrdersDialog .nexai-premium-primary{min-height:46px;background:var(--ist-accent,#8cc63f);color:var(--ist-ink,#203010);border:1px solid var(--ist-line,#84be36);border-radius:calc(12px * var(--ist-radius-scale,1));font-size:calc(14px * var(--ist-type-scale,1));font-weight:800;padding:10px 14px;line-height:1.35}
#nexaiOrdersDialog .nexai-premium-primary:active{background:var(--ist-accent,#a6d967);transform:scale(.98)}
#nexaiOrdersDialog .nexai-premium-more{position:relative;min-width:105px}
#nexaiOrdersDialog .nexai-premium-more summary{list-style:none;min-height:46px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:10px;border:1px solid var(--ist-line,#cbdcbd);border-radius:calc(12px * var(--ist-radius-scale,1));color:var(--ist-strong,#43652e);font-size:calc(13px * var(--ist-type-scale,1));font-weight:700;box-sizing:border-box}
#nexaiOrdersDialog .nexai-premium-more summary::-webkit-details-marker{display:none}
#nexaiOrdersDialog .nexai-premium-more summary:after{content:'⌄';margin-left:7px}
#nexaiOrdersDialog .nexai-premium-menu{position:absolute;right:0;top:calc(100% + 5px);width:min(270px,79vw);display:grid;padding:6px;background:var(--ist-surface,#fff);border:1px solid var(--ist-border,#e1ebda);border-radius:calc(12px * var(--ist-radius-scale,1));box-shadow:0 12px 32px color-mix(in srgb,var(--ist-scrim,#152511) calc(16.86% * var(--ist-shadow-scale,1)),transparent);z-index:2}
#nexaiOrdersDialog .nexai-premium-menu button,#nexaiOrdersDialog .nexai-premium-menu a{display:block;min-height:43px;background:transparent;border:0;padding:10px;text-align:left;color:var(--ist-strong,#31502d);text-decoration:none;font:inherit;font-size:calc(13px * var(--ist-type-scale,1));border-radius:calc(8px * var(--ist-radius-scale,1));cursor:pointer}
#nexaiOrdersDialog .nexai-premium-menu button:hover,#nexaiOrdersDialog .nexai-premium-menu a:hover{background:var(--ist-surface,#edf7e4)}
#nexaiInvoiceDialog .nexai-premium-timeline{border:1px solid var(--ist-border,#dcebd4);border-radius:calc(16px * var(--ist-radius-scale,1));background:var(--ist-surface,#f8fcf4);padding:16px;margin:14px 0 18px}
#nexaiInvoiceDialog .nexai-premium-timeline h3{margin:0 0 7px;font-size:calc(17px * var(--ist-type-scale,1));color:var(--ist-text,#243820)}
#nexaiInvoiceDialog .nexai-premium-timeline-intro{margin:0 0 14px;font-size:calc(13px * var(--ist-type-scale,1));line-height:1.55;color:var(--ist-strong,#51684a)}
#nexaiInvoiceDialog .nexai-premium-steps{margin:0 0 0 7px;padding:0 0 0 20px;border-left:2px solid var(--ist-line,#cddfc2);list-style:none}
#nexaiInvoiceDialog .nexai-premium-steps li{position:relative;padding:0 0 17px;display:grid;gap:3px}
#nexaiInvoiceDialog .nexai-premium-steps li:last-child{padding-bottom:0}
#nexaiInvoiceDialog .nexai-premium-steps li:before{content:'';position:absolute;left:-27px;top:3px;width:12px;height:12px;background:var(--ist-accent,#8cc63f);border:3px solid var(--ist-border,#f8fcf4);border-radius:50%;box-shadow:0 0 0 1px color-mix(in srgb,var(--ist-scrim,#c9d8c0) calc(100% * var(--ist-shadow-scale,1)),transparent)}
#nexaiInvoiceDialog .nexai-premium-steps li.is-current:before{background:var(--ist-danger-fill,#f3a844)}
#nexaiInvoiceDialog .nexai-premium-steps strong{font-size:calc(13px * var(--ist-type-scale,1));color:var(--ist-text,#26372a)}
#nexaiInvoiceDialog .nexai-premium-steps span{font-size:calc(12px * var(--ist-type-scale,1));color:var(--ist-muted,#687b62)}
#nexaiInvoiceDialog .nexai-premium-timeline-footnote{font-size:calc(11px * var(--ist-type-scale,1));line-height:1.5;color:var(--ist-muted,#778370);margin:12px 0 0}
#nexaiOrdersDialog button:focus-visible,#nexaiOrdersDialog summary:focus-visible{outline:3px solid var(--ist-line,#77ad31);outline-offset:2px}
@media (max-width:440px){#nexaiOrdersDialog .nexai-premium-order-card{padding:14px}#nexaiOrdersDialog .nexai-premium-status{font-size:calc(11px * var(--ist-type-scale,1))}#nexaiOrdersDialog .nexai-premium-actions{grid-template-columns:minmax(0,1fr)}#nexaiOrdersDialog .nexai-premium-more{width:100%}#nexaiOrdersDialog .nexai-premium-more summary{width:100%}}
@media(prefers-reduced-motion:reduce){#nexaiOrdersDialog button{transition:none}}
`;
document.head.append(premiumCss);
let historyCursor=null,historyCount=0,historyUid='',hasMoreOrders=false,requestInFlight=false;
function renderHistoryPager(){
 pager.hidden=historyCount===0;
 moreOrders.hidden=!hasMoreOrders;
 pagerDone.hidden=hasMoreOrders;
 pagerCount.textContent=hasMoreOrders
  ?'Sudah tampil '+historyCount+' pesanan. Pesanan yang lebih lama masih bisa dilihat.'
  :'Total '+historyCount+' pesanan dari akun ini telah ditampilkan.';
}
// R12C: one authenticated, server-confirmed feed for the first page; keep Firestore
// cursor-based pagination for older orders, with explicit offline/cached labeling.
const historyRetry=el('button','nexai-orders-retry-r12c','Coba Lagi');
historyRetry.type='button';historyRetry.hidden=true;
historyRetry.setAttribute('aria-label','Coba muat ulang riwayat pesanan');
message.insertAdjacentElement('afterend',historyRetry);
const historyRetryStyle=el('style');historyRetryStyle.id='nexaiOrderRetryR12C';
historyRetryStyle.textContent=`
 #nexaiOrdersDialog .nexai-orders-retry-r12c{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:8px 18px;margin:0 0 10px;border:1px solid var(--ist-line,#8cc63f);border-radius:calc(12px * var(--ist-radius-scale,1));background:var(--ist-surface,#f3faea);color:var(--ist-strong,#3c6628);font:inherit;font-weight:700;cursor:pointer}
 #nexaiOrdersDialog .nexai-orders-retry-r12c:active{transform:scale(.97)}
 #nexaiOrdersDialog .nexai-orders-retry-r12c:focus-visible{outline:3px solid var(--ist-line,#8cc63f);outline-offset:2px}
 #nexaiOrdersDialog .nexai-orders-retry-r12c[hidden]{display:none}
`;
document.head.append(historyRetryStyle);
let r12RecoveryListener=null,historyRecoverOnFeed=false;
function stopHistoryRecovery(){
 if(r12RecoveryListener)window.removeEventListener('imamstore:order-feed',r12RecoveryListener);
 r12RecoveryListener=null;
}
function startHistoryRecovery(uid){
 stopHistoryRecovery();
 r12RecoveryListener=event=>{
  if(event.detail?.uid!==uid||dialog.hidden||historyUid!==uid)return;
  // If the first request failed but the shared server listener later recovered,
  // automatically recover the visible list rather than leaving a permanent error.
  if(historyRecoverOnFeed&&historyCount===0&&!requestInFlight)loadHistoryPage(false);
 };
 window.addEventListener('imamstore:order-feed',r12RecoveryListener);
}
function historyErrorMessage(error){
 const code=String(error?.code||'').replace(/^(firestore\/|auth\/)/,'');
 if(code==='permission-denied')return 'Akun ini belum mendapat akses ke riwayat pesanan. Pastikan akun yang digunakan sama dengan akun saat checkout, lalu coba lagi.';
 if(code==='unauthenticated'||code==='user-token-expired')return 'Sesi akun sudah berakhir. Masuk kembali, lalu buka Pesanan Saya.';
 if(code==='failed-precondition')return 'Riwayat pesanan sedang mengalami gangguan layanan. Pesanan tetap tersimpan. Silakan hubungi toko jika perlu bantuan.';
 if(code==='resource-exhausted')return 'Riwayat pesanan sedang terlalu sibuk. Silakan coba beberapa saat lagi.';
 if(code==='unavailable'||code==='deadline-exceeded'||code==='network-request-failed')return 'Koneksi ke riwayat pesanan sedang terganggu. Coba lagi ketika internet stabil.';
 return 'Riwayat pesanan belum berhasil dimuat. Silakan pilih Coba Lagi atau hubungi toko jika masalah berlanjut.';
}
// Wait briefly for the global listener that is already running on every Store page.
// Fallback to a direct Firestore query if the listener is not yet ready.
async function sharedFirstPage(uid,serial){
 const read=()=>window.imamstoreNotificationCenterR12?.getLatestPage?.(uid)||null;
 const immediately=read();if(immediately)return immediately;
 return new Promise(resolve=>{
  let finished=false;
  const done=value=>{if(finished)return;finished=true;window.removeEventListener('imamstore:order-feed',onFeed);window.removeEventListener('imamstore:order-feed-error',onFail);clearTimeout(timer);resolve(value)};
  const onFeed=event=>{if(event.detail?.uid===uid)done(read())};
  const onFail=event=>{if(event.detail?.uid===uid)done(null)};
  window.addEventListener('imamstore:order-feed',onFeed);
  window.addEventListener('imamstore:order-feed-error',onFail);
  const timer=setTimeout(()=>done(null),1800);
  const second=read();if(second)done(second);
 });
}
async function getHistoryPage(query,uid,serial,older){
 if(!older){
  const feed=await sharedFirstPage(uid,serial);
  if(feed)return {docs:feed.docs,source:'shared'};
 }
 try{
  const snap=await query.get({source:'server'});
  return {docs:snap.docs,source:'server'};
 }catch(error){
  const code=String(error?.code||'');
  if(/unavailable|deadline-exceeded|network-request-failed/.test(code)){
   try{
    const cache=await query.get({source:'cache'});
    // Do not present an empty offline cache as proof that the account has no orders.
    if(cache.docs.length)return {docs:cache.docs,source:'cache'};
   }catch(_){/* No usable local cache */}
  }
  throw error;
 }
}
async function loadHistoryPage(older=false){
 if(requestInFlight||(older&&(!hasMoreOrders||!historyCursor)))return;
 const serial=loadToken,uid=historyUid;
 const current=window.firebase?.auth?.()?.currentUser;
 if(!current||current.isAnonymous||current.uid!==uid){
  historyRetry.hidden=false;
  message.textContent='Akun pelanggan berubah. Tutup dan buka kembali Pesanan Saya.';return;
 }
 requestInFlight=true;moreOrders.disabled=true;historyRetry.disabled=true;historyRetry.hidden=true;
 const oldText=moreOrders.textContent;moreOrders.textContent='Memuat pesanan…';
 message.textContent=older?'Memuat pesanan lebih lama…':'Mengambil pesanan terbaru dari akun ini…';
 try{
  let query=firebase.firestore().collection('orders')
   .where('uid','==',uid).orderBy('createdAt','desc').limit(HISTORY_PAGE_SIZE+1);
  if(older)query=query.startAfter(historyCursor);
  const result=await getHistoryPage(query,uid,serial,older);
  if(serial!==loadToken||dialog.hidden||firebase.auth().currentUser?.uid!==uid)return;
  const page=result.docs.slice(0,HISTORY_PAGE_SIZE);
  const fragment=document.createDocumentFragment();
  page.forEach(d=>fragment.append(renderOrder({...d.data(),orderId:d.data().orderId||d.id})));
  if(older){list.append(fragment);historyCount+=page.length;}
  else{list.replaceChildren(fragment);historyCount=page.length;}
  historyCursor=page.length?page[page.length-1]:older?historyCursor:null;
  hasMoreOrders=result.docs.length>HISTORY_PAGE_SIZE;
  historyRecoverOnFeed=false;renderHistoryPager();applyPremiumFilter();startLiveOrders(uid);
  const offline=result.source==='cache';
  message.textContent=offline
   ?'Menampilkan riwayat tersimpan di perangkat. Informasi mungkin belum terbaru; periksa koneksi dan pilih Perbarui.'
   :historyCount
    ?'Menampilkan '+historyCount+' pesanan, dari yang terbaru. '+(hasMoreOrders?'Pilih Muat 10 Pesanan Lagi untuk melihat pesanan sebelumnya.':'Seluruh riwayat dari akun ini sudah ditampilkan.')
    :'Belum ada pesanan pada akun ini. Pastikan akun yang dipakai sama dengan akun saat checkout.';
  historyRetry.hidden=!offline;
 }catch(e){
  if(serial!==loadToken||dialog.hidden||firebase.auth().currentUser?.uid!==uid)return;
  const code=e?.code||'unknown';
  console.warn('[ImamStore] Riwayat gagal dimuat',code,e);
  message.textContent=(historyCount?'Pesanan yang sudah tampil tetap tersedia. ':'')+historyErrorMessage(e);
  historyRecoverOnFeed=historyCount===0;historyRetry.hidden=false;
 }finally{
  if(serial===loadToken){requestInFlight=false;moreOrders.disabled=false;historyRetry.disabled=false;moreOrders.textContent=oldText;}
 }
}
historyRetry.addEventListener('click',()=>loadHistoryPage(false));
async function open(){
 const wasHidden=dialog.hidden;
 stopLiveOrders();
 const token=++loadToken;
 if(wasHidden)previousFocus=document.activeElement;
 dialog.hidden=false;document.body.style.overflow='hidden';
 document.getElementById('nexaiOrdersClose')?.focus();
 message.textContent='Memeriksa akun pelanggan…';historyRetry.hidden=true;
 try{
  if(!window.firebase?.auth||!window.firebase?.firestore){message.textContent='Layanan akun belum siap. Silakan coba lagi.';return}
  const auth=firebase.auth();await auth.authStateReady?.();if(token!==loadToken)return;
  const user=auth.currentUser;
  if(!user||user.isAnonymous){
   list.replaceChildren();historyUid='';historyCount=0;historyCursor=null;hasMoreOrders=false;renderHistoryPager();
   message.textContent='Masuk menggunakan akun yang dipakai saat checkout agar pesanan Anda dapat ditampilkan.';
   const b=el('button','nexai-orders-open','Masuk ke akun pelanggan');b.type='button';
   b.addEventListener('click',async()=>{if(await window.nexaiRequireCustomerLogin?.()){close();open()}});list.append(b);return;
  }
  historyUid=user.uid;watchHistoryAuth();startHistoryRecovery(user.uid);
  // Do not destroy the previous list before a new successful server response.
  // If the customer changes account, never expose the prior account's cards.
  if(dialog.dataset.ownerUid!==user.uid){list.replaceChildren();historyCount=0;historyCursor=null;hasMoreOrders=false;renderHistoryPager();}
  dialog.dataset.ownerUid=user.uid;
  requestInFlight=false;
  await loadHistoryPage(false);
 }catch(e){if(token!==loadToken)return;console.warn('ImamStore order history auth failed',e);message.textContent='Akun pelanggan belum siap. Silakan coba lagi.'}
}
moreOrders.addEventListener('click',()=>loadHistoryPage(true));
// If auth changes while the modal is open, never keep another customer's cards on screen.
let historyAuthListenerReady=false;
function watchHistoryAuth(){
 if(historyAuthListenerReady||!window.firebase?.auth?.()?.onAuthStateChanged)return;
 historyAuthListenerReady=true;
 firebase.auth().onAuthStateChanged(user=>{
  if(dialog.hidden||!historyUid)return;
  if(!user||user.isAnonymous||user.uid!==historyUid){
   loadToken++;historyRecoverOnFeed=false;stopHistoryRecovery();stopLiveOrders();historyUid='';historyCount=0;historyCursor=null;hasMoreOrders=false;requestInFlight=false;
   list.replaceChildren();renderHistoryPager();applyPremiumFilter();dialog.removeAttribute('data-owner-uid');
   if(!invoice.hidden)closeInvoice();
   message.textContent='Akun berubah. Tutup dan buka kembali Pesanan Saya untuk menampilkan riwayat akun yang benar.';
  }
 });
}
// R61C.1: open the exact order using the existing verified feed, not the public number.
// The look-ahead (11th) document is also eligible; no new query or listener is added.
function orderFromVerifiedFeed(id,owner){
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(id)||!owner)return null;
 const user=window.firebase?.auth?.()?.currentUser;
 if(!user||user.isAnonymous||user.uid!==owner)return null;
 const docs=window.imamstoreNotificationCenterR12?.getLatestPage?.(owner)?.docs;
 if(!Array.isArray(docs))return null;
 const matches=docs.map(doc=>({...doc.data(),orderId:doc.data().orderId||doc.id})).filter(o=>o.uid===owner&&o.orderId===id);
 return matches.length===1?matches[0]:null;
}
async function openOrderFromNotice(id,owner){
 if(!orderFromVerifiedFeed(id,owner))return false;
 if(!invoice.hidden)closeInvoice();
 const opening=open(),token=loadToken;
 await opening;
 if(token!==loadToken||dialog.hidden||historyUid!==owner)return false;
 const order=orderFromVerifiedFeed(id,owner);
 if(!order||!ownsVisibleOrder(order)){
  message.textContent='Pesanan tersebut belum tersedia pada pembaruan terakhir. Periksa daftar pesanan atau pilih Muat 10 Pesanan Lagi.';
  return false;
 }
 showInvoice(order);
 return !invoice.hidden&&invoice.dataset.orderId===id;
}
window.nexaiOpenOrders=open;
window.nexaiOpenOrderFromNotice=openOrderFromNotice;
document.getElementById('nexaiOrdersRefresh')?.addEventListener('click',open);
document.getElementById('nexaiOrdersClose')?.addEventListener('click',close);
document.getElementById('nexaiInvoiceClose')?.addEventListener('click',closeInvoice);
dialog.addEventListener('click',e=>{if(e.target===dialog)close()});
invoice.addEventListener('click',e=>{if(e.target===invoice)closeInvoice()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!invoice.hidden)closeInvoice();else if(!dialog.hidden)close()}});
const actions=document.querySelector('.hero-actions')||document.querySelector('.store-actions');
if(actions&&!document.getElementById('nexaiOrdersLauncher')){const b=el('button','nexai-orders-open','Pesanan Saya');b.id='nexaiOrdersLauncher';b.type='button';b.addEventListener('click',open);actions.append(b)}
if(!document.querySelector('script[data-imamstore-notifications-r12]')){
 const s=document.createElement('script');s.src='/assets/js/notifications/60-imamstore-order-inbox.js?v=R61C1-20261203';
 s.dataset.imamstoreNotificationsR12='1';document.head.appendChild(s);
}
if(new URLSearchParams(location.search).get('orders')==='1'){open()}
});
