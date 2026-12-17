// The deployment's canonical root JSON is statically bundled (no second data file).
import source from '../../../contact.json' with {type:'json'};
const valid = typeof source?.phone === 'string' && /^\+[1-9][0-9]{7,14}$/.test(source.phone);
export const officialPhone = valid ? source.phone : '';
export const officialContactURL = 'https://imamsales.com/contact.html#wa';
export const officialWhatsAppURL = officialPhone ? 'https://wa.me/' + officialPhone.slice(1) : '';
export function officialContactReply() {
  return officialPhone
    ? 'Nomor WhatsApp resmi ImamSales: '+officialPhone+'. Hubungi melalui '+officialContactURL
    : 'Nomor kontak resmi sedang belum tersedia. Coba kembali melalui halaman kontak ImamSales: '+officialContactURL;
}
export function officialContactQuestion(value) {
  const q = String(value || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim();
  // Only official seller contact, not a customer's number, a courier or an order.
  if (/\b(pelanggan|penerima|supplier|kurir|resi|pesanan|rekening|otp|customer|mitra)\b/.test(q)) return false;
  return /\b(?:nomor(?: telepon| hp| whatsapp| wa)?|no(?: telepon| hp| whatsapp| wa)?|telepon|kontak|whatsapp|wa) (?:resmi )?(?:imam(?: sales(?: nine)?)?|imamsales(?:nine)?|imamstore|toko|admin|penjual)\b/.test(q)
    || /^\s*(?:kontak|nomor whatsapp|nomor wa|nomor telepon|nomor hp|whatsapp|wa) resmi(?: berapa)?\s*$/.test(q)
    || /\b(?:hubungi|menghubungi|chat) (?:imam(?: sales(?: nine)?)?|imamsales(?:nine)?|imamstore|toko|admin|penjual)\b/.test(q);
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
  return msg ? officialContactURL+'='+encodeURIComponent(msg) : officialContactURL;
}
