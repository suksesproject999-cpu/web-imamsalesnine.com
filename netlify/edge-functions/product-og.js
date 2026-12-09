import '../../store/assets/js/products/share-image.js';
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
      const good=rows.length>=1&&rows.length<=60&&new Set(rows.map(o=>o.variantId)).size===rows.length&&rows.every(o=>stableVariantId(o?.variantId)&&typeof o.name==='string'&&o.name.length<=150&&o.name.trim()&&photoSource({gambar:o.image})?.kind==='url'&&Number.isSafeInteger(o.price)&&o.price>0&&o.price<=1_000_000_000&&[null,0,1].includes(o.quantity));
      projection={hasVariants:true,offers:good?rows:[],groupEligible:good&&q.groupEligible===true&&q.totalVariants===rows.length,totalVariants:q.totalVariants,defaultVariantId:good&&rows.some(o=>o.variantId===q.defaultVariantId)?q.defaultVariantId:null,rating:q.rating};
    }
    else if(loaded.state==='cms'&&q?.hasVariants===false&&Array.isArray(q.offers)&&q.offers.length===1){
      const o=q.offers[0];
      if(Number.isSafeInteger(o?.price)&&o.price>0&&o.price<=1_000_000_000&&[null,0,1].includes(o.quantity))projection=q;
    }
    const sku=loaded.shareVariant;
    const shareVariant=loaded.state==='cms'&&sku&&stableVariantId(variant)&&sku.variantId===variant&&typeof sku.name==='string'&&sku.name.trim()&&sku.name.length<=150
      ?{variantId:variant,name:sku.name,image:sku.image,photoCandidates:sku.photoCandidates}:null;
    return {product:loaded.product,state:loaded.state,projection,shareVariant};
  } catch {
    return {product:await preparedProduct(id),state:'unverified',projection:null};
  }
}
// Read only the JPEG header, so the OG dimensions describe the actual image.
// Never advertise a landscape ratio for a square photo, and never delay detail
// loading indefinitely when the image CDN is unavailable.
function jpegDimensions(bytes){
  if(bytes[0]!==255||bytes[1]!==216)return null;
  let i=2;
  while(i+8<bytes.length){
    if(bytes[i++]!==255)return null;
    while(bytes[i]===255)i++;
    const marker=bytes[i++];
    if(marker===218||marker===217)return null;
    if(i+2>bytes.length)return null;
    const length=bytes[i]*256+bytes[i+1];
    if(length<2)return null;
    if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&length>=8&&i+7<bytes.length){
      const height=bytes[i+3]*256+bytes[i+4],width=bytes[i+5]*256+bytes[i+6];
      return width&&height?{width,height}:null;
    }
    i+=length;
  }
  return null;
}
async function probeImage(url,deadline){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),Math.max(1,Math.min(1000,deadline-Date.now())));
  let reader;
  try{
    const response=await fetch(url,{headers:{Range:'bytes=0-65535',Accept:'image/*'},redirect:'error',signal:controller.signal});
    const mime=(response.headers.get('Content-Type')||'').split(';')[0].toLowerCase();
    if(!response.ok||!/^image\/(?:jpeg|png|webp|gif|avif)$/.test(mime)){
      response.body?.cancel().catch(()=>{});return response.status>=500||response.status===429?{state:'unknown'}:{state:'bad'};
    }
    if(mime!=='image/jpeg'){response.body?.cancel().catch(()=>{});return {state:'ok',mime};}
    reader=response.body.getReader();
    const bytes=new Uint8Array(65536);
    let offset=0;
    while(offset<bytes.length){
      const {done,value}=await reader.read();
      if(done)break;
      const size=Math.min(value.length,bytes.length-offset);
      bytes.set(value.subarray(0,size),offset);offset+=size;
      const dimensions=jpegDimensions(bytes.subarray(0,offset));
      if(dimensions)return {state:'ok',mime,...dimensions};
    }
    return {state:'ok',mime};
  }catch{return {state:'unknown'};}
  finally{clearTimeout(timeout);if(reader)reader.cancel().catch(()=>{});}
}
// Resolve dynamically from CMS, not a generated share-data file. A failed CDN
// transform must never hide a readable original. Probe only owned static images.
function shareCandidates(primary,aliases){
  const result=[];
  for(const value of [primary,...(Array.isArray(aliases)?aliases.slice(0,4):[])]){
    const p=photoSource({gambar:value});
    if(p&&p.source.length<=(p.kind==='inline'?4_000_000:4096)&&!result.some(x=>x.source===p.source))result.push(p);
  }
  return result;
}
async function shareImage(candidates,id){
  const deadline=Date.now()+2400;
  let uncertain=null;
  const seen=new Set();
  for(const {photo,variant} of candidates){
    if(seen.has(photo.source))continue;seen.add(photo.source);
    if(photo.kind==='inline'){
      const content=inlineImage(photo.source);
      if(content)return {url:ORIGIN+'/_share-image/'+encodeURIComponent(id)+(variant?'?variant='+encodeURIComponent(variant):''),kind:'inline',mime:content.mime,source:null};
      continue;
    }
    const original=photo.source;
    const url=new URL(original);
    const transformed=globalThis.ImamStoreShareImage.preview(original);
    // No network access to arbitrary CMS-supplied remote hosts.
    if(url.origin!==ORIGIN||!url.pathname.startsWith('/images/'))return {url:original,kind:'original',source:original};
    let originalUncertain=false;
    for(const candidate of [...new Set([transformed.url,original])]){
      const info=Date.now()<deadline?await probeImage(candidate,deadline):{state:'unknown'};
      const output={url:candidate,kind:info.mime==='image/jpeg'?'native-jpeg':'original',source:original,mime:info.mime,width:info.width,height:info.height};
      if(info.state==='ok')return output;
      if(candidate===original&&info.state==='unknown')originalUncertain=true;
    }
    if(originalUncertain&&!uncertain)uncertain={url:original,kind:'original',source:original};
  }
  return uncertain||{url:'',kind:'missing'};
}
// Only a complete, verified direct CMS projection may produce an Offer.
// Variant URLs do not yet preselect a SKU. Do not misuse AggregateOffer to
// represent variants, nor publish one misleading price for a variant family.
function productJsonLd(product,id,photo,projection,requestedVariant) {
  const name=plain(globalThis.ImamStoreProductCopy(product).heading,180);
  if(!name||!projection)return '';
  const productUrl=ORIGIN+'/?product='+encodeURIComponent(id);
  const data={'@context':'https://schema.org','@type':'Product',name,url:productUrl};
  const description=plain(product.deskripsi||product.description||'',500);
  if(description)data.description=description;
  const brand=plain(typeof product.merek==='string'?product.merek:typeof product.brand==='string'?product.brand:'',90);
  if(brand)data.brand={'@type':'Brand',name:brand};
  const offer=(o,url)=>({'@type':'Offer',url,priceCurrency:'IDR',price:String(o.price),...(o.quantity===null?{}:{availability:'https://schema.org/'+(o.quantity>0?'InStock':'OutOfStock')})});
  if(projection.hasVariants){
    const rows=projection.offers;
    if(rows.length<1||requestedVariant&&!rows.some(o=>o.variantId===requestedVariant))return '';
    if(!projection.groupEligible){
      const o=rows.find(o=>o.variantId===(requestedVariant||projection.defaultVariantId));if(!o)return '';
      const url=productUrl+'&variant='+encodeURIComponent(o.variantId);
      data.name=name+' — '+plain(o.name,150);data.sku=id+'_'+o.variantId;data.image=[o.image];data.offers=offer(o,url);data.additionalProperty={'@type':'PropertyValue',name:'Pilihan varian',value:o.name};
      for(const k of ['color','size','material','pattern'])if(o.attrs?.[k])data[k]=plain(o.attrs[k],100);
    }else{
    data['@type']='ProductGroup';data.productGroupID=id;
    if(photo?.kind==='url')data.image=[photo.source];
    // Explicit dimensions or exact recognized color labels from the public resolver.
    const dims=['color','size','material','pattern'].filter(k=>rows.every(o=>typeof o.attrs?.[k]==='string'&&o.attrs[k].trim())&&new Set(rows.map(o=>o.attrs[k])).size>1);
    if(dims.length&&new Set(rows.map(o=>JSON.stringify(dims.map(k=>o.attrs[k])))).size===rows.length)data.variesBy=dims.map(k=>'https://schema.org/'+k);
    data.hasVariant=rows.map(o=>{
      const url=productUrl+'&variant='+encodeURIComponent(o.variantId);
      const v={'@type':'Product',name:name+' - '+plain(o.name,150),sku:id+'_'+o.variantId,url,image:[o.image],additionalProperty:{'@type':'PropertyValue',name:'Pilihan varian',value:o.name},offers:offer(o,url)};
      for(const k of ['color','size','material','pattern'])if(typeof o.attrs?.[k]==='string'&&o.attrs[k].trim())v[k]=plain(o.attrs[k],100);
      return v;
    });
    }
  }else{
    if(requestedVariant||projection.offers.length!==1||photo?.kind!=='url')return '';
    data.image=[photo.source];const sku=plain(typeof product.sku==='string'?product.sku:'',90);if(sku)data.sku=sku;
    data.offers=offer(projection.offers[0],productUrl);
  }
  const r=projection.rating;
  if((!projection.hasVariants||projection.groupEligible||projection.totalVariants===1)&&Number.isSafeInteger(r?.ratingCount)&&r.ratingCount>0&&r.ratingCount<=500&&typeof r.ratingValue==='number'&&r.ratingValue>=1&&r.ratingValue<=5)data.aggregateRating={'@type':'AggregateRating',ratingValue:r.ratingValue,ratingCount:r.ratingCount,bestRating:5,worstRating:1};
  return JSON.stringify(data).replace(/</g,'\\u003c').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
}
async function pageTags(product,id, photo, projection, requestedVariant, shareVariant) {
  const selected=shareVariant||(projection?.hasVariants&&projection.offers.find(o=>o.variantId===requestedVariant));
  const copy=globalThis.ImamStoreProductCopy(product);
  const heading=selected?copy.heading+' — '+plain(selected.name,150):copy.heading;
  const title=selected?heading+' | ImamStore':copy.title;
  const descr=copy.description;
  // The real product content is currently at the query URL. /p/<id>/ redirects there.
  const canonical = ORIGIN + '/?product=' + encodeURIComponent(id);
  // Only the shared preview image is transformed. Detail/gallery images stay intact.
  const socialUrl=selected?canonical+'&variant='+encodeURIComponent(selected.variantId):canonical;
  const candidates=[...(selected?shareCandidates(selected.image,selected.photoCandidates).map(photo=>({photo,variant:selected.variantId})):[]),
    ...shareCandidates(product.gambar,product.photoCandidates).map(photo=>({photo})),
    ...(!requestedVariant?shareCandidates(product.galleryFallback).map(photo=>({photo})):[])];
  const preview=await shareImage(candidates,id);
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
    if (preview.kind==='native-jpeg') {
      pairs.push(['property','og:image:type','image/jpeg']);
      if (preview.width && preview.height) {
        pairs.push(['property','og:image:width',String(preview.width)],
          ['property','og:image:height',String(preview.height)]);
      }
    } else if(preview.mime) pairs.push(['property','og:image:type',preview.mime]);
  }
  const tags = pairs.map(([attr,key,value])=>`<meta ${attr}="${escapeHtml(key)}" content="${escapeHtml(value)}">`).join('\n');
  return {tags,heading,excerpt:plain(product.deskripsi||product.description,200),previewPhoto:preview.source||image,title,descr,canonical,image,imageKind:preview.kind,
    pageSchema:JSON.stringify({'@context':'https://schema.org','@type':'WebPage','@id':canonical+'#webpage',url:canonical,name:copy.heading,description:descr,...(photo?{primaryImageOfPage:{'@type':'ImageObject',contentUrl:globalThis.ImamStoreShareImage.publicSource(photo,id)}}:{})}).replace(/</g,'\\u003c').replace(/&/g,'\\u0026'),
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
    .replace('<span class="dl-brand">ImamStore</span>',()=>(meta.previewPhoto?'<img class="dl-photo" alt="'+escapeHtml(meta.heading)+'" src="'+escapeHtml(meta.previewPhoto)+'" decoding="async">':'')+'<h1 class="dl-brand">'+escapeHtml(meta.heading)+'</h1>'+(meta.excerpt?'<p class="dl-description">'+escapeHtml(meta.excerpt)+'</p>':''));
  // Remove OLD static social tags instead of stacking conflicting OG values.
  let updated = head.replace(/<script\b(?=[^>]*\bid\s*=\s*["']imamstore-product-jsonld["'])[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<meta\b[^>]*>/gi, tag => /\b(?:property|name)\s*=\s*["'](?:og:|twitter:)/i.test(tag) ? '' : tag);
  updated = updated.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i,()=>'<title>'+escapeHtml(meta.title)+'</title>');
  updated = updated.replace(/<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i,
    ()=>`<meta name="description" content="${escapeHtml(meta.descr)}">`);
  updated = updated.replace(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}">`);
  const schemaTag=meta.productSchema
    ? '<script id="imamstore-product-jsonld" type="application/ld+json">'+meta.productSchema+'</script>\n' : '';
  const pageTag='<script id="imamstore-seo-page-jsonld" type="application/ld+json">'+meta.pageSchema+'</script>\n';
  updated = updated.replace(/<head\b([^>]*)>/i,(match)=>match+'\n<!-- ImamStore: OG metadata generated server-side -->\n'+meta.tags+'\n'+pageTag+schemaTag+'<noscript><style>#imamstoreDeepLinkGate[data-product-entry]{display:flex;position:static;padding:1rem}#imamstoreDeepLinkGate .dl-spinner{display:none}</style></noscript>');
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
  const mode=new Map([['/sitemap.xml','sitemap'],['/merchant-feed.xml','merchant'],['/seo-audit.json','audit']]).get(url.pathname);
  if(mode){
    if(!['GET','HEAD'].includes(request.method))return new Response('Method Not Allowed',{status:405});
    try{
      const upstream=await fetch(ORIGIN+'/.netlify/functions/seo-product?catalog='+mode,{redirect:'error',signal:AbortSignal.timeout(12000)});
      const type=upstream.headers.get('content-type')||'';
      if(!upstream.ok||!type.includes(mode==='audit'?'application/json':'application/xml'))throw Error('CATALOG_UNAVAILABLE');
      return new Response(request.method==='HEAD'?null:upstream.body,{headers:{'Content-Type':type,'Cache-Control':'public, max-age=0, s-maxage='+(mode==='sitemap'?300:60),'Netlify-CDN-Cache-Control':'public, s-maxage='+(mode==='sitemap'?300:60),'X-Content-Type-Options':'nosniff','X-ImamStore-SEO':'R69.1-'+mode}});
    }catch{return new Response('Catalog temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store','Retry-After':'120'}});}
  }
  const imagePrefix = '/_share-image/';
  if (url.pathname.startsWith(imagePrefix)) {
    const id=decodeURIComponent(url.pathname.slice(imagePrefix.length));
    if (!validId(id)) return new Response('Not found',{status:404});
    if (request.method!=='GET'&&request.method!=='HEAD') return new Response('Method Not Allowed',{status:405});
    const variants=url.searchParams.getAll('variant');
    if(variants.length>1||variants.length===1&&!stableVariantId(variants[0]))return new Response('Not found',{status:404});
    const {product,shareVariant}=await loadProduct(request,id,variants[0]);
    const photo=variants.length?photoSource({gambar:shareVariant?.image}):photoSource(product);
    const image=photo?.kind==='inline'?inlineImage(photo.source):null;
    if (!image) return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
    const headers={'Content-Type':image.mime,'Cache-Control':'public, max-age=60','Netlify-CDN-Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'};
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
  const [meta,originResponse]=await Promise.all([pageTags(product,id,photo,loaded.projection,requestedVariant,loaded.shareVariant),context.next()]);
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
  headers.set('X-ImamStore-SEO','R69.1-'+loaded.state+(meta.productSchema?(loaded.projection?.groupEligible?'-group':'-offer'):meta.variantsDeferred?'-variants-deferred':'-no-offer'));
  if(loaded.state==='unverified')headers.set('Retry-After','60');
  headers.set('X-ImamStore-OG',meta.image?'server-image-ready':'server-product-no-image');
  headers.set('X-ImamStore-OG-Image',meta.imageKind);
  return new Response(request.method==='HEAD'?null:inject(html,meta),{status:loaded.state==='unverified'?503:originResponse.status,headers});
}
export const config = { path:['/','/_share-image/:id','/p/:id/','/sitemap.xml','/merchant-feed.xml','/seo-audit.json'], cache:'manual' };
