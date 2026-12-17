// The deployment's canonical root JSON is statically bundled (no second data file).
import source from '../../../contact.json' with {type:'json'};
const valid = typeof source?.phone === 'string' && /^\+[1-9][0-9]{7,14}$/.test(source.phone);
export const officialPhone = valid ? source.phone : '';
export const officialContactURL = 'https://imamsales.com/hubungi/';
export const officialWhatsAppURL = officialPhone ? 'https://wa.me/' + officialPhone.slice(1) : '';
export function officialContactReply() {
  return officialPhone ? 'Nomor WhatsApp resmi ImamSales: '+officialPhone+'.' : 'Kontak resmi sedang belum tersedia. Silakan coba lagi.';
}
export function officialContactResponse() {
  return {reply:officialContactReply(),route:'business_profile',contact:officialPhone?{kind:'official',phone:officialPhone}:null,usedAI:false,usedWeb:false};
}
export function officialContactQuestion(value) {
  const q=String(value||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim();
  if(/\b(pelanggan|penerima|supplier|kurir|resi|pesanan|rekening|otp|customer|mitra|gudang|driver|pengiriman|pembayaran|nomor seri)\b/.test(q))return false;
  const who='(?:imam(?: sales(?: nine)?)?|imamsales(?:nine)?|imamstore|toko|admin|penjual)';
  const contact='(?:nomor|nomer|no|telepon|kontak|whatsapp|wa|hp)';
  const medium='(?:telepon|hp|whatsapp|wa)';
  const lead='(?:(?:halo|hai|bro|min|kak|tolong|mohon|permisi|boleh|minta|kasih|kirim|info|berapa|apa|bagaimana|gimana|saya|ingin|mau) )*';
  const tail='(?: (?:nya|resmi|berapa|apa|dong|ya|bro|min|kak|saja|terima kasih))*';
  return new RegExp('^'+lead+'(?:'+contact+'(?: '+medium+')?(?: nya)?(?: resmi)?(?: '+who+')?|'+who+' '+contact+'(?: '+medium+')?|(?:cara )?(?:hubungi|menghubungi|chat) '+who+')'+tail+'$').test(q)
    || new RegExp('^'+lead+'(?:nomor|nomer|no) '+who+tail+'$').test(q)
    || new RegExp('^'+lead+'(?:wa|whatsapp|kontak|nomor|nomer|no)(?:nya)'+tail+'$').test(q);
}
// Only a prefilled product message may be migrated from a legacy URL.
// Its destination or any other query parameter is NEVER reused.
export function productContactMessage(p) {
  const current = typeof p?.contactMessage === 'string' ? p.contactMessage.trim() : '';
  if (current) return current.slice(0,500);
  const legacy = p?.whatsapp || p?.Whatsapp;
  try {
    const u = new URL(legacy);
    if (u.protocol === 'https:' && u.hostname === 'wa.me' && !u.username && !u.password && !u.port) {
      return (u.searchParams.get('text') || '').trim().slice(0,500);
    }
  } catch {}
  return '';
}
export function productContactURL(p) {
  const msg = productContactMessage(p);
  return msg ? officialContactURL+'#wa='+encodeURIComponent(msg) : officialContactURL;
}
