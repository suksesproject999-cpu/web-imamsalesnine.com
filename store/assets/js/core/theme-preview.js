/* Read-only seller preview. No commerce scripts or account state in this document. */
(() => {
  'use strict';
  const M=window.ImamStoreThemeModel,host=document.getElementById('scene');
  const allowed=new Set(['https://imamsales.com','https://www.imamsales.com','https://store.imamsales.com']);
  const homeView=document.createDocumentFragment();
  let activeScene='';
  function show(scene) {
    if(activeScene===scene)return;
    const source=document.getElementById('scene-'+scene);
    if(!(source instanceof HTMLTemplateElement))return;
    if(activeScene==='home')homeView.append(...host.childNodes);
    const view=scene==='home'&&homeView.childNodes.length?homeView:source.content.cloneNode(true);
    for(const slot of view.querySelectorAll('[data-sample]')) {
      const fragment=document.getElementById('sample-'+slot.dataset.sample);
      if(fragment instanceof HTMLTemplateElement)slot.replaceWith(fragment.content.cloneNode(true));
    }
    host.replaceChildren(view);activeScene=scene;host.dataset.scene=scene;scrollTo(0,0);
  }
  host.addEventListener('click',event=>{if(event.target.closest('a,button,select,input,label,textarea'))event.preventDefault();},true);
  host.addEventListener('submit',event=>event.preventDefault());
  show('home');M.apply(document.documentElement,M.presets[0],'auto');
  requestAnimationFrame(()=>{document.documentElement.dataset.istReady='true';});
  window.addEventListener('message',event=>{
    if(event.source!==parent||!allowed.has(event.origin)||event.data?.type!=='imamstore:preview-theme')return;
    const {theme,scene,mode}=event.data;
    if(!['light','dark','auto'].includes(mode)||typeof scene!=='string'||!/^\w{1,16}$/.test(scene))return;
    try{M.apply(document.documentElement,M.normalize(theme),mode);show(scene);}catch{}
  });
  if(parent!==window && document.referrer) {
    const origin=new URL(document.referrer).origin;
    if(allowed.has(origin))parent.postMessage({type:'imamstore:preview-ready'},origin);
  }
})();
