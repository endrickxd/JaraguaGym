function normalizePhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return { value: null };
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10) digits = '1' + digits;
  if (digits.length < 8 || digits.length > 15) {
    return { error: 'El teléfono no es válido. Ejemplo: 809-555-1234 o +1 809 555 1234.' };
  }
  return { value: digits };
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