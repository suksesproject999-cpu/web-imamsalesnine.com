/* ImamStore R44 Admin — exclusive member status and audit via protected API. */
(()=>{'use strict';
 const API='https://store.imamsales.com/.netlify/functions/store-membership';
 let shown=false,loaded=null,working=false;
 const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const auth=()=>{try{return window.firebase?.auth?.().currentUser||null}catch{return null}};
 let shell,body,msg,email;
 function init(){if(shell)return;
  shell=node('div','imac-overlay');shell.id='imamMembershipAdmin';shell.hidden=true;
  shell.innerHTML='<section class="imac-panel" role="dialog" aria-modal="true" aria-labelledby="imacTitle" tabindex="-1"><header><div><small>IMAMSTORE LOYALTY</small><h2 id="imacTitle">Kelola Membership</h2></div><button type="button" id="imacClose" aria-label="Tutup">×</button></header><p class="imac-intro">Membership gratis dan terpisah dari Ikuti Toko. Aktivasi pelanggan memerlukan pesanan selesai, atau persetujuan admin yang tercatat.</p><label for="imacEmail">Cari pelanggan berdasarkan email</label><div class="imac-search"><input type="email" id="imacEmail" autocomplete="off" placeholder="email@contoh.com" maxlength="254"><button type="button" id="imacLookup">Cari</button></div><div id="imacResult"></div><p id="imacMessage" role="status" aria-live="polite"></p></section>';
  document.body.append(shell);body=shell.querySelector('#imacResult');msg=shell.querySelector('#imacMessage');email=shell.querySelector('#imacEmail');
  shell.querySelector('#imacClose').onclick=close;shell.addEventListener('click',e=>{if(e.target===shell)close()});
  shell.querySelector('#imacLookup').onclick=lookup;shell.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 }
 const message=t=>{msg.textContent=t||''};
 async function api(action,extra){const user=auth();if(!user||user.isAnonymous)throw new Error('AUTH_REQUIRED');
  const token=await user.getIdToken();const abort=new AbortController();const t=setTimeout(()=>abort.abort(),12000);
  try{const res=await fetch(API,{method:'POST',cache:'no-store',signal:abort.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...extra})});
   const result=await res.json();if(!res.ok||result.success!==true)throw new Error(result.code||'MEMBERSHIP_UNAVAILABLE');return result.membership;
  }finally{clearTimeout(t)}
 }
 function setBusy(v){working=v;for(const b of shell.querySelectorAll('button'))b.disabled=v}
 function render(){body.replaceChildren();if(!loaded)return;
  const card=node('article','imac-member');card.append(node('strong','',loaded.email),node('p','',`Status: ${loaded.status==='active'?'Aktif · Member Reguler':loaded.status==='pending'?'Menunggu pesanan selesai':loaded.status==='suspended'?'Dalam peninjauan':'Belum mendaftar'}`));
  const actions=node('div','imac-actions');
  for(const [status,label] of [['active','Aktifkan'],['pending','Jadikan Menunggu'],['suspended','Tangguhkan']]){
   const b=node('button','',label);b.type='button';b.disabled=status===loaded.status;
   b.addEventListener('click',async()=>{if(working||!loaded)return;
    setBusy(true);message('Menyimpan perubahan…');try{
     const result=await api('admin_set',{email:loaded.email,status});loaded=result;render();message('Membership diperbarui. Perubahan dicatat dalam audit server.')
    }catch{message('Perubahan belum tersimpan. Coba lagi.')}finally{setBusy(false)}
   });actions.append(b)
  }
  card.append(actions);body.append(card);
 }
 async function lookup(){const value=email.value.trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(value)){message('Masukkan alamat email pelanggan yang valid.');return}
  setBusy(true);message('Memeriksa akun…');try{loaded=await api('admin_lookup',{email:value});render();message('Status ditemukan.')}
  catch(e){loaded=null;render();message(e?.message==='ACCOUNT_NOT_FOUND'?'Akun tidak ditemukan.':'Status belum dapat diperiksa. Pastikan sesi admin aktif.')}
  finally{setBusy(false)}
 }
 function open(){init();shown=true;shell.hidden=false;loaded=null;email.value='';body.replaceChildren();message('');
  document.getElementById('site-menu-dropdown')?.classList.remove('is-open');
  // Focus the non-input panel to keep the mobile keyboard closed.
  shell.querySelector('.imac-panel').focus({preventScroll:true});
 }
 function close(){shown=false;if(shell)shell.hidden=true}
 function bind(){document.getElementById('imamMembershipAdminOpen')?.addEventListener('click',open)}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind();
})();
