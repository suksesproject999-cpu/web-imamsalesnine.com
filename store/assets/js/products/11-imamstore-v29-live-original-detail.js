
(()=>{'use strict';
const host=document.getElementById('imamstoreLiveOriginalDetail');
let allProducts=[],currentProduct=null,currentPage='store',selectedVariant='Default',selectedQty=1,stickyClosed=false,lastCategory='',invalidDetailSelection=false;
const noOp=()=>{};
const photoAttr=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mediaLabel=(p,variant='',index=0)=>[globalThis.ImamStoreProductCopy?.(p)?.heading||p?.nama||'Produk ImamStore',variant,index?'Foto '+(index+1):'Foto utama'].filter(Boolean).join(' — ');
const formatRupiah=n=>'Rp '+Math.round(Number(n)||0).toLocaleString('id-ID');
const formatProductSold=n=>window.imamstoreFormatSold(n);
const updateStickySummary=noOp,initStickyCheckout=noOp,nineSyncHeaderCart=noOp,updateDetailProductBadge=noOp;
// Satu sumber nilai views yang sudah dikonfirmasi oleh Firestore server.
// Jangan mengambil angka awal dari katalog/cache untuk toast share-link.
const confirmedProductViews=new Map();
let viewUnsubscribe=null,viewProductId='';
function renderedProductViews(id){
 const n=confirmedProductViews.get(String(id));
 return n===undefined?'—':n.toLocaleString('id-ID');
}
function syncProductViews(id,views){
 const n=Number(views);
 if(!Number.isFinite(n)||n<0)return;
 const key=String(id),value=Math.floor(n);
 confirmedProductViews.set(key,value);
 const product=allProducts.find(p=>String(p.id)===key);
 if(product)product.views=value;
 if(String(activeProduct()?.id)===key){
  host.querySelectorAll('[data-detail-views]').forEach(el=>{
   if(el.getAttribute('data-detail-views')===key){
    el.textContent=value.toLocaleString('id-ID')+' dilihat';
   }
  });
 }
 document.dispatchEvent(new CustomEvent('nine:views-updated',{detail:{productId:key,views:value}}));
}
function subscribeProductViews(id){
 const key=String(id);
 if(key===viewProductId&&viewUnsubscribe)return;
 if(typeof viewUnsubscribe==='function')viewUnsubscribe();
 viewUnsubscribe=null;viewProductId=key;
 try{
  if(!window.firebase?.apps?.length)return;
  viewUnsubscribe=window.firebase.firestore().collection('statistik_produk').doc(key)
   .onSnapshot({includeMetadataChanges:true},snapshot=>{
    // Cache / local pending writes dapat berisi nilai sementara seperti '1'.
    // Teruskan ke tampilan dan toast hanya setelah konfirmasi server.
    if(snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites)return;
    if(snapshot.exists)syncProductViews(key,snapshot.data()?.views);
    else syncProductViews(key,0);
   },error=>console.warn('Statistik dilihat belum tersedia:',error));
 }catch(error){console.warn('Listener statistik dilihat:',error)}
}
async function incrementProductView(productId){
 const id=String(productId??'');
 if(!id)return null;
 subscribeProductViews(id);
 // Sama dengan web utama: statistik_produk/{id}.views dengan FieldValue.increment(1).
 // Cegah dua catatan akibat render ulang/navigasi singkat.
 const key='nine_v54_view_'+id;
 try{
  const last=Number(sessionStorage.getItem(key)||0);
  if(Date.now()-last<12000)return null;
  if(!window.firebase?.apps?.length)return null;
  sessionStorage.setItem(key,String(Date.now()));
  const ref=window.firebase.firestore().collection('statistik_produk').doc(id);
  await ref.set({
   views:window.firebase.firestore.FieldValue.increment(1),
   lastViewedAt:window.firebase.firestore.FieldValue.serverTimestamp()
  },{merge:true});
  const snapshot=await ref.get({source:'server'});
  const views=Number(snapshot.data()?.views);
  if(Number.isFinite(views)){syncProductViews(id,views);return views}
 }catch(error){
  console.warn('Gagal mencatat kunjungan produk:',error);
  try{sessionStorage.removeItem(key)}catch(_){}
 }
 return null;
}
window.addEventListener('pagehide',()=>{
 if(typeof viewUnsubscribe==='function'){viewUnsubscribe();viewUnsubscribe=null}
});
const RECENT_KEY='imamstore_recent_original_v60';
function productTile(p){
 // Reuse the original store-profile product-card renderer (card),
 // including live rating, sales, views, price, voucher and Flash Sale badge.
 const template=document.createElement('template');
 const render=window.imamstoreOriginalCardRenderer;
 if(typeof render!=='function'){
  console.warn('Renderer kartu profil Store belum tersedia.');
  return document.createElement('span');
 }
 template.innerHTML=render(p).trim();
 const element=template.content.firstElementChild;
 if(!element)return document.createElement('span');
 // Global [data-product-id] click/keyboard delegation already handles navigation.
 element.classList.add('nine-profile-reused-card');
 return element;
}
function fillProducts(id,items){const root=host.querySelector('#'+id);if(!root)return;root.replaceChildren(...items.map(productTile))}
function renderRelated(p){
 const root=host.querySelector('#relatedProducts');if(!root)return;
 const list=allProducts.filter(x=>String(x.id)!==String(p.id)&&x.kategori===p.kategori).slice(0,15);
 fillProducts('relatedProducts',list);
 const more=document.createElement('button');more.type='button';more.className='nine-related-see-all';more.setAttribute('aria-label','Lihat semua produk toko');
 const circle=document.createElement('span');circle.className='nine-related-see-all-icon';circle.setAttribute('aria-hidden','true');circle.textContent='›';
 const label=document.createElement('span');label.textContent='Lihat Semua';more.append(circle,label);
 more.addEventListener('click',()=>host.querySelector('#nineAllProductsSection')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}));
 root.append(more);root.scrollLeft=0;
}
function saveRecent(p){let ids=[];try{ids=JSON.parse(localStorage.getItem(RECENT_KEY)||'[]')}catch{}ids=[String(p.id),...ids.filter(x=>String(x)!==String(p.id))].slice(0,20);try{localStorage.setItem(RECENT_KEY,JSON.stringify(ids))}catch{}const history=ids.filter(id=>id!==String(p.id)).map(id=>allProducts.find(x=>String(x.id)===id)).filter(Boolean);fillProducts('recentProducts',history)}
function nineRenderAllProducts(page=1){
 const p=activeProduct(),list=allProducts.filter(x=>String(x.id)!==String(p?.id)).sort((a,b)=>Number(b.kategori===p?.kategori)-Number(a.kategori===p?.kategori));
 const per=12,total=Math.max(1,Math.ceil(list.length/per)),current=Math.min(total,Math.max(1,Number(page)||1));
 fillProducts('nineAllProductsGrid',list.slice((current-1)*per,current*per));
 const nav=host.querySelector('#nineAllPagination');if(!nav)return;
 nav.replaceChildren();
 const button=(label,pageNumber,disabled=false)=>{
  const b=document.createElement('button');b.type='button';b.textContent=label;
  b.disabled=disabled;b.className='nine-page-premium';
  if(pageNumber===current&&/^\d+$/.test(label))b.setAttribute('aria-current','page');
  b.onclick=()=>{nineRenderAllProducts(pageNumber);host.querySelector('#nineAllProductsSection')?.scrollIntoView({block:'start',behavior:'smooth'})};
  nav.append(b);
 };
 button('‹',Math.max(1,current-1),current===1);
 const numbers=new Set([1,total,current-1,current,current+1].filter(n=>n>=1&&n<=total));
 let last=0;
 for(const n of [...numbers].sort((x,y)=>x-y)){
  if(n-last>1){const dots=document.createElement('span');dots.textContent='…';dots.className='nine-page-ellipsis';nav.append(dots)}
  button(String(n),n);last=n;
 }
 button('›',Math.min(total,current+1),current===total);
}

const renderPage=html=>{host.innerHTML=html;
const product=activeProduct(),heading=host.querySelector('.product-title h1');
if(heading&&product){
 const copy=globalThis.ImamStoreProductCopy(product);
 if(copy.prefix)heading.append(copy.prefix+' ');
 if(copy.brand){const brand=document.createElement('span');brand.className='nine-inline-brand';brand.textContent=copy.brand;heading.append(brand,' ');}
 heading.append(copy.name);
}
refreshWishlist();
host.querySelector('#varian').value=selectedVariant;syncDetailVariantLabel(activeProduct());host.classList.add('open');syncSelectedVariantGallery(galleryVariantFocus,Boolean(galleryVariantFocus));document.body.classList.add('imamstore-original-open');host.scrollTop=0;window.imamstoreUnifiedCards?.syncStoreIdentity?.();window.imamstorePresenceSync?.();};
window.nineEffectivePromo=window.nineEffectivePromo||((p)=>Number(p.harga?.promo)||0);
window.nineFlashActive=window.nineFlashActive||(()=>false);
function imageOf(x){const v=typeof x==='string'?x:(x?.url||x?.src||x?.gambar||'');if(typeof v!=='string'||!v.trim()||/^(?:javascript|blob|file|vbscript):/i.test(v.trim()))return '/images/no-image.png';if(/^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,/i.test(v.trim()))return v.trim();try{return new URL(v.trim(),location.origin+'/').href}catch{return '/images/no-image.png'}}
function adapt(p){const raw=p.harga;const n=Number(typeof raw==='object'?raw?.normal:raw);const promo=Number(typeof raw==='object'?raw?.promo:p.hargaPromo);const v=Array.isArray(p.varian)?p.varian.map(x=>typeof x==='string'?x:String(x?.nama||x?.name||x?.label||x?.warna||'')).filter(Boolean):[];const pictures=[...(Array.isArray(p.gallery)?p.gallery:[]),...(Array.isArray(p.galeri)?p.galeri:[]),...(Array.isArray(p.images)?p.images:[])].map(imageOf).filter(Boolean);return {...p,id:String(p.id),nama:String(p.nama||''),gambar:imageOf(p.gambar),gallery:pictures,harga:{normal:Number.isFinite(n)?n:0,promo:Number.isFinite(promo)&&promo>0?promo:null},varian:v,stok:typeof p.stok==='object'&&p.stok?p.stok:{status:Number(p.stok)===0?'Habis':'Ready',jumlah:p.stok},garansi:p.garansi||{},spesifikasi:p.spesifikasi||{},views:Number(p.views)||0,terjual:Number(p.terjual)||0}}
/* Detail first paint uses the same authoritative price resolver as purchase sheet.
 * A product can have no parent price while each SKU has a valid price. */
/* R60: read-only product comparison; reuse current catalog and unified pricing. */
function r60Catalog(){try{const list=window.imamstoreV29?.products?.();return Array.isArray(list)?list:[]}catch{return []}}
function r60Active(p){return !!p&&p.id!=null&&p.active!==false&&p.aktif!==false&&p.deleted!==true&&p.status!=='nonaktif';}
function r60Key(v){return String(v??'').normalize('NFKC').trim().toLocaleLowerCase('id-ID');}
function r60Candidates(list,base,query){
 const cat=r60Key(base?.kategori),q=r60Key(query),seen=new Set();if(!cat||!r60Active(base))return [];
 const tokens=p=>new Set(r60Key(p?.nama).split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>=2));
 const source=tokens(base),rank=p=>[...tokens(p)].reduce((score,x)=>score+(source.has(x)?1:0),0);
 return list.filter(p=>{const id=String(p?.id);if(!r60Active(p)||id===String(base.id)||seen.has(id)||r60Key(p.kategori)!==cat)return false;seen.add(id);return !q||r60Key([p.nama,p.brand,p.sku].join(' ')).includes(q);}).map((p,i)=>({p,i,score:rank(p)})).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,12).map(x=>x.p);
}
function r60Price(p,engine,now=Date.now()){
 try{const entries=Array.isArray(p?.varian)?p.varian:[];
  if(entries.length>100)return null;
  const names=entries.map(v=>typeof v==='string'?v:String(v?.nama??v?.name??v?.label??v?.warna??''));
  if(names.some(v=>!v.trim())||new Set(names.map(r60Key)).size!==names.length)return null;
  const quotes=entries.length?names.map(name=>engine?.variantQuote?.(p,name,now)):[engine?.quote?.(p,now)];
  if(quotes.some(q=>q?.verified!==true||!Number.isSafeInteger(q.price)||q.price<=0))return null;
  const prices=quotes.map(q=>q.price);return {min:Math.min(...prices),max:Math.max(...prices)};
 }catch{return null;}
}
function r60Scalar(v){if(typeof v==='string')return v.trim().slice(0,240)||'—';if(typeof v==='number'&&Number.isFinite(v))return String(v);if(typeof v==='boolean')return v?'Ya':'Tidak';return '—';}
function r60Specs(a,b){const obj=p=>p?.spesifikasi&&typeof p.spesifikasi==='object'&&!Array.isArray(p.spesifikasi)?p.spesifikasi:{};const x=obj(a),y=obj(b);return [...new Set([...Object.keys(x),...Object.keys(y)])].filter(k=>!['__proto__','constructor','prototype'].includes(k)).slice(0,24).map(k=>[k.replace(/_/g,' ').slice(0,80),r60Scalar(Object.hasOwn(x,k)?x[k]:null),r60Scalar(Object.hasOwn(y,k)?y[k]:null)]);}
function r60Rows(a,b,engine,now){const price=p=>{const q=r60Price(p,engine,now);return !q?'Harga belum tersedia':q.min===q.max?formatRupiah(q.min):formatRupiah(q.min)+' – '+formatRupiah(q.max)};const count=p=>Array.isArray(p.varian)?p.varian.length:0;const fit=p=>{const n=r59FitSafe(p).length;return n?n+' data kendaraan':'Belum tercantum'};return [['Harga per pcs',price(a),price(b)],['Merek',r60Scalar(a.brand),r60Scalar(b.brand)],['SKU',r60Scalar(a.sku),r60Scalar(b.sku)],['Jumlah pilihan varian',String(count(a)),String(count(b))],['Garansi',r60Scalar(a.garansi?.lama),r60Scalar(b.garansi?.lama)],['Kecocokan kendaraan',fit(a),fit(b)],...r60Specs(a,b)];}
function r60Node(tag,value){const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n;}
function r60Button(label,action,id){const n=r60Node('button',label);n.type='button';n.className='r601-btn';n.dataset.r60Action=action;if(id!==undefined)n.dataset.r60Id=String(id);return n;}
function r601Image(p){const n=r60Node('img');n.alt='';n.loading='lazy';n.decoding='async';n.className='r601-img';let url='/images/no-image.png';try{const u=new URL(imageOf(p.gambar||p.gallery?.[0]||p.galeri?.[0]),location.origin);if(u.protocol==='https:'||(u.protocol==='http:'&&u.origin===location.origin))url=u.href;}catch{}n.src=url;n.addEventListener('error',()=>{if(!n.dataset.fallback){n.dataset.fallback='1';n.src='/images/no-image.png';}},{once:true});return n;}
function r601PriceLabel(p,now){const q=r60Price(p,window.imamstoreUnifiedPrice,now);return !q?'Harga belum tersedia':q.min===q.max?formatRupiah(q.min):formatRupiah(q.min)+' – '+formatRupiah(q.max);}
function r601ProductCard(p,now,label){const card=r60Node('div');card.className='r601-product';const info=r60Node('div');info.className='r601-product-info';if(label){const tag=r60Node('small',label);tag.className='r601-tag';info.append(tag);}const title=r60Node('strong',p.nama||p.id),price=r60Node('b',r601PriceLabel(p,now));price.className='r601-price';info.append(title,price);card.append(r601Image(p),info);return card;}
function r601Overlay(){return host.querySelector('#nineSpecOverlay');}
function r601Visible(mode){const overlay=r601Overlay();return !!overlay&&overlay.dataset.r601Mode===mode&&overlay.style.display!=='none'&&overlay.getClientRects().length>0;}
function r601Open(mode){const overlay=r601Overlay();if(!overlay)return;const valid=['spec','fit','compare'].includes(mode)?mode:'spec';overlay.dataset.r601Mode=valid;const title=overlay.querySelector('.nine-sheet-head strong');title.textContent=valid==='fit'?'Kecocokan Kendaraan':valid==='compare'?'Bandingkan Produk':'Spesifikasi Produk';overlay.querySelector('.nine-spec-sheet').setAttribute('aria-label',title.textContent);overlay.querySelector('.nine-spec-ok').textContent=valid==='spec'?'OK':'Tutup';for(const el of overlay.querySelectorAll('[data-r601-pane]'))el.hidden=el.dataset.r601Pane!==valid;overlay.querySelector('.nine-spec-list').scrollTop=0;window.nineOpenSpecs();if(valid==='compare')r60Render();if(valid!=='spec')overlay.querySelector('.nine-spec-ok')?.focus({preventScroll:true});}
function r60Render(){
 const panel=host.querySelector('#r60Compare');if(!panel||!r601Visible('compare'))return;
 const list=r60Catalog(),base=list.find(p=>String(p?.id)===String(currentProduct?.id)),out=panel.querySelector('[data-r60-output]'),results=panel.querySelector('[data-r60-results]'),search=panel.querySelector('[data-r60-search]');if(!out||!results||!search)return;
 results.replaceChildren();out.replaceChildren();search.hidden=false;
 if(!r60Active(base)){out.append(r60Node('p','Katalog belum tersedia. Coba lagi.'));return;}
 const now=Date.now(),other=list.find(p=>String(p?.id)===panel.dataset.r60Selected);
 if(!r60Active(other)||String(other.id)===String(base.id)||r60Key(other.kategori)!==r60Key(base.kategori)){
  delete panel.dataset.r60Selected;const query=panel.querySelector('[data-r60-query]')?.value||'';
  const candidates=r60Candidates(list,base,query);
  for(const p of candidates){const row=r601ProductCard(p,now);const btn=r60Button('Pilih','select',p.id);btn.setAttribute('aria-label','Bandingkan dengan '+String(p.nama||p.id));row.append(btn);results.append(row);}
  if(!candidates.length)results.append(r60Node('p','Tidak ada produk sejenis dalam hasil pencarian.'));
  return;
 }
 search.hidden=true;
 const cards=r60Node('div');cards.className='r601-compare-pair';cards.append(r601ProductCard(base,now,'Produk utama'),r601ProductCard(other,now,'Pembanding'));out.append(cards,r60Button('Ganti produk pembanding','change'));
 const wrap=r60Node('div');wrap.className='r601-table-wrap';const table=r60Node('table');table.className='r601-table';
 const head=r60Node('thead'),hr=r60Node('tr');for(const v of ['Informasi','Produk utama','Pembanding']){const th=r60Node('th',v);th.scope='col';hr.append(th)}head.append(hr);table.append(head);
 const body=r60Node('tbody');for(const row of r60Rows(base,other,window.imamstoreUnifiedPrice,now)){const tr=r60Node('tr');row.forEach((v,i)=>{const td=r60Node(i===0?'th':'td',v);if(i===0)td.scope='row';tr.append(td)});body.append(tr)}table.append(body);wrap.append(table);out.append(wrap,r60Node('p','Harga katalog saat ini, sebelum voucher dan ongkir. Ketersediaan dan harga akhir diperiksa saat pembelian.'),r60Button('Lihat detail produk pembanding','open',other.id));
 const bundle=host.querySelector('#imamstoreSmartBundleSlot');if(bundle&&!bundle.hidden)out.append(r60Button('Lihat paket Beli Bersamaan produk utama','bundle'));
}
function r60Handle(e){const b=e.target.closest('[data-r60-action]'),panel=host.querySelector('#r60Compare');if(!b||!panel?.contains(b))return false;e.preventDefault();e.stopPropagation();const action=b.dataset.r60Action;
 if(action==='select'){panel.dataset.r60Selected=b.dataset.r60Id;r60Render();r601Overlay()?.querySelector('.nine-spec-list')?.scrollTo({top:0});}
 else if(action==='change'){delete panel.dataset.r60Selected;r60Render();}
 else if(action==='bundle'){const slot=host.querySelector('#imamstoreSmartBundleSlot');if(slot&&!slot.hidden){window.nineCloseSpecs();slot.scrollIntoView({block:'start',behavior:'smooth'});}}
 else if(action==='open'){const list=r60Catalog(),base=list.find(p=>String(p?.id)===String(currentProduct?.id)),other=list.find(p=>String(p?.id)===b.dataset.r60Id);if(r60Active(base)&&r60Active(other)&&String(other.id)!==String(base.id)&&r60Key(other.kategori)===r60Key(base.kategori)){window.nineCloseSpecs();document.dispatchEvent(new CustomEvent('imamstore:open-product',{detail:{id:String(other.id)}}));}else r60Render();}return true;
}

/* R59: explicit, product-wide fitment; no fuzzy or inferred compatibility. */
function r59FitKey(v){return v.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');}
function r59FitRows(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>40)throw Error('Kecocokan kendaraan: maksimal 40 baris.');
 const rows=[],seen=new Set();
 for(const [i,row] of value.entries()){
  const bad=()=>{throw Error('Kecocokan kendaraan baris '+(i+1)+': merek, model dan rentang tahun wajib valid.');};
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='brand,from,model,note,to')bad();
  for(const [key,max] of [['brand',60],['model',100],['note',200]]){
   const v=row[key];if(typeof v!=='string'||v.length>max||/[<>|\u0000-\u001f\u007f]/.test(v)||(key!=='note'&&!v.trim()))bad();
  }
  if(!Number.isInteger(row.from)||!Number.isInteger(row.to)||row.from<1900||row.to>2100||row.from>row.to)bad();
  const normalized={brand:row.brand.trim(),model:row.model.trim(),from:row.from,to:row.to,note:row.note.trim()};
  const k=JSON.stringify([r59FitKey(normalized.brand),r59FitKey(normalized.model),normalized.from,normalized.to]);
  if(seen.has(k)||rows.some(r=>r59FitKey(r.brand)===r59FitKey(normalized.brand)&&r59FitKey(r.model)===r59FitKey(normalized.model)&&r.from<=normalized.to&&normalized.from<=r.to))throw Error('Kecocokan kendaraan baris '+(i+1)+': rentang tahun duplikat atau bertumpuk.');
  seen.add(k);rows.push(normalized);
 }
 return rows;
}
function r59FitMatch(rows,brand,model,year){
 if(!rows.length||typeof brand!=='string'||typeof model!=='string'||!brand.trim()||!model.trim()||typeof year!=='string'||!/^\d{4}$/.test(year.trim())||Number(year)<1900||Number(year)>2100)return {kind:'unknown',rows:[]};
 const matching=rows.filter(r=>r59FitKey(r.brand)===r59FitKey(brand)&&r59FitKey(r.model)===r59FitKey(model)&&Number(year)>=r.from&&Number(year)<=r.to);
 return {kind:matching.length?'listed':'unlisted',rows:matching};
}
function r59FitEscape(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function r59FitSafe(p){try{return r59FitRows(p?.aplikasi?.vehicleCompatibility);}catch{return [];}}
function r59FitMarkup(p){
 const rows=r59FitSafe(p),e=r59FitEscape;if(!rows.length)return '';
 return `<div class="r601-intro"><i class="fa-solid fa-car-side" aria-hidden="true"></i><div><strong>Periksa kendaraan kamu</strong><p>Data yang telah dicantumkan toko. Pastikan tipe dan soket sesuai.</p></div></div><div class="r601-form"><label for="r59FitBrand">Merek kendaraan</label><input id="r59FitBrand" type="text" maxlength="60" placeholder="Contoh: Honda" autocomplete="off"><label for="r59FitModel">Model / tipe</label><input id="r59FitModel" type="text" maxlength="100" placeholder="Contoh: Vario 125" autocomplete="off"><label for="r59FitYear">Tahun kendaraan</label><input id="r59FitYear" type="text" inputmode="numeric" maxlength="4" placeholder="Contoh: 2022" autocomplete="off"><button type="button" data-r59-fit-check class="r601-btn r601-primary">Cek kecocokan</button><p id="r59FitResult" role="status" aria-live="polite" hidden></p></div><h3 class="r601-subtitle">Daftar kendaraan (${rows.length})</h3><div class="r601-fit-list">${rows.map(r=>`<div class="r601-fit-card"><strong>${e(r.brand)} ${e(r.model)}</strong><span class="r601-tag">${r.from}–${r.to}</span>${r.note?`<p>${e(r.note)}</p>`:''}</div>`).join('')}</div>`;
}
function r59FitSync(p){
 const slot=host.querySelector('#r59FitSlot'),panel=host.querySelector('#r601FitPanel');if(!slot||!panel)return;
 const rows=r59FitSafe(p),signature=JSON.stringify(rows);if(slot.dataset.fitSignature===signature)return;
 slot.dataset.fitSignature=signature;slot.hidden=!rows.length;slot.innerHTML=rows.length?'<button type="button" class="nine-detail-link" data-r601-open="fit"><span>Kecocokan Kendaraan</span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button><div class="nine-detail-divider"></div>':'';
 panel.innerHTML=r59FitMarkup(p);if(!rows.length&&r601Visible('fit'))window.nineCloseSpecs();
}
function r59FitCheck(){
 const result=host.querySelector('#r59FitResult');if(!result)return;
 const rows=r59FitSafe(currentProduct),value=id=>host.querySelector('#'+id)?.value||'',match=r59FitMatch(rows,value('r59FitBrand'),value('r59FitModel'),value('r59FitYear'));
 result.hidden=false;result.dataset.kind=match.kind;result.textContent=match.kind==='listed'?'Terdaftar sesuai data toko. '+match.rows.map(r=>r.note).filter(Boolean).join(' / ')+' Pastikan tipe dan soket sesuai.':match.kind==='unlisted'?'Kendaraan belum tercantum. Hubungi toko untuk memastikan kecocokan.':'Isi merek, model dan tahun yang valid.';
}

const skuUrlId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(id)&&!/^__.*__$/.test(id)&&id!=='default'&&!id.startsWith('legacy-');
function routeVariant(){const values=new URLSearchParams(location.search).getAll('variant');return values.length===0?'':values.length===1&&skuUrlId(values[0])?values[0]:'!invalid';}
function resolveUrlVariant(p,id){
 const state=window.imamstoreDeepLinkCatalogState;
 if(state?.phase!=='cms'||state.fromCache!==false||!state.explicitVariantIds?.includes(String(p?.id)))return null;
 if(!skuUrlId(id)||!Array.isArray(p?.varian)||!p.varian.length)return null;
 const v=window.imamstoreVariantIdentity?.resolve(p,{variantId:id});
 return v?.record?.variantId===id&&window.imamstoreProductSharePreview?.isVisible(v.record)&&window.imamstoreVariantIdentity?.resolve(p,v.name)?.variantId===id?v:null;
}
window.imamstoreResolveUrlVariant=resolveUrlVariant;
function syncVariantUrl(p){
 const url=new URL(location.href);if(url.searchParams.get('product')!==String(p?.id))return;
 const v=window.imamstoreVariantIdentity?.resolve(p,selectedVariant);
 if(v&&resolveUrlVariant(p,v.variantId))url.searchParams.set('variant',v.variantId);else url.searchParams.delete('variant');
 if(url.href!==location.href)history.replaceState(history.state,'',url.pathname+url.search+url.hash);
}
function syncDetailVariantLabel(p){
 const info=window.imamstoreVariantIdentity?.stockInfo(p,selectedVariant,[]);
 const badge=host.querySelector('[data-detail-stock]');if(badge)badge.textContent=info?.known?(info.stock>0?'Ready':'Habis'):(window.imamstoreProductSharePreview?.serverStockLabel?.(p)||'Stok belum tersedia');
 const node=host.querySelector('[data-detail-variant-label]');if(node){node.hidden=!invalidDetailSelection&&!variantOptions(p).length;node.textContent=node.hidden?'':invalidDetailSelection?'Varian berubah. Pilih kembali.':'Varian: '+selectedVariant;}
}
function resolveDetailFirstPrice(product,variant){
 let source=window.imamstoreActiveProduct;
 if(!source||String(source.id)!==String(product.id)){
  try{source=window.imamstoreV29?.products?.().find(x=>String(x.id)===String(product.id))}catch{source=null}
 }
 if(!source)source=product;
 const pricing=window.imamstoreUnifiedPrice;
 try{
  const quoted=Array.isArray(source.varian)&&source.varian.length
   ?pricing?.variantQuote?.(source,variant):pricing?.quote?.(source);
  return quoted?.verified===true&&Number.isFinite(Number(quoted.price))&&Number(quoted.price)>0?quoted:null;
 }catch(error){console.warn('[ImamStore detail] Harga awal belum siap:',error);return null}
}
// BEGIN UNMODIFIED ORIGINAL showProduct SOURCE
async function showProduct(nama, options = {}){
  
const productRoot = document.getElementById("product-grid-auto");
if(productRoot){
    productRoot.classList.remove("search-product-mode", "category-mode");
}

currentPage = "product";

const product = allProducts.find(
p => String(p.id) === String(options.productId)
);

if(!product) return;

currentProduct = product;

// Navigasi detail memakai URL kanonis dan History API.
// Ketika membuka produk lain, alamat harus ikut berubah.
if(!window.__nineHandlingHistory){
    const target = new URL(window.location.href);
    target.searchParams.set('product',String(product.id));
    if(options.variantId)target.searchParams.set('variant',options.variantId);else target.searchParams.delete('variant');
    const previous = new URLSearchParams(window.location.search).get('product');
    if(previous !== String(product.id)){
        history.pushState({nineProductId:String(product.id)},'',target.pathname+target.search+target.hash);
    }else if(!history.state?.nineProductId||target.href!==location.href){
        history.replaceState({...(history.state||{}),nineProductId:String(product.id)},'',target.pathname+target.search+target.hash);
    }
}

window.imamstoreSyncCatalogRoute?.();

// Catat view asli setiap kali halaman detail produk dibuka.
// Tidak memblokir render detail jika jaringan/Firestore sedang lambat.
Promise.resolve()
    .then(() => options.skipView ? null : (window.V54Views ? window.V54Views.visit(product.id) : incrementProductView(product.id)))
    .then((views) => {
        if(views!==null&&views!==undefined&&Number.isFinite(Number(views))){
            product.views = Number(views);
            requestAnimationFrame(() => {
                if(typeof installInterestBadge === "function"){
                    installInterestBadge();
                }
            });
        }
    })
    .catch((error) => {
        console.warn("View counter tidak dapat diperbarui:", error);
    });

// Selalu sinkronkan varian terpilih dengan data yang sudah dinormalisasi.
selectedVariant = options.variantName || (options.preserveVariant && product.varian?.includes(selectedVariant) ? selectedVariant : (product.varian?.[0] || "Default"));
selectedQty = 1;invalidDetailSelection=false;
// Render harga varian dari katalog asli, bukan harga induk yang bisa kosong.
const detailFirstQuote=resolveDetailFirstPrice(product,selectedVariant);

stickyClosed = false;

lastCategory = product.kategori;

// Statistik detail dihidratasi melalui satu listener realtime yang sama
// dengan card. Jangan melakukan pembacaan awal terpisah di sini.
const sold = Number.isFinite(Number(product.terjual)) && Number(product.terjual)>0 ? Number(product.terjual) : 0;
const ratingData = { rating: 0, count: 0 };

let html = `
<div class="nine-detail-shell" id="nineDetailShell">
  <div class="nine-detail-topbar">
    <button type="button" onclick="backToProducts()" aria-label="Kembali"><i class="fa-solid fa-arrow-left"></i></button>
    <div class="nine-search-capsule"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="nineDetailSearchInput" type="search" autocomplete="off" placeholder="Cari lampu LED, Projector, Foglamp..." aria-label="Cari produk"></div>
    <button type="button" class="nine-header-cart" onclick="goCart()" aria-label="Keranjang"><i class="fa-solid fa-cart-shopping"></i><span id="nineHeaderCartCount" hidden></span></button>
    <button type="button" class="nine-share-btn" data-share-product="${product.id}" aria-label="Bagikan produk"><i class="fa-solid fa-share-nodes"></i></button>
  </div>
  <div class="product-detail">
    <div class="product-header">
      <div class="gallery-column">
        <div class="gallery-main">
          <img id="mainProductImage" src="${photoAttr(product.gambar)}" alt="${photoAttr(mediaLabel(product))}" onclick="openLightbox()" onerror="this.onerror=null;this.src='/images/no-image.png'">
          <button type="button" class="nine-gallery-prev" onclick="nineStepGallery(-1)" aria-label="Foto sebelumnya">&#10094;</button><button type="button" class="nine-gallery-next" onclick="nineStepGallery(1)" aria-label="Foto berikutnya">&#10095;</button><span class="nine-gallery-count">1 / ${(product.gallery||[]).length+1}</span>
        </div>
        <div class="gallery-thumb">
          <img class="active" src="${photoAttr(product.gambar)}" alt="${photoAttr(mediaLabel(product))}" onclick="changeGallery(this)">
          ${(product.gallery||[]).map((img,i)=>`<img src="${photoAttr(img)}" alt="${photoAttr(mediaLabel(product,'',i+1))}" onclick="changeGallery(this)" onerror="this.style.display='none'">`).join("")}
        </div>
      </div>
      <div class="product-info">
        ${`<div class="nine-detail-flash-badge" ${window.nineFlashActive(product)?'':'hidden'}><strong class="nine-flash-label" aria-label="Flash Sale"><i class="fa-solid fa-bolt" aria-hidden="true"></i><span>FLASH SALE</span></strong><span class="nine-flash-timer" data-nine-flash-end="${product.flashSale?.endAt||''}">Berakhir --:--:--</span></div>`}
        <div class="nine-old-price">${detailFirstQuote?.percent>0?`<del>${formatRupiah(detailFirstQuote.normal)}</del><span class="nine-discount-percent">-${detailFirstQuote.percent}%</span>`:''}</div>
        <div class="nine-price-row">
          <div class="price">${detailFirstQuote?formatRupiah(detailFirstQuote.price):'Memuat harga…'}</div>${detailFirstQuote?.saving>0?`<span class="nine-saving">Hemat ${formatRupiah(detailFirstQuote.saving)}</span>`:''}
        </div><div class="nine-meta-actions">
          <button type="button" class="nine-voucher" onclick="nineOpenOriginalVoucher()"><i class="fa-solid fa-ticket" aria-hidden="true"></i> Voucher</button>
          <div class="nine-meta-stats"><span class="nine-detail-views" data-detail-views="${product.id}">${renderedProductViews(product.id)} dilihat</span><span class="detail-product-sold" data-detail-sold="${product.id}">${formatProductSold(Number(sold)||Number(product.terjual)||Number(product.sold)||Number(product.totalTerjual)||0)} terjual</span></div><button class="wishlist-btn" type="button" aria-label="Tambahkan ke favorit" aria-pressed="false"><svg class="wishlist-icon" aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20.5 4.8a5.1 5.1 0 0 0-7.2 0L12 6.1l-1.3-1.3a5.1 5.1 0 0 0-7.2 7.2L12 20.5l8.5-8.5a5.1 5.1 0 0 0 0-7.2Z"/></svg></button></div>
        <div class="product-title"><h1></h1></div>
        <div class="product-highlights">
          <span><i class="fa-solid fa-circle-check"></i><small data-detail-stock>${product.stok?.status || "Ready"}</small></span>
          <span data-detail-rating-badge="${product.id}"><i class="fa-solid fa-star"></i><small>Rating —</small></span>
          <span><i class="fa-solid fa-shield-halved"></i><small>${product.garansi?.lama || "Garansi"}</small></span>
          <span><i class="fa-solid fa-truck-fast"></i><small>Seluruh Indonesia</small></span>
        </div>
        <div class="nine-detail-divider"></div>
        <input type="hidden" id="varian"><small data-detail-variant-label aria-live="polite" hidden></small>
        <section class="nine-review-section">
          <div class="nine-review-heading"><strong><span data-detail-rating="${product.id}">—</span> <span id="nineReviewCount"></span></strong><button type="button" onclick="nineOpenReviews()">Lihat Semua <i class="fa-solid fa-chevron-right"></i></button></div>
          <details class="nine-review-composer"><summary>Beri Ulasan Pembeli <i class="fa-solid fa-chevron-down"></i></summary><div class="nine-review-form"><div class="nine-review-stars" id="nineReviewStars">${[1,2,3,4,5].map(n=>`<button type="button" onclick="nineSetReviewStars(${n})" aria-label="${n} bintang">★</button>`).join("")}</div><textarea id="v17ReviewText" placeholder="Ceritakan pengalamanmu (opsional). Penilaian bintang tetap diperlukan." maxlength="1200" rows="3"></textarea><button type="button" onclick="nineSubmitDetailReview(this)">Kirim Ulasan</button></div></details><div id="nineReviewPreview" class="nine-review-preview"></div>
        </section>
        <div class="nine-detail-divider"></div>
        <div class="nine-store">
          <div class="nine-store-identity"><a class="nine-store-avatar" href="https://store.imamsales.com/" aria-label="Kunjungi Store Imam Sales"><i class="fa-solid fa-store"></i></a><div><a class="nine-store-name-link" href="https://store.imamsales.com/">store.imamsales.com</a><small data-nine-store-presence aria-live="polite">Memuat status toko...</small></div><button type="button" onclick="nineVisitStore()">Kunjungi</button></div>
          <div class="nine-store-stats"><div><strong data-nine-store-rating aria-live="polite">—</strong><small>Penilaian</small></div><div><strong>${allProducts.length}</strong><small>Produk</small></div><div><strong>—</strong><small>Chat Dibalas</small></div></div>
        </div>
        <div class="nine-detail-divider"></div>
        <section class="issb-slot" id="imamstoreSmartBundleSlot" hidden aria-label="Beli Bersamaan"></section>
        <div class="nine-detail-divider issb-slot-divider" id="imamstoreSmartBundleDivider" hidden></div>
        <section class="nine-store-related" aria-label="Produk lain di toko ini">
          <div class="nine-store-related-head"><h3>Produk Lain di Toko Ini</h3></div>
          <div id="relatedProducts" class="nine-store-related-track" aria-label="Geser untuk melihat produk lain"></div>
        </section>
        <div class="nine-detail-divider"></div>
        <button type="button" class="nine-detail-link" data-r601-open="spec"><span>Spesifikasi Produk</span><i class="fa-solid fa-chevron-right"></i></button>
        <div class="nine-detail-divider"></div>
        <div id="r59FitSlot" hidden></div>
        <button type="button" class="nine-detail-link" data-r601-open="compare"><span>Bandingkan Produk</span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button><div class="nine-detail-divider"></div>
        <section class="nine-description"><div class="nine-section-head">Deskripsi Produk</div><div class="nine-description-text" id="nineDescription">${product.deskripsi || "Belum ada deskripsi."}</div><button type="button" id="nineDescToggle" onclick="nineToggleDescription()">Selengkapnya <i class="fa-solid fa-chevron-down"></i></button></section>
      </div>
    </div>
    <div class="product-bottom">
      
      <section><h2>Terakhir Dilihat</h2><div id="recentProducts" class="product-grid"></div></section><section class="nine-all-products" id="nineAllProductsSection"><h2>Mungkin Kamu Juga Suka</h2><div id="nineAllProductsGrid"></div><nav id="nineAllPagination" aria-label="Halaman produk"></nav><button type="button" class="nine-rec-see-all-wide" id="nineBrowseStoreAll" onclick="window.imamstoreShowAllStoreProducts?.()">Lihat Semua Produk <i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button><button type="button" id="nineAllBackTop" aria-label="Kembali ke atas halaman detail" title="Kembali ke atas"><i class="fa-solid fa-arrow-up"></i></button></section>
    </div>
  </div>
  <div class="nine-spec-overlay" id="nineSpecOverlay" data-r601-mode="spec" onclick="if(event.target===this)nineCloseSpecs()">
    <div class="nine-spec-sheet" role="dialog" aria-modal="true" aria-label="Spesifikasi Produk">
      <div class="nine-sheet-grip"></div>
      <div class="nine-sheet-head"><strong>Spesifikasi Produk</strong><button onclick="nineCloseSpecs()" aria-label="Tutup"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="nine-spec-list"><div data-r601-pane="spec">${Object.entries(product.spesifikasi||{}).map(([k,v])=>`<div class="nine-spec-item"><span>${String(k).replace(/_/g," ")}</span><strong>${v==null||v===""?"—":(typeof v==="object"?Object.values(v).filter(x=>x!=null&&x!=="").join(", "):String(v))}</strong></div>`).join("") || '<p>Spesifikasi belum tersedia.</p>'}</div><div id="r601FitPanel" class="r601-content" data-r601-pane="fit" hidden></div><div id="r60Compare" class="r601-content" data-r601-pane="compare" hidden><div data-r60-search><div class="r601-intro"><i class="fa-solid fa-scale-balanced" aria-hidden="true"></i><div><strong>Temukan pilihan yang tepat</strong><p>Bandingkan harga dan spesifikasi dari kategori yang sama.</p></div></div><label class="r601-label" for="r60Query">Cari produk pembanding</label><div class="r601-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="r60Query" data-r60-query maxlength="100" type="search" autocomplete="off" placeholder="Nama, merek atau SKU"></div><h3 class="r601-subtitle">Produk dalam kategori ini</h3><div data-r60-results></div></div><div data-r60-output aria-live="polite"></div></div></div>
      <button class="nine-spec-ok" onclick="nineCloseSpecs()">OK</button>
    </div>
  </div>
  <div class="nine-review-page" id="nineReviewPage" aria-hidden="true">
    <header><button type="button" class="nine-reviews-back-v29" onclick="nineCloseReviews()" aria-label="Kembali ke detail produk"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i></button><strong>Penilaian &amp; Ulasan</strong></header>
    <div class="nine-review-tabs"><button class="active">Penilaian Produk</button></div>
    <div class="nine-review-filter"><button class="active" onclick="nineFilterReview(this)">Semua</button><button onclick="nineFilterReview(this)">Dengan Foto/Video</button>${[5,4,3,2,1].map(x=>`<button onclick="nineFilterReview(this)">${x} Bintang</button>`).join("")}</div>
    <div class="nine-review-page-body" id="nineReviewFullList"><p>Belum ada ulasan yang dapat ditampilkan.</p></div>
  </div>
</div>
<!-- =======================================
STICKY CHECKOUT
======================================= -->

<div id="stickyCheckout" class="sticky-checkout">

<button
id="stickyClose"
class="sticky-close"
onclick="closeStickyCheckout()"
aria-label="Tutup Sticky Checkout">

<svg
width="18"
height="18"
viewBox="0 0 24 24"
fill="none"
stroke="currentColor"
stroke-width="2"
stroke-linecap="round"
stroke-linejoin="round">

<line x1="18" y1="6" x2="6" y2="18"/>

<line x1="6" y1="6" x2="18" y2="18"/>

</svg>

</button>

<div class="sticky-content">


    <div class="sticky-product">

        <img
            id="stickyImage"
            src=""
            alt="Produk">

        <div class="sticky-info">

    <span id="stickyName"></span>
    
    <span id="stickyVariant"></span>

    <div class="sticky-price-box">

    <small
    id="stickyNormalPrice">

    </small>

    <strong
    class="sticky-price-copy">

    Rp 0

    </strong>

</div>

</div>

    </div>
    
    <div class="sticky-qty">

    <button
        type="button"
        onclick="stickyQtyMinus()">

        −

    </button>

    <span id="stickyQty">

        1

    </span>

    <button
        type="button"
        onclick="stickyQtyPlus()">

        +

    </button>

</div>

<div class="sticky-total">

    Total

    <strong id="stickyTotal">

        Rp0

    </strong>

</div>
    
  </div>

    <div class="sticky-actions">

    <button
    id="stickyChatBtn"
    class="sticky-icon-btn"
    onclick="openStickyWhatsApp()">

       <svg aria-hidden="true" viewBox="0 0 24 24" width="35" height="35" fill="currentColor"><path d="M9.5 3C4.8 3 1 6.2 1 10.2c0 2.1 1.1 4 2.9 5.4L3 19l4.1-2.2c.8.2 1.6.3 2.4.3 4.7 0 8.5-3.2 8.5-7.1S14.2 3 9.5 3Z"/><path d="M19 9.4c2.4 1.2 4 3.4 4 5.8 0 1.7-.8 3.2-2.1 4.3l.7 2.5-3-1.6c-.6.2-1.3.2-2 .2-2.3 0-4.3-1-5.6-2.5 5-.5 8.8-4.1 8.8-8.7H19Z"/></svg>
       

    </button>

    <button
    id="stickyCartBtn"
    class="sticky-icon-btn"
    onclick="openCartSheet()">
    

        <i class="fa-solid fa-cart-shopping"></i>

    </button>

    <button
    id="stickyBuyBtn"
    class="sticky-buy-btn"
    onclick="openBuySheet()">

        BELI SEKARANG

    </button>

</div>

</div>

</div>

`;

renderPage(html, false);
r59FitSync(product);
document.dispatchEvent(new CustomEvent('imamstore:bundle-detail',{detail:{id:String(product.id)}}));

const stickyPrice = document.getElementById("stickyPrice");

const stickyNormal =
document.getElementById("stickyNormalPrice");

if(stickyPrice && stickyNormal){

    const promo = detailFirstQuote?.price || 0;
    const normal = detailFirstQuote?.normal || promo;

    stickyPrice.textContent = detailFirstQuote ? formatRupiah(promo) : 'Memuat harga…';

    if(normal > promo){

        stickyNormal.textContent =
        formatRupiah(normal);

    }else{

        stickyNormal.textContent = "";

    }

}

const stickyImage = document.getElementById("stickyImage");

if (stickyImage) {
    stickyImage.src = product.gambar;
    stickyImage.alt = product.nama;
}

const stickyName = document.getElementById("stickyName");

if (stickyName) {
    stickyName.textContent = product.nama;
    
}
    const stickyVariant =
document.getElementById("stickyVariant");

const selectedVarian =
document.getElementById("varian")?.value || "";

if(stickyVariant){

    stickyVariant.textContent =
    selectedVarian;

}

/* Redundant second render removed for smoother detail transition. */

updateStickySummary();

initStickyCheckout();

renderRelated(product);

saveRecent(product);
nineRenderAllProducts(1);
nineSyncHeaderCart();

updateDetailProductBadge(product.id);

// Setelah render, baca statistik server yang sama dengan card biasa.
// Data harus diterapkan ke ID yang masih aktif, bukan detail yang sudah diganti.
const detailProductId = String(product.id);
requestAnimationFrame(() => {
    if(String(currentProduct?.id)!==detailProductId) return;
    window.__hydrateRealtimeProductStats?.(document);
});

if(!window.__productTransitionActive && !options.fromDeepLink){
    requestAnimationFrame(()=>{
        window.scrollProductDetailIntoView?.("smooth");
    });
}

}
// END UNMODIFIED ORIGINAL showProduct SOURCE
function close(){host.classList.remove('open');host.replaceChildren();document.body.classList.remove('imamstore-original-open');const url=new URL(location.href);url.searchParams.delete('product');url.searchParams.delete('variant');history.replaceState(history.state,'',url.pathname+url.search+url.hash);window.imamstoreSyncCatalogRoute?.();window.imamstoreProductSharePreview?.refresh();}
window.backToProducts=()=>{closePurchase();close()};
window.goCart=()=>{close();document.dispatchEvent(new Event('imamstore:open-cart'))};
// Original detail purchase actions now use a real local cart bridge (no Firebase writes).
let purchaseMode='cart';
function activeProduct(){
 const p=window.imamstoreActiveProduct;
 if(!p)return null;
 const newest=window.imamstoreV29?.products?.().find(x=>String(x.id)===String(p.id));
 return newest||p;
}
function variantOptions(p){return Array.isArray(p?.varian)?p.varian.map(v=>typeof v==='string'?v:String(v?.nama||v?.name||v?.label||'')).filter(Boolean):[]}
window.imamstorePurchaseVariantOptions=variantOptions;
function normalizeSkuPhotoLabel(value){
 const clean=String(value??'').normalize('NFKC').trim().replace(/[‐‑‒–—−]/g,'-');
 return clean.replace(/\s*-\s*/g,' - ').replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
}
function purchaseVariantPhotos(product,selectedName){
 const entries=Array.isArray(product?.varian)?product.varian:[];
 const current=window.imamstoreVariantIdentity?.resolve(product,selectedName);
 const selected=current?.record&&typeof current.record==='object'?current.record:entries.find(v=>v&&typeof v==='object'&&
  normalizeSkuPhotoLabel(v.nama||v.name||v.label||'')===normalizeSkuPhotoLabel(selectedName));
 if(!selected)return [];
 const out=[];
 const add=value=>{
  if(typeof value==='string'&&value.trim())out.push(value);
  else if(value&&typeof value==='object'){
   const url=value.url||value.src||value.gambar||value.image||value.foto;
   if(typeof url==='string'&&url.trim())out.push(url);
  }
 };
 ['gambar','image','foto','thumbnail'].forEach(key=>add(selected[key]));
 ['gallery','galeri','images','fotoTambahan'].forEach(key=>{
  if(Array.isArray(selected[key]))selected[key].forEach(add);
 });
 return [...new Set(out)];
}
window.imamstorePurchaseVariantPhotos=purchaseVariantPhotos;
/* Galeri utama = foto umum + seluruh foto SKU; jangan menunggu pilihan pada sheet.
   Saat SKU dipilih eksplisit, foto SKU itu diprioritaskan TAPI SKU lainnya tetap
   ada di thumbnail. Perubahan katalog tidak menjalankan ulang showProduct/view. */
let galleryVariantFocus=null;
function galleryMediaForProduct(product,focus=null){
 const result=[],seen=new Set(),entries=Array.isArray(product?.varian)?product.varian:[];
 const normalizeMedia=value=>{
  const v=typeof value==='string'?value:(value?.url||value?.src||value?.gambar||value?.image||value?.foto||value?.thumbnail||'');
  if(typeof v!=='string'||!v.trim())return '';
  const url=imageOf(v);
  if(!url||url==='/images/no-image.png'||url.endsWith('/images/no-image.png'))return '';
  return url;
 };
 const add=(value,variant='')=>{
  const url=normalizeMedia(value);
  if(!url||seen.has(url))return;
  seen.add(url);result.push({url,variant});
 };
 const names=variantOptions(product);
 ['gambar','image','foto','thumbnail'].forEach(key=>add(product?.[key]));
 ['gallery','galeri','images','fotoTambahan'].forEach(key=>{
  const values=product?.[key];if(Array.isArray(values))values.forEach(value=>add(value));
 });
 for(const name of names){
  purchaseVariantPhotos(product,name).forEach(url=>add(url,name));
 }
 // Produk tanpa foto utama tetap menampilkan media SKU; fallback hanya saat semua kosong.
 return result;
}
window.imamstoreGalleryDiagnostic=()=>{
 const p=activeProduct();
 return {productId:String(p?.id??''),focus:galleryVariantFocus,
  photos:galleryMediaForProduct(p,galleryVariantFocus).map(x=>({url:x.url,variant:x.variant})),
  displayed:host.querySelectorAll('.product-detail .gallery-thumb img').length};
};
function syncSelectedVariantGallery(variant=galleryVariantFocus,force=false){
 // KEDIP-FREE-GALLERY-20261126: ubah kelas aktif, jangan bongkar <img> yang sama.
 if(!host.classList.contains('open'))return;
 const p=activeProduct();if(!p||String(p.id)!==String(currentProduct?.id))return;
 const media=galleryMediaForProduct(p);
 const wanted=media.length?media:[{url:'/images/no-image.png',variant:''}];
 const root=host.querySelector('.product-detail');
 const thumb=root?.querySelector('.gallery-thumb'),main=root?.querySelector('#mainProductImage'),count=root?.querySelector('.nine-gallery-count');
 if(!thumb||!main||!count)return;
 const normalize=url=>{try{return new URL(url,location.origin+'/').href}catch{return url}};
 const prior=[...thumb.querySelectorAll('img')];
 const oldActive=prior.find(x=>x.classList.contains('active'));
 const current=normalize(oldActive?.getAttribute('src')||main.getAttribute('src')||'');
 const preferred=force&&variant?(purchaseVariantPhotos(p,variant)[0]||''):'';
 const desired=normalize(preferred);
 const chosen=force?(Math.max(0,wanted.findIndex(x=>normalize(x.url)===desired))):Math.max(0,wanted.findIndex(x=>normalize(x.url)===current));
 const same=prior.length===wanted.length&&prior.every((x,i)=>normalize(x.getAttribute('src')||'')===normalize(wanted[i].url));
 if(!same){
  // Pertahankan node/img yang URL-nya sama, termasuk status load dan event klik.
  const byUrl=new Map(prior.map(node=>[normalize(node.getAttribute('src')||''),node]));
  const fragment=document.createDocumentFragment();
  wanted.forEach(({url,variant:mediaVariant},i)=>{
   let im=byUrl.get(normalize(url));
   if(!im){
    im=document.createElement('img');im.src=url;im.loading='lazy';
    im.onerror=()=>{im.style.display='none'};
    im.onclick=()=>window.changeGallery?.(im);
   }
   im.alt=mediaLabel(p,mediaVariant,i);
   if(mediaVariant){im.title='Foto varian '+mediaVariant;im.dataset.variantLabel=mediaVariant;}
   else{im.removeAttribute('title');delete im.dataset.variantLabel;}
   fragment.append(im);
  });
  thumb.replaceChildren(fragment);
 }
 const images=[...thumb.querySelectorAll('img')];
 images.forEach((im,i)=>{im.classList.toggle('active',i===chosen);im.alt=mediaLabel(p,wanted[i]?.variant,i);});
 const selected=wanted[chosen]?.url||'/images/no-image.png';
 if(normalize(main.getAttribute('src')||'')!==normalize(selected))main.src=selected;
 main.alt=mediaLabel(p,wanted[chosen]?.variant,chosen);
 count.textContent=(chosen+1)+' / '+wanted.length;
 root.querySelectorAll('.gallery-main .nine-gallery-prev,.gallery-main .nine-gallery-next').forEach(x=>x.disabled=wanted.length<2);
}
document.addEventListener('imamstore:variant-selected',e=>{
 const p=activeProduct(),id=String(e.detail?.id||''),value=String(e.detail?.variant||'');
 if(!p||!host.classList.contains('open')||String(p.id)!==id||['editCart','editCheckout'].includes(e.detail?.source))return;
 const options=variantOptions(p),matched=options.find(name=>normalizeSkuPhotoLabel(name)===normalizeSkuPhotoLabel(value));
 if(options.length&&!matched)return;
 selectedVariant=matched||value||'Default';invalidDetailSelection=false;
 galleryVariantFocus=selectedVariant;
 const field=host.querySelector('#varian');if(field)field.value=selectedVariant;
 // Pilihan SKU merupakan aksi eksplisit: tampilkan fotonya sebagai foto pertama.
 syncSelectedVariantGallery(galleryVariantFocus,true);
 syncDetailVariantLabel(p);syncVariantUrl(p);
 updateOriginalSticky();
 document.dispatchEvent(new CustomEvent('imamstore:variant-detail-updated',{detail:{id,variant:selectedVariant}}));
});
function openPurchase(mode){
 const p=activeProduct();if(!p)return;
 purchaseMode=mode;
 const panel=document.getElementById('imamstoreOriginalPurchase');if(!panel)return;
 const options=variantOptions(p);
 const selector=panel.querySelector('#imamstorePurchaseVariant');selector.replaceChildren();
 if(!options.length)selector.append(new Option('Default','Default'));
 else options.forEach(v=>selector.append(new Option(v,v)));
 selector.value=options.find(name=>normalizeSkuPhotoLabel(name)===normalizeSkuPhotoLabel(selectedVariant))||(options[0]||'Default');
 panel.querySelector('#imamstorePurchaseTitle').textContent=p.nama||'Produk';
 const sheetImage=panel.querySelector('#imamstorePurchaseImage');
 const activeImage=host.querySelector('#mainProductImage');
 sheetImage.src=imageOf(p.gambar||p.gallery?.[0]||p.galeri?.[0]);
 sheetImage.alt=p.nama||'Foto produk';
 sheetImage.onerror=()=>{sheetImage.onerror=null;sheetImage.src='/images/no-image.png'};
 const updateVariantImage=()=>{
  const photos=purchaseVariantPhotos(p,selector.value);
  if(photos.length){
   sheetImage.src=imageOf(photos[0]);
   sheetImage.dataset.variantGallery='1';
  }else{
   sheetImage.src=imageOf(p.gambar||p.gallery?.[0]||p.galeri?.[0]);
   delete sheetImage.dataset.variantGallery;
  }
 };
 selector.onchange=()=>{updateVariantImage();document.getElementById('imamstorePurchaseQty')?.dispatchEvent(new Event('input',{bubbles:true}))};
 updateVariantImage();
 // Gunakan satu pengelola preview bersama; jangan membuka lightbox lama bersamaan.
 sheetImage.onclick=null;
 panel.querySelector('#imamstorePurchaseQty').value=String(Math.max(1,selectedQty));
 panel.querySelector('#imamstorePurchaseAction').textContent=mode==='buy'?'Lihat Ringkasan Pesanan':'Masukkan Keranjang';
 panel.querySelector('#imamstorePurchaseMessage').textContent='';panel.querySelector('#imamstorePurchaseMessage').hidden=true;
 panel.hidden=false;panel.classList.add('open');
 panel.querySelector('#imamstorePurchaseAction').focus();
 queueMicrotask(()=>document.getElementById('imamstorePurchaseQty')?.dispatchEvent(new Event('input',{bubbles:true})));
}
function closePurchase(){if(window.imamstoreCommerceSheet?.getState?.()?.kind)window.imamstoreCommerceSheet.close(false);const p=document.getElementById('imamstoreOriginalPurchase');if(p){p.classList.remove('open');p.hidden=true}}
window.openCartSheet=()=>openPurchase('cart');
window.openBuySheet=()=>openPurchase('buy');
window.openStickyWhatsApp=()=>{const p=activeProduct();if(!p)return;const msg='Halo, saya ingin bertanya tentang '+p.nama;const url='https://imamsales.com/hubungi/#wa='+encodeURIComponent(msg);window.open(url,'_blank','noopener,noreferrer')};
window.closePurchaseSheet=closePurchase;
window.closeStickyCheckout=()=>{const el=host.querySelector('#stickyCheckout');if(el)el.style.display='none'};
window.stickyQtyMinus=()=>{selectedQty=Math.max(1,selectedQty-1);host.querySelectorAll('#stickyQty').forEach(x=>x.textContent=selectedQty);updateOriginalSticky()};
window.stickyQtyPlus=()=>{selectedQty=Math.min(999,selectedQty+1);host.querySelectorAll('#stickyQty').forEach(x=>x.textContent=selectedQty);updateOriginalSticky()};
window.changeGallery=el=>{const img=host.querySelector('#mainProductImage');if(img&&el?.src){img.src=el.src;img.alt=el.alt;const thumbs=[...host.querySelectorAll('.gallery-thumb img')];thumbs.forEach(x=>x.classList.toggle('active',x===el));const n=thumbs.indexOf(el);const count=host.querySelector('.nine-gallery-count');if(count&&n>=0)count.textContent=`${n+1} / ${thumbs.length}`}};
let touchStart=null;
host.addEventListener('touchstart',e=>{if(!e.target.closest('.gallery-main'))return;const t=e.touches[0];if(t)touchStart={x:t.clientX,y:t.clientY}},{passive:true});
host.addEventListener('touchend',e=>{if(!touchStart||!e.target.closest('.gallery-main')){touchStart=null;return}const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;touchStart=null;if(Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.3)return;const thumbs=[...host.querySelectorAll('.gallery-thumb img')].filter(x=>x.offsetParent!==null);if(thumbs.length<2)return;const idx=thumbs.findIndex(x=>x.classList.contains('active'));window.changeGallery(thumbs[(idx+(dx<0?1:-1)+thumbs.length)%thumbs.length])},{passive:true});
window.nineStepGallery=step=>{const thumbs=[...host.querySelectorAll('.gallery-thumb img')].filter(x=>x.getAttribute('src'));if(!thumbs.length)return;const current=Math.max(0,thumbs.findIndex(x=>x.classList.contains('active')));window.changeGallery(thumbs[(current+step+thumbs.length)%thumbs.length])};
window.openLightbox=()=>{const img=host.querySelector('#mainProductImage');if(img){const g=document.getElementById('s9Lightbox');const target=document.getElementById('s9LightboxImage');if(g&&target){target.src=img.src;g.classList.add('open')}}};
window.nineOpenOriginalVoucher=()=>window.imamstoreV43?.openVoucher?.();
let specsReturnFocus=null;
window.nineOpenSpecs=()=>{const p=host.querySelector('#nineSpecOverlay');if(!p)return;specsReturnFocus=document.activeElement;p.style.display='flex';p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');p.querySelector('button')?.focus()};
window.nineCloseSpecs=()=>{const p=host.querySelector('#nineSpecOverlay');if(!p)return;p.style.display='none';if(specsReturnFocus?.isConnected)specsReturnFocus.focus();specsReturnFocus=null};
window.nineVisitStore=close;
function refreshWishlist(){
 const p=activeProduct();if(!p)return;
 const liked=window.imamstoreWishlist?.has(p.id)===true;
 host.querySelectorAll('.wishlist-btn').forEach(b=>{b.setAttribute('aria-pressed',String(liked));b.setAttribute('aria-label',liked?'Hapus dari favorit':'Tambahkan ke favorit')});
}
let wishlistToastTimer;
function wishlistToast(message){let el=document.getElementById('imamstoreWishlistToast');if(!el){el=document.createElement('div');el.id='imamstoreWishlistToast';el.className='nine-clean-wishlist-toast';el.setAttribute('role','status');document.body.append(el)}el.textContent=message;el.hidden=false;clearTimeout(wishlistToastTimer);wishlistToastTimer=setTimeout(()=>{el.hidden=true},1900)}
document.addEventListener('nine:wishliststate',refreshWishlist);
window.toggleWishlist=async id=>{
 const target=String(id??activeProduct()?.id??'');if(!target)return;
 const result=await window.imamstoreWishlist?.toggle(target);
 if(!result?.ok){wishlistToast(result?.reason==='loading'?'Menyiapkan favorit akun. Coba lagi sebentar.':'Favorit belum tersimpan. Periksa koneksi lalu coba lagi.');return}
 if(!result.unchanged)wishlistToast(result.liked?'Ditambahkan ke Produk Favorit':'Dihapus dari Produk Favorit');
};
window.nineToggleDescription=()=>{const d=host.querySelector('#nineDescription');if(d)d.classList.toggle('expanded')};
function updateOriginalSticky(){
 const p=activeProduct();if(!p)return;
 const raw=p.harga;const price=Number(typeof raw==='object'?(raw.promo||raw.normal):raw)||0;
 host.querySelectorAll('#stickyName').forEach(x=>x.textContent=p.nama||'');
 host.querySelectorAll('#stickyVariant').forEach(x=>x.textContent=selectedVariant);
 const quoted=invalidDetailSelection?null:window.imamstoreUnifiedPrice?.variantQuote?.(p,selectedVariant);const effective=quoted?.verified?quoted.price:price;
 host.querySelectorAll('#stickyTotal,.sticky-price-copy').forEach(x=>x.textContent=invalidDetailSelection?'Pilih varian':formatRupiah(effective*selectedQty));
 const im=host.querySelector('#stickyImage');const selectedPhoto=purchaseVariantPhotos(p,selectedVariant)[0]||p.gambar;if(im&&selectedPhoto)im.src=imageOf(selectedPhoto);
 host.querySelectorAll('#stickyQty').forEach(x=>x.textContent=selectedQty);
}
// Keep the original layout but make share, wishlist, and product search usable.
host.addEventListener('input',e=>{if(['r59FitBrand','r59FitModel','r59FitYear'].includes(e.target?.id)){const result=host.querySelector('#r59FitResult');if(result){result.textContent='';result.hidden=true;}}});
host.addEventListener('input',e=>{if(e.target?.id==='r60Query')r60Render();});
document.addEventListener('imamstore:flash-price-change',r60Render);
document.addEventListener('imamstore:catalog-updated',r60Render);
host.addEventListener('click',async e=>{
 const trigger=e.target.closest('[data-r601-open]');if(trigger){e.preventDefault();e.stopPropagation();r601Open(trigger.dataset.r601Open);return;}
 if(r60Handle(e))return;
 if(e.target.closest('[data-r59-fit-check]')){e.preventDefault();e.stopPropagation();r59FitCheck();return;}
 const wish=e.target.closest('.wishlist-btn');if(wish){e.preventDefault();e.stopPropagation();window.toggleWishlist(activeProduct()?.id);return}
 const share=e.target.closest('[data-share-product]');if(share){e.preventDefault();const p=activeProduct();if(!p)return;window.imamstoreShareChoices?.open(p,share);return}
},true);
window.addEventListener('popstate',()=>{
 const id=new URLSearchParams(location.search).get('product');
 closePurchase();
 if(!id){closePurchase();host.classList.remove('open');host.replaceChildren();document.body.classList.remove('imamstore-original-open');return;}
 document.dispatchEvent(new CustomEvent('imamstore:open-product',{detail:{id,fromHistory:true,skipView:true}}));
});
window.imamstoreOriginalDetailActive=true;
document.addEventListener('imamstore:open-product',async e=>{
 const id=e.detail?.id;let data=[];try{data=typeof products!=='undefined'&&Array.isArray(products)?products:[]}catch{}
 const p=data.find(x=>String(x.id)===String(id));if(!p||window.imamstoreProductSharePreview&&!window.imamstoreProductSharePreview.isVisible(p)){closePurchase();host.classList.remove('open');host.replaceChildren();document.body.classList.remove('imamstore-original-open');return;}
 const requested=(e.detail?.fromDeepLink||e.detail?.fromHistory)?routeVariant():'';
 const catalogState=window.imamstoreDeepLinkCatalogState;
 const match=requested&&catalogState?.phase==='cms'&&catalogState.fromCache===false?resolveUrlVariant(p,requested):null;
 if(requested&&!match){
  closePurchase();host.classList.remove('open');host.replaceChildren();document.body.classList.remove('imamstore-original-open');
  if(!e.detail?.fromDeepLink)window.Swal?.fire({icon:'info',text:'Pilihan varian tidak tersedia. Silakan buka produk dari toko.'});
  return;
 }
 window.imamstoreActiveProduct=p;allProducts=data.map(adapt);galleryVariantFocus=match?.name||null;
 try{
  await showProduct(adapt(p).nama,{productId:String(p.id),variantId:match?.variantId,variantName:match?.name,skipView:e.detail?.skipView===true,fromDeepLink:e.detail?.fromDeepLink===true});
  refreshWishlist();syncSelectedVariantGallery(galleryVariantFocus,true);syncDetailVariantLabel(p);updateOriginalSticky();document.dispatchEvent(new Event('imamstore:variant-detail-updated'));document.body.classList.remove('stage4-detail-open');
 }catch(err){console.error('Original renderer failed',err);host.classList.remove('open');document.body.classList.remove('imamstore-original-open');window.Swal?.fire({icon:'error',text:'Detail produk belum berhasil dimuat.'})}
});
/* Saat katalog CMS datang setelah detail dari link share terlanjur dibuka,
   varian pada produk seed bisa kosong/"Default". Jangan biarkan input tersembunyi
   tetap menunjuk varian yang tidak ada di katalog terbaru: engine harga akan
   menolak quote-nya meskipun harga varian sebenarnya tersedia.
   Pakai resolver identitas varian yang SAMA dengan keranjang dan checkout.
   Pilihan eksplisit pembeli yang masih sah tidak boleh diganti. */
function reconcileDetailVariantFromCms(product){
 const candidates=variantOptions(product);
 if(!candidates.length)return false;
 const resolve=window.imamstoreVariantIdentity?.resolve;
 if(typeof resolve!=='function')return false;
 if(resolve(product,selectedVariant))return false;
 const first=resolve(product,candidates[0]);
 if(!first?.name)return false;
 selectedVariant=first.name;
 const hidden=host.querySelector('#varian');
 if(hidden)hidden.value=selectedVariant;
 host.querySelectorAll('#stickyVariant').forEach(node=>{node.textContent=selectedVariant});
 return true;
}
/* Saat CMS/Firestore selesai memuat, perbarui foto SKU dan pilihan varian
   tanpa me-render ulang showProduct (mencegah view/toast dobel). */
function syncOpenDetailGalleryFromCms(){
 if(!host.classList.contains('open'))return;
 if(window.imamstoreDeepLinkCatalogState?.phase!=='cms'||window.imamstoreDeepLinkCatalogState?.fromCache!==false)return;
 const id=String(currentProduct?.id??'');
 if(!id||new URLSearchParams(location.search).get('product')!==id)return;
 let all=[];try{all=window.imamstoreV29?.products?.()||products||[]}catch{}
 const raw=Array.isArray(all)?all.find(p=>String(p.id)===id):null;
 if(!raw||window.imamstoreProductSharePreview&&!window.imamstoreProductSharePreview.isVisible(raw)){closePurchase();close();return;}
 const data=adapt(raw);
 const prior=window.imamstoreActiveProduct;
 const priorIdentity=window.imamstoreVariantIdentity?.resolve(prior,selectedVariant);
 const freshIdentity=priorIdentity&&window.imamstoreVariantIdentity?.resolve(raw,{variantId:priorIdentity.variantId});
 const changed=JSON.stringify([currentProduct.nama,currentProduct.brand,currentProduct.deskripsi,currentProduct.spesifikasi,currentProduct.garansi,currentProduct.aplikasi])!==JSON.stringify([data.nama,data.brand,data.deskripsi,data.spesifikasi,data.garansi,data.aplikasi]);
 currentProduct=data;allProducts=all.map(adapt);
 if(changed){
  const heading=host.querySelector('.product-title h1');
  if(heading){const copy=globalThis.ImamStoreProductCopy(raw);heading.replaceChildren();if(copy.prefix)heading.append(copy.prefix+' ');if(copy.brand){const brand=document.createElement('span');brand.className='nine-inline-brand';brand.textContent=copy.brand;heading.append(brand,' ')}heading.append(copy.name)}
  const description=host.querySelector('#nineDescription');if(description)description.textContent=data.deskripsi||'Belum ada deskripsi.';
  const warranty=host.querySelector('.product-highlights .fa-shield-halved')?.parentElement?.querySelector('small');if(warranty)warranty.textContent=data.garansi?.lama||'Garansi';
  const specs=host.querySelector('[data-r601-pane="spec"]');
  if(specs){specs.replaceChildren();for(const [k,v] of Object.entries(data.spesifikasi||{})){const row=document.createElement('div');row.className='nine-spec-item';const label=document.createElement('span'),value=document.createElement('strong');label.textContent=k.replace(/_/g,' ');value.textContent=v==null||v===''?'—':typeof v==='object'?Object.values(v).filter(x=>x!=null&&x!=='').join(', '):String(v);row.append(label,value);specs.append(row)}if(!specs.children.length)specs.textContent='Spesifikasi belum tersedia.'}
 }
 r59FitSync(currentProduct);
 if(freshIdentity&&freshIdentity.name!==selectedVariant){selectedVariant=freshIdentity.name;galleryVariantFocus=freshIdentity.name;const field=host.querySelector('#varian');if(field)field.value=selectedVariant}
 // An established SKU removed/replaced: require selection instead of silently choosing another.
 if(String(window.imamstoreActiveProduct?.id??'')===id)window.imamstoreActiveProduct=raw;
 if(invalidDetailSelection||priorIdentity&&!freshIdentity&&window.imamstoreDeepLinkCatalogState?.phase==='cms'&&window.imamstoreDeepLinkCatalogState.fromCache===false&&priorIdentity.variantId!=='default'){
  invalidDetailSelection=true;selectedVariant='';galleryVariantFocus=null;const field=host.querySelector('#varian');if(field)field.value='';
  syncSelectedVariantGallery(null,true);syncDetailVariantLabel(raw);updateOriginalSticky();return;
 }
 if(String(window.imamstoreActiveProduct?.id??'')===id)window.imamstoreActiveProduct=raw;
 // Sebelum sinkron harga yang sudah ada berjalan, pastikan varian yang dipilih
 // memang ada pada katalog CMS terbaru. Tidak menambah fetch/listener/timer.
 const requested=routeVariant();
 if(requested){
  const state=window.imamstoreDeepLinkCatalogState;if(state?.phase!=='cms'||state.fromCache!==false)return;
  const match=resolveUrlVariant(raw,requested);
  if(!match){closePurchase();close();window.Swal?.fire({icon:'info',text:'Pilihan varian tidak tersedia lagi. Silakan pilih kembali dari toko.'});return;}
  const renamed=selectedVariant!==match.name;selectedVariant=match.name;galleryVariantFocus=match.name;
  const field=host.querySelector('#varian');if(field)field.value=match.name;
  syncSelectedVariantGallery(galleryVariantFocus,renamed);
 }else{reconcileDetailVariantFromCms(raw);syncSelectedVariantGallery(galleryVariantFocus);}
 syncDetailVariantLabel(raw);updateOriginalSticky();
}
document.addEventListener('imamstore:catalog-updated',()=>{
 syncOpenDetailGalleryFromCms();
 document.dispatchEvent(new Event('imamstore:variant-detail-updated'));
});

document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('imamstoreOriginalPurchase')?.classList.contains('open'))closePurchase();else if(e.key==='Escape'&&host.classList.contains('open'))close()});
window.imamstoreOriginalDetailStatus=()=>({active:host.classList.contains('open'),renderer:'original-showProduct',transactionsEnabled:false});
})();
