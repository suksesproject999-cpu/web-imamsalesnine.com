/* Shared by the storefront, the seller editor and the appearance function. */
(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  else root.ImamStoreThemeModel = model;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const presets = Object.freeze([
    { id: 'signature', name: 'Signature Green', accent: '#8cc63f', header: '#253c1d', mode: 'light', ornament: 'none' },
    { id: 'midnight', name: 'Midnight Luxury', accent: '#d5b47d', header: '#27252b', mode: 'dark', ornament: 'none' },
    { id: 'mega', name: 'Mega Sale', accent: '#ff7979', header: '#8c252c', mode: 'light', ornament: 'spark' },
    { id: 'ramadan', name: 'Ramadan & Lebaran', accent: '#d9bd78', header: '#154b40', mode: 'light', ornament: 'crescent' },
    { id: 'electric', name: 'Electric Blue', accent: '#75b0ff', header: '#192f51', mode: 'light', ornament: 'none' }
  ].map(Object.freeze));
  const fonts = Object.freeze({
    system: 'system-ui, -apple-system, Arial, sans-serif',
    humanist: '"Source Sans 3", "Trebuchet MS", sans-serif',
    classic: 'Georgia, "Times New Roman", serif',
    mono: 'ui-monospace, "Courier New", monospace'
  });
  const colors = Object.freeze({
    price: 'Harga aktif & total', oldPrice: 'Harga coret', discount: 'Diskon & hemat',
    voucher: 'Voucher', flash: 'Flash Sale', rating: 'Bintang ulasan',
    page: 'Latar halaman', surface: 'Kartu', popup: 'Popup', sheet: 'Bottom sheet',
    cart: 'Keranjang', checkout: 'Checkout', text: 'Teks utama', muted: 'Teks pendukung',
    success: 'Berhasil', warning: 'Peringatan', danger: 'Kesalahan', scrim: 'Lapisan belakang'
  });
  const settings = Object.freeze({ font: 'system', scale: 100, radius: 100, shadow: 'standard', motion: 'soft' });
  const shadows = { none: 0, soft: 0.65, standard: 1, deep: 1.65 };
  const speeds = { none: 0, soft: 200, calm: 320 };
  const fail = (code = 'THEME_INVALID') => { throw Error(code); };
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const hex = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
  const allowedKeys = (obj, list) => record(obj) && Object.keys(obj).every(k => list.includes(k));
  const bounded = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  function validName(value) {
    if (typeof value !== 'string' || !value.trim() || value.length > 48 || /[\x00-\x1f\x7f]/.test(value)) fail();
    return value.trim();
  }
  function design(value) {
    if (!allowedKeys(value, [...Object.keys(settings), 'colors'])) fail();
    const d = { ...settings, ...value };
    if (![d.font,d.shadow,d.motion].every(v => typeof v === 'string') || !Object.hasOwn(fonts, d.font) || !Object.hasOwn(shadows, d.shadow) || !Object.hasOwn(speeds, d.motion) ||
        !bounded(d.scale, 85, 125) || !bounded(d.radius, 0, 160)) fail();
    const custom = value.colors === undefined ? {} : value.colors;
    if (!allowedKeys(custom, Object.keys(colors))) fail();
    const clean = {};
    for (const k of Object.keys(settings)) if (d[k] !== settings[k]) clean[k] = d[k];
    const chosen = {};
    for (const k of Object.keys(colors)) if (Object.hasOwn(custom, k)) {
      if (!hex(custom[k])) fail();
      chosen[k] = custom[k].toLowerCase();
    }
    if (Object.keys(chosen).length) clean.colors = chosen;
    return clean;
  }
  function normalize(t) {
    if (!allowedKeys(t, ['id','name','accent','header','mode','ornament','design','source'])) fail();
    if (t.id !== 'custom') {
      const fixed = presets.find(p => p.id === t.id);
      if (!fixed || Object.keys(t).length !== 6 || Object.keys(fixed).some(k => t[k] !== fixed[k])) fail();
      return { ...fixed };
    }
    if (!hex(t.accent) || !hex(t.header) || !['light','dark'].includes(t.mode) || !['none','spark','crescent'].includes(t.ornament)) fail();
    const out = { id: 'custom', name: validName(t.name), accent: t.accent.toLowerCase(), header: t.header.toLowerCase(), mode: t.mode, ornament: t.ornament };
    if (t.source !== undefined) {
      if (!presets.some(p => p.id === t.source)) fail();
      out.source = t.source;
    }
    if (t.design !== undefined) {
      const d = design(t.design);
      if (Object.keys(d).length) out.design = d;
    }
    return out;
  }
  function config(c) {
    if (!allowedKeys(c, ['base','schedule'])) fail();
    const base = normalize(c.base);
    if (c.schedule === null) return { base, schedule: null };
    const s = c.schedule;
    if (!allowedKeys(s, ['theme','start','end']) || !Number.isSafeInteger(s.start) || !Number.isSafeInteger(s.end) ||
        s.start < 0 || s.end <= s.start || s.end - s.start > 366 * 86400000 || s.end > 8640000000000000) fail('SCHEDULE_INVALID');
    return { base, schedule: { theme: normalize(s.theme), start: s.start, end: s.end } };
  }
  const defaults = () => ({ base: { ...presets[0] }, schedule: null });
  const effective = (c, now = Date.now()) => c.schedule && now >= c.schedule.start && now < c.schedule.end ? c.schedule.theme : c.base;
  const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, weight) => {
    const target = rgb(b);
    return '#' + rgb(a).map((n,i) => Math.round(n*(1-weight) + target[i]*weight).toString(16).padStart(2,'0')).join('');
  };
  function luminance(h) {
    return rgb(h).reduce((sum, v, i) => {
      const n = v / 255;
      return sum + (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4) * [0.2126,0.7152,0.0722][i];
    }, 0);
  }
  function contrast(a,b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x,y) + 0.05) / (Math.min(x,y) + 0.05);
  }
  const inkOn = bg => contrast('#000000', bg) >= contrast('#ffffff', bg) ? '#000000' : '#ffffff';
  function readable(seed, backgrounds, target) {
    const passes = c => backgrounds.every(bg => contrast(c,bg) >= 4.5);
    if (passes(seed)) return seed;
    let lo = 0, hi = 1;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) / 2;
      if (passes(mix(seed, target, mid))) hi = mid; else lo = mid;
    }
    return mix(seed, target, hi);
  }
  // Surface hues retain a shared luminance range so nested cards can use the same ink.
  function surfaceColor(seed, dark) {
    const end = dark ? '#000000' : '#ffffff';
    for (let n = 0; n <= 100; n += 2) {
      const c = mix(seed, end, n/100);
      if (dark ? luminance(c) <= 0.095 : luminance(c) >= 0.72) return c;
    }
    return end;
  }
  const seeds = {
    signature: ['#325b36','#9a5133','#426d59','#ae5236'],
    midnight: ['#ddc69c','#d49885','#9fbfb1','#dfa584'],
    mega: ['#973d49','#9c513e','#685365','#b44842'],
    ramadan: ['#27634f','#906136','#406c63','#a05a34'],
    electric: ['#275680','#994f3e','#366e73','#a7523b']
  };
  function palette(input, pref = 'auto') {
    const t = normalize(input), d = { ...settings, ...t.design }, c = d.colors || {};
    const mode = ['light','dark'].includes(pref) ? pref : t.mode, dark = mode === 'dark';
    const bg = (name, fallback) => surfaceColor(c[name] || fallback, dark);
    const paper = dark ? mix('#111417',t.header,.23) : mix('#ffffff',t.accent,.12);
    const card = dark ? mix('#202428',t.header,.22) : mix('#ffffff',t.accent,.025);
    const page = bg('page',paper), surface = bg('surface',card);
    const popup = bg('popup', surface), sheet = bg('sheet', surface), cart = bg('cart', page), checkout = bg('checkout', page);
    const accent = t.accent, header = t.header, headerInk = inkOn(header);
    const headerEnd = mix(header, headerInk === '#ffffff' ? '#000000' : '#ffffff', 0.46);
    const subtle = surfaceColor(mix(surface, dark ? '#ffffff' : '#283426', dark ? .05 : .045), dark);
    const base = [page,surface,popup,sheet,cart,checkout,subtle];
    const seed = seeds[t.source || t.id] || [accent, mix(accent,'#bf6337',.35),mix(accent,'#147966',.35),mix(accent,'#d64428',.50)];
    const intent = { price: seed[0], discount: seed[1], voucher: seed[2], flash: seed[3], rating: '#be8521', success: '#358459', warning: '#a56a1a', danger: '#ba3e45' };
    const tint = color => surfaceColor(mix(surface, color, dark ? .18 : .11), dark);
    const soft = tint(accent);
    const backgrounds = [...base,soft,...Object.keys(intent).map(k => tint(c[k] || intent[k]))];
    const fg = color => readable(color, backgrounds, dark ? '#ffffff' : '#000000');
    const p = { mode, ornament: t.ornament, page, surface, popup, sheet, cart, checkout, subtle, accent, ink: inkOn(accent),
      header, headerEnd, headerInk, headerAccent: readable(accent,[header,headerEnd],headerInk),
      strong: fg(accent), soft, line: mix(surface,accent,.44), text: fg(c.text || (dark ? '#eef1f2' : '#202820')),
      muted: fg(c.muted || (dark ? '#bac3c8' : '#58625a')), border: mix(surface,dark ? '#c6d1c9' : '#394934',.24),
      oldPrice: fg(c.oldPrice || (dark ? '#b7b3ac' : '#736e68')), scrim: c.scrim || '#121714',
      font: fonts[d.font], typeScale: String(d.scale/100), radiusScale: String(d.radius/100),
      shadowScale: String(shadows[d.shadow]), duration: speeds[d.motion] + 'ms' };
    for (const [key, fallback] of Object.entries(intent)) {
      const color = c[key] || fallback;
      p[key] = fg(color);
      p[key+'Soft'] = tint(color);
      p[key+'Fill'] = color;
      p[key+'Ink'] = inkOn(color);
      p[key+'Line'] = mix(surface, color, .60);
    }
    p.flashEnd = mix(p.flashFill,p.flashInk === '#ffffff' ? '#000000' : '#ffffff',0.2);
    p.toast = dark ? '#e2e9e3' : '#26332b'; p.toastInk = inkOn(p.toast);
    p.mediaBase = '#080a09'; p.mediaInk = '#ffffff';
    p.successToast = readable(p.successFill,[p.toastInk],p.toastInk === '#ffffff' ? '#000000' : '#ffffff');
    p.dangerToast = readable(p.dangerFill,[p.toastInk],p.toastInk === '#ffffff' ? '#000000' : '#ffffff');
    return p;
  }
  const libraryLimit = 24;
  const validKey = k => typeof k === 'string' && /^[a-z0-9-]{1,48}$/.test(k);
  function library(value) {
    if (!Array.isArray(value) || value.length > libraryLimit) fail('THEME_LIBRARY_INVALID');
    const seen = new Set();
    return value.map(row => {
      if (!allowedKeys(row, ['key','theme']) || !validKey(row.key) || seen.has(row.key)) fail('THEME_LIBRARY_INVALID');
      seen.add(row.key);
      return {key:row.key,theme:normalize(row.theme)};
    });
  }
  const cssName = role => '--ist-' + role.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  function apply(root, theme, preference) {
    const p = palette(theme, preference);
    Object.entries(p).forEach(([k,v]) => {
      if (k !== 'mode' && k !== 'ornament' && root.style.getPropertyValue(cssName(k)) !== v) root.style.setProperty(cssName(k), v);
    });
    root.dataset.istTheme = theme.id; root.dataset.istMode = p.mode; root.dataset.istOrnament = p.ornament;
    root.style.colorScheme = p.mode;
    return p;
  }
  // A legacy projection lets cached R66 clients and a code rollback read the same document.
  function legacyTheme(t) {
    if (t.id !== 'custom') return { ...t };
    return { id:t.id, name:t.name, mode:t.mode, ornament:t.ornament,
      accent:readable(t.accent,['#101810'],'#ffffff'), header:readable(t.header,['#ffffff'],'#000000') };
  }
  const legacy = c => ({ base:legacyTheme(c.base), schedule:c.schedule ? { ...c.schedule, theme:legacyTheme(c.schedule.theme) } : null });
  // Additional ready-made themes use the existing R67 custom format in the API, cache and backups.
  function choice(key, group, name, header, accent, price, discount, voucher, flash) {
    const mode = group === 'Gelap' ? 'dark' : 'light';
    const theme = normalize({id:'custom', name, header, accent, mode, ornament:'none',
      design:{shadow:'soft', colors:{price, discount, voucher, flash}}});
    return {key, group, theme};
  }
  const classicChoice = (index,group) => ({key:presets[index].id,group,theme:presets[index]});
  const catalogue = Object.freeze([
    classicChoice(0,'Harian'),
    choice('sage','Harian','Sage Linen','#354c42','#c6ceb2','#395e4c','#936044','#4d6c66','#a0543c'),
    classicChoice(4,'Harian'),
    choice('harbor','Harian','Harbor Teal','#163f46','#9ecdc1','#245f63','#995939','#4a6b68','#ae563a'),
    choice('porcelain','Harian','Porcelain Indigo','#363954','#c4c5df','#443e74','#945346','#58627b','#a34e44'),
    choice('bronze','Harian','Bronze Atelier','#4c3b31','#dbbc94','#75472d','#985640','#506858','#a04d39'),
    classicChoice(1,'Gelap'),
    choice('graphite','Gelap','Graphite Copper','#302e30','#d8aa8c','#e4b395','#d69982','#a5beb2','#e6a386'),
    choice('tide','Gelap','Night Tide','#162d38','#9bcacc','#a5d4d0','#e2ae9a','#a9b9d3','#e5a48f'),
    classicChoice(3,'Kampanye'),classicChoice(2,'Kampanye'),
    choice('garnet','Kampanye','Garnet Rose','#552c40','#e0b5bd','#803952','#995442','#705369','#af4e57')
  ].map(Object.freeze));
  return Object.freeze({ presets, catalogue, fonts, colors, settings, defaults, normalize, config, effective, palette, apply, contrast, legacy, validName, library, libraryLimit, validKey });
});
