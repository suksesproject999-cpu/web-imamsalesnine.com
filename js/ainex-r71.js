/* AINEX R71 — shared transport, safe response rendering, authenticated workspace. */
(function () {
  'use strict';
  const limit=8, imageType=/^image\/(jpeg|png|webp|gif)$/i, imageMax=4*1024*1024;
  const histories=new Map();
  const clipped=(v,n=4000)=>String(v??'').slice(0,n);
  const memory=rows=>Array.isArray(rows)?rows.filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').slice(-limit).map(x=>({role:x.role,content:clipped(x.content)})):[];
  function safeUrl(value, image=false) {
    if(image && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value||'')) return value;
    try {const u=new URL(value,location.origin);return u.protocol==='https:'||(u.protocol==='http:'&&u.origin===location.origin)?u.href:null;}catch{return null;}
  }
  function cleanHTML(html) {
    const t=document.createElement('template');t.innerHTML=String(html||'');
    const tags=new Set('A B BLOCKQUOTE BR CODE DIV EM H1 H2 H3 H4 H5 H6 HR I IMG LI OL P PRE SMALL SPAN STRONG TABLE TBODY TD TH THEAD TR UL SECTION FIGURE FIGCAPTION BUTTON'.split(' '));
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
    function show(msg){const b=el('div','ax-message '+(msg.role==='user'?'ax-user':'ax-bot'));if(msg.role==='user')b.textContent=msg.text;else{const content=el('div','ax-content');renderText(content,msg.text);b.append(content);const url=safeUrl(msg.image,true);if(msg.image&&url){const img=el('img','ax-image');img.src=url;img.alt='Gambar AINEX';b.append(img);}const copy=el('button','ax-copy','Salin');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(msg.text);copy.textContent='Tersalin';}catch{copy.textContent='Gagal menyalin';}};b.append(copy);}feed.append(b);return b;}
    function resetFeed(){feed.replaceChildren();if(!state.messages.length)feed.append(welcome);else state.messages.forEach(show);scroll();}
    function busy(on){state.busy=on;send.disabled=on;input.disabled=on;add.disabled=on;clear.disabled=on;stop.hidden=!on;send.hidden=on;}
    function clearFile(){if(attachmentUrl)URL.revokeObjectURL(attachmentUrl);attachmentUrl=null;file=null;attach.value='';preview.replaceChildren();}
    add.onclick=()=>attach.click();attach.onchange=()=>{const f=attach.files[0];clearFile();if(!f)return;if(!imageType.test(f.type)||f.size>imageMax){preview.textContent='Pilih JPG, PNG, WebP atau GIF maksimal 4 MB.';return;}file=f;const remove=el('button','ax-copy','Hapus');remove.type='button';remove.onclick=clearFile;attachmentUrl=URL.createObjectURL(f);const img=el('img','ax-thumb');img.src=attachmentUrl;img.alt='Pratinjau foto';preview.append(img,el('span','',f.name),remove);};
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
        const msg={role:"assistant",text:result.reply,image:result.image||(result.route==="product_photo"?(active?.gambar||active?.image||null):null)};
        state.messages.push(msg);retry=null;pending.remove();show(msg);
      }catch(err){if(state.controller!==controller)return;pending.replaceChildren(el('span','',err.message||'Silakan coba lagi.'));const button=el('button','ax-copy','Coba lagi');button.type='button';button.onclick=()=>{if(!retry)return;pending.remove();ask(retry.text,retry.photo,true);};pending.append(button);}
      finally{if(state.controller===controller){state.controller=null;busy(false);scroll();}}
    }
    send.onclick=()=>ask(input.value.trim(),file);input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click();}};
    for(const s of suggestions){const b=el('button','ax-chip',s);b.type='button';b.onclick=()=>ask(s,null);quick.append(b);}
    bar.append(add,input,send,stop,attach);root.append(header,feed,quick,preview,bar,info);resetFeed();
  }
  window.AinexR71={request,cleanHTML,memory,mount,safeUrl};
})();
