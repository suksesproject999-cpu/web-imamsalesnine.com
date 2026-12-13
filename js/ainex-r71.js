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
  function cleanHTML(html) {
    const t=document.createElement('template');t.innerHTML=String(html||'');
    const tags=new Set('A B BLOCKQUOTE BR CODE DIV DL DT DD EM H1 H2 H3 H4 H5 H6 HR I IMG LI OL P PRE SMALL SPAN STRONG TABLE TBODY TD TH THEAD TR UL SECTION FIGURE FIGCAPTION BUTTON'.split(' '));
    for(const el of [...t.content.querySelectorAll('*')]){
      if(!tags.has(el.tagName)){if(/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|FORM|INPUT|TEMPLATE)$/.test(el.tagName))el.remove();else el.replaceWith(...el.childNodes);continue;}
      for(const a of [...el.attributes]){
        const k=a.name.toLowerCase();
        if(k==='href'||k==='src'){const url=safeUrl(a.value,k==='src'&&el.tagName==='IMG');if(!url)el.removeAttribute(k);else el.setAttribute(k,url);}
        else if(!/^(class|id|title|alt|role|aria-[a-z-]+|data-[a-z0-9-]+|loading|colspan|rowspan|type|target|rel|width|height)$/.test(k))el.removeAttribute(k);
      }
      if(el.tagName==='A'){el.target='_blank';el.rel='noopener noreferrer';}
      if(el.tagName==='BUTTON')el.type='button';
    }return t.innerHTML;
  }
  function renderText(target,reply){
    // Markdown parser is optional; text fallback is deliberately inert.
    if(window.marked?.parse)target.innerHTML=cleanHTML(window.marked.parse(String(reply||'')));
    else {target.style.whiteSpace="pre-wrap";target.textContent=String(reply||'');}
  }
  async function request(form,{token,signal}={}){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
    const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    try{
      const res=await fetch('/.netlify/functions/chat',{method:'POST',body:form,headers:token?{Authorization:'Bearer '+token}:{},signal:controller.signal,cache:'no-store'});
      let data;try{data=await res.json();}catch{throw new Error('Respons layanan belum tersedia.');}
      if(!res.ok)throw new Error(res.status===401?'Sesi berakhir. Silakan masuk kembali.':res.status===413?'Pesan atau gambar terlalu besar.':res.status===429?'Terlalu banyak permintaan. Coba lagi sebentar.':'Layanan belum tersedia. Silakan coba lagi.');
      if(typeof data.reply!=='string')throw new Error('Jawaban belum tersedia.');
      return data;
    }catch(err){if(controller.signal.aborted)throw new Error('Permintaan dihentikan atau melewati batas waktu.');throw err;}
    finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  function el(tag,cls,txt){const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x;}
  const catalogRoutes=new Set(['product_price','product_stock','product_variant','product_photo','product_gallery','product_photo_spec','product_spec','product_detail','product_full','catalog_page','product_features','product_description']);
  function renderCatalogAnswer(data){
    const p=data?.product,route=data?.route;if(!p||!catalogRoutes.has(route))return null;
    const card=el('section','ax-catalog-answer'),title=el('h3','ax-catalog-title',typeof p.name==='string'?p.name:'Produk Nine');card.append(title);
    function section(label){const x=el('div','ax-catalog-section');x.append(el('strong','ax-catalog-label',label));card.append(x);return x;}
    function row(label,value){if(typeof value==='string'&&value.trim()){const x=section(label);x.append(el('p','',value));}}
    function link(parent,url,label){const href=safeUrl(url);if(!href)return;const a=el('a','ax-catalog-link',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}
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
    if(p.store_url)link(card,p.store_url,'Lihat produk di ImamStore');
    return card;
  }
  // Works for both DOM-rendered workspace and sanitized HTML on public web.
  document.addEventListener('error',event=>{const img=event.target;if(!img?.classList?.contains('ax-catalog-photo'))return;let urls=[];try{urls=JSON.parse(img.getAttribute('data-ax-fallback')||'[]');}catch{}const next=urls.shift();if(next&&safeUrl(next,true)){img.setAttribute('data-ax-fallback',JSON.stringify(urls));img.src=next;}else img.replaceWith(el('p','ax-catalog-note','Foto tidak dapat dimuat. Buka produk di ImamStore.'));},true);
  function mount(root,role,tokenProvider){
    if(!root)return;
    let token;try{token=tokenProvider();}catch{}
    const key=role+':'+(token||'');
    // One memory per current authenticated session; no localStorage, no cross-account context.
    if(!histories.has(key)){histories.clear();histories.set(key,{rows:[],products:[],messages:[],busy:false});}
    const state=histories.get(key);
    if(state.controller)state.controller.abort();state.controller=null;state.busy=false;
    root.replaceChildren();root.classList.add('ainex-workspace');
    const header=el('div','ax-header'), identity=el('div','ax-identity'), title=el('strong','','AINEX'), sub=el('small','',role==='admin'?'Asisten operasional':'Asisten mitra VIP');
    identity.append(title,sub);const clear=el('button','ax-secondary','Percakapan baru');clear.type='button';header.append(identity,clear);
    const feed=el('div','ax-feed');feed.setAttribute('role','log');feed.setAttribute('aria-live','polite');
    const quick=el('div','ax-quick'), welcome=el('div','ax-welcome');
    welcome.append(el('h3','','Apa yang bisa AINEX bantu?'),el('p','',role==='admin'?'Tinjau ringkasan katalog dan dokumen operasional, atau konsultasikan produk dan kendaraan.':'Lihat ringkasan dokumen akun Anda atau konsultasikan produk dan kendaraan.'));
    const suggestions=role==='admin'?['Ringkasan katalog','Ringkasan dokumen','Rekomendasi lampu Honda Vario 125']:['Ringkasan dokumen saya','Spesifikasi produk Z2','Rekomendasi lampu Honda Vario 125'];
    const bar=el('div','ax-composer'), preview=el('div','ax-preview'), input=el('textarea','ax-input'), attach=el('input'), add=el('button','ax-secondary','＋ Foto'), send=el('button','ax-send','Kirim'), stop=el('button','ax-secondary','Hentikan'), info=el('div','ax-note','Jangan kirim password atau informasi pembayaran. Jawaban perlu diperiksa sebelum mengambil keputusan.');
    input.placeholder='Tulis pertanyaan…';input.maxLength=4000;input.rows=2;input.setAttribute('aria-label','Pertanyaan AINEX');attach.type='file';attach.accept='image/jpeg,image/png,image/webp,image/gif';attach.hidden=true;
    [add,send,stop].forEach(b=>b.type='button');stop.hidden=true;
    let file=null, retry=null, attachmentUrl=null;
    function scroll(){feed.scrollTop=feed.scrollHeight;}
    function show(msg){const b=el('div','ax-message '+(msg.role==='user'?'ax-user':'ax-bot'));if(msg.role==='user')b.textContent=msg.text;else{const content=el('div','ax-content');const rendered=renderCatalogAnswer(msg.catalog);if(rendered)content.append(rendered);else renderText(content,msg.text);b.append(content);const url=safeUrl(msg.image,true);if(msg.image&&url){const img=el('img','ax-image');img.src=url;img.alt='Gambar AINEX';b.append(img);}const copy=el('button','ax-copy','Salin');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(msg.text);copy.textContent='Tersalin';}catch{copy.textContent='Gagal menyalin';}};b.append(copy);}feed.append(b);return b;}
    function resetFeed(){feed.replaceChildren();if(!state.messages.length)feed.append(welcome);else state.messages.forEach(show);scroll();}
    function busy(on){state.busy=on;send.disabled=on;input.disabled=on;add.disabled=on;clear.disabled=on;stop.hidden=!on;send.hidden=on;}
    function clearFile(){if(attachmentUrl)window.URL.revokeObjectURL(attachmentUrl);attachmentUrl=null;file=null;attach.value='';preview.replaceChildren();}
    add.onclick=()=>attach.click();attach.onchange=()=>{const f=attach.files[0];clearFile();if(!f)return;if(!imageType.test(f.type)||f.size>imageMax){preview.textContent='Pilih JPG, PNG, WebP atau GIF maksimal 4 MB.';return;}file=f;const remove=el('button','ax-copy','Hapus');remove.type='button';remove.onclick=clearFile;attachmentUrl=window.URL.createObjectURL(f);const img=el('img','ax-thumb');img.src=attachmentUrl;img.alt='Pratinjau foto';preview.append(img,el('span','',f.name),remove);};
    clear.onclick=()=>{state.rows=[];state.products=[];state.messages=[];retry=null;clearFile();input.value='';resetFeed();};
    async function ask(text,photo,again=false){
      if(state.busy||(!text&&!photo))return;let current;try{current=tokenProvider();}catch{}
      if(!current||current!==token){preview.textContent='Sesi berubah. Buka kembali AINEX atau masuk kembali.';return;}
      const q=text||'Tolong identifikasi gambar ini.';if(!again){state.messages.push({role:'user',text:q+(photo?' [Foto terlampir]':'')});if(state.messages.length>24)state.messages.splice(0,state.messages.length-24);resetFeed();}
      input.value='';clearFile();retry={text,photo};busy(true);
      const pending=el('div','ax-message ax-bot','AINEX sedang menyiapkan jawaban…');feed.append(pending);scroll();
      const controller=new AbortController();state.controller=controller;stop.onclick=()=>controller.abort();
      try{
        const form=new FormData();form.set('audience',role);form.set('message',q);form.set('memory',JSON.stringify(memory(state.rows)));form.set('productMemory',JSON.stringify(state.products.slice(-6)));form.set('clientTime',new Date().toISOString());form.set('clientTimezone',Intl.DateTimeFormat().resolvedOptions().timeZone||'');if(photo)form.set('image',photo);
        const result=await request(form,{token:current,signal:controller.signal});if(state.controller!==controller)return;
        // Never send private operational summary back to the model as conversation context.
        if(!String(result.route||'').startsWith('workspace:'))state.rows=memory([...state.rows,{role:'user',content:q},{role:'assistant',content:result.reply}]);
        if(result.state&&Object.prototype.hasOwnProperty.call(result.state,"activeProduct")&&result.state.activeProduct===null)state.products=[];
        const active=result.state?.activeProduct;if(active)state.products=[...state.products,{sku:clipped(active.sku,120),name:clipped(active.name||active.nama,180)}].slice(-6);
        const msg={role:"assistant",text:result.reply,catalog:result.product?{product:result.product,route:result.route}:null,image:result.image||null};
        state.messages.push(msg);retry=null;pending.remove();show(msg);
      }catch(err){if(state.controller!==controller)return;pending.replaceChildren(el('span','',err.message||'Silakan coba lagi.'));const button=el('button','ax-copy','Coba lagi');button.type='button';button.onclick=()=>{if(!retry)return;pending.remove();ask(retry.text,retry.photo,true);};pending.append(button);}
      finally{if(state.controller===controller){state.controller=null;busy(false);scroll();}}
    }
    send.onclick=()=>ask(input.value.trim(),file);input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click();}};
    for(const s of suggestions){const b=el('button','ax-chip',s);b.type='button';b.onclick=()=>ask(s,null);quick.append(b);}
    bar.append(add,input,send,stop,attach);root.append(header,feed,quick,preview,bar,info);resetFeed();
  }
  window.AinexR71={request,cleanHTML,memory,mount,safeUrl,renderCatalogAnswer};
})();
