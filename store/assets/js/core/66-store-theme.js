/* One theme lifecycle for every customer-facing document. Loaded before the first stylesheet. */
(function () {
  'use strict';
  const M = window.ImamStoreThemeModel;
  if (!M) return;
  const root = document.documentElement, cacheKey = 'imamstore.theme.r67';
  const oldCache = 'imamstore.theme.r66', prefKey = 'imamstore.theme.preference.r66';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const pref = v => ['light','dark'].includes(v) ? v : 'auto';
  let config = M.defaults(), revision = -1, schema = 0, preference = pref(read(prefKey));
  let request, lastFetch = 0, timer = 0, fingerprint = '';
  function paint() {
    const theme = M.effective(config), key = JSON.stringify([theme,preference]);
    if (key !== fingerprint) {
      M.apply(root,theme,preference);
      fingerprint = key;
      window.dispatchEvent(new CustomEvent('imamstore:themechange'));
    }
    document.querySelectorAll('[data-ist-preference]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.istPreference === preference)));
    const note = document.getElementById('imamstoreThemeHint');
    if (note) note.textContent = preference === 'auto' ? 'Mengikuti '+theme.name : preference === 'dark' ? 'Mode gelap perangkat ini' : 'Mode terang perangkat ini';
    clearTimeout(timer);
    const now = Date.now();
    const future = config.schedule ? [config.schedule.start,config.schedule.end].filter(t => t > now) : [];
    if (future.length) timer = setTimeout(paint,Math.min(2147483000,Math.min(...future)-now+5));
  }
  function accept(value, cached) {
    if (!value || ![66,67].includes(value.version) || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
        value.revision < revision || (value.revision === revision && value.version < schema)) return false;
    if (cached && (!Number.isFinite(value.savedAt) || Date.now()-value.savedAt > 86400000 || value.savedAt > Date.now()+60000)) return false;
    try { config = M.config(value.config); } catch { return false; }
    revision = value.revision; schema = value.version;
    if (!cached) write(cacheKey,JSON.stringify({version:schema,revision,config,savedAt:Date.now()}));
    return true;
  }
  function loadCache(key) {
    try { return accept(JSON.parse(read(key)),true); } catch { return false; }
  }
  // A same-origin product video follows its parent immediately and shares its single fetch.
  let owner;
  try { if (parent !== window && parent.location.origin === location.origin) owner = parent.ImamStoreAppearanceTheme; } catch {}
  window.ImamStoreAppearanceTheme = Object.freeze({ current: () => ({theme:M.effective(config),preference}) });
  if (owner) {
    const sync = () => {
      const state = owner.current();
      config = {base:state.theme,schedule:null}; preference = state.preference; paint();
    };
    sync();
    parent.addEventListener('imamstore:themechange',sync);
    window.addEventListener('pagehide',() => parent.removeEventListener('imamstore:themechange',sync));
    window.addEventListener('pageshow',() => { parent.addEventListener('imamstore:themechange',sync); sync(); });
  } else {
    if (!loadCache(cacheKey)) loadCache(oldCache);
    paint();
    function refresh(force = false) {
      if (request || (!force && Date.now()-lastFetch < 60000)) return;
      lastFetch = Date.now();
      const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),8000);
      request = fetch('/.netlify/functions/store-appearance?slot=theme&v=67',{signal:controller.signal})
        .then(r => r.ok ? r.json() : null).then(r => { if (r?.success && accept(r,false)) paint(); })
        .catch(() => {}).finally(() => { clearTimeout(timeout); request = null; });
    }
    document.addEventListener('click',event => {
      const button = event.target.closest?.('[data-ist-preference]');
      if (button) { preference = pref(button.dataset.istPreference); write(prefKey,preference); paint(); }
    });
    document.addEventListener('visibilitychange',() => { if (!document.hidden) { paint(); refresh(); } });
    window.addEventListener('pageshow',e => { if (e.persisted) { paint(); refresh(true); } });
    window.addEventListener('storage',e => {
      if (e.key === prefKey) { preference = pref(e.newValue); paint(); }
      else if (e.key === cacheKey && loadCache(cacheKey)) paint();
    });
    setInterval(() => { if (!document.hidden) { paint(); refresh(); } },60000);
    refresh();
  }
  function ready() { paint(); requestAnimationFrame(() => { root.dataset.istReady = 'true'; }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',ready,{once:true});
  else ready();
})();
