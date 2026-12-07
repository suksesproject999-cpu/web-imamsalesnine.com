/* The Edge renderer and classic storefront scripts load the same catalogue formatter. */
globalThis.ImamStoreProductCopy = function productCopy(product) {
  const clean = (value, limit) => typeof value === 'string'
    ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
  const name = clean(product.nama || product.name, 180) || 'Produk ImamStore';
  const brand = clean(product.brand || product.merek, 90);
  const description = clean(product.deskripsi || product.description, 400);
  const words = value => value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const nameWords = words(name);
  const separateBrand = brand && !words(brand).every(word => nameWords.includes(word)) &&
    !nameWords.includes(words(brand).at(-1)) ? brand : '';
  const prefix = /^biled\b/i.test(name) && !/proyektor|projector/i.test(name) &&
    /projector|proyektor/i.test(description) ? 'Lampu Proyektor' : '';
  const heading = [prefix, separateBrand, name].filter(Boolean).join(' ');
  const summary = description && !heading.toLowerCase().includes(description.toLowerCase())
    ? heading + '. ' + description : heading + '.';
  return {name, prefix, brand:separateBrand, heading, title:heading+' | ImamStore',
    description:summary.slice(0,220)};
};
