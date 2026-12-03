/**
 * ImamStore product Open Graph response - Netlify Edge Function.
 * Receives /?product=<ID> and /_share-image/<ID>.
 * Sends real Open Graph tags IN THE INITIAL HTML, before any JS runs.
 * Uses only product data that is already public in Firestore Security Rules.
 */
import {describeCatalogOffers} from '../../store/netlify/lib/checkout-quote.mjs';

const FIRESTORE = 'https://firestore.googleapis.com/v1/projects/apin-web/databases/(default)/documents';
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
function decodeField(v) {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue?.values || []).map(decodeField);
  if ('mapValue' in v) return decodeFields(v.mapValue?.fields || {});
  return undefined;
}
function decodeFields(fields) { return Object.fromEntries(Object.entries(fields || {}).map(([k,v]) => [k,decodeField(v)])); }
function productFromDocument(doc) {
  if (!doc?.fields) return null;
  const id = decodeField(doc.fields.id) ?? String(doc.name || '').split('/').pop();
  return { ...decodeFields(doc.fields), id:String(id) };
}
function rawPhotoCandidates(product) {
  if (!product) return [];
  return [product.gambar,product.image,product.thumbnail,product.foto,product.fotoUtama,
    product.mainImage,product.photo,product.imageUrl,
    ...(Array.isArray(product.gallery)?product.gallery:[]),
    ...(Array.isArray(product.galeri)?product.galeri:[]),
    ...(Array.isArray(product.images)?product.images:[]),
    ...(Array.isArray(product.fotoProduk)?product.fotoProduk:[])];
}
function photoSource(product) {
  for (const candidate of rawPhotoCandidates(product)) {
    const value = typeof candidate === 'string' ? candidate : (candidate?.url || candidate?.src || candidate?.gambar || candidate?.image);
    if (typeof value !== 'string') continue;
    const raw = value.trim();
    if (!raw || /(?:no-image\.|placeholder\.)/i.test(raw)) continue;
    if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) return {kind:'inline',source:raw};
    try {
      const url = new URL(raw, ORIGIN + '/');
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const host = url.hostname.toLowerCase();
      if (host==='localhost'||host.endsWith('.local')||host==='0.0.0.0'||host==='::1'||/^127\./.test(host)||/^10\./.test(host)||/^192\.168\./.test(host)||/^169\.254\./.test(host)||/^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) continue;
      return {kind:'url',source:url.href};
    } catch { /* Try next photo */ }
  }
  return null;
}
// A 404 is distinct from a transport/permission failure. Never treat an outage
// as proof that a CMS override (including hidden or sold-out state) is absent.
async function liveJson(url, {allowMissing=false,...options}={}) {
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(3500),
    headers:{Accept:'application/json','Cache-Control':'no-cache',...(options.headers||{})}});
  if(response.status===404&&allowMissing) return null;
  if(!response.ok) throw Error('CATALOG_UNAVAILABLE');
  return response.json();
}
function visible(p) {
  return !!p&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&
    !['nonaktif','draft','private','unpublished','deleted','archived','hidden','inactive','pending'].includes(String(p.status||'').trim().toLowerCase())&&
    !['private','hidden','draft','unpublished'].includes(String(p.visibility||'').trim().toLowerCase());
}
async function liveCMS(id) {
  const direct=await liveJson(FIRESTORE+'/cms_products/'+encodeURIComponent(id),{allowMissing:true});
  if(direct!==null){
    const product=productFromDocument(direct);
    if(!product||String(product.id)!==id) throw Error('CMS_ID_CONFLICT');
    return {product,direct:true};
  }
  // Legacy aliases are supported for metadata only; checkout reads direct ID.
  const values=[{stringValue:id}];
  if(/^(0|[1-9]\d{0,14})$/.test(id)) values.push({integerValue:id});
  const rows=await liveJson(FIRESTORE+':runQuery',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({structuredQuery:{from:[{collectionId:'cms_products'}],where:{fieldFilter:{field:{fieldPath:'id'},op:'IN',value:{arrayValue:{values}}}},limit:2}})});
  if(!Array.isArray(rows)) throw Error('CMS_QUERY_INVALID');
  const matches=rows.filter(row=>row.document).map(row=>productFromDocument(row.document));
  if(matches.length>1||matches.some(p=>!p||String(p.id)!==id)) throw Error('CMS_ID_CONFLICT');
  return {product:matches[0]||null,direct:false};
}
async function liveSeed(id) {
  const rows=await liveJson(ORIGIN+'/produk.json');
  if(!Array.isArray(rows)) throw Error('SEED_CATALOG_INVALID');
  const matches=rows.filter(p=>p&&String(p.id)===id);
  if(matches.length>1) throw Error('SEED_ID_CONFLICT');
  return matches[0]||null;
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

async function loadProduct(request,id) {
  const [cms,seed]=await Promise.allSettled([liveCMS(id),liveSeed(id)]);
  // Even if seed lookup fails, a hidden CMS document must never be resurrected.
  if(cms.status==='fulfilled'&&cms.value.product&&!visible(cms.value.product)) return {product:null,state:'hidden',trusted:false};
  if(cms.status==='fulfilled'&&seed.status==='fulfilled'){
    const current=cms.value.product?{...(seed.value||{}),...cms.value.product,id}:seed.value;
    if(!current) return {product:null,state:'missing',trusted:false};
    if(!visible(current)) return {product:null,state:'hidden',trusted:false};
    return {product:current,state:cms.value.direct?'cms':'legacy-or-seed',trusted:cms.value.direct};
  }
  // Preserve link preview during outages, but never publish stale commercial claims.
  const ready=cms.status==='fulfilled'&&cms.value.product?cms.value.product:await preparedProduct(id);
  return {product:ready,state:'unverified',trusted:false};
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
function productJsonLd(product,id,photo,projection) {
  const name=plain(product.nama || product.name || '',180);
  if(!name||!projection||projection.hasVariants||projection.offers.length!==1||photo?.kind!=='url') return '';
  const offer=projection.offers[0];
  if(offer.quantity===null) return '';
  const productUrl=ORIGIN+'/?product='+encodeURIComponent(id);
  const data={'@context':'https://schema.org','@type':'Product',name,url:productUrl,image:[photo.source]};
  const description=plain(product.deskripsi||product.description||'',500);
  if(description) data.description=description;
  const brand=plain(typeof product.merek==='string'?product.merek:typeof product.brand==='string'?product.brand:'',90);
  if(brand) data.brand={'@type':'Brand',name:brand};
  const sku=plain(typeof product.sku==='string'?product.sku:'',90);
  if(sku) data.sku=sku;
  data.offers={'@type':'Offer',url:productUrl,priceCurrency:'IDR',price:String(offer.price),
    availability:'https://schema.org/'+(offer.quantity>0?'InStock':'OutOfStock')};
  return JSON.stringify(data).replace(/</g,'\\u003c').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}
function pageTags(product,id, photo, trusted) {
  let projection=null;
  if(trusted){try{projection=describeCatalogOffers(product);}catch{/* Omit uncertain commercial claims. */}}
  const title = plain(product.nama || product.name || 'Produk ImamStore', 90) + ' | ImamStore';
  const descr = [plain(product.deskripsi || product.description || '',150),'Lihat foto, varian dan ulasan di ImamStore.'].filter(Boolean).join(' ').slice(0,250);
  // The real product content is currently at the query URL. /p/<id>/ redirects there.
  const canonical = ORIGIN + '/?product=' + encodeURIComponent(id);
  // Only the shared preview image is transformed. Detail/gallery images stay intact.
  const preview = shareImage(photo,id,product);
  const image = preview.url;
  const pairs = [
    ['property','og:type','website'], ['property','og:site_name','ImamStore'],
    ['property','og:locale','id_ID'], ['property','og:title',title],
    ['property','og:description',descr], ['property','og:url',canonical],
    ['name','twitter:card',image?'summary_large_image':'summary'],
    ['name','twitter:title',title],['name','twitter:description',descr]
  ];
  if (image) {
    pairs.push(['property','og:image',image],['property','og:image:secure_url',image],
      ['property','og:image:alt',plain(product.nama || product.name,90)],['name','twitter:image',image]);
    if (preview.kind==='image-cdn' || preview.kind==='prebuilt') {
      pairs.push(['property','og:image:type','image/jpeg']);
      if (preview.width && preview.height) {
        pairs.push(['property','og:image:width',String(preview.width)],
          ['property','og:image:height',String(preview.height)]);
      }
    } else if (photo.kind==='inline') {
      const mime = /^data:(image\/(?:png|jpe?g|webp|gif));base64,/i.exec(photo.source)?.[1];
      if (mime) pairs.push(['property','og:image:type',mime==='image/jpg'?'image/jpeg':mime]);
    }
  }
  const tags = pairs.map(([attr,key,value])=>`<meta ${attr}="${escapeHtml(key)}" content="${escapeHtml(value)}">`).join('\n');
  return {tags,title,descr,canonical,image,imageKind:preview.kind,
    productSchema:productJsonLd(product,id,photo,projection),variantsDeferred:projection?.hasVariants===true};
}
function inject(html,meta) {
  // Only transform HEAD; never modify a product's body, CSS, or JS.
  const end = html.search(/<\/head\s*>/i);
  if (end < 0) return html;
  const head = html.slice(0,end);
  const body = html.slice(end);
  // Remove OLD static social tags instead of stacking conflicting OG values.
  let updated = head.replace(/<script\b(?=[^>]*\bid\s*=\s*["']imamstore-product-jsonld["'])[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<meta\b[^>]*>/gi, tag => /\b(?:property|name)\s*=\s*["'](?:og:|twitter:)/i.test(tag) ? '' : tag);
  updated = updated.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,'<title>'+escapeHtml(meta.title)+'</title>');
  updated = updated.replace(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i,
    `<meta name="description" content="${escapeHtml(meta.descr)}">`);
  updated = updated.replace(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}">`);
  const schemaTag=meta.productSchema
    ? '<script id="imamstore-product-jsonld" type="application/ld+json">'+meta.productSchema+'</script>\n' : '';
  updated = updated.replace(/<head\b([^>]*)>/i,(match)=>match+'\n<!-- ImamStore: OG metadata generated server-side -->\n'+meta.tags+'\n'+schemaTag);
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
  // SEO-2B.2: /p/<id>/ is a social-preview redirect to /?product=<id>.
  // Make its canonical point at the real product content until /p/ is
  // served as an actual product page. Preserve the existing redirect & OG tags.
  const shareMatch = /^\/p\/([A-Za-z0-9_-]{1,120})\/$/.exec(url.pathname);
  if (shareMatch && request.method === 'GET') {
    const accept = request.headers.get('accept') || '';
    if (accept && !accept.includes('text/html') && !accept.includes('*/*')) return context.next();
    const original = await context.next();
    if (!original.ok || !(original.headers.get('content-type') || '').includes('text/html')) return original;
    const html = await original.text();
    // Update only canonical, not OG images, titles, scripts or redirect mechanics.
    const canonicalTag = /<link\b(?=[^>]*\brel\s*=\s*["']canonical["'])[^>]*>/i;
    if (!canonicalTag.test(html)) {
      const headers = new Headers(original.headers);
      headers.delete('content-length'); headers.delete('content-encoding'); headers.delete('etag');
      return new Response(html, {status: original.status, headers});
    }
    const canonicalUrl = ORIGIN + '/?product=' + encodeURIComponent(shareMatch[1]);
    const output = html.replace(canonicalTag, '<link rel="canonical" href="' + escapeHtml(canonicalUrl) + '">');
    const headers = new Headers(original.headers);
    headers.delete('content-length'); headers.delete('content-encoding'); headers.delete('etag');
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('X-ImamStore-SEO', 'redirect-canonical-aligned');
    return new Response(output, {status: original.status, headers});
  }
  if (url.pathname !== '/' || request.method !== 'GET') return context.next();
  const id=url.searchParams.get('product');
  if (!validId(id)) return context.next();
  // Keep non-HTML/API requests on the original route.
  const accept=request.headers.get('accept')||'';
  if (accept && !accept.includes('text/html') && !accept.includes('*/*')) return context.next();
  const loaded=await loadProduct(request,id);
  const {product}=loaded;
  if(!product){
    const original=await context.next();
    if(!(original.headers.get('content-type')||'').includes('text/html')) return original;
    const headers=new Headers(original.headers);
    headers.set('Cache-Control','no-store');headers.set('Netlify-CDN-Cache-Control','no-store');
    headers.set('X-ImamStore-SEO','R62B-'+loaded.state);
    if(loaded.state==='hidden') headers.set('X-Robots-Tag','noindex');
    return new Response(original.body,{status:original.status,headers});
  }
  const photo=photoSource(product);
  const meta=pageTags(product,id,photo,loaded.trusted);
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
  headers.set('X-ImamStore-SEO','R62B-'+loaded.state+(meta.productSchema?'-offer':meta.variantsDeferred?'-variants-deferred':'-no-offer'));
  headers.set('X-ImamStore-OG',meta.image?'server-image-ready':'server-product-no-image');
  headers.set('X-ImamStore-OG-Image',meta.imageKind);
  return new Response(inject(html,meta),{status:originResponse.status,headers});
}
export const config = { path:['/','/_share-image/:id','/p/:id/'], cache:'manual' };
