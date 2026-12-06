/* Theme only: no catalog, cart, order, auth or checkout side effects. */
(function(){
 'use strict';
 const M=window.ImamStoreThemeModel;if(!M)return;
 const root=document.documentElement,cacheKey='imamstore.theme.r66',prefKey='imamstore.theme.preference.r66';
 const roles=['accent','ink','strong','soft','line','header','headerEnd','page','surface','subtle','text','muted','border'];
 let config=M.defaults(),revision=-1,lastFetch=0,request=null,timer=0,preference='auto';
 const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
 const set=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
 const pref=v=>['auto','light','dark'].includes(v)?v:'auto';
 preference=pref(get(prefKey));
 function accept(value,fromCache=false){
  if(!value||value.version!==66||!Number.isSafeInteger(value.revision)||value.revision<0||value.revision<revision)return false;
  if(fromCache&&(!Number.isFinite(value.savedAt)||Date.now()-value.savedAt>86400000||value.savedAt>Date.now()+60000))return false;
  let next;try{next=M.config(value.config)}catch{return false}
  config=next;revision=value.revision;
  if(!fromCache)set(cacheKey,JSON.stringify({version:66,revision,config,savedAt:Date.now()}));
  return true;
 }
 function paint(){
  const theme=M.effective(config),p=M.palette(theme,preference);
  const exactDefault=theme.id==='signature'&&p.mode==='light';
  for(const role of roles){
   const name='--ist-'+role.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
   // Signature Green light preserves the exact original CSS fallback values.
   if(exactDefault)root.style.removeProperty(name);else root.style.setProperty(name,p[role]);
  }
  root.dataset.istTheme=theme.id;root.dataset.istMode=p.mode;root.dataset.istOrnament=p.ornament;
  root.style.colorScheme=p.mode;
  document.querySelectorAll('[data-ist-preference]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.istPreference===preference)));
  const note=document.getElementById('imamstoreThemeHint');
  if(note)note.textContent=preference==='auto'?'Mengikuti '+theme.name:preference==='dark'?'Mode gelap perangkat ini':'Mode terang perangkat ini';
  clearTimeout(timer);
  const now=Date.now(),boundaries=config.schedule?[config.schedule.start,config.schedule.end].filter(t=>t>now):[];
  if(boundaries.length)timer=setTimeout(paint,Math.min(2147483000,Math.max(20,Math.min(...boundaries)-now+20)));
 }
 try{accept(JSON.parse(get(cacheKey)||'null'),true)}catch{}
 paint();
 function refresh(force=false){
  if(request)return request;
  if(!force&&Date.now()-lastFetch<60000)return Promise.resolve();
  lastFetch=Date.now();
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
  request=fetch('/.netlify/functions/store-appearance?slot=theme',{cache:'default',signal:controller.signal}).then(r=>{if(!r.ok)throw Error('theme unavailable');return r.json()}).then(r=>{if(r.success&&accept(r))paint()}).catch(()=>{}).finally(()=>{clearTimeout(timeout);request=null});
  return request;
 }
 function bind(){
  document.querySelectorAll('[data-ist-preference]').forEach(b=>b.addEventListener('click',()=>{
   preference=pref(b.dataset.istPreference);set(prefKey,preference);paint();
  }));
  paint();refresh();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){paint();refresh()}});
 window.addEventListener('pageshow',e=>{if(e.persisted){paint();refresh(true)}});
 window.addEventListener('storage',e=>{if(e.key===prefKey){preference=pref(e.newValue);paint()}else if(e.key===cacheKey){try{if(accept(JSON.parse(e.newValue||'null'),true))paint()}catch{}}});
 setInterval(()=>{if(!document.hidden){paint();refresh()}},60000);
 refresh();
})();
