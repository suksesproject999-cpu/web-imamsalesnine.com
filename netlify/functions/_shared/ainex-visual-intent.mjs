// AINEX Visual — never confuse a request for a real catalogue image with generated content.
export function visualIntent(message,mode=''){
  const q=String(message||'').trim().toLowerCase();
  if(/\b(?:jangan|tidak usah|nggak usah|gak usah|tidak perlu)\s+(?:dulu\s+)?(?:buat|bikin|generate|edit|ubah|render)\b/.test(q))return null;
  if(mode==='generate'||mode==='edit')return mode;
  if(/^(?:apakah|apa|kenapa|mengapa|gimana|bagaimana|bisa(?:kah)?)\b.{0,80}\b(?:buat|bikin|generate|edit)\b/.test(q)&&/\?$|\b(?:bisa|dapat|belum|gak|nggak|tidak)\b/.test(q))return null;
  if(/\b(prompt|instruksi|ide|konsep|cara|tutorial|contoh prompt)\b/.test(q)&&!/^(?:tolong\s+)?(?:buat|bikin|generate|ciptakan|hasilkan|render)\s+(?:sebuah\s+)?(?:gambar|foto|poster|banner|ilustrasi|image|desain)\b/.test(q))return null;
  if(/\b(?:edit|revisi|modifikasi|perbaiki|ubah|ganti|hapus|hilangkan|tambahkan|cerahkan|gelapkan|crop|potong|jadikan)\b.{0,150}\b(?:foto|gambar|image|background|latar|pencahayaan|warna|poster|banner|ilustrasi|rasio)\b/.test(q)||/\b(?:foto|gambar|poster|banner)\s+(?:ini|tadi)\s+(?:di)?(?:edit|ubah|ganti|revisi)\b/.test(q))return 'edit';
  if(/\b(?:buat(?:kan)?|bikin(?:kan)?|generate|render|ciptakan|hasilkan|gambar(?:kan)|desainkan)\b.{0,100}\b(?:foto|gambar|image|poster|banner|visual|ilustrasi|desain|wallpaper|logo)\b/.test(q)||/^(?:tolong\s+)?(?:gambar(?:kan)|desainkan)\s+/.test(q))return 'generate';
  return null;
}
