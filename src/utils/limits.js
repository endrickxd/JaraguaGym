const CATEGORIES = ['Suplemento', 'Bebida', 'Comestible', 'Accesorios'];

const LIMITS = {
  productPrice: 10000,
  productStock: 1000,
  deposit: 20000,
  charge: 10000,
  expense: 100000,
  cashCounted: 500000
};

const canonicalCategory = raw => {
  const key = String(raw ?? '').trim().toLowerCase();
  return CATEGORIES.find(c => c.toLowerCase() === key) || null;
};

module.exports = { CATEGORIES, LIMITS, canonicalCategory };