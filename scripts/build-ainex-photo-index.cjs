/* Build-time fingerprint of public product assets. No product IDs, private data or user photos. */
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const source=path.join(root,'images','produk');
const index=Object.create(null);
let count=0;
function walk(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  const file=path.join(dir,entry.name);
  if(entry.isDirectory()){walk(file);continue;}
  if(!entry.isFile()||! /\.(?:jpe?g|png|webp|gif)$/i.test(entry.name))continue;
  const size=fs.statSync(file).size;
  if(!size||size>4*1024*1024)continue; // input envelope uses the same size cap
  const hash=createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const publicPath='/'+path.relative(root,file).split(path.sep).join('/');
  (index[hash]||(index[hash]=[])).push(publicPath);count++;
 }
}
if(fs.existsSync(source))walk(source);
else console.warn('[AINEX] Public product asset directory absent; vision remains available.');
const out=path.join(root,'netlify','functions','data','ainex_photo_index.json');
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.writeFileSync(out,JSON.stringify({version:1,count,hashes:index})+'\n');
console.log('[AINEX] Fingerprinted '+count+' public product photos.');
