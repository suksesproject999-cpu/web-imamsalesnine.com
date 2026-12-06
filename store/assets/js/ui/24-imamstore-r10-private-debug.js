
(()=>{'use strict';
if(new URLSearchParams(location.search).get('checkoutDebug')!=='1')return;
const start=()=>{
 const b=document.createElement('button');b.type='button';b.textContent='Salin Laporan Checkout';
 b.setAttribute('aria-label','Salin laporan diagnostik checkout');
 Object.assign(b.style,{position:'fixed',right:'9px',top:'max(10px,env(safe-area-inset-top))',zIndex:'2147483645',maxWidth:'185px',padding:'9px 12px',font:'700 calc(11px * var(--ist-type-scale,1)) var(--ist-font,Arial,sans-serif)',borderRadius:'calc(12px * var(--ist-radius-scale,1))',background:'var(--ist-toast,#202a20)',color:'var(--ist-toast-ink,white)',border:'1px solid var(--ist-line,#8cc63f)'});
 b.addEventListener('click',async()=>{
  const text=JSON.stringify(window.imamstoreCheckoutSafeReport?.()||{version:'R10',status:'Belum ada checkout'},null,2);
  try{await navigator.clipboard.writeText(text)}catch(_){window.prompt('Salin laporan berikut:',text);return}
  if(window.Swal?.fire)await window.Swal.fire({icon:'success',title:'Laporan disalin',text:'Laporan teknis tanpa alamat, nomor HP, atau identitas pribadi sudah disalin.',confirmButtonColor:'var(--ist-accent,#8cc63f)'});
  else window.alert('Laporan disalin.');
 });
 document.body.appendChild(b);
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
