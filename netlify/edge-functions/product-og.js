import '../../store/assets/js/products/product-copy.js';
/**
 * ImamStore product Open Graph response - Netlify Edge Function.
 * Receives /?product=<ID> and /_share-image/<ID>.
 * Sends real Open Graph tags IN THE INITIAL HTML, before any JS runs.
 * Uses only product data that is already public in Firestore Security Rules.
 */
import {photoSource,stableVariantId} from '../../store/netlify/lib/seo-public.mjs';

const ORIGIN = 'https://store.imamsales.com';
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,120}$/;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
// Standard landscape share preview. Only the preview is resized; product gallery stays original.
const SHARE_WIDTH = 960;
const SHARE_HEIGHT = 504;
const SHARE_JPEG_QUALITY = 58;

function validId(id) { return typeof id === 'string' && PRODUCT_ID.test(id); }
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function plain(value, max=190) {
  return String(value ?? '').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|lt|gt);/gi,' ').replace(/\s+/g,' ').trim().slice(0,max);
}
// Static share snapshot is an identity/image fallback only, never an Offer source.
async function preparedProduct(id) {
  try {
    const response = await fetch(ORIGIN + '/share-data/' + encodeURIComponent(id) + '.json', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(1700),
    });
    if (!response.ok || !(response.headers.get('content-type') || '').includes('json')) return null;
    const item = await response.json();
    if (!item || String(item.id) !== id || item.sharePath !== '/p/' + id + '/') return null;
    if (typeof item.nama !== 'string' || !item.nama.trim()) return null;
    const gambar = typeof item.gambar === 'string' && item.gambar.trim() ? item.gambar : '';
    return { id, nama: item.nama, deskripsi: item.deskripsi || '', harga: item.harga || 0,
      gambar, sharePath: item.sharePath,
      gambarWidth: Number(item.gambarWidth) || 0,
      gambarHeight: Number(item.gambarHeight) || 0, active: true };
  } catch { return null; }
}

async function loadProduct(request,id,variant='') {
  try {
    const response=await fetch(ORIGIN+'/.netlify/functions/seo-product?id='+encodeURIComponent(id)+(stableVariantId(variant)?'&variant='+encodeURIComponent(variant):''),{
      headers:{Accept:'application/json','Cache-Control':'no-cache'},redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw Error('CATALOG_UNAVAILABLE');
    const loaded=await response.json();
    if(!['hidden','missing','cms','legacy-or-seed','unverified'].includes(loaded?.state))throw Error('BRIDGE_INVALID');
    if(['hidden','missing'].includes(loaded.state))return {product:null,state:loaded.state,projection:null};
    if(!loaded.product||String(loaded.product.id)!==id)throw Error('BRIDGE_INVALID');
    const q=loaded.projection;
    let projection=null;
    if(loaded.state==='cms'&&q?.hasVariants===true){
      const rows=Array.isArray(q.offers)?q.offers:[];
      const good=rows.length>=2&&rows.length<=60&&new Set(rows.map(o=>o.variantId)).size===rows.length&&rows.every(o=>stableVariantId(o?.variantId)&&typeof o.name==='string'&&o.name.length<=150&&o.name.trim()&&photoSource({gambar:o.image})?.kind==='url'&&Number.isSafeInteger(o.price)&&o.price>0&&o.price<=1_000_000_000&&[0,1].includes(o.quantity));
      projection={hasVariants:true,offers:good?rows:[],rating:q.rating};
    }
    else if(loaded.state==='cms'&&q?.hasVariants===false&&Array.isArray(q.offers)&&q.offers.length===1){
      const o=q.offers[0];
      if(Number.isSafeInteger(o?.price)&&o.price>0&&o.price<=1_000_000_000&&[null,0,1].includes(o.quantity))projection=q;
    }
    const sku=loaded.shareVariant;
    const shareVariant=loaded.state==='cms'&&sku&&stableVariantId(variant)&&sku.variantId===variant&&typeof sku.name==='string'&&sku.name.trim()&&sku.name.length<=150
      ?{variantId:variant,name:sku.name,image:photoSource({gambar:sku.image})?.kind==='url'?sku.image:null}:null;
    return {product:loaded.product,state:loaded.state,projection,shareVariant};
  } catch {
    return {product:await preparedProduct(id),state:'unverified',projection:null};
  }
}
function shareImage(photo,id,product) {
  if (!photo) return {url:'',kind:'missing'};
  if (photo.kind==='inline') {
    // Image CDN is intended for deployed images. Base64 cannot be used as og:image;
    // preserve the existing public image endpoint without pretending it's compressed.
    return {url:ORIGIN+'/_share-image/'+encodeURIComponent(id),kind:'inline'};
  }
  let src;
  try { src=new URL(photo.source); } catch { return {url:'',kind:'missing'}; }
  // Netlify Image CDN reliably transforms local deployed images, with a fixed JPG
  // output independent of Accept / User-Agent. Remote images are left untouched
  // unless their domain is explicitly allowlisted by the site's own config.
  // Generated JPEG is already lightweight. Preserve its actual source ratio.
  // The static /share-data/<id>.json stores dimensions from the Python generator.
  if (src.origin===ORIGIN && src.pathname.startsWith('/images/share/')) {
    const w=Number(product?.gambarWidth)||0;
    const h=Number(product?.gambarHeight)||0;
    return {url:src.href,kind:'prebuilt',
      width:w>0&&w<=10000?w:null,height:h>0&&h<=10000?h:null,mime:'image/jpeg'};
  }
  if (src.origin===ORIGIN && !src.pathname.startsWith('/.netlify/') &&
      !src.pathname.startsWith('/_share-image/')) {
    const transformed=new URL('/.netlify/images',ORIGIN);
    transformed.searchParams.set('url',src.pathname+src.search);
    transformed.searchParams.set('w',String(SHARE_WIDTH));
    transformed.searchParams.set('h',String(SHARE_HEIGHT));
    transformed.searchParams.set('fit','cover');
    transformed.searchParams.set('fm','jpg');
    transformed.searchParams.set('q',String(SHARE_JPEG_QUALITY));
    return {url:transformed.href,kind:'image-cdn',width:SHARE_WIDTH,height:SHARE_HEIGHT,mime:'image/jpeg'};
  }
  return {url:src.href,kind:'original'};
}
// Only a complete, verified direct CMS projection may produce an Offer.
// Variant URLs do not yet preselect a SKU. Do not misuse AggregateOffer to
// represent variants, nor publish one misleading price for a variant family.
function productJsonLd(product,id,photo,projection,requestedVariant) {
  const name=plain(product.nama || product.name || '',180);
  if(!name||!projection)return '';
  const productUrl=ORIGIN+'/?product='+encodeURIComponent(id);
  const data={'@context':'https://schema.org','@type':'Product',name,url:productUrl};
  const description=plain(product.deskripsi||product.description||'',500);
  if(description)data.description=description;
  const brand=plain(typeof product.merek==='string'?product.merek:typeof product.brand==='string'?product.brand:'',90);
  if(brand)data.brand={'@type':'Brand',name:brand};
  const offer=(o,url)=>({'@type':'Offer',url,priceCurrency:'IDR',price:String(o.price),availability:'https://schema.org/'+(o.quantity>0?'InStock':'OutOfStock')});
  if(projection.hasVariants){
    const rows=projection.offers;
    if(rows.length<2||requestedVariant&&!rows.some(o=>o.variantId===requestedVariant))return '';
    data['@type']='ProductGroup';data.productGroupID=id;
    if(photo?.kind==='url')data.image=[photo.source];
    // Never infer color/size from a SKU label. Use explicitly recorded dimensions only.
    const dims=['color','size','material','pattern'].filter(k=>rows.every(o=>typeof o.attrs?.[k]==='string'&&o.attrs[k].trim())&&new Set(rows.map(o=>o.attrs[k])).size>1);
    if(dims.length&&new Set(rows.map(o=>JSON.stringify(dims.map(k=>o.attrs[k])))).size===rows.length)data.variesBy=dims.map(k=>'https://schema.org/'+k);
    data.hasVariant=rows.map(o=>{
      const url=productUrl+'&variant='+encodeURIComponent(o.variantId);
      const v={'@type':'Product',name:name+' - '+plain(o.name,150),sku:id+'_'+o.variantId,url,image:[o.image],additionalProperty:{'@type':'PropertyValue',name:'Pilihan varian',value:o.name},offers:offer(o,url)};
      for(const k of ['color','size','material','pattern'])if(typeof o.attrs?.[k]==='string'&&o.attrs[k].trim())v[k]=plain(o.attrs[k],100);
      return v;
    });
  }else{
    if(requestedVariant||projection.offers.length!==1||photo?.kind!=='url'||projection.offers[0].quantity===null)return '';
    data.image=[photo.source];const sku=plain(typeof product.sku==='string'?product.sku:'',90);if(sku)data.sku=sku;
    data.offers=offer(projection.offers[0],productUrl);
  }
  const r=projection.rating;
  if(Number.isSafeInteger(r?.ratingCount)&&r.ratingCount>0&&r.ratingCount<=500&&typeof r.ratingValue==='number'&&r.ratingValue>=1&&r.ratingValue<=5)data.aggregateRating={'@type':'AggregateRating',ratingValue:r.ratingValue,ratingCount:r.ratingCount,bestRating:5,worstRating:1};
  return JSON.stringify(data).replace(/</g,'\\u003c').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}
function pageTags(product,id, photo, projection, requestedVariant, shareVariant) {
  const selected=shareVariant||(projection?.hasVariants&&projection.offers.find(o=>o.variantId===requestedVariant));
  const copy=globalThis.ImamStoreProductCopy(product);
  const heading=selected?copy.heading+' — '+plain(selected.name,150):copy.heading;
  const title=selected?heading+' | ImamStore':copy.title;
  const descr=copy.description;
  // The real product content is currently at the query URL. /p/<id>/ redirects there.
  const canonical = ORIGIN + '/?product=' + encodeURIComponent(id);
  // Only the shared preview image is transformed. Detail/gallery images stay intact.
  const socialUrl=selected?canonical+'&variant='+encodeURIComponent(selected.variantId):canonical;
  const selectedPhoto=selected?photoSource({gambar:selected.image}):photo;
  const preview = shareImage(selectedPhoto,id,selected?null:product);
  const image = preview.url;
  const pairs = [
    ['property','og:type','website'], ['property','og:site_name','ImamStore'],
    ['property','og:locale','id_ID'], ['property','og:title',title],
    ['property','og:description',descr], ['property','og:url',socialUrl],
    ['name','twitter:card',image?'summary_large_image':'summary'],
    ['name','twitter:title',title],['name','twitter:description',descr]
  ];
  if (image) {
    pairs.push(['property','og:image',image],['property','og:image:secure_url',image],
      ['property','og:image:alt',plain(heading,150)],['name','twitter:image',image]);
    if (preview.kind==='image-cdn' || preview.kind==='prebuilt') {
      pairs.push(['property','og:image:type','image/jpeg']);
      if (preview.width && preview.height) {
        pairs.push(['property','og:image:width',String(preview.width)],
          ['property','og:image:height',String(preview.height)]);
      }
    } else if (selectedPhoto?.kind==='inline') {
      const mime = /^data:(image\/(?:png|jpe?g|webp|gif));base64,/i.exec(selectedPhoto.source)?.[1];
      if (mime) pairs.push(['property','og:image:type',mime==='image/jpg'?'image/jpeg':mime]);
    }
  }
  const tags = pairs.map(([attr,key,value])=>`<meta ${attr}="${escapeHtml(key)}" content="${escapeHtml(value)}">`).join('\n');
  return {tags,heading,excerpt:plain(product.deskripsi||product.description,200),previewPhoto:selectedPhoto?.kind==='url'?selectedPhoto.source:image,title,descr,canonical,image,imageKind:preview.kind,
    productSchema:productJsonLd(product,id,photo,projection,requestedVariant),variantsDeferred:projection?.hasVariants===true};
}
function inject(html,meta) {
  // Hydrate the existing deep-link entry before the browser opens the same product.
  const end = html.search(/<\/head\s*>/i);
  if (end < 0) return html;
  const head = html.slice(0,end);
  const body = html.slice(end)
    .replace('id="imamstoreDeepLinkGate"','id="imamstoreDeepLinkGate" data-product-entry')
    .replace('<h1 data-store-heading><span data-store-name>store.imamsales.com</span></h1>',
      '<h2 data-store-heading><span data-store-name>store.imamsales.com</span></h2>')
    .replace('<span class="dl-brand">ImamStore</span>',()=>(meta.previewPhoto?'<img class="dl-photo" alt="" src="'+escapeHtml(meta.previewPhoto)+'" decoding="async">':'')+'<h1 class="dl-brand">'+escapeHtml(meta.heading)+'</h1>'+(meta.excerpt?'<p class="dl-description">'+escapeHtml(meta.excerpt)+'</p>':''));
  // Remove OLD static social tags instead of stacking conflicting OG values.
  let updated = head.replace(/<script\b(?=[^>]*\bid\s*=\s*["']imamstore-product-jsonld["'])[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<meta\b[^>]*>/gi, tag => /\b(?:property|name)\s*=\s*["'](?:og:|twitter:)/i.test(tag) ? '' : tag);
  updated = updated.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,()=>'<title>'+escapeHtml(meta.title)+'</title>');
  updated = updated.replace(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i,
    ()=>`<meta name="description" content="${escapeHtml(meta.descr)}">`);
  updated = updated.replace(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}">`);
  const schemaTag=meta.productSchema
    ? '<script id="imamstore-product-jsonld" type="application/ld+json">'+meta.productSchema+'</script>\n' : '';
  updated = updated.replace(/<head\b([^>]*)>/i,(match)=>match+'\n<!-- ImamStore: OG metadata generated server-side -->\n'+meta.tags+'\n'+schemaTag+'<noscript><style>#imamstoreDeepLinkGate[data-product-entry]{display:flex;position:static;padding:1rem}#imamstoreDeepLinkGate .dl-spinner{display:none}</style></noscript>');
  return updated+body;
}

function inlineImage(source) {
  const match=/^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(source);
  if (!match) return null;
  const base64=match[2].replace(/\s/g,'');
  const size=Math.floor(base64.length*3/4);
  if (size<40 || size>MAX_IMAGE_BYTES) return null;
  try {
    const binary=atob(base64);
    if (binary.length>MAX_IMAGE_BYTES) return null;
    const data=Uint8Array.from(binary,c=>c.charCodeAt(0));
    const mime=match[1].toLowerCase()==='image/jpg'?'image/jpeg':match[1].toLowerCase();
    return {data,mime};
  } catch {return null;}
}
export default async function productOpenGraph(request,context) {
  const url = new URL(request.url);
  // This repository also deploys the main website. Never alter responses there.
  if (url.hostname !== 'store.imamsales.com') return context.next();
  const imagePrefix = '/_share-image/';
  if (url.pathname.startsWith(imagePrefix)) {
    const id=decodeURIComponent(url.pathname.slice(imagePrefix.length));
    if (!validId(id)) return new Response('Not found',{status:404});
    if (request.method!=='GET'&&request.method!=='HEAD') return new Response('Method Not Allowed',{status:405});
    const {product}=await loadProduct(request,id);
    const photo=photoSource(product);
    const image=photo?.kind==='inline'?inlineImage(photo.source):null;
    if (!image) return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
    const headers={'Content-Type':image.mime,'Cache-Control':'public, max-age=3600','Netlify-CDN-Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'};
    return new Response(request.method==='HEAD'?null:image.data,{status:200,headers});
  }
  const shareMatch=/^\/p\/([A-Za-z0-9_-]{1,120})\/?$/.exec(url.pathname);
  if(shareMatch&&['GET','HEAD'].includes(request.method)){
    const destination=new URL('/',ORIGIN);
    destination.searchParams.set('product',shareMatch[1]);
    for(const [key,value] of url.searchParams)if(key!=='product')destination.searchParams.append(key,value);
    return new Response(null,{status:302,headers:{Location:destination.href,'Cache-Control':'no-store'}});
  }
  if (url.pathname !== '/' || !['GET','HEAD'].includes(request.method)) return context.next();
  const id=url.searchParams.get('product');
  if (!validId(id)) return context.next();
  // Keep non-HTML/API requests on the original route.
  const accept=request.headers.get('accept')||'';
  if (accept && !accept.includes('text/html') && !accept.includes('*/*')) return context.next();
  const selectors=url.searchParams.getAll('variant');
  const requestedVariant=selectors.length===0?'':selectors.length===1&&stableVariantId(selectors[0])?selectors[0]:'!invalid';
  const loaded=await loadProduct(request,id,requestedVariant);
  const {product}=loaded;
  if(!product){
    const original=await context.next();
    if(!(original.headers.get('content-type')||'').includes('text/html')) return original;
    const headers=new Headers(original.headers);
    headers.set('Cache-Control','no-store');headers.set('Netlify-CDN-Cache-Control','no-store');
    headers.set('X-ImamStore-SEO','R62B-'+loaded.state);
    if(!original.ok)return original;
    const absent=loaded.state==='hidden'||loaded.state==='missing';
    if(absent)headers.set('X-Robots-Tag','noindex');
    else headers.set('Retry-After','60');
    if(request.method==='GET'){
      const marker=absent?'data-entry-absent':'data-entry-unverified';
      const html=(await original.text()).replace('id="imamstoreDeepLinkGate"','id="imamstoreDeepLinkGate" '+marker);
      for(const key of ['Content-Length','Content-Encoding','ETag'])headers.delete(key);
      return new Response(html,{status:absent?404:503,headers});
    }
    return new Response(null,{status:absent?404:503,headers});
  }
  const photo=photoSource(product);
  const meta=pageTags(product,id,photo,loaded.projection,requestedVariant,loaded.shareVariant);
  const originResponse=await context.next();
  if (!originResponse.ok || !(originResponse.headers.get('content-type')||'').includes('text/html')) return originResponse;
  const html=await originResponse.text();
  const headers=new Headers(originResponse.headers);
  headers.delete('content-length'); headers.delete('content-encoding');headers.delete('etag');
  headers.set('Content-Type','text/html; charset=utf-8');
  // Fresh price and availability: never cache a live Offer across flash/stock changes.
  headers.set('Cache-Control','no-store');
  headers.set('Netlify-CDN-Cache-Control','no-store');
  headers.delete('Netlify-Vary');
  headers.delete('Netlify-Cache-Tag');
  headers.set('X-ImamStore-SEO','R62B-'+loaded.state+(meta.productSchema?(loaded.projection?.hasVariants?'-group':'-offer'):meta.variantsDeferred?'-variants-deferred':'-no-offer'));
  headers.set('X-ImamStore-OG',meta.image?'server-image-ready':'server-product-no-image');
  headers.set('X-ImamStore-OG-Image',meta.imageKind);
  return new Response(request.method==='HEAD'?null:inject(html,meta),{status:originResponse.status,headers});
}
export const config = { path:['/','/_share-image/:id','/p/:id/'], cache:'manual' };
