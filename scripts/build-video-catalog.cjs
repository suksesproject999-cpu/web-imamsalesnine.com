'use strict';
// One build-time video catalog. Version 1 files remain compatible; posters are optional.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const folder=path.resolve(__dirname,'../videos');
fs.mkdirSync(folder,{recursive:true});
const natural=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
const files=fs.readdirSync(folder,{withFileTypes:true})
 .filter(e=>e.isFile()&&/\.(mp4|webm)$/i.test(e.name)&&!e.name.startsWith('.')&&fs.statSync(path.join(folder,e.name)).size>0)
 .map(e=>e.name)
 .sort((a,b)=>natural.compare(a,b)||(a<b?-1:a>b?1:0));
const posters=Object.create(null), posterDir=path.join(folder,'posters-r75');
const ff=spawnSync('ffmpeg',['-version'],{stdio:'ignore',timeout:3000});
if(files.length&&ff.status===0){
 fs.mkdirSync(posterDir,{recursive:true});
 for(const name of files){
  const input=path.join(folder,name), stat=fs.statSync(input);
  const hash=crypto.createHash('sha256').update(JSON.stringify([name,stat.size,stat.mtimeMs])).digest('hex').slice(0,24);
  const filename=hash+'.jpg', output=path.join(posterDir,filename);
  const temp=path.join(posterDir,hash+'.tmp-'+process.pid+'.jpg');
  try{
   // Limit decode time and dimensions; only generate within the dedicated output folder.
   if(!fs.existsSync(output)){
    const result=spawnSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-ss','0.75','-i',input,'-map','0:v:0','-frames:v','1','-vf','scale=min(640\\,iw):-2','-q:v','4','-y',temp],{stdio:'ignore',timeout:8000});
    if(result.status!==0||!fs.existsSync(temp)||fs.statSync(temp).size===0)continue;
    fs.renameSync(temp,output);
   }
   const fd=fs.openSync(output,'r');const signature=Buffer.alloc(2);
   try{fs.readSync(fd,signature,0,2,0);}finally{fs.closeSync(fd);}
   if(signature[0]===0xff&&signature[1]===0xd8)posters[name]='posters-r75/'+filename;
  }catch(e){console.warn('[ImamSales] Poster skipped:',name,e.code||'ERROR');}
  finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
 }
}else if(files.length){console.log('[ImamSales] ffmpeg unavailable; using branded video covers.');}
const target=path.join(folder,'catalog.json'),tmp=target+'.tmp-'+process.pid;
try{
 fs.writeFileSync(tmp,JSON.stringify({version:1,files,posters},null,2)+'\n',{flag:'wx'});
 fs.renameSync(tmp,target);
}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
console.log('[ImamSales] Video catalog generated: '+files.length+' video(s), '+Object.keys(posters).length+' poster(s).');
