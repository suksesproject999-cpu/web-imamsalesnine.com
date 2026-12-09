
/* One social-preview source: products() => same live product ID, name and photo as detail renderer.
   No new product renderer, no second CMS listener, no Firebase Admin SDK. */
(function () {
  'use strict';
  const DEFAULT_TITLE = 'ImamStore | Toko Online Produk Otomotif';
  const DEFAULT_DESCRIPTION = 'Temukan produk otomotif, foto, pilihan varian, dan ulasan di ImamStore.';
  const BASE_URL = 'https://store.imamsales.com/';
  const fallbackDescription = DEFAULT_DESCRIPTION;
  let lastSignature = '';
  let pending = false;
  const initialSocialUrl=document.head.querySelector('meta[property="og:url"]')?.content;
  const initialImage=document.head.querySelector('meta[property="og:image"]')?.content;
  const initialImageType=document.head.querySelector('meta[property="og:image:type"]')?.content;
  let initialPreviewValid=!!initialImage&&!!initialSocialUrl&&document.getElementById('imamstoreDeepLinkGate')?.hasAttribute('data-product-entry');

  function idFromUrl() {
    const value = new URLSearchParams(location.search).get('product');
    return value && /^[A-Za-z0-9_-]{1,120}$/.test(value) ? value : '';
  }
  function visible(p) {
    return !!p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&
      !['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&
      !['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());
  }
  function currentProduct(id) {
    if (!id) return null;
    const list = window.imamstoreV29?.products?.();
    if (Array.isArray(list)) {
      const product = list.find(p => p && String(p.id) === id);
      if (product) return visible(product)?product:null;
    }
    const active = window.imamstoreActiveProduct;
    return visible(active) && String(active.id) === id ? active : null;
  }
  function plain(value, limit = 180) {
    return String(value ?? '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&(?:nbsp|amp|quot|lt|gt);/gi, ' ')
      .replace(/\s+/g, ' ').trim().slice(0, limit);
  }
  function photoURL(value) {
    if (!value || typeof value !== 'string') return '';
    try {
      const url = new URL(value.trim(), BASE_URL);
      // Data/blobs/private browser URLs cannot be fetched by a preview robot.
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      if (/(?:\/no-image\.|\/placeholder\.)/i.test(url.pathname)) return '';
      return url.href;
    } catch { return ''; }
  }
  function writeMeta(selector, attribute, content, enabled = true) {
    let el = document.head.querySelector(selector);
    if (!enabled || !content) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attribute, selector.startsWith('meta[property=') ? selector.match(/\[property="([^"]+)"\]/)[1] : selector.match(/\[name="([^"]+)"\]/)[1]);
      document.head.appendChild(el);
    }
    if (el.getAttribute('content') !== String(content)) el.setAttribute('content', String(content));
  }
  function property(name, value, enabled = true) {
    writeMeta('meta[property="' + name + '"]', 'property', value, enabled);
  }
  function named(name, value, enabled = true) {
    writeMeta('meta[name="' + name + '"]', 'name', value, enabled);
  }
  // R62B.2: keep the original server-verified snapshot only for its initial route.
  // No client-generated offer, new network request, or change to the pricing engine.
  const schemaId = 'imamstore-product-jsonld';
  const serverTag = document.getElementById(schemaId);
  let serverSchema = null;
  let schemaRoute = idFromUrl();
  const pageSchemaRoute=schemaRoute;
  let schemaSuppressed = false;
  let confirmedConflict = false;
  let liveSeen = false;
  let confirmedReview = null;
  try {
    const data = JSON.parse(serverTag?.textContent || 'null');
    const expected = BASE_URL + '?product=' + encodeURIComponent(schemaRoute);
    if (schemaRoute && data?.['@type'] === 'Product' && data.url === expected &&
        data.offers?.['@type'] === 'Offer' && (data.offers.url === expected || (typeof data.offers.url==='string' && data.offers.url.startsWith(expected+'&variant=') && /^[A-Za-z0-9_-]{1,120}$/.test(data.offers.url.slice((expected+'&variant=').length)))) &&
        data.offers.priceCurrency === 'IDR' && Number.isSafeInteger(Number(data.offers.price)) &&
        Number(data.offers.price) > 0 && Number(data.offers.price) <= 1000000000 &&
        [undefined,'https://schema.org/InStock','https://schema.org/OutOfStock'].includes(data.offers.availability)) {
      serverSchema = data;
    } else if(schemaRoute&&data?.['@type']==='ProductGroup'&&data.url===expected&&Array.isArray(data.hasVariant)&&data.hasVariant.length>=2&&data.hasVariant.length<=60&&data.hasVariant.every(v=>{
      const u=new URL(v.url);const id=u.searchParams.get('variant');return u.origin===new URL(BASE_URL).origin&&u.searchParams.get('product')===schemaRoute&&/^[A-Za-z0-9_-]{1,120}$/.test(id||'')&&v.offers?.url===v.url&&v.offers.priceCurrency==='IDR'&&Number.isSafeInteger(Number(v.offers.price))&&Number(v.offers.price)>0&&[undefined,'https://schema.org/InStock','https://schema.org/OutOfStock'].includes(v.offers.availability);
    }))serverSchema=data;
    else serverTag?.remove();
  } catch { serverTag?.remove(); }
  function schemaState(state, show) {
    document.documentElement.dataset.imamstoreSeoRender = state;
    const tag = document.getElementById(schemaId);
    if (!show) {
      tag?.remove();
      schemaSuppressed = true;
      return;
    }
    if (!tag && serverTag && serverSchema) document.head.appendChild(serverTag);
    schemaSuppressed = false;
  }
  // R62B.3.1: the initial verified server OutOfStock snapshot can replace a
  // seed/cache-only status label, never a known quantity or a live CMS decision.
  // Display only: do not populate inventory, change stockInfo or enable purchase.
  function serverStockLabel(product) {
    const id = idFromUrl(), state = window.imamstoreDeepLinkCatalogState;
    if (!serverSchema || serverSchema['@type'] !== 'Product' || !id || id !== schemaRoute ||
        String(product?.id) !== id || !visible(product) || confirmedConflict || liveSeen ||
        new URLSearchParams(location.search).has('variant') ||
        (product.varian != null && (!Array.isArray(product.varian) || product.varian.length)) ||
        serverSchema.offers.availability !== 'https://schema.org/OutOfStock' ||
        !['seed','cms-error','cms'].includes(state?.phase) ||
        (state.phase === 'cms' && state.fromCache !== true)) return null;
    const raw = product.stok ?? product.stock;
    const qty = raw && typeof raw === 'object' ? (raw.jumlah ?? raw.qty ?? raw.stock ?? raw.quantity) : raw;
    if (qty != null && qty !== '') return null;
    return 'Habis';
  }
  // Use the same photo ordering as the real detail gallery; a shared photo is
  // only valid when the selected SKU has no photo of its own.
  function schemaVariantImage(product,name){
    const own=window.imamstorePurchaseVariantPhotos?.(product,name)||[];
    if(own.length)return photoURL(own[0]);
    const records=['gambar','image','foto','thumbnail'].map(k=>product?.[k]).concat(['gallery','galeri','images','fotoTambahan'].flatMap(k=>Array.isArray(product?.[k])?product[k]:[]));
    const first=records.map(x=>typeof x==='string'?x:x?.url||x?.src||x?.gambar||x?.image||x?.foto).find(x=>typeof x==='string'&&x.trim());
    return photoURL(first);
  }
  function schemaStockMatches(stock,offer){
    return offer.availability===undefined||stock?.known&&(stock.stock>0)===(offer.availability==='https://schema.org/InStock');
  }
  function reconcileServerSchema(id, product) {
    if (!serverSchema) return;
    if (!id || id !== schemaRoute) {
      schemaState('route-changed', false);
      serverSchema = null; schemaRoute = '';
      return;
    }
    const state = window.imamstoreDeepLinkCatalogState;
    const live = state?.phase === 'cms' && state.fromCache === false;
    if (live) liveSeen = true;
    const hide = reason => { if (live) confirmedConflict = true; schemaState(reason, false); };
    if(serverSchema.aggregateRating&&confirmedReview?.id===id){
      const r=serverSchema.aggregateRating;
      if(r.ratingCount!==confirmedReview.ratingCount||r.ratingValue!==confirmedReview.ratingValue){delete serverSchema.aggregateRating;if(serverTag)serverTag.textContent=JSON.stringify(serverSchema).replace(/</g,'\\u003c');}
    }
    if(serverSchema['@type']==='ProductGroup'){
      if(!live){const requested=new URLSearchParams(location.search).getAll('variant');if(requested.length&&(requested.length!==1||!serverSchema.hasVariant.some(v=>new URL(v.url).searchParams.get('variant')===requested[0]))){hide('group-selection-conflict');return;}if(!confirmedConflict&&!schemaSuppressed)schemaState('server-group-pending',true);return;}
      const entries=product?.varian;
      const identity=window.imamstoreVariantIdentity;
      if(!state.explicitVariantIds?.includes(id)||!state.ids?.some(x=>String(x)===id)||!visible(product)||!Array.isArray(entries)||entries.length!==serverSchema.hasVariant.length||!identity){hide('group-catalog-conflict');return;}
      for(const v of serverSchema.hasVariant){
        const sku=new URL(v.url).searchParams.get('variant');
        const m=identity.resolve(product,{variantId:sku});
        if(!m||identity.resolve(product,m.name)?.variantId!==sku){hide('group-identity-conflict');return;}
        const q=window.imamstoreUnifiedPrice?.variantQuote?.(product,m.name),stock=identity.stockInfo(product,m.name,[]);
        const image=schemaVariantImage(product,m.name);
        if(!q?.verified||Number(q.price)!==Number(v.offers.price)||!schemaStockMatches(stock,v.offers)||image!==v.image?.[0]||m.name!==v.additionalProperty?.value){hide('group-offer-conflict');return;}
      }
      const params=new URLSearchParams(location.search),requested=params.getAll('variant');
      if(requested.length&&(requested.length!==1||!serverSchema.hasVariant.some(v=>new URL(v.url).searchParams.get('variant')===requested[0])||identity.resolve(product,document.getElementById('varian')?.value)?.variantId!==requested[0])){hide('group-selection-conflict');return;}
      confirmedConflict=false;schemaState('client-match-group',true);return;
    }
    const singleSku=new URL(serverSchema.offers.url).searchParams.get('variant');
    if(singleSku){
      if(!live){const requested=new URLSearchParams(location.search).getAll('variant');const field=document.getElementById('varian');if(requested.length&&(requested.length!==1||requested[0]!==singleSku)||field?.value&&document.getElementById('imamstoreLiveOriginalDetail')?.classList.contains('open')&&field.value!==serverSchema.additionalProperty?.value){hide('single-sku-selection-conflict');return;}if(!confirmedConflict&&!schemaSuppressed)schemaState('server-sku-pending',true);return;}
      const identity=window.imamstoreVariantIdentity;
      const m=product&&identity?.resolve(product,{variantId:singleSku});
      if(!state.explicitVariantIds?.includes(id)||!state.ids?.some(x=>String(x)===id)||!visible(product)||!Array.isArray(product?.varian)||!m||identity.resolve(product,m.name)?.variantId!==singleSku){hide('single-sku-identity-conflict');return;}
      const q=window.imamstoreUnifiedPrice?.variantQuote?.(product,m.name),stock=identity.stockInfo(product,m.name,[]);
      const image=schemaVariantImage(product,m.name);
      const requested=new URLSearchParams(location.search).getAll('variant');
      if(!q?.verified||Number(q.price)!==Number(serverSchema.offers.price)||!schemaStockMatches(stock,serverSchema.offers)||image!==serverSchema.image?.[0]||m.name!==serverSchema.additionalProperty?.value||(requested.length?(requested.length!==1||requested[0]!==singleSku):product.varian[0]?.variantId!==singleSku)||(document.getElementById('imamstoreLiveOriginalDetail')?.classList.contains('open')&&identity.resolve(product,document.getElementById('varian')?.value)?.variantId!==singleSku)){hide('single-sku-offer-conflict');return;}
      confirmedConflict=false;schemaState('client-match-single-sku',true);return;
    }
    if(new URLSearchParams(location.search).has('variant')){hide('unexpected-variant');return;}
    const ready = serverSchema.offers.availability === 'https://schema.org/InStock';
    if (live && Array.isArray(state.ids) && !state.ids.some(x => String(x) === id)) {
      hide('product-unavailable'); return;
    }
    if (!product) {
      if (live) hide('product-unavailable');
      else if (!schemaSuppressed) schemaState('server-loading', true);
      return;
    }
    if (!visible(product) || (product.varian != null &&
        (!Array.isArray(product.varian) || product.varian.length))) { hide('product-conflict'); return; }
    let q;
    try { q = window.imamstoreUnifiedPrice?.quote?.(product); } catch { q = null; }
    const priceKnown = q?.verified === true && Number.isSafeInteger(Number(q.price)) && Number(q.price)>0;
    if (priceKnown && Number(q.price) !== Number(serverSchema.offers.price)) { hide('price-conflict'); return; }
    if(serverSchema.offers.availability===undefined){
      if(live&&!priceKnown){hide('live-price-incomplete');return;}
      if(priceKnown){confirmedConflict=false;schemaState('client-match-price-only',true);return;}
      if(!schemaSuppressed&&!confirmedConflict)schemaState('server-pending-price-only',true);return;
    }
    const raw = product.stok ?? product.stock;
    const qty = raw && typeof raw === 'object' ? (raw.jumlah ?? raw.qty ?? raw.stock ?? raw.quantity) : raw;
    const absent = qty == null || qty === '';
    const stock = (typeof qty === 'number' || (typeof qty === 'string' && /^(0|[1-9]\d*)$/.test(qty.trim()))) &&
      Number.isSafeInteger(Number(qty)) && Number(qty)>=0 ? Number(qty) : null;
    if (!absent && stock === null) { hide('stock-invalid'); return; }
    if (stock !== null && (stock>0) !== ready) { hide('stock-conflict'); return; }
    // Seed often has only status Ready/Habis and qty:null. This is NOT a numeric stock conflict.
    const label = String(raw && typeof raw==='object' ? raw.status ?? '' : '').trim().toLowerCase();
    const declared = ['ready','tersedia','in stock','in_stock','instock'].includes(label) ? true :
      ['habis','kosong','out of stock','out_of_stock','outofstock','sold out'].includes(label) ? false : null;
    // Preserve a verified negative availability only if the actual product detail
    // displays the same status and the existing client quote agrees. A cached
    // snapshot cannot override a fresh conflict. No user-agent special cases.
    if (stock===null && serverStockLabel(product)==='Habis' && priceKnown) {
      const detail=document.getElementById('imamstoreLiveOriginalDetail');
      const badge=detail?.querySelector?.('[data-detail-stock]');
      if(detail?.classList?.contains('open') && String(window.imamstoreActiveProduct?.id)===id &&
         badge?.textContent?.trim()==='Habis') {
        schemaState('server-confirmed-outofstock',true); return;
      }
    }
    if (stock===null && declared!==null && declared!==ready) { hide('stock-status-conflict'); return; }
    if (live && (!priceKnown || stock===null)) { hide('live-data-incomplete'); return; }
    if (priceKnown && stock!==null && (!confirmedConflict || live)) {
      if (live) confirmedConflict=false;
      schemaState('client-match',true); return;
    }
    // Never restore a suppressed offer from an incomplete or cached client snapshot.
    if (!schemaSuppressed && !confirmedConflict) schemaState('server-pending-client',true);
  }
  function update() {
    pending = false;
    const id = idFromUrl();
    if(id!==pageSchemaRoute)document.getElementById('imamstore-seo-page-jsonld')?.remove();
    const homeHeading=document.querySelector('[data-store-heading]');
    const tag=id?'h2':'h1';
    if(homeHeading && homeHeading.localName!==tag){
      const heading=document.createElement(tag);heading.dataset.storeHeading='';
      heading.append(...homeHeading.childNodes);homeHeading.replaceWith(heading);
    }
    const product = currentProduct(id);
    reconcileServerSchema(id,product);
    // Do not overwrite server-side OG metadata with store defaults while CMS loads.
    const gate=document.getElementById('imamstoreDeepLinkGate');
    const live=window.imamstoreDeepLinkCatalogState;
    if (id && (!product || gate?.hasAttribute('data-entry-absent') ||
        (gate?.hasAttribute('data-product-entry')||gate?.hasAttribute('data-entry-unverified'))&&(live?.phase!=='cms'||live.fromCache!==false))) return;
    const copy = product && globalThis.ImamStoreProductCopy(product);
    const variants=new URLSearchParams(location.search).getAll('variant');
    const selected=product&&variants.length===1&&window.imamstoreResolveUrlVariant?.(product,variants[0]);
    if(id&&variants.length&&!selected&&gate)return;
    const title = selected ? copy.heading+' — '+selected.name+' | ImamStore' : copy ? copy.title : DEFAULT_TITLE;
    const description = copy ? copy.description : fallbackDescription;
    // /p/<id>/ is a share redirect, not a canonical product page.
    const canonical = id ? BASE_URL + '?product=' + encodeURIComponent(id) : BASE_URL;
    const socialUrl=id?globalThis.ImamStoreShareImage.link(id,selected?.variantId):BASE_URL;
    const photo=globalThis.ImamStoreShareImage.forProduct(product,selected)[0];
    const source=globalThis.ImamStoreShareImage.publicSource(photo,id);
    if(socialUrl!==initialSocialUrl)initialPreviewValid=false;
    const preview=initialPreviewValid?{url:initialImage,jpeg:initialImageType==='image/jpeg'}:globalThis.ImamStoreShareImage.preview(source);
    const image=preview.url;
    const signature = [id, title, description, socialUrl, image].join('\n');
    if (signature === lastSignature) return;
    lastSignature = signature;
    document.title = title;
    const canonTag = document.querySelector('link[rel="canonical"]');
    if (canonTag) canonTag.href = canonical;
    named('description', description);
    property('og:type', 'website');
    property('og:site_name', 'ImamStore');
    property('og:locale', 'id_ID');
    property('og:title', title);
    property('og:description', description);
    property('og:url', socialUrl);
    const previousImage = document.head.querySelector('meta[property="og:image"]')?.getAttribute('content');
    if(previousImage!==image){
      for(const k of ['og:image:width','og:image:height','og:image:type']) document.head.querySelector('meta[property="'+k+'"]')?.remove();
    }
    if(preview.jpeg)property('og:image:type','image/jpeg');
    property('og:image', image, !!image);
    property('og:image:secure_url', image, !!image);
    property('og:image:alt', product ? plain(selected?copy.heading+' — '+selected.name:copy.heading,150) : '', !!image);
    named('twitter:card', image ? 'summary_large_image' : 'summary');
    named('twitter:title', title);
    named('twitter:description', description);
    named('twitter:image', image, !!image);
    // Diagnostic for validating the finished product preview in a JS-capable browser/prerender service.
    document.documentElement.dataset.imamstoreSharePreview = product && image ? 'ready' : id ? 'loading' : 'store';
    // Server-side social previews are resolved before this script executes.
    // The client updater is retained only for in-app page title/history changes.
  }
  function schedule() {
    if (pending) return;
    pending = true;
    queueMicrotask(update);
  }
  document.addEventListener('imamstore:reviews-confirmed',e=>{confirmedReview=e.detail;schedule()});
  document.addEventListener('imamstore:variant-detail-updated',schedule);
  document.addEventListener('imamstore:catalog-updated', schedule);
  document.addEventListener('imamstore:flash-price-change', schedule);
  document.addEventListener('imamstore:prices-updated', schedule);
  document.addEventListener('imamstore:open-product', schedule);
  window.addEventListener('popstate', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) schedule(); });
  window.imamstoreProductSharePreview = Object.freeze({ refresh: schedule, forProduct: currentProduct, isVisible:visible, serverStockLabel });
  schedule();
})();
