/* Business contact reader and navigation. No localStorage, old-number fallback,
   analytics, automatic sending or writes. The message stays in the URL fragment
   until the browser opens the WhatsApp URL; it is never requested from this site. */
(function () {
  'use strict';
  const SOURCE = 'https://imamsales.com/contact.json';
  const PHONE = /^\+[1-9][0-9]{7,14}$/;
  let pending;
  async function readContact() {
    if (pending) return pending;
    pending = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(SOURCE, {
          cache: 'no-store', credentials: 'omit', redirect: 'error',
          mode: 'cors', referrerPolicy: 'no-referrer', signal: ctrl.signal
        });
        if (!res.ok || !/^application\/json(?:;|$)/i.test(res.headers.get('content-type') || '')) throw Error('CONTACT_UNAVAILABLE');
        const config = await res.json();
        if (!config || Array.isArray(config) || typeof config.phone !== 'string' || !PHONE.test(config.phone)) throw Error('CONTACT_INVALID');
        return Object.freeze({phone:config.phone});
      } finally { clearTimeout(timer); }
    })();
    try { return await pending; } finally { pending = undefined; }
  }
  function destination(phone, hash) {
    if (!PHONE.test(phone)) throw Error('CONTACT_INVALID');
    if (hash === '#tel') return 'tel:' + phone;
    if (hash !== '' && hash !== '#wa' && !hash.startsWith('#wa=')) throw Error('CONTACT_ACTION_INVALID');
    const text = hash.startsWith('#wa=') ? decodeURIComponent(hash.slice(4)) : '';
    const u = new URL('https://wa.me/' + phone.slice(1));
    if (text) u.searchParams.set('text', text);
    return u.href;
  }
  async function showPhones() {
    const elements = Array.from(document.querySelectorAll('[data-imam-contact-phone]'));
    if (!elements.length) return;
    const copies=Array.from(document.querySelectorAll('[data-imam-contact-copy]'));
    for(const btn of copies){btn.disabled=true;delete btn.dataset.axCopyPhone;btn.textContent='Salin nomor';}
    try {
      const {phone} = await readContact();
      for (const el of elements) el.textContent = window.AinexR71?.formatContactPhone?.(phone)||phone;
      for(const btn of copies){btn.dataset.axCopyPhone=phone;btn.disabled=false;}
    } catch {
      for (const el of elements) el.textContent = 'Kontak belum tersedia';
    }
  }
  function resolver() {
    const status = document.getElementById('contact-status');
    const link = document.getElementById('contact-open');
    const retry = document.getElementById('contact-retry');
    let busy = false, verifiedAt = 0;
    const action = window.location.hash;
    const phoneCall = action === '#tel';
    async function openCurrent(automatic) {
      if (busy) return;
      busy = true;
      link.hidden = true;
      link.removeAttribute('href');
      retry.hidden = true;
      status.textContent = 'Memeriksa nomor kontak resmi terbaru…';
      try {
        const {phone} = await readContact();
        const url = destination(phone, action);
        link.textContent = phoneCall ? 'Panggil nomor resmi' : 'Buka WhatsApp';
        link.href = url;
        verifiedAt = Date.now();
        link.hidden = false;
        status.textContent = phoneCall ? 'Nomor resmi siap dihubungi.' : 'Nomor resmi siap. Jika WhatsApp belum terbuka, tekan tombol di bawah.';
        // Telephone launches only from another explicit click. WhatsApp opens via
        // an HTTPS route, preserving a manual fallback for mobile app handoff.
        if (automatic && !phoneCall) window.location.replace(url);
      } catch {
        status.textContent = 'Kontak resmi belum tersedia. Periksa koneksi internet lalu coba lagi. Pesanan yang sudah tercatat tidak perlu dibuat ulang.';
        retry.hidden = false;
      } finally { busy = false; }
    }
    // If the app handoff leaves this interstitial open, retry resolves fresh.
    link.addEventListener('click', e => {
      // Ordinary explicit link navigation preserves the mobile app gesture.
      // The link was just built from a successful, validated source request.
      if (!link.getAttribute('href')) { e.preventDefault(); return; }
      if (Date.now() - verifiedAt > 5000) {
        e.preventDefault();
        openCurrent(false);
      }
    });
    retry.addEventListener('click', () => openCurrent(true));
    window.addEventListener('pageshow', e => { if (e.persisted) openCurrent(false); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !link.hidden) openCurrent(false); });
    openCurrent(true);
  }
  function boot() {
    if (document.getElementById('imam-contact-resolver')) resolver();
    else {
      showPhones();
      document.addEventListener('imam:contact-refresh',showPhones);
      window.addEventListener('pageshow', e => { if (e.persisted) showPhones(); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
