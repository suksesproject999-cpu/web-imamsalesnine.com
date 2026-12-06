/* ImamStore R17 tariff diagnostic. Read-only, opt-in by ?uji-ongkir=1.
   Relies on Store's existing Firebase Auth compat bootstrap. No secrets in browser. */
(()=>{
  'use strict';
  const params=new URLSearchParams(location.search);
  if(params.get('uji-ongkir')!=='1'||document.getElementById('im-r17-test'))return;
  const css=document.createElement('style');
  css.textContent=`
  #im-r17-test{position:fixed;inset:0;z-index:2147482000;display:flex;align-items:flex-end;justify-content:center;background:color-mix(in srgb,var(--ist-scrim,#000000) 66%,transparent);font:calc(15px * var(--ist-type-scale,1))/1.5 var(--ist-font,system-ui,-apple-system,Arial,sans-serif);color:var(--ist-text,#24311f)}
  #im-r17-test *{box-sizing:border-box}
  #im-r17-test .im-panel{background:var(--ist-popup,#fff);border-radius:calc(22px * var(--ist-radius-scale,1)) calc(22px * var(--ist-radius-scale,1)) 0 0;padding:20px;width:min(100%,600px);max-height:92dvh;overflow:auto;box-shadow:0 0 35px color-mix(in srgb,var(--ist-scrim,#000000) calc(20% * var(--ist-shadow-scale,1)),transparent)}
  #im-r17-test .im-head{display:flex;align-items:center;gap:12px;justify-content:space-between;margin-bottom:12px}
  #im-r17-test h2{font-size:calc(21px * var(--ist-type-scale,1));margin:0;font-weight:750}
  #im-r17-test label{display:block;font-weight:650;margin:12px 0 5px}
  #im-r17-test input{display:block;width:100%;font-size:calc(16px * var(--ist-type-scale,1));padding:12px;border:1px solid var(--ist-border,#ccd8c7);border-radius:calc(11px * var(--ist-radius-scale,1));background:var(--ist-surface,#fff);color:var(--ist-text,#202a1e)}
  #im-r17-test .im-inputs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}
  #im-r17-test button{cursor:pointer;border:1px solid var(--ist-line,#8cc63f);border-radius:calc(12px * var(--ist-radius-scale,1));padding:12px 15px;font:700 calc(15px * var(--ist-type-scale,1)) var(--ist-font,system-ui);transition:transform .12s ease,opacity .12s ease}
  #im-r17-test button:active{transform:scale(.98)}
  #im-r17-test button:disabled{opacity:.55;cursor:wait}
  #im-r17-test .im-main{background:var(--ist-accent,#8cc63f);color:var(--ist-ink,#21300b);width:100%;margin-top:15px}
  #im-r17-test .im-close{background:var(--ist-surface,#f3f6ee);color:var(--ist-text,#26391e);border:0;font-size:calc(22px * var(--ist-type-scale,1));width:44px;height:44px;border-radius:calc(22px * var(--ist-radius-scale,1));padding:0}
  #im-r17-test .im-sub{color:var(--ist-text,#576653);font-size:calc(13px * var(--ist-type-scale,1))}
  #im-r17-test .im-output{white-space:pre-wrap;border-radius:calc(12px * var(--ist-radius-scale,1));background:var(--ist-surface,#f3f7ef);padding:12px;margin-top:12px;overflow-wrap:anywhere;font-size:calc(14px * var(--ist-type-scale,1))}
  #im-r17-test .im-option{padding:12px 0;border-top:1px solid var(--ist-border,#e3e9e0)}
  #im-r17-test .im-note{background:var(--ist-surface,#fff8e7);padding:10px;border-radius:calc(10px * var(--ist-radius-scale,1));color:var(--ist-danger,#6b4a10);font-size:calc(13px * var(--ist-type-scale,1))}
  @media(min-width:650px){#im-r17-test{align-items:center}#im-r17-test .im-panel{border-radius:calc(22px * var(--ist-radius-scale,1))}}
  `;
  document.head.appendChild(css);
  const overlay=document.createElement('section');overlay.id='im-r17-test';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Uji ongkir ImamStore');
  overlay.innerHTML=`<div class="im-panel"><div class="im-head"><h2>Uji Tarif J&T / JNE</h2><button type="button" class="im-close" aria-label="Tutup">×</button></div>
  <div class="im-note">Mode diagnostik R17A. Tidak membuat pesanan dan <strong>tidak untuk transfer</strong>. Setiap cek tarif dapat dikenai biaya API Biteship.</div>
  <div class="im-inputs"><div><label for="im-prod">ID Produk</label><input id="im-prod" inputmode="numeric" value="34" maxlength="80" /></div>
  <div><label for="im-qty">Jumlah</label><input id="im-qty" inputmode="numeric" value="1" maxlength="3" /></div></div>
  <label for="im-variant">Variant ID (jika ada)</label><input id="im-variant" placeholder="Isi ID varian dari CMS, bukan nama warna" maxlength="120" />
  <label for="im-postal">Kode pos tujuan uji</label><input id="im-postal" inputmode="numeric" placeholder="5 angka kode pos penerima" maxlength="5" />
  <button type="button" class="im-main">Periksa Tarif</button>
  <p class="im-sub">Gudang, berat dan harga dibaca oleh server dari Firestore. Jangan masukkan API key di sini. Login sebagai pelanggan non-anonim pada Store terlebih dahulu.</p>
  <div class="im-output" role="status" aria-live="polite">Siap menguji satu produk. Pembayaran final tetap nonaktif.</div></div>`;
  (document.body||document.documentElement).appendChild(overlay);
  const input=id=>overlay.querySelector('#'+id), out=overlay.querySelector('.im-output'), btn=overlay.querySelector('.im-main');
  overlay.querySelector('.im-close').onclick=()=>{overlay.remove();css.remove();};
  btn.onclick=async()=>{
    const productId=input('im-prod').value.trim(), variantId=input('im-variant').value.trim();
    const qty=Number(input('im-qty').value), destinationPostal=input('im-postal').value.trim();
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(productId)||!Number.isSafeInteger(qty)||qty<1||qty>10||!/^\d{5}$/.test(destinationPostal)||
       (variantId&&!/^[A-Za-z0-9_-]{1,120}$/.test(variantId))){out.textContent='Periksa ID produk, Variant ID (jika diisi), jumlah (1–10), dan kode pos tujuan 5 digit.';return;}
    btn.disabled=true;btn.textContent='Memeriksa tarif…';out.textContent='Menghubungi server ImamStore…';
    try{
      const auth=window.firebase?.auth?.();const user=auth?.currentUser;
      if(!user||user.isAnonymous){out.textContent='Silakan login dengan akun pelanggan terlebih dahulu, lalu buka lagi tautan uji ongkir.';return;}
      const token=await user.getIdToken();
      const line={productId,qty};if(variantId)line.variantId=variantId;
      const res=await fetch('/.netlify/functions/shipping-multi-preview',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({items:[line],destinationPostal}),cache:'no-store',credentials:'same-origin'});
      const data=await res.json().catch(()=>({success:false,code:'INVALID_RESPONSE'}));
      if(!res.ok||data.success!==true){
        const message={MULTIWAREHOUSE_PREVIEW_DISABLED:'Pratinjau belum diaktifkan di Netlify.',
         AUTH_REQUIRED:'Sesi pelanggan belum tersedia.',CUSTOMER_REQUIRED:'Gunakan akun pelanggan, bukan akun anonim.',
         SHIPPING_WAREHOUSE_REQUIRED:'Produk belum memiliki gudang asal.',PRODUCT_WEIGHT_UNAVAILABLE:'Berat produk belum valid.',
         SHIPPING_PROVIDER_UNAVAILABLE:'Biteship tidak memberikan tarif. Periksa API key, saldo, izin, atau layanan.',
         SHIPPING_NO_SERVICE:'J&T/JNE tidak tersedia untuk rute atau jenis paket ini.'}[data.code]||data.message||'Pemeriksaan tarif gagal.';
        out.textContent=`${message}\nKode pemeriksaan: ${data.code||'UNKNOWN'} · HTTP ${res.status}`;return;
      }
      out.textContent='';
      const row=(label,value)=>{const div=document.createElement('div');div.className='im-option';div.textContent=label+': '+value;out.appendChild(div);};
      const rp=n=>'Rp'+Number(n||0).toLocaleString('id-ID');
      row('Hasil','Pratinjau, bukan tagihan resmi');
      row('Jumlah paket',data.parcelCount);
      for(const group of (data.groups||[])){
        row('Gudang',`${group.warehouseLabel||group.warehouseId} (${group.originPostal})`);
        for(const option of (group.options||[]))row('Opsi tarif',`${option.courier} ${option.service} — ${rp(option.price)}${option.duration?' · '+option.duration:''}`);
      }
      if(data.estimate){row('Ongkir paket termurah',rp(data.estimate.shippingFee));row('Perkiraan diskon ongkir',rp(data.estimate.shippingDiscount));row('Simulasi total',rp(data.estimate.total));}
      row('Pembayaran','BELUM AKTIF. Jangan transfer berdasarkan estimasi ini.');
    }catch(_){out.textContent='Koneksi ke layanan tarif belum berhasil. Periksa internet, status deploy, atau Functions Netlify.';}
    finally{btn.disabled=false;btn.textContent='Periksa Tarif';}
  };
})();
