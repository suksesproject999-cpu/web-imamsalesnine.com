/* AINEX R71 — shared transport, safe response rendering, authenticated workspace. */
(function () {
  'use strict';
  const limit=8, imageType=/^image\/(jpeg|png|webp|gif)$/i, imageMax=4*1024*1024;
  const histories=new Map();
  const clipped=(v,n=4000)=>String(v??'').slice(0,n);
  const memory=rows=>Array.isArray(rows)?rows.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-limit).map(x=>({role:x.role,content:clipped(x.content)})):[];
  function safeUrl(value, image=false) {
    if(typeof value!=="string"||!value.trim())return null;
    if(image && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value||'')) return value;
    try {const u=new window.URL(value,window.location.origin);if(u.username||u.password)return null;return u.protocol==='https:'||(u.protocol==='http:'&&u.origin===window.location.origin)?u.href:null;}catch{return null;}
  }
  function cleanHTML(html,commerce=false) {
    const t=document.createElement('template');t.innerHTML=String(html||'');
    const tags=new Set('A B BLOCKQUOTE BR CODE DIV DL DT DD EM H1 H2 H3 H4 H5 H6 HR I IMG LI OL P PRE SMALL SPAN STRONG TABLE TBODY TD TH THEAD TR UL SECTION FIGURE FIGCAPTION BUTTON'.split(' '));
    for(const el of [...t.content.querySelectorAll('*')]){
      if(commerce&&/^(BUTTON|IMG)$/.test(el.tagName)){if(el.tagName==="BUTTON")el.replaceWith(document.createTextNode(el.textContent||""));else el.remove();continue;}
      if(!tags.has(el.tagName)){if(/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|FORM|INPUT|TEMPLATE)$/.test(el.tagName))el.remove();else el.replaceWith(...el.childNodes);continue;}
      for(const a of [...el.attributes]){
        const k=a.name.toLowerCase();
        if(commerce&&!/^(href|title|colspan|rowspan)$/.test(k)){el.removeAttribute(k);continue;}
        if(k==='href'||k==='src'){const url=safeUrl(a.value,k==='src'&&el.tagName==='IMG');if(!url)el.removeAttribute(k);else el.setAttribute(k,url);}
        else if(!/^(class|id|title|alt|role|aria-[a-z-]+|data-[a-z0-9-]+|loading|colspan|rowspan|type|target|rel|width|height)$/.test(k))el.removeAttribute(k);
      }
      if(el.tagName==='A'){el.target='_blank';el.rel='noopener noreferrer';}
      if(el.tagName==='BUTTON')el.type='button';
    }return t.innerHTML;
  }
  function renderText(target,reply,commerce=false){
    // Markdown parser is optional; text fallback is deliberately inert.
    if(window.marked?.parse)target.innerHTML=cleanHTML(window.marked.parse(String(reply||'')),commerce);
    else {
      const rows=String(reply||'').split(/\r?\n/);let list=null;
      const inline=(parent,text)=>{for(const [i,part] of text.split(/\*\*([^*]+)\*\*/g).entries()){if(!part)continue;parent.append(i%2?el('strong','',part):document.createTextNode(part));}};
      for(const raw of rows){const line=raw.trim();if(!line){list=null;continue;}const match=/^[-•]\s+(.+)$/.exec(line);if(match){if(!list){list=el('ul');target.append(list);}const item=el('li');inline(item,match[1]);list.append(item);}else{list=null;const heading=/^#{1,3}\s+(.+)$/.exec(line),item=el(heading?'h4':'p');inline(item,heading?heading[1]:line);target.append(item);}}
    }
  }
  async function chatRequest(form,{token,signal}={}){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
    const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    try{
      const commerce=form.get('audience')==='commerce';
      let credential=token;
      if(commerce&&/\b(pesanan|order|pembelian|transaksi|voucher|kupon)\b/i.test(String(form.get('message')||'')+' '+String(form.get('workspacePrevious')||''))){try{const user=window.firebase?.auth?.()?.currentUser;if(user&&!user.isAnonymous)credential=await user.getIdToken();}catch{credential=null;}}
      const res=await fetch(commerce?'https://imamsales.com/.netlify/functions/chat':'/.netlify/functions/chat',{method:'POST',body:form,headers:credential?{Authorization:'Bearer '+credential}:{}, credentials:commerce?'omit':'same-origin',signal:controller.signal,cache:'no-store'});
      let data;try{data=await res.json();}catch{throw new Error('Respons layanan belum tersedia.');}
      if(!res.ok&&data.route==='quota'&&typeof data.reply==='string')throw new Error(data.reply);
      if(!res.ok)throw new Error(res.status===401?'Sesi berakhir. Silakan masuk kembali.':res.status===413?'Pesan atau gambar terlalu besar.':res.status===429?'Terlalu banyak permintaan. Coba lagi sebentar.':'Layanan belum tersedia. Silakan coba lagi.');
      if(typeof data.reply!=='string')throw new Error('Jawaban belum tersedia.');
      return data;
    }catch(err){if(controller.signal.aborted)throw new Error('Permintaan dihentikan atau melewati batas waktu.');if(err instanceof TypeError)throw new Error('Koneksi ke AINEX belum berhasil. Periksa koneksi dan coba lagi.');throw err;}
    finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  // R72: paid visual jobs are accepted once, processed asynchronously, and fetched
  // through an authenticated endpoint. Polling cancellation does not cancel a provider job.
  const visualEndpoint='/.netlify/functions/ainex-visual';
  const visualWorker='/.netlify/functions/ainex-visual-worker-background';
  async function visualFetch(action,role,token,options={},id=''){
    const url=visualEndpoint+'?action='+encodeURIComponent(action)+'&audience='+encodeURIComponent(role)+(id?'&id='+encodeURIComponent(id):'');
    const headers={...(options.headers||{}),Authorization:'Bearer '+token};
    const res=await fetch(url,{...options,headers,cache:'no-store'});
    if(!res.ok){let error;try{error=await res.json();}catch{}const e=new Error(error?.reply||'Layanan gambar belum tersedia.');e.visualCode=error?.error||'NETWORK';throw e;}
    return action==='image'?res.blob():res.json();
  }
  function pause(ms,signal){return new Promise((resolve,reject)=>{if(signal?.aborted){reject(new Error('Pemeriksaan dihentikan.'));return;}const done=()=>{signal?.removeEventListener('abort',abort);resolve();},timer=setTimeout(done,ms),abort=()=>{clearTimeout(timer);reject(new Error('Pemeriksaan dihentikan.'));};signal?.addEventListener('abort',abort,{once:true});});}
  function dataUrl(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob);});}
  async function kickVisual(role,token,id,signal){
    const res=await fetch(visualWorker+'?audience='+encodeURIComponent(role),{method:'POST',body:JSON.stringify({id}),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal,cache:'no-store'});
    if(!res.ok)throw new Error('Pekerjaan belum bisa diteruskan. Coba periksa hasil kembali.');
  }
  async function resumeVisual(role,token,id,{signal,onProgress}={}){
    let lastKick=0,attempt=0;
    for(;;){
      if(signal?.aborted)throw new Error('Pemeriksaan dihentikan. Pembuatan gambar mungkin masih berjalan.');
      const job=await visualFetch('status',role,token,{signal},id);
      if(job.status==='done'){
        const image=await dataUrl(await visualFetch('image',role,token,{signal},id));
        if(!safeUrl(image,true))throw new Error('Gambar belum dapat ditampilkan.');
        return {reply:'Gambar AI berhasil dibuat.',route:'visual_done',image,visualJob:id,usedAI:true};
      }
      if(job.status==='failed')return {reply:job.reply||'Gambar belum berhasil dibuat.',route:'visual_failed',usedAI:false};
      if(job.status==='queued'&&Date.now()-lastKick>30000){await kickVisual(role,token,id,signal);lastKick=Date.now();}
      onProgress?.(job.status==='running'?'Sedang membuat gambar…':'Menyiapkan pekerjaan gambar…');
      if(++attempt>140)throw new Error('Pekerjaan belum selesai. Periksa hasil kembali tanpa membuat permintaan baru.');
      await pause(attempt<5?2500:5000,signal);
    }
  }
  async function request(form,opts={}){
    const result=await chatRequest(form,opts);
    if(!result.visualAction)return result;
    const role=String(form.get('audience')||'public'),token=opts.token;
    if(!token||!['admin','vip'].includes(role))return {reply:'Pembuatan gambar memerlukan akun VIP atau admin.',route:'visual_locked'};
    const f=new FormData();const id=window.crypto.randomUUID();f.set('id',id);f.set('message',String(form.get('message')||''));f.set('mode',result.visualAction);f.set('size',String(form.get('visualSize')||'square'));
    const image=form.get('image'),source=form.get('sourceJob'),sku=form.get('referenceSku');
    if(image)f.set('image',image);
    else if(sku)f.set('referenceSku',String(sku));
    else if(source&&result.visualAction==='edit')f.set('sourceJob',String(source));
    else if(result.referenceSku)f.set('referenceSku',String(result.referenceSku));
    opts.onProgress?.('Menyiapkan pekerjaan gambar…');
    opts.onJob?.(id);
    try{await visualFetch('start',role,token,{method:'POST',body:f,signal:opts.signal});}
    catch(e){if(e.visualCode&&!['NETWORK','INTERNAL'].includes(e.visualCode)){opts.onJob?.(null);return {reply:e.message,route:'visual_failed',visualCode:e.visualCode,usedAI:false};}throw e;}
    return resumeVisual(role,token,id,opts);
  }
  function visualPreview(url){
    const dialog=el('dialog','ax-visual-dialog'),close=el('button','ax-secondary','Tutup'),img=el('img','ax-visual-full');close.type='button';img.src=url;img.alt='Pratinjau gambar AI';dialog.append(close,img);document.body.append(dialog);close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});if(dialog.showModal)dialog.showModal();else{dialog.remove();const a=el('a');a.href=url;a.download='ainex.jpg';a.click();}
  }
  function el(tag,cls,txt){const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x;}
  // Both public and commerce use the same safe rendering for canonical search results.
  function formatContactPhone(phone){
    return /^\+628\d{8,11}$/.test(phone)?phone.replace(/^(\+62)(\d{3})(\d{4})(\d+)$/,'$1 $2-$3-$4'):phone;
  }
  function renderContactAnswer(data){
    const phone=data?.contact?.phone;
    if(data?.route!=='business_profile'||data.contact?.kind!=='official'||typeof phone!=='string'||!/^\+[1-9]\d{7,14}$/.test(phone))return null;
    const card=el('section','ax-contact-card');card.setAttribute('data-allow-copy','');
    const number=el('strong','ax-contact-phone',formatContactPhone(phone));
    const actions=el('div','ax-contact-actions');
    const link=el('a','ax-contact-primary','Buka WhatsApp');link.href='https://imamsales.com/hubungi/';link.target='_blank';link.rel='noopener noreferrer';
    const copy=el('button','ax-contact-secondary','Salin nomor');copy.type='button';copy.dataset.axCopyPhone=phone;
    actions.append(link,copy);
    card.append(el('span','ax-contact-label','WhatsApp resmi ImamSales'),number,actions);
    return card;
  }
  document.addEventListener('click',async e=>{
    const btn=e.target?.closest?.('button[data-ax-copy-phone]');
    if(!btn||btn.disabled||!btn.closest('.ax-contact-card'))return;
    const phone=btn.dataset.axCopyPhone;if(!/^\+[1-9]\d{7,14}$/.test(phone||''))return;
    try{await navigator.clipboard.writeText(phone);btn.textContent='Nomor tersalin';}
    catch{btn.textContent='Gagal menyalin';}
  });
  function renderSearchAnswer(data){
    if(!['store_search','store_photo_search'].includes(data?.route)||!data.search||!Array.isArray(data.products))return null;
    const result=el('section','ax-catalog-answer');
    result.append(el('p','',String(data.search.summary||'')));
    const list=el('ol','ax-search-results');
    for(const p of data.products.slice(0,10)){
      const item=el('li','ax-search-result'),href=safeUrl(p.store_url),name=String(p.name||'Produk ImamStore');
      const photo=safeUrl(p.visual?.main,true);
      if(photo&&data.route==='store_photo_search'){const img=el('img','ax-search-thumbnail');img.src=photo;img.alt=name;img.loading='lazy';img.addEventListener('error',()=>img.remove(),{once:true});item.append(img);}
      const text=el('div','ax-search-result-text');
      if(href&&new URL(href).origin==='https://store.imamsales.com'){const a=el('a','ax-catalog-link',name);a.href=href;if(location.hostname!=='store.imamsales.com'){a.target='_blank';a.rel='noopener noreferrer';}text.append(a);}else text.append(el('strong','',name));
      if(p.sku)text.append(el('small','',String(p.sku)));
      item.append(text);list.append(item);
    }
    result.append(list);
    if(data.search.more)result.append(el('p','',String(data.search.more)));
    return result;
  }
  const catalogRoutes=new Set(['product_price','product_stock','product_variant','product_photo','product_gallery','product_photo_spec','product_spec','product_detail','product_full','catalog_page','product_features','product_description']);
  function renderCatalogAnswer(data){
    const p=data?.product,route=data?.route;if(!p||!catalogRoutes.has(route))return null;
    const card=el('section','ax-catalog-answer'),title=el('h3','ax-catalog-title',typeof p.name==='string'?p.name:'Produk Nine');card.append(title);
    function section(label){const x=el('div','ax-catalog-section');x.append(el('strong','ax-catalog-label',label));card.append(x);return x;}
    function row(label,value){if(typeof value==='string'&&value.trim()){const x=section(label);x.append(el('p','',value));}}
    function link(parent,url,label){const href=safeUrl(url);if(!href)return;const a=el('a','ax-catalog-link',label);a.href=href;if(window.location.hostname!=='store.imamsales.com'){a.target='_blank';a.rel='noopener noreferrer';}parent.append(a);}
    function photo(urls,label){const valid=[...new Set(urls.filter(v=>typeof v==='string'&&v.trim()).map(v=>safeUrl(v,true)).filter(Boolean))];if(!valid.length){row(label,'Foto resmi belum tersedia.');return;}const x=section(label),img=el('img','ax-catalog-photo');img.alt=title.textContent;img.loading='lazy';img.src=valid[0];img.setAttribute('data-ax-fallback',JSON.stringify(valid.slice(1)));x.append(img);}
    const variants=Array.isArray(p.variants)?[...new Set(p.variants.filter(v=>typeof v==='string'&&v.trim()&&v!=='[object Object]'))]:[];
    const main=p.visual?.main,extra=Array.isArray(p.visual?.additional)?p.visual.additional:[];
    if(['product_photo','product_photo_spec','product_detail','product_full'].includes(route)){if(main||route==='product_photo'||route==='product_photo_spec')photo([main,...extra],'Foto produk');}
    if(route==='product_gallery'){if(main||extra.length){for(const v of [main,...extra].filter(Boolean))photo([v],'Foto produk');}else row('Galeri','Foto resmi belum tersedia.');}
    if(route==='catalog_page'){photo([p.visual?.full_page],'Halaman katalog');if(!p.visual?.full_page&&p.catalog_page)row('Halaman',String(p.catalog_page));}
    if(['product_price','product_detail','product_full'].includes(route)){
      const x=section('Harga publik');
      x.append(el('div','ax-catalog-price',p.price||'Harga terkini belum terverifikasi'));
      if(p.price&&Array.isArray(p.offers)&&p.offers.length>1)for(const offer of p.offers){if(typeof offer.label==='string'&&offer.label&&Number.isSafeInteger(offer.price)&&offer.price>0)x.append(el('p','',offer.label+' — Rp '+offer.price.toLocaleString('id-ID')));}
      x.append(el('small','ax-catalog-note',p.price?'Harga saat diperiksa. Promo, varian dan checkout dapat mengubah harga.':'Periksa harga aktual di ImamStore.'));
    }
    if(['product_variant','product_detail','product_full'].includes(route)){
      const x=section('Varian'),list=el('div','ax-catalog-chips');for(const v of variants)list.append(el('span','ax-catalog-chip',v));if(variants.length)x.append(list);else x.append(el('p','','Varian belum tercatat.'));
      const color=Object.entries(p.specifications||{}).find(([k])=>k.toLowerCase()==='warna')?.[1];if(typeof color==='string'&&color)x.append(el('p','','Warna: '+color));
    }
    if(['product_stock','product_detail','product_full'].includes(route))row('Stok katalog',p.stock||'Ketersediaan aktual belum terverifikasi; lihat varian dan gudang di ImamStore.');
    if(['product_spec','product_photo_spec','product_full','product_detail'].includes(route)){
      const x=section('Spesifikasi'),spec=el('dl','ax-catalog-specs');
      for(const [k,v] of Object.entries(p.specifications||{})){const val=Array.isArray(v)?v.filter(x=>typeof x==='string'||typeof x==='number').join(', '):typeof v==='string'||typeof v==='number'?String(v):'';if(val){spec.append(el('dt','',k),el('dd','',val));}}
      x.append(spec.childElementCount?spec:el('p','','Spesifikasi teknis belum tersedia.'));
    }
    if(['product_description','product_detail','product_full'].includes(route))row('Deskripsi',p.description||'Deskripsi resmi belum tersedia.');
    if(['product_features','product_full'].includes(route)){const x=section('Fitur'),list=el('ul','');for(const v of Array.isArray(p.features)?p.features:[])if(typeof v==='string')list.append(el('li','',v));x.append(list.childElementCount?list:el('p','','Fitur resmi belum tercatat.'));}
    if(p.price_checked_at&&['product_price','product_detail','product_full'].includes(route)){const checked=new Date(p.price_checked_at);if(Number.isFinite(checked.getTime()))card.append(el('small','ax-catalog-note','Diperiksa '+checked.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})+' WIB'));}
    if(p.store_url)link(card,p.store_url,'Lihat produk di ImamStore');
    return card;
  }
  // Works for both DOM-rendered workspace and sanitized HTML on public web.
  document.addEventListener('error',event=>{const img=event.target;if(!img?.classList?.contains('ax-catalog-photo'))return;let urls=[];try{urls=JSON.parse(img.getAttribute('data-ax-fallback')||'[]');}catch{}const next=urls.shift();if(next&&safeUrl(next,true)){img.setAttribute('data-ax-fallback',JSON.stringify(urls));img.src=next;}else img.replaceWith(el('p','ax-catalog-note','Foto tidak dapat dimuat. Buka produk di ImamStore.'));},true);
  async function openVisualPolicy(button,role,token){
    button.disabled=true;
    const d=el('dialog','ax-visual-dialog ax-policy-dialog'),title=el('h3','',role==='admin'?'Manajemen kuota AI':'Kuota gambar saya'),body=el('div','ax-policy-body','Memuat…'),close=el('button','ax-secondary','Tutup');
    close.type='button';const chatSection=el('section','ax-quota-section ax-chat-policy');d.append(title,chatSection,body,close);document.body.append(d);
    d.addEventListener('close',()=>{d.remove();button.disabled=false;},{once:true});close.onclick=()=>d.close();
    if(!d.showModal){d.remove();button.disabled=false;return;}d.showModal();
    let selected='',working=false;
    const notice=el('p','ax-quota-notice');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
    const format=n=>Number(n).toLocaleString('id-ID');
    const action=(label,cls='ax-secondary')=>{const b=el('button',cls,label);b.type='button';return b;};
    function field(parent,label,type,value,optional=false){
      const row=el('label','ax-policy-row',label),input=el('input');input.type=type;
      if(type==='checkbox')input.checked=value;
      else {input.min='0';input.max=String(Number.MAX_SAFE_INTEGER);input.step='1';input.inputMode='numeric';input.required=!optional;input.value=value===null?'':String(value);if(optional)input.placeholder='Default';}
      row.append(input);parent.append(row);return input;
    }
    function number(input,label,optional=false){const raw=input.value.trim();if(optional&&!raw)return null;const n=Number(raw);if(!raw||!input.checkValidity()||!Number.isSafeInteger(n)||n<0){input.focus();throw Error(label+' harus berupa angka bulat 0 atau lebih.');}return n;}
    function showError(message){notice.textContent=message;notice.dataset.error='1';}
    async function perform(work,success){
      if(working)return;working=true;notice.textContent='Memproses…';notice.dataset.error='0';
      const controls=[...body.querySelectorAll('button,input,select')];controls.forEach(c=>c.disabled=true);
      try{const data=await work();if(d.open){render(data);notice.textContent=success;notice.dataset.error='0';}}
      catch(e){if(d.open)showError(e.message||'Proses belum berhasil. Muat ulang sebelum mencoba lagi.');}
      finally{working=false;controls.forEach(c=>c.disabled=false);}
    }
    const post=(name,value)=>visualFetch(name,role,token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
    function statusLine(data){return data.master===false?'Layanan gambar belum aktif.':data.enabled?'Akses gambar aktif.':'Akses gambar dinonaktifkan.';}
    function render(data){
      body.replaceChildren(notice,el('h4','','Kuota gambar'));notice.textContent='';notice.dataset.error='0';
      const summary=el('div','ax-quota-stats');
      for(const [label,n] of [['Kuota akun',data.limit],['Terpakai',data.used],['Tersisa',data.remaining]]){
        const tile=el('div','ax-quota-stat');tile.append(el('small','',label),el('strong','',format(n)));summary.append(tile);
      }
      const refresh=action('Muat ulang');refresh.onclick=()=>perform(()=>visualFetch('policy',role,token),'Kuota diperbarui.');
      body.append(el('p','',statusLine(data)),summary,el('p','ax-note','Dihitung saat pekerjaan diterima. Reset penggunaan pukul 00.00 WIB.'),refresh);
      if(data.globalExhausted)body.append(el('p','ax-quota-warning',role==='admin'?'Batas total harian habis. Naikkan batas total jika diperlukan.':'Batas layanan hari ini habis. Hubungi admin atau tunggu reset.'));
      if(role==='vip'){
        const req=data.request;
        if(req)body.append(el('p','ax-quota-request-status',req.status==='pending'?'Permintaan '+format(req.amount)+' gambar menunggu persetujuan admin.':req.status==='approved'?'Admin menyetujui tambahan '+format(req.granted)+' gambar '+(req.mode==='permanent'?'per hari.':'untuk hari ini.'):'Permintaan tambahan tidak disetujui.'));
        if(!req||req.status!=='pending'){
          if(data.remaining===0){
            const box=el('section','ax-quota-section');box.append(el('h4','','Ajukan tambahan kuota'));
            const amount=field(box,'Jumlah tambahan','number',1),send=action('Ajukan ke admin','ax-send');
            send.onclick=()=>{try{const n=number(amount,'Jumlah tambahan');if(!n)throw Error('Jumlah tambahan minimal 1.');perform(()=>post('quota-request',{amount:n}),'Permintaan dikirim. Tunggu persetujuan admin.');}catch(e){showError(e.message);}};
            box.append(send);body.append(box);
          }
        }
        return;
      }
      const policy=data.policy,global=el('section','ax-quota-section');global.append(el('h4','','Aturan umum'),el('p','ax-note','Total digunakan hari ini: '+format(data.total)+' / '+format(policy.globalDaily)));
      const a=field(global,'Aktifkan Admin','checkbox',policy.adminEnabled),v=field(global,'Aktifkan VIP','checkbox',policy.vipEnabled),ad=field(global,'Kuota Admin per hari','number',policy.adminDaily),vd=field(global,'Default VIP per mitra','number',policy.vipDaily),gd=field(global,'Batas total harian','number',policy.globalDaily);
      const warning=el('p','ax-quota-warning');
      function warn(){const total=Number(gd.value);warning.textContent=total<Math.max(Number(ad.value)||0,Number(vd.value)||0)?'Batas total lebih rendah dari kuota akun. Penggunaan tetap dibatasi oleh total harian.':total<data.total?'Total baru di bawah penggunaan hari ini; pembuatan gambar berhenti sampai reset atau batas dinaikkan.':'';warning.hidden=!warning.textContent;}
      [ad,vd,gd].forEach(i=>i.addEventListener('input',warn));warn();
      const save=action('Simpan aturan umum','ax-send');save.onclick=()=>{try{const p={adminEnabled:a.checked,vipEnabled:v.checked,adminDaily:number(ad,'Kuota Admin'),vipDaily:number(vd,'Kuota VIP'),globalDaily:number(gd,'Batas total')};if(!confirm('Simpan perubahan kuota? Pemakaian gambar dapat menambah biaya API.'))return;perform(()=>post('policy',p),'Aturan umum tersimpan.');}catch(e){showError(e.message);}};
      global.append(warning,save);body.append(global);
      const accounts=Array.isArray(data.accounts)?data.accounts:[],pending=accounts.filter(x=>x.request?.status==='pending'),panel=el('section','ax-quota-section');
      panel.append(el('h4','','Mitra VIP'),el('p','ax-note',format(accounts.length)+' mitra · '+format(pending.length)+' permintaan menunggu'));
      if(!accounts.length){panel.append(el('p','ax-quota-warning',Array.isArray(data.accounts)?'Belum ada mitra VIP terdaftar pada layanan ini.':'Daftar mitra belum berhasil dimuat. Gunakan Muat ulang.'));body.append(panel);return;}
      if(!accounts.some(x=>x.folder===selected))selected=(pending[0]||accounts[0]).folder;
      const picker=el('div','ax-vip-picker'),toggle=action('','ax-vip-trigger'),options=el('div','ax-vip-options'),search=el('input','ax-vip-search'),list=el('div','ax-vip-list'),accountBody=el('div','ax-vip-detail');
      // The quota dialog is in the browser top layer. Neither a native select
      // nor the Admin V5 document-level dropdown overlay owns this picker.
      toggle.setAttribute('aria-label','Pilih mitra VIP');toggle.setAttribute('aria-expanded','false');
      options.id='ax-quota-vip-options';toggle.setAttribute('aria-controls',options.id);options.hidden=true;
      search.type='search';search.placeholder='Cari nama mitra…';search.setAttribute('aria-label','Cari mitra VIP');search.autocomplete='off';
      list.setAttribute('role','group');list.setAttribute('aria-label','Daftar mitra VIP');
      options.append(search,list);picker.append(toggle,options);panel.append(picker,accountBody);
      function updatePicker(){
        const current=accounts.find(item=>item.folder===selected);
        toggle.textContent=current?.name||'Pilih mitra VIP';
        if(current?.request?.status==='pending')toggle.append(el('small','ax-vip-pending','Menunggu'));
      }
      function openPicker(open){
        options.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
        if(open){search.value='';drawOptions();}
        else if(options.contains(document.activeElement))toggle.focus({preventScroll:true});
      }
      function drawOptions(){
        const q=search.value.trim().toLocaleLowerCase('id-ID');
        list.replaceChildren();
        const matches=accounts.filter(item=>!q||(String(item.name)+' '+String(item.folder)).toLocaleLowerCase('id-ID').includes(q));
        if(!matches.length){list.append(el('p','ax-note','Mitra tidak ditemukan.'));return;}
        for(const item of matches){
          const btn=action('','ax-vip-option');
          btn.append(el('span','ax-vip-name',item.name),el('small','ax-vip-meta','Sisa '+format(item.remaining)+' / '+format(item.limit)));
          if(item.request?.status==='pending')btn.append(el('small','ax-vip-pending','Menunggu'));
          btn.setAttribute('aria-pressed',String(item.folder===selected));
          btn.onclick=()=>{if(working)return;selected=item.folder;openPicker(false);updatePicker();renderAccount();toggle.focus({preventScroll:true});};
          list.append(btn);
        }
      }
      toggle.onclick=()=>{if(!working)openPicker(options.hidden);};
      search.oninput=drawOptions;
      picker.addEventListener('keydown',event=>{if(event.key==='Escape'&&!options.hidden){event.preventDefault();event.stopPropagation();openPicker(false);toggle.focus({preventScroll:true});}});
      function renderAccount(){
        accountBody.replaceChildren();
        const x=accounts.find(a=>a.folder===selected);accountBody.append(el('p','', 'Terpakai: '+format(x.used)+' · Kuota: '+format(x.limit)+' · Sisa: '+format(x.remaining)));
        const enabled=field(accountBody,'Izinkan akses mitra ini','checkbox',x.config.enabled),daily=field(accountBody,'Kuota khusus / hari','number',x.config.daily,true),bonus=field(accountBody,'Tambahan hari ini','number',x.config.bonus);
        accountBody.append(el('p','ax-note','Kosongkan kuota khusus untuk mengikuti default VIP. Tambahan hari ini kembali nol saat reset. Batas total dan sakelar VIP umum tetap berlaku.'));
        if(x.config.enabled&&!policy.vipEnabled)accountBody.append(el('p','ax-quota-warning','Akses VIP umum sedang nonaktif.'));
        if(x.limit>policy.globalDaily)accountBody.append(el('p','ax-quota-warning','Kuota mitra di atas batas total harian.'));
        const accountSave=action('Simpan kuota mitra','ax-send');accountSave.onclick=()=>{try{const p={folder:x.folder,day:data.day,enabled:enabled.checked,daily:number(daily,'Kuota khusus',true),bonus:number(bonus,'Tambahan hari ini'),expected:x.config};if(!confirm('Simpan kuota '+x.name+'?'))return;perform(()=>post('quota-account',p),'Kuota mitra tersimpan.');}catch(e){showError(e.message);}};
        accountBody.append(accountSave);
        const chatBox=el('section','ax-quota-section');accountBody.append(chatBox);
        chatBox.append(el('h4','','Kuota percakapan mitra'),el('p','ax-note','Memuat…'));
        void (async()=>{try{
          const cfg=await visualFetch('chat-vip',role,token,{},x.folder);
          if(!chatBox.isConnected||selected!==x.folder)return;
          chatBox.replaceChildren(el('h4','','Kuota percakapan mitra'));
          const active=field(chatBox,'Aktifkan percakapan mitra','checkbox',cfg.enabled),limit=field(chatBox,'Kuota khusus chat/hari','number',cfg.daily,true);
          limit.max='100000';const save=action('Simpan kuota chat','ax-send'),note=el('p','ax-note','Kosongkan untuk mengikuti default VIP.');
          save.onclick=async()=>{try{save.disabled=true;await visualFetch('chat-vip',role,token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:active.checked,daily:number(limit,'Kuota chat',true),expected:cfg})},x.folder);renderAccount();}catch(e){note.textContent=e.message;}finally{save.disabled=false;}};
          chatBox.append(note,save);
        }catch(e){if(chatBox.isConnected)chatBox.append(el('p','ax-note',e.message));}})();
        const req=x.request;
        if(req){
          const review=el('div','ax-quota-review');review.append(el('h4','','Permintaan tambahan'));
          review.append(el('p','',req.status==='pending'?'Meminta '+format(req.amount)+' gambar.':req.status==='approved'?'Disetujui: '+format(req.granted)+' gambar '+(req.mode==='permanent'?'per hari.':'hari ini.'):'Ditolak.'));
          if(req.status==='pending'){
            const amount=field(review,'Jumlah disetujui','number',req.amount);
            const decide=(decision)=>{try{const n=decision==='deny'?0:number(amount,'Jumlah disetujui');if(decision!=='deny'&&!n)throw Error('Jumlah persetujuan minimal 1.');if(!confirm(decision==='deny'?'Tolak permintaan ini?':'Setujui tambahan '+format(n)+' gambar '+(decision==='permanent'?'per hari?':'hari ini?')))return;perform(()=>post('quota-decision',{folder:x.folder,id:req.id,decision,amount:n}),'Keputusan tersimpan.');}catch(e){showError(e.message);}};
            const actions=el('div','ax-quota-actions');
            for(const [label,decision] of [['Setujui hari ini','temporary'],['Setujui permanen','permanent'],['Tolak','deny']]){const btn=action(label,decision==='deny'?'ax-secondary':'ax-send');btn.onclick=()=>decide(decision);actions.append(btn);}
            review.append(actions,el('p','ax-note','Persetujuan menambah kuota akun, bukan menaikkan batas total secara otomatis.'));
          }
          accountBody.append(review);
        }
      }
      updatePicker();renderAccount();
      body.append(panel);
    }
    async function renderChatPolicy(){
      chatSection.replaceChildren(el('h4','','Kuota percakapan'),el('p','ax-note','Memuat…'));
      try{
        const data=await visualFetch('chat-policy',role,token);if(!d.open)return;
        chatSection.replaceChildren(el('h4','','Kuota percakapan'),el('p','ax-note','Terpakai '+format(data.used)+' / '+format(data.limit)+' · Sisa '+format(data.remaining)+' · Reset 00.00 WIB.'));
        if(role!=='admin')return;
        const p=data.policy;
        chatSection.append(el('p','ax-note','Total diterima: '+format(data.total)+' / '+format(p.globalDaily)+' · Panggilan AI dicoba: '+format(data.providerUsed)+' / '+format(p.providerDaily)));
        const fields={};
        chatSection.append(el('h4','','AINEX Commerce Agent'));
        for(const [key,label] of [['commerceAgentEnabled','Aktifkan fitur agent ImamStore'],['commerceAgentCartEnabled','Izinkan usulan tambah ke keranjang'],['commerceAgentBundleEnabled','Paket kurasi CMS'],['commerceAgentNavigationEnabled','Navigasi dan bantuan transaksi']]){
          fields[key]=field(chatSection,label,'checkbox',p[key]===true);
        }
        chatSection.append(el('p','ax-note','Permintaan agent hari ini: '+format(data.stats?.commerce_agent_requests||0)+' · Usulan keranjang: '+format(data.stats?.commerce_agent_proposals||0)+' (bukan transaksi selesai).'));
        for(const [key,label] of [['public','Web utama'],['commerce','ImamStore'],['admin','Admin'],['vip','VIP']]){
          chatSection.append(el('p','ax-note',label+' · '+format(data.channels[key])+' percakapan hari ini'));
          fields[key+'Enabled']=field(chatSection,'Aktifkan '+label,'checkbox',p[key+'Enabled']);
          fields[key+'Daily']=field(chatSection,(key==='vip'?'Per mitra ':key==='admin'?'Per admin ':'Total kanal ')+label+' / hari','number',p[key+'Daily']);
        }
        for(const [key,label] of [['visitorDaily','Per pengunjung publik / hari'],['globalDaily','Total percakapan harian'],['providerDaily','Total panggilan model harian'],['rounds','Maks. panggilan model / pesan (1–6)'],['adminRequestReserve','Cadangan permintaan global Admin'],['vipRequestReserve','Cadangan permintaan global VIP'],['adminReserve','Cadangan panggilan model Admin'],['vipReserve','Cadangan panggilan model VIP'],['tokenDaily','Batas estimasi token harian (0 = nonaktif)'],['costMicrosDaily','Batas estimasi biaya harian (mikro USD; 0 = nonaktif)'],['rateMicrosPerMillion','Tarif asumsi mikro USD per sejuta token']])fields[key]=field(chatSection,label,'number',p[key]);
        for(const [key,input] of Object.entries(fields))if(input.type==='number'){input.max=key==='rounds'?'6':['tokenDaily','costMicrosDaily','rateMicrosPerMillion'].includes(key)?'1000000000':'100000';if(key==='rounds')input.min='1';}
        chatSection.append(el('p','ax-note','Token dilaporkan: '+format(data.stats?.token_actual||0)+' · Estimasi reservasi token: '+format(data.stats?.token_reserved||0)+' · Estimasi reservasi biaya: USD '+((data.stats?.cost_reserved||0)/1000000).toFixed(4)));
        for(const key of ['public','commerce','admin','vip'])chatSection.append(el('p','ax-note',key+': '+format(data.stats?.['provider_'+key]||0)+' panggilan, '+format(data.stats?.['token_actual_'+key]||0)+' token dilaporkan · '+format(data.stats?.['unresolved_'+key]||0)+' belum terselesaikan / '+format(data.stats?.['outcome_'+key]||0)+' tercatat'));
        chatSection.append(el('p','ax-note','Cadangan permintaan dan panggilan model terpisah. Jumlah cadangan setiap jenis tidak boleh melebihi batas global jenis tersebut; cadangan tidak menambah kuota pribadi. 0 berarti tidak ada cadangan. 1 USD = 1.000.000 mikro USD. Tarif diisi admin berdasarkan tarif tertinggi model yang digunakan. Estimasi reservasi bukan tagihan aktual dan tidak mencakup biaya gambar, web tool, Netlify atau Firebase.'));
        const status=el('p','ax-quota-notice'),save=action('Simpan kuota percakapan','ax-send');status.setAttribute('role','status');
        save.onclick=async()=>{try{const policy={};for(const [key,input] of Object.entries(fields))policy[key]=input.type==='checkbox'?input.checked:number(input,key);if(!confirm('Simpan pengaturan percakapan semua kanal?'))return;save.disabled=true;await post('chat-policy',{policy,expected:p});await renderChatPolicy();if(d.open)chatSection.append(el('p','ax-quota-notice','Pengaturan percakapan tersimpan.'));}catch(e){status.textContent=e.message;status.dataset.error='1';}finally{save.disabled=false;}};
        chatSection.append(status,save);
      }catch(e){if(d.open){chatSection.replaceChildren(el('h4','','Kuota percakapan'),el('p','ax-quota-warning',e.message));const retry=action('Muat ulang kuota percakapan');retry.onclick=renderChatPolicy;chatSection.append(retry);}}
    }
    // The existing image policy dialog and searchable VIP picker are unchanged.
    void renderChatPolicy();
    try{const result=await visualFetch('policy',role,token);if(d.open)render(result);}
    catch(e){if(d.open){body.replaceChildren(notice);showError(e.message);const retry=action('Muat ulang');retry.onclick=()=>perform(()=>visualFetch('policy',role,token),'Kuota diperbarui.');body.append(retry);}}
  }
  // R77: renders only structured plans emitted by our deterministic commerce router.
  function renderCommerceAction(plan,root,storeUid,askBundle){
    if(location.hostname!=='store.imamsales.com'||!plan||typeof plan!=='object')return null;
    const card=el('section','ax-catalog-answer'),status=el('p','ax-note');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const validTime=()=>Number.isFinite(plan.expiresAt)&&plan.expiresAt>Date.now()&&plan.expiresAt<=Date.now()+125000;
    const sameIdentity=()=>(window.firebase?.auth?.()?.currentUser?.uid||'guest')===storeUid;
    const notify=t=>{status.textContent=t;};
    const button=(label,fn)=>{const b=el('button','ax-secondary',label);b.type='button';b.onclick=e=>{if(!e.isTrusted||b.disabled)return;if(!sameIdentity()){notify('Sesi berubah. Mulai percakapan baru.');return;}if(!validTime()){notify('Pilihan kedaluwarsa. Minta AINEX memeriksa kembali.');return;}fn(b);};return b;};
    const go=(kind)=>{
      const next=kind==='open_orders'?window.nexaiOpenOrders:window.imamstoreCartBridge?.openCart;
      if(typeof next!=='function'){notify('Menu belum siap. Gunakan navigasi ImamStore.');return;}
      try{root.closest('dialog')?.close();next();if(kind==='open_vouchers')window.imamstoreV43?.openVoucher?.();if(kind==='open_checkout')document.getElementById('s5Checkout')?.click();}catch{notify('Menu belum berhasil dibuka.');}
    };
    if(['open_cart','open_orders','open_vouchers','open_checkout'].includes(plan.kind)){
      const kind=plan.kind,label=kind==='open_orders'?'Buka pesanan':kind==='open_vouchers'?'Buka voucher':kind==='open_checkout'?'Lanjut ke checkout':'Buka keranjang';
      if(kind!=='open_orders'){
        try{const lines=window.imamstoreCartBridge?.getLines?.();if(Array.isArray(lines)){
          card.append(el('p','',lines.length?'Keranjang: '+lines.length+' jenis produk':'Keranjang masih kosong.'));
          const cart=window.imamstoreV43?.cartTotals?.();
          if(Number.isSafeInteger(cart?.subtotal)&&cart.subtotal>=0)card.append(el('small','ax-note','Subtotal pilihan saat ini: Rp '+cart.subtotal.toLocaleString('id-ID')+' (belum termasuk ongkir).'));
        }}catch{}
      }
      card.append(button(label,()=>go(kind)),status);return card;
    }
    if(plan.kind==='bundle_vehicle_choice'){
      if(typeof askBundle!=='function'||typeof plan.sku!=='string'||!/^[A-Za-z0-9][A-Za-z0-9 ._+/-]{1,80}$/.test(plan.sku)||(plan.budget!==null&&(!Number.isSafeInteger(plan.budget)||plan.budget<=0||plan.budget>1e9)))return null;
      const actions=el('div','ax-bundle-vehicle-actions');
      for(const [kind,label] of [['motor','Motor'],['mobil','Mobil']]){
        const cmd='Paket '+plan.sku+' untuk '+kind+(plan.budget?' budget Rp '+plan.budget.toLocaleString('id-ID'):'');
        actions.append(button(label,()=>{if(root.contains(card)&&card.isConnected)askBundle(cmd);}));
      }
      card.append(actions,status);return card;
    }
    if(plan.kind!=='cart_proposal'||!Array.isArray(plan.groups)||plan.groups.length<1||plan.groups.length>4)return null;
    const idOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
    const validLine=x=>x&&idOK(x.id)&&idOK(x.variantId)&&typeof x.name==='string'&&typeof x.variant==='string'&&Number.isSafeInteger(x.qty)&&x.qty>=1&&x.qty<=20&&Number.isSafeInteger(x.price)&&x.price>0;
    const groups=plan.groups;if(groups.some(g=>!Array.isArray(g)||!g.length||g.length>24||g.some(x=>!validLine(x)||x.id!==g[0].id))||new Set(groups.map(g=>g[0].id)).size!==groups.length)return null;
    if(plan.budget!==null&&(!Number.isSafeInteger(plan.budget)||plan.budget<=0))return null;
    const optional=groups.length>1&&plan.bundle?.optional===true, money=n=>'Rp '+n.toLocaleString('id-ID'),controls=[],summary=el('strong','ax-catalog-price'),budgetNote=el('small','ax-cart-budget'),selectionNote=el('small','ax-catalog-note'),picker=el('div','ax-cart-picker');
    const review=el('section','ax-cart-review'),details=el('div','ax-cart-review-lines'),reviewTotal=el('strong','ax-catalog-price');
    const reviewTitle=el('h3','ax-catalog-title','Konfirmasi keranjang');
    reviewTitle.tabIndex=-1;
    review.hidden=true;
    let pending=null,submitting=false;
    const terminal=()=>!!(plan.consumed||plan.uncertain);
    const variantLabel=x=>x.variantId==='default'&&/^(?:default|standard|standar)$/i.test(x.variant.trim())?'':(/^default$/i.test(x.variant.trim())?'':x.variant);
    const media=Array.isArray(plan.media)?plan.media.slice(0,4):[];
    const photoFor=id=>{
      const raw=media.find(x=>x?.id===id)?.photo;
      try{const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||!['imamsales.com','www.imamsales.com','store.imamsales.com'].includes(u.hostname)||(u.port&&u.port!=='443')||u.href.length>4096)return null;
        const im=el('img','ax-bundle-photo');im.alt='';im.loading='lazy';im.decoding='async';im.referrerPolicy='no-referrer';im.draggable=false;im.onerror=()=>{im.hidden=true;};im.src=u.href;return im;
      }catch{return null;}
    };
    picker.append(el('h3','ax-catalog-title',groups.length>1?'Susun paket Anda':'Pilih produk'));
    groups.forEach((group,i)=>{
      const first=group[0],field=el('section','ax-bundle-item'),head=el('div','ax-bundle-item-head'),info=el('div','ax-bundle-item-info'),meta=el('small','ax-cart-review-meta'),label=el('strong','ax-cart-product-name',first.name);
      if(groups.length>1){
        if(i===0)info.append(el('small','ax-bundle-role','Produk utama'));
        else {
          const app=media.find(x=>x?.id===first.id)?.application;
          info.append(el('small','ax-bundle-role',app==='motor'?'Pelengkap motor':app==='mobil'?'Pelengkap mobil':'Pelengkap · periksa kecocokan'));
        }
      }
      const itemPhoto=photoFor(first.id);if(itemPhoto)head.append(itemPhoto);
      meta.textContent=first.qty+' unit';info.append(label,meta);head.append(info);field.append(head);
      let check=null,select=null;
      if(optional&&i>0){
        const ckLabel=el('label','ax-bundle-pick'),ck=el('input');ck.type='checkbox';ck.checked=false;
        ck.setAttribute('aria-label','Pilih '+first.name);ckLabel.append(ck,el('span','','Pilih pelengkap'));field.append(ckLabel);check=ck;
      }
      if(group.length>1){
        select=el('select','ax-secondary ax-cart-variant');
        select.setAttribute('aria-label','Pilih varian '+first.name);
        const placeholder=el('option','','Pilih varian');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;select.append(placeholder);
        for(const [j,o] of group.entries()){const opt=el('option','',(variantLabel(o)||'Standar')+' — '+money(o.price));opt.value=String(j);select.append(opt);}
        select.value='';field.append(select);
      }else{
        const v=variantLabel(first);if(v)meta.textContent=v+' · '+first.qty+' unit';
      }
      const foot=el('div','ax-bundle-item-foot'),price=el('strong','ax-catalog-price');
      const link=el('a','ax-bundle-detail','Lihat detail');link.href='https://store.imamsales.com/?product='+encodeURIComponent(first.id);
      foot.append(price,link);field.append(foot);picker.append(field);
      controls.push({group,check,select,price});
    });
    const selected=c=>!c.check||c.check.checked;
    const chosen=()=>controls.filter(selected).map(c=>c.select?(c.select.value===''?null:c.group[Number(c.select.value)]):c.group[0]);
    const lockControls=locked=>{
      for(const c of controls){
        if(c.check)c.check.disabled=locked;
        if(c.select)c.select.disabled=locked||!selected(c);
      }
    };
    const total=lines=>lines.reduce((n,o)=>n+o.price*o.qty,0);
    const usable=lines=>lines.length>=(groups.length>1?2:1)&&lines.every(Boolean)&&Number.isSafeInteger(total(lines))&&(plan.budget===null||total(lines)<=plan.budget);
    const focus=(node)=>{try{node.focus({preventScroll:true});node.scrollIntoView({block:'nearest',inline:'nearest'});}catch{}};
    const ready=()=>{
      const bridge=window.imamstoreCartBridge,cat=window.imamstoreDeepLinkCatalogState;
      if(bridge?.ainexVerifiedCart!==true||cat?.phase!=='cms'||cat.fromCache!==false){notify('Katalog terbaru belum siap. Perbarui halaman sebelum menambah produk.');return null;}
      return bridge;
    };
    const livePlan=(bridge,lines)=>{
      const engine=window.imamstoreUnifiedPrice,identity=window.imamstoreVariantIdentity;
      const clean=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
      const rev=[];
      for(const x of lines){
        const p=bridge.getProduct?.(x.id),v=p&&identity?.resolve(p,{variantId:x.variantId});
        const q=v&&engine?.variantQuote?.(p,{variantId:v.variantId});
        if(!p||!v||!q?.verified||q.price!==x.price||clean(p.nama??p.name??p.title)!==clean(x.name)||(v.variantId!=='default'&&clean(v.name)!==clean(x.variant)))return null;
        const current=engine.productRevision(p,v.record),initial=initialRevision.get(x.id+'|'+x.variantId);
        if(initial&&initial!==current)return null;rev.push(current);
      }
      return JSON.stringify(rev);
    };
    const initialRevision=new Map(groups.flat().map(x=>{const p=window.imamstoreCartBridge?.getProduct?.(x.id),v=p&&window.imamstoreVariantIdentity?.resolve(p,{variantId:x.variantId});return [x.id+'|'+x.variantId,p&&v?window.imamstoreUnifiedPrice?.productRevision?.(p,v.record):null]}));
    let reviewedRevision=null;
    const open=button('Tinjau & tambah ke keranjang',()=>{
      if(terminal()||pending||submitting)return;
      const lines=chosen();
      if(!usable(lines)){notify('Lengkapi pilihan produk sesuai anggaran terlebih dahulu.');return;}
      const bridge=ready();if(!bridge)return;
      reviewedRevision=livePlan(bridge,lines);
      if(!reviewedRevision){notify('Informasi produk berubah. Minta AINEX memeriksa kembali.');return;}
      pending=lines.map(x=>Object.freeze({...x}));
      details.replaceChildren();
      for(const x of pending){
        const item=el('div','ax-cart-review-item'),description=el('div','ax-cart-review-description');
        description.append(el('strong','ax-cart-product-name',x.name),el('span','ax-cart-review-meta',(variantLabel(x)?variantLabel(x)+' · ':'')+x.qty+' unit'));
        item.append(description,el('strong','ax-cart-line-price',money(x.price*x.qty)));details.append(item);
      }
      reviewTotal.textContent=money(total(pending));
      notify('');picker.hidden=true;review.hidden=false;cartLink.hidden=true;
      lockControls(true);confirm.disabled=false;cancel.disabled=false;
      focus(reviewTitle);
    });
    open.classList.add('ax-cart-open');
    const closeReview=()=>{
      pending=null;review.hidden=true;picker.hidden=false;cartLink.hidden=false;
      lockControls(terminal());refresh();
    };
    const cancel=el('button','ax-secondary','Batal');cancel.type='button';
    cancel.onclick=e=>{
      if(!e.isTrusted||submitting||!pending)return;
      closeReview();notify('');focus(open);
    };
    const confirm=el('button','ax-send','Tambah ke keranjang');confirm.type='button';
    confirm.onclick=e=>{
      if(!e.isTrusted||confirm.disabled||submitting||!pending||terminal()||review.hidden||!root.contains(card)||!card.isConnected)return;
      if(!sameIdentity()||!validTime()){closeReview();notify('Sesi atau pilihan sudah tidak berlaku. Minta AINEX memeriksa kembali.');return;}
      const lines=pending,now=chosen();
      if(!usable(lines)||now.length!==lines.length||now.some((x,i)=>!x||x.id!==lines[i].id||x.variantId!==lines[i].variantId||x.variant!==lines[i].variant||x.price!==lines[i].price||x.qty!==lines[i].qty)){
        closeReview();notify('Pilihan berubah. Periksa kembali produk.');return;
      }
      const bridge=ready();if(!bridge)return;
      if(livePlan(bridge,lines)!==reviewedRevision){closeReview();notify('Informasi produk berubah. Minta AINEX memeriksa kembali.');return;}
      // Only this explicit second click can perform the existing verified native cart write.
      submitting=true;confirm.disabled=true;cancel.disabled=true;let result;
      try{
        result=lines.length===1?bridge.addProduct(lines[0].id,lines[0].variant,lines[0].qty,lines[0].price,lines[0].variantId):bridge.addProducts(lines.map(x=>({id:x.id,variant:x.variant,variantId:x.variantId,qty:x.qty,expectedPrice:x.price})));
      }catch{}
      submitting=false;
      if(result?.ok!==true){
        if(result?.ok!==false){
          plan.uncertain=true;closeReview();notify('Hasil belum dapat dipastikan. Periksa keranjang sebelum menambahkan lagi.');focus(cartLink);return;
        }
        confirm.disabled=false;cancel.disabled=false;notify('Belum ditambahkan. '+(result?.message||'Periksa kembali harga, stok, dan varian.'));return;
      }
      plan.consumed=true;closeReview();
      notify('Berhasil masuk keranjang. Pesanan belum dibuat.');
      try{window.imamstoreRefreshCartBadge?.();window.imamstoreV43?.sync?.();document.dispatchEvent(new Event('nine:cartchange'));}catch{}
      focus(cartLink);
    };
    const refresh=()=>{
      const lines=chosen(),complete=lines.every(Boolean),subtotal=complete?total(lines):null;
      const safe=Number.isSafeInteger(subtotal),within=plan.budget===null||safe&&subtotal<=plan.budget;
      summary.textContent=complete&&safe?'Estimasi subtotal '+money(subtotal):'Pilih varian untuk melihat subtotal';
      budgetNote.hidden=plan.budget===null;
      budgetNote.textContent=plan.budget===null?'':!safe?'Batas anggaran '+money(plan.budget):within?'Sisa anggaran '+money(plan.budget-subtotal):'Melebihi anggaran '+money(subtotal-plan.budget);
      budgetNote.classList.toggle('ax-cart-budget-over',!within&&safe);
      selectionNote.textContent=optional&&lines.length<2?'Pilih minimal satu produk pelengkap.':!complete?'Lengkapi varian produk yang dipilih.':!within?'Kurangi pelengkap atau pilih varian lain.':'Harga dan stok akan diperiksa kembali.';
      for(const c of controls){
        const x=c.select&&c.select.value!==''?c.group[Number(c.select.value)]:c.group.length===1?c.group[0]:null;
        const prices=c.group.map(o=>o.price*o.qty),min=Math.min(...prices),max=Math.max(...prices);
        c.price.textContent=x?money(x.price*x.qty):min===max?money(min):money(min)+' – '+money(max);
      }
      lockControls(terminal()||!!pending);
      open.disabled=terminal()||!validTime()||!usable(lines);
      if(terminal())open.textContent=plan.consumed?'✓ Ditambahkan':'Periksa keranjang';
    };
    const cartLink=button('Buka keranjang',()=>go('open_cart'));cartLink.classList.add('ax-cart-link');
    // Opening the cart after a completed or uncertain write remains available even if the proposal expires.
    cartLink.onclick=e=>{if(e.isTrusted&&!submitting&&sameIdentity())go('open_cart');};
    const totals=el('div','ax-cart-review-total'),actions=el('div','ax-cart-review-actions');
    totals.append(el('span','','Subtotal'),reviewTotal);
    actions.append(cancel,confirm);
    review.append(reviewTitle,details,totals,el('small','ax-catalog-note','Belum termasuk ongkir dan potongan voucher.'),actions);
    picker.append(summary,budgetNote,selectionNote,open);
    for(const c of controls){if(c.select)c.select.addEventListener('change',refresh);if(c.check)c.check.addEventListener('change',refresh);}
    refresh();
    card.append(picker,review,status,cartLink);return card;
  }
  function mount(root,role,tokenProvider){
    if(!root)return;
    const commerce=role==='commerce';
    let token;try{token=tokenProvider();}catch{}
    const storeUid=commerce?window.firebase?.auth?.()?.currentUser?.uid||'guest':'';
    const key=role+':'+(commerce?storeUid:(token||''));
    // One memory per current authenticated session; no localStorage, no cross-account context.
    if(!histories.has(key)){histories.clear();histories.set(key,{rows:[],products:[],messages:[],busy:false,lastVisual:null});}
    const state=histories.get(key);
    const binding={};
    const currentStoreIdentity=()=>!commerce||root.__ainexBinding===binding&&(window.firebase?.auth?.()?.currentUser?.uid||'guest')===storeUid;
    function invalidateCommerce(){
      if(root.__ainexBinding!==binding||root.__ainexStoreUid!==storeUid)return;
      const pending=state.controller;state.controller=null;pending?.abort();state.busy=false;
      state.rows=[];state.products=[];state.messages=[];state.lastVisual=null;
      if(histories.get(key)===state)histories.delete(key);
      root.__ainexStoreUid=null;root.__ainexBinding=null;root.replaceChildren();root.closest('dialog')?.close();
      const off=root.__ainexAuthOff;root.__ainexAuthOff=null;off?.();
    }
    if(commerce){
      root.__ainexAuthOff?.();root.__ainexAuthOff=null;root.__ainexStoreUid=storeUid;root.__ainexBinding=binding;
      const off=window.firebase?.auth?.()?.onAuthStateChanged?.(user=>{if((user?.uid||'guest')!==storeUid)invalidateCommerce();});
      if(root.__ainexBinding===binding&&root.__ainexStoreUid===storeUid)root.__ainexAuthOff=off;else{off?.();return;}
    }
    if(state.controller)state.controller.abort();state.controller=null;state.busy=false;state.layoutObserver?.disconnect();
    root.replaceChildren();root.classList.add('ainex-workspace');root.dataset.axRole=role;
    const header=el('div','ax-header'), identity=el('div','ax-identity'), title=el('strong','','AINEX'), sub=el('small','',commerce?'Asisten belanja ImamStore':role==='admin'?'Asisten operasional':'Asisten mitra VIP');
    identity.append(title,sub);const clear=el('button','ax-secondary','Percakapan baru');clear.type='button';header.append(identity,clear);if(commerce){const close=el('button','ax-secondary ax-commerce-close','×');close.type='button';close.setAttribute('aria-label','Tutup AINEX');close.onclick=()=>root.closest('dialog')?.close();header.append(close);}
    const feed=el('div','ax-feed');feed.setAttribute('role','log');feed.setAttribute('aria-live','polite');
    const quick=el('div','ax-quick'), welcome=el('div','ax-welcome');
    welcome.append(el('h3','','Apa yang bisa AINEX bantu?'),el('p','',commerce?'Ceritakan kendaraan, kebutuhan, dan anggaran Anda. AINEX akan mencari katalog resmi, membandingkan pilihan, dan membantu menyiapkan keranjang.':role==='admin'?'Tinjau ringkasan katalog dan dokumen operasional, atau konsultasikan produk dan kendaraan.':'Lihat ringkasan dokumen akun Anda atau konsultasikan produk dan kendaraan.'));
    const suggestions=commerce?['Bantu saya belanja','Carikan lampu biled budget 500 ribu','Bandingkan R9 dan R10','Paket Q5-PRO','Buka keranjang','Status pesanan saya']:role==='admin'?['Ringkasan katalog','Omzet bulan ini','Stok hampir habis','Penggunaan AI hari ini']:['Ringkasan dokumen saya','Pesanan saya bulan ini','Klaim saya yang belum selesai'];
    const visualTools=el('div','ax-visual-tools'),mode=el('select','ax-visual-select'),size=el('select','ax-visual-select'),refNote=el('div','ax-visual-ref');
    mode.setAttribute('aria-label','Mode AINEX');size.setAttribute('aria-label','Ukuran gambar');
    for(const [v,t] of [['','Chat otomatis'],['generate','Buat gambar'],['edit','Edit gambar']]){const o=el('option','',t);o.value=v;mode.append(o);}
    for(const [v,t] of [['square','Persegi'],['portrait','Potret'],['landscape','Landscape']]){const o=el('option','',t);o.value=v;size.append(o);}
    let referenceSku='',referenceJob='';
    const resetRef=()=>{referenceSku='';referenceJob='';refNote.replaceChildren();};
    const chooseRef=(sku,job,label)=>{clearFile();referenceSku=sku||'';referenceJob=job||'';refNote.replaceChildren(el('span','',label));const remove=el('button','ax-copy','Hapus');remove.type='button';remove.onclick=resetRef;refNote.append(remove);mode.value='edit';input.focus();};
    visualTools.append(mode,size);
    if(role==='admin'||role==='vip'){const settings=el('button','ax-secondary ax-quota','Kuota');settings.type='button';settings.setAttribute('aria-label','Kuota gambar');settings.onclick=()=>openVisualPolicy(settings,role,token);visualTools.append(settings);}
    const bar=el('div','ax-composer'), preview=el('div','ax-preview'), input=el('textarea','ax-input'), attach=el('input'), add=el('button','ax-secondary','＋ Foto'), send=el('button','ax-send','Kirim'), stop=el('button','ax-secondary','Hentikan'), info=el('div','ax-note',role==='admin'?'Jangan kirim password atau data pembayaran.':'Jangan kirim password atau informasi pembayaran. Jawaban perlu diperiksa sebelum mengambil keputusan.');
    input.placeholder='Tulis pertanyaan…';input.maxLength=4000;input.rows=2;input.setAttribute('aria-label','Pertanyaan AINEX');attach.type='file';attach.accept='image/jpeg,image/png,image/webp,image/gif';attach.hidden=true;
    [add,send,stop].forEach(b=>b.type='button');stop.hidden=true;
    let file=null, retry=null, attachmentUrl=null;
    function scroll(){
      const last=feed.lastElementChild;
      if(role==='admin'&&last?.classList.contains('ax-visual-result')&&last.offsetHeight>feed.clientHeight){
        feed.scrollTop+=last.getBoundingClientRect().top-feed.getBoundingClientRect().top-10;
      }else feed.scrollTop=feed.scrollHeight;
    }
    function show(msg){const b=el('div','ax-message '+(msg.role==='user'?'ax-user':'ax-bot'));if(msg.visualJob&&msg.image)b.classList.add('ax-visual-result');if(msg.role==='user')b.textContent=msg.text;else{const content=el('div','ax-content');const contactResult=renderContactAnswer(msg.contact);const searchResult=renderSearchAnswer(msg.search);const rendered=renderCatalogAnswer(msg.catalog);if(contactResult){content.append(contactResult);}else if(searchResult){content.append(searchResult);}else if(rendered){content.append(rendered);const sku=msg.catalog?.product?.sku;if(!commerce&&sku&&msg.catalog.product.visual?.main){const ref=el('button','ax-secondary','Gunakan sebagai referensi');ref.type='button';ref.onclick=()=>chooseRef(String(sku),'','Foto katalog: '+msg.catalog.product.name);content.append(ref);}}else {renderText(content,msg.text,commerce);if(commerce&&msg.products)for(const product of msg.products){const card=renderCatalogAnswer({product,route:'product_price'});if(card)content.append(card);}}if(commerce&&msg.commerceAction){const action=renderCommerceAction(msg.commerceAction,root,storeUid,q=>{if(state.busy||!currentStoreIdentity())return false;ask(q,null);return true;});if(action)content.append(action);}
        if(commerce&&msg.commerceSuggest){
          const candidates=[...(Array.isArray(msg.search?.products)?msg.search.products:[]),...(Array.isArray(msg.products)?msg.products:[]),...(msg.catalog?.product?[msg.catalog.product]:[])];
          const codes=[...new Set(candidates.map(p=>p?.sku).filter(s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9 ._+/-]{1,80}$/.test(s)))].slice(0,4);
          for(const sku of codes){const btn=el('button','ax-secondary','Pilih '+sku+' untuk keranjang');btn.type='button';btn.onclick=e=>{if(e.isTrusted&&!state.busy&&currentStoreIdentity()&&root.contains(btn))ask('Tambahkan '+sku+' ke keranjang',null);};content.append(btn);}
        }
        b.append(content);const url=safeUrl(msg.image,true);if(msg.image&&url){const img=el('img','ax-image');img.src=url;img.alt='Gambar hasil AI';img.addEventListener('load',()=>{if(role==='admin'&&feed.lastElementChild===b)scroll();},{once:true});b.append(img);if(msg.visualJob){const badge=el('small','ax-visual-label','Gambar AI • bukan foto resmi produk'),actions=el('div','ax-visual-actions');const view=el('button','ax-secondary','Lihat'),download=el('a','ax-secondary','Unduh'),edit=el('button','ax-secondary','Revisi'),variation=el('button','ax-secondary','Buat variasi');view.type=edit.type=variation.type='button';view.onclick=()=>visualPreview(url);download.href=url;download.download='ainex-'+msg.visualJob+'.jpg';edit.onclick=()=>chooseRef('',msg.visualJob,'Gambar AI sebelumnya');variation.onclick=()=>{chooseRef('',msg.visualJob,'Gambar AI sebelumnya');input.value='Buat variasi visual baru dari gambar ini, pertahankan objek utamanya.';};actions.append(view,download,edit,variation);b.append(badge,actions);}}const copy=el('button','ax-copy','Salin');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(msg.text);copy.textContent='Tersalin';}catch{copy.textContent='Gagal menyalin';}};if(!contactResult&&(role!=='admin'||!msg.visualJob||!msg.image))b.append(copy);if(['LIMIT','LOCKED'].includes(msg.visualCode)){const quota=el('button','ax-copy','Periksa kuota');quota.type='button';quota.onclick=()=>openVisualPolicy(quota,role,token);b.append(quota);}}feed.append(b);return b;}
    function resetFeed(){feed.replaceChildren();if(!state.messages.length)feed.append(welcome);else state.messages.forEach(show);if(role==='admin'||commerce)quick.hidden=state.messages.length>0;scroll();}
    function busy(on){state.busy=on;send.disabled=on;input.disabled=on;add.disabled=on;clear.disabled=on;mode.disabled=on;size.disabled=on;stop.hidden=!on;send.hidden=on;}
    function clearFile(){if(attachmentUrl)window.URL.revokeObjectURL(attachmentUrl);attachmentUrl=null;file=null;attach.value='';preview.replaceChildren();}
    add.onclick=()=>attach.click();attach.onchange=()=>{const f=attach.files[0];clearFile();if(!f)return;resetRef();if(!imageType.test(f.type)||f.size>imageMax){preview.textContent='Pilih JPG, PNG, WebP atau GIF maksimal 4 MB.';return;}file=f;const remove=el('button','ax-copy','Hapus');remove.type='button';remove.onclick=clearFile;attachmentUrl=window.URL.createObjectURL(f);const img=el('img','ax-thumb');img.src=attachmentUrl;img.alt='Pratinjau foto';preview.append(img,el('span','',f.name),remove);};
    clear.onclick=()=>{state.rows=[];state.products=[];state.messages=[];state.workspacePrevious="";state.lastVisual=null;retry=null;clearFile();resetRef();mode.value='';input.value='';resetFeed();};
    async function ask(text,photo,again=false){
      if(!currentStoreIdentity()){invalidateCommerce();return;}if(state.busy||(!text&&!photo))return;let current;try{current=tokenProvider();}catch{}
      if(!commerce&&(!current||current!==token)){preview.textContent='Sesi berubah. Buka kembali AINEX atau masuk kembali.';return;}
      const q=text||'Tolong identifikasi gambar ini.';
      if(!again){state.messages.push({role:'user',text:q+(photo?' [Foto terlampir]':'')});if(state.messages.length>24)state.messages.splice(0,state.messages.length-24);retry={text,photo,mode:mode.value,size:size.value,sku:referenceSku,source:referenceJob||state.lastVisual,job:null};resetFeed();}
      if(!retry)return;
      const attempt=retry;input.value='';clearFile();resetRef();mode.value='';busy(true);
      const pending=el('div','ax-message ax-bot','AINEX sedang menyiapkan jawaban…');feed.append(pending);scroll();
      const controller=new AbortController();state.controller=controller;stop.onclick=()=>controller.abort();
      try{
        const options={token:current,signal:controller.signal,onProgress:x=>{pending.textContent=x;scroll();},onJob:id=>{attempt.job=id;}};
        let result;
        if(attempt.job)result=await resumeVisual(role,current,attempt.job,options);
        else{
          const form=new FormData();form.set('audience',role);if(commerce)form.set('commerceAgentVersion','R77.2');form.set('message',q);if(state.workspacePrevious)form.set('workspacePrevious',state.workspacePrevious);form.set('memory',JSON.stringify(memory(state.rows)));form.set('productMemory',JSON.stringify(state.products.slice(-6)));form.set('clientTime',new Date().toISOString());form.set('clientTimezone',Intl.DateTimeFormat().resolvedOptions().timeZone||'');if(photo)form.set('image',photo);
          form.set('visualMode',attempt.mode||'');form.set('visualSize',attempt.size||'square');if(attempt.sku)form.set('referenceSku',attempt.sku);if(attempt.source)form.set('sourceJob',attempt.source);
          if(role==='admin'&&!photo&&/\b(laba|profit|keuntungan|margin|modal produk)\b/i.test(q+' '+(state.workspacePrevious||''))){
            try{const user=window.firebase?.auth?.()?.currentUser;if(user&&!user.isAnonymous)form.set('workspaceProof',await user.getIdToken());}catch{}
          }
          result=await request(form,options);
        }
        if(state.controller!==controller)return;
        if(!currentStoreIdentity()){invalidateCommerce();return;}
        state.workspacePrevious=String(result.route||'').startsWith('workspace:')?clipped(result.workspaceQuestion||q,500):'';
        if(state.workspacePrevious){state.rows=[];state.products=[];}
        if(!String(result.route||'').startsWith('workspace:')&&!String(result.route||'').startsWith('visual_'))state.rows=memory([...(String(result.route||'').startsWith('store_photo_')?[]:state.rows),{role:'user',content:photo?'Foto produk baru; pilih kode yang ingin ditanyakan.':q},{role:'assistant',content:result.reply}]);
        if(result.state&&Object.prototype.hasOwnProperty.call(result.state,"activeProduct")&&result.state.activeProduct===null)state.products=[];
        const active=result.state?.activeProduct;if(active)state.products=[...state.products,{sku:clipped(active.sku,120),name:clipped(active.name||active.nama,180)}].slice(-6);
        const msg={role:"assistant",text:result.reply,commerceAction:commerce?result.commerceAction:null,commerceSuggest:commerce&&result.commerceSuggest===true,contact:result.contact?{route:result.route,contact:result.contact}:null,search:result.search?{route:result.route,search:result.search,products:result.products}:null,products:commerce&&Array.isArray(result.products)?result.products.slice(0,4):null,catalog:result.product?{product:result.product,route:result.route}:null,image:result.image||null,visualJob:result.visualJob||null,visualCode:result.visualCode||null};
        if(msg.visualJob){state.lastVisual=msg.visualJob;const older=state.messages.filter(x=>x.visualJob&&x.image);if(older.length>=4)for(const x of older.slice(0,older.length-3))x.image=null;}
        state.messages.push(msg);retry=null;pending.remove();resetFeed();
      }catch(err){if(state.controller!==controller)return;if(!currentStoreIdentity()){invalidateCommerce();return;}pending.replaceChildren(el('span','',err.message||'Silakan coba lagi.'));const button=el('button','ax-copy',attempt.job?'Periksa hasil kembali':'Coba lagi');button.type='button';button.onclick=()=>{if(!retry)return;pending.remove();ask(retry.text,retry.photo,true);};pending.append(button);if(err.visualCode==='LIMIT'||err.visualCode==='LOCKED'){const quota=el('button','ax-copy','Periksa kuota');quota.type='button';quota.onclick=()=>openVisualPolicy(quota,role,current);pending.append(quota);}}
      finally{if(state.controller===controller){state.controller=null;busy(false);scroll();}}
    }
    send.onclick=()=>ask(input.value.trim(),file);input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click();}};
    for(const s of suggestions){const b=el('button','ax-chip',s);b.type='button';b.onclick=()=>ask(s,null);quick.append(b);}
    bar.append(add,input,send,stop,attach);root.append(header,feed,quick);if(!commerce)root.append(visualTools,refNote);root.append(preview,bar,info);
    if(role==='admin'&&window.ResizeObserver){
      const updateFeedHeight=()=>{if(feed.clientHeight>0)root.style.setProperty('--ax-feed-height',feed.clientHeight+'px');};
      state.layoutObserver=new ResizeObserver(updateFeedHeight);state.layoutObserver.observe(feed);updateFeedHeight();
    }
    resetFeed();
  }
  function initCommerce(){
    const launch=document.getElementById('imamstoreAinexOpen'),dialog=document.getElementById('imamstoreAinexDialog'),root=document.getElementById('imamstoreAinexWorkspace');
    if(!launch||!dialog||!root||typeof dialog.showModal!=='function')return;
    launch.addEventListener('click',()=>{
      if(dialog.open)return;
      const uid=window.firebase?.auth?.()?.currentUser?.uid||'guest';
      if(root.__ainexStoreUid!==uid||!root.firstElementChild||!root.__ainexAuthOff)mount(root,'commerce',()=>null);
      if(!root.firstElementChild||root.__ainexStoreUid!==(window.firebase?.auth?.()?.currentUser?.uid||'guest'))return;
      dialog.showModal();launch.setAttribute('aria-expanded','true');
    });
    dialog.addEventListener('close',()=>{launch.setAttribute('aria-expanded','false');launch.focus({preventScroll:true});});
    dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
    launch.hidden=false;
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initCommerce,{once:true});else initCommerce();
  window.AinexR71={request,cleanHTML,memory,mount,safeUrl,renderCatalogAnswer,renderSearchAnswer,renderContactAnswer,formatContactPhone};
})();
