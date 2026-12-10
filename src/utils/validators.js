

const letters = s => (s.match(/\p{L}/gu) || []).length;
const tidy = v => String(v ?? '').replace(/\s+/g, ' ').trim();

const NAME_RE = /^[\p{L}][\p{L}'’.\- ]*$/u;                 
const ADDRESS_RE = /^[\p{L}\p{N} .,#°º\/()'’-]+$/u;          
const LABEL_RE = /^[\p{L}\p{N} .,'’%&()\/+-]+$/u;          

exports.personName = (raw, label) => {
  const v = tidy(raw);
  if (v.length < 2 || v.length > 70 || letters(v) < 2 || !NAME_RE.test(v)) {
    return { error: `${label}: escribe solo letras (sin números ni símbolos), entre 2 y 70 caracteres.` };
  }
  return { value: v };
};

exports.address = raw => {
  const v = tidy(raw);
  if (v.length < 5 || v.length > 180 || letters(v) < 3 || !ADDRESS_RE.test(v) || /www\.|https?/i.test(v)) {
    return { error: 'Dirección: escribe una dirección válida (barrio, calle o sector), sin enlaces ni símbolos.' };
  }
  return { value: v };
};

exports.label = (raw, label, max = 80) => {
  const v = tidy(raw);
  if (v.length < 2 || v.length > max || letters(v) < 2 || !LABEL_RE.test(v)) {
    return { error: `${label}: debe tener letras y no puede ser solo números o símbolos (máx. ${max} caracteres).` };
  }
  return { value: v };
};

exports.integer = (raw, label, min, max) => {
  const s = String(raw ?? '').trim();
  const n = Number(s);
  if (!/^\d+$/.test(s) || !Number.isSafeInteger(n) || n < min || n > max) {
    return { error: `${label}: ingresa un número entero entre ${min} y ${max}.` };
  }
  return { value: n };
};

exports.fold = s => tidy(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();