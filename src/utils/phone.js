const INVALID = 'Teléfono: ingresa un número valido|Ej: 809-123-4567';

function normalizePhone(raw) {
  const text = String(raw ?? '').trim();
  if (!text || !/^[\d\s().-]+$/.test(text)) return { error: INVALID };
  const d = text.replace(/\D/g, '');
  if (!/^(809|829|849)\d{7}$/.test(d)) return { error: INVALID };
  if (/^(\d)\1{6}$/.test(d.slice(3)) || d.slice(3) === '1234567') return { error: INVALID };
  return { value: '1' + d };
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