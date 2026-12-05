'use strict';
// Netlify build-time catalog. No network, dependencies, or edits to source videos.
const fs=require('node:fs');
const path=require('node:path');
const folder=path.resolve(__dirname,'../videos');
fs.mkdirSync(folder,{recursive:true});
const natural=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const files=fs.readdirSync(folder,{withFileTypes:true})
 .filter(e=>e.isFile()&&/\.(mp4|webm)$/i.test(e.name)&&!e.name.startsWith('.')&&fs.statSync(path.join(folder,e.name)).size>0)
 .map(e=>e.name)
 .sort((a,b)=>natural.compare(a,b)||(a<b?-1:a>b?1:0));
const target=path.join(folder,'catalog.json');
const tmp=target+'.tmp-'+process.pid;
try{
 fs.writeFileSync(tmp,JSON.stringify({version:1,files},null,2)+'\n',{flag:'wx'});
 fs.renameSync(tmp,target);
}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
console.log('[ImamSales] Video catalog generated: '+files.length+' video(s).');
