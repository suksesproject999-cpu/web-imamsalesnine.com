/* Publish a minimal dedicated site: no admin/VIP functions or pages, no copied secrets. */
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(__dirname,'public'),source=path.join(__dirname,'static');
const mustFile=p=>{const st=fs.lstatSync(p);if(!st.isFile()||st.isSymbolicLink())throw Error('Required regular file missing: '+p);};
const mkdir=p=>fs.mkdirSync(p,{recursive:true});
const copy=(a,b)=>{mustFile(a);mkdir(path.dirname(b));fs.copyFileSync(a,b);};
function images(from,to){
 const st=fs.lstatSync(from);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Catalog images must be a regular directory: '+from);
 let total=0;
 for(const d of fs.readdirSync(from,{withFileTypes:true})){
  const a=path.join(from,d.name),b=path.join(to,d.name);
  if(d.isSymbolicLink())continue;
  if(d.isDirectory())total+=images(a,b);
  else if(d.isFile()&&/\.(jpe?g|png|webp|gif|avif)$/i.test(d.name)){copy(a,b);total++;}
 }
 return total;
}
if(fs.existsSync(out)){const st=fs.lstatSync(out);if(st.isSymbolicLink()||!st.isDirectory())throw Error('Unexpected public path');fs.rmSync(out,{recursive:true,force:true});}
mkdir(out);
for(const n of ['_redirects','_headers','404.html'])copy(path.join(source,n),path.join(out,n));
copy(path.join(source,'index.html'),path.join(out,'promo-by-imamsalesnine','index.html'));
const seed=path.join(root,'produk.json');mustFile(seed);const d=JSON.parse(fs.readFileSync(seed,'utf8'));if(!Array.isArray(d)&&!Array.isArray(d?.products)&&!Array.isArray(d?.produk))throw Error('Invalid product seed');
copy(seed,path.join(out,'produk.json'));copy(path.join(root,'favicon.png'),path.join(out,'favicon.png'));
const count=images(path.join(root,'images','produk'),path.join(out,'images','produk'));
if(!count)throw Error('No product images available');
console.log('Studio P5.3: isolated public assets; '+count+' catalog images.');
