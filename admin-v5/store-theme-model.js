/* ImamStore R66 — canonical pure theme model; same bytes in Admin's static distribution. */
(function(root,factory){
 const model=factory();
 if(typeof module==='object'&&module.exports)module.exports=model;
 else root.ImamStoreThemeModel=model;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const presets=Object.freeze([
  {id:'signature',name:'Signature Green',accent:'#8cc63f',header:'#253c1d',mode:'light',ornament:'none'},
  {id:'midnight',name:'Midnight Luxury',accent:'#d5b47d',header:'#27252b',mode:'dark',ornament:'none'},
  {id:'mega',name:'Mega Sale',accent:'#ff7979',header:'#8c252c',mode:'light',ornament:'spark'},
  {id:'ramadan',name:'Ramadan & Lebaran',accent:'#d9bd78',header:'#154b40',mode:'light',ornament:'crescent'},
  {id:'electric',name:'Electric Blue',accent:'#75b0ff',header:'#192f51',mode:'light',ornament:'none'}
 ].map(Object.freeze));
 const hex=/^#[0-9a-f]{6}$/i, modes=['light','dark'], ornaments=['none','spark','crescent'];
 const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
 const luminance=h=>rgb(h).map(n=>n/255).map(n=>n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4)).reduce((a,n,i)=>a+n*[.2126,.7152,.0722][i],0);
 function mix(a,b,t){const x=rgb(a),y=rgb(b);return '#'+x.map((n,i)=>Math.round(n*t+y[i]*(1-t)).toString(16).padStart(2,'0')).join('')}
 function contrast(a,b){let x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
 function normalize(t){
  if(!t||typeof t!=='object'||Array.isArray(t))throw Error('THEME_INVALID');
  if(Object.keys(t).sort().join(',')!=='accent,header,id,mode,name,ornament')throw Error('THEME_INVALID');
  if(t.id!=='custom'){
   const fixed=presets.find(x=>x.id===t.id);if(!fixed||Object.keys(fixed).some(k=>t[k]!==fixed[k]))throw Error('THEME_INVALID');
   return {...fixed};
  }
  if(typeof t.name!=='string'||!t.name.trim()||t.name.length>48||/[\x00-\x1f\x7f]/.test(t.name)||typeof t.accent!=='string'||typeof t.header!=='string'||!hex.test(t.accent)||!hex.test(t.header)||!modes.includes(t.mode)||!ornaments.includes(t.ornament))throw Error('THEME_INVALID');
  const accent=t.accent.toLowerCase(),header=t.header.toLowerCase();
  if(contrast(accent,'#101810')<4.5||contrast(header,'#ffffff')<4.5)throw Error('THEME_CONTRAST');
  return {id:'custom',name:t.name.trim(),accent,header,mode:t.mode,ornament:t.ornament};
 }
 function config(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='base,schedule')throw Error('THEME_INVALID');
  const base=normalize(value.base);let schedule=null;
  if(value.schedule!==null){
   const s=value.schedule;
   if(!s||typeof s!=='object'||Object.keys(s).sort().join(',')!=='end,start,theme'||!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<0||s.end<=s.start||s.end-s.start>366*86400000||s.end>8640000000000000)throw Error('SCHEDULE_INVALID');
   schedule={theme:normalize(s.theme),start:s.start,end:s.end};
  }
  return {base,schedule};
 }
 const defaults=()=>({base:{...presets[0]},schedule:null});
 function effective(c,now=Date.now()){return c.schedule&&now>=c.schedule.start&&now<c.schedule.end?c.schedule.theme:c.base}
 function palette(theme,preference='auto'){
  const t=normalize(theme),mode=preference==='light'||preference==='dark'?preference:t.mode,dark=mode==='dark',accent=t.accent;
  const surface=dark?'#202529':'#ffffff',page=dark?'#13171a':'#f5f5f5',muted=dark?'#bac3c8':'#58625a';
  let strong=dark?accent:mix(accent,'#101810',.48);
  while(contrast(strong,surface)<4.5)strong=mix(strong,dark?'#ffffff':'#000000',.8);
  return {mode,accent,ink:'#101810',strong,soft:mix(accent,surface,dark?.14:.10),line:mix(accent,surface,dark?.32:.30),header:t.header,headerEnd:mix(t.header,'#080d09',.35),page,surface,subtle:dark?'#2a3034':'#f3f5f2',text:dark?'#eef1f2':'#202820',muted,border:dark?'#404a50':'#e2e6df',ornament:t.ornament};
 }
 return Object.freeze({presets,defaults,normalize,config,effective,palette,contrast});
});
