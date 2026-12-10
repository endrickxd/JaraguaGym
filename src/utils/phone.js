
const INVALID = 'Ingresa un número de teléfono válido. Ejemplo: 809 555 1234.';

function normalizePhone(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { error: INVALID };
  if (!/^\+?[\d\s().-]+$/.test(text)) return { error: INVALID }; 
  let d = text.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10) return /^(809|829|849)\d{7}$/.test(d) ? { value: '1' + d } : { error: INVALID };
  if (d.length >= 11 && d.length <= 15 && !d.startsWith('0')) return { value: d };
  return { error: INVALID };
}

function formatPhone(digits) {
  if (!digits) return '';
  if (/^1\d{10}$/.test(digits)) return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  return '+' + digits;
}

function waLink(digits, text) {
  if (!digits) return null;
  return 'https://wa.me/' + digits + (text ? '?text=' + encodeURIComponent(text) : '');
}

module.exports = { normalizePhone, formatPhone, waLink };