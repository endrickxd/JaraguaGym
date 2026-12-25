const db = require('../config/database');
const { formatPhone } = require('../utils/phone');

const GROUPS = {
  sesion: { label: 'Sesiones', icon: 'bi-box-arrow-in-right', tone: 'blue', sql: "action IN ('LOGIN','LOGOUT')" },
  seguridad: { label: 'Seguridad', icon: 'bi-shield-exclamation', tone: 'red', sql: "action IN ('LOGIN_FAILED','PASSWORD_CHANGED','PASSWORD_CHANGE_FAILED','PAYMENT_VOID_FAILED')" },
  dinero: { label: 'Dinero y ventas', icon: 'bi-cash-coin', tone: 'green', sql: "(entity IN ('payment','expense','daily_closing') OR action IN ('SALE','LEDGER_CREDIT','LEDGER_DEBIT','CLOSE_DAY')) AND action <> 'PAYMENT_VOID_FAILED'" },
  inventario: { label: 'Inventario', icon: 'bi-box-seam', tone: 'amber', sql: "entity = 'product' AND action <> 'SALE'" },
  clientes: { label: 'Clientes', icon: 'bi-people', tone: 'violet', sql: "entity = 'customer' AND action IN ('CREATE','UPDATE','ARCHIVE')" },
  usuarios: { label: 'Usuarios', icon: 'bi-person-gear', tone: 'blue', sql: "entity = 'user'" },
  reportes: { label: 'Reportes', icon: 'bi-file-earmark-bar-graph', tone: 'slate', sql: "entity = 'report'" }
};

const ACTIONS = {
  LOGIN: { label: 'Inicio de sesión', tone: 'blue', icon: 'bi-box-arrow-in-right' },
  LOGOUT: { label: 'Cierre de sesión', tone: 'slate', icon: 'bi-box-arrow-right' },
  LOGIN_FAILED: { label: 'Acceso fallido', tone: 'red', icon: 'bi-shield-exclamation' },
  PASSWORD_CHANGED: { label: 'Cambio de contraseña', tone: 'amber', icon: 'bi-key' },
  PASSWORD_CHANGE_FAILED: { label: 'Cambio de contraseña fallido', tone: 'red', icon: 'bi-key' },
  REPORT_EXPORT: { label: 'Reporte exportado', tone: 'slate', icon: 'bi-file-earmark-arrow-down' },
  RECEIPT_VIEW: { label: 'Factura consultada', tone: 'slate', icon: 'bi-receipt' },
  SALE: { label: 'Venta', tone: 'green', icon: 'bi-cart-check' },
  LEDGER_CREDIT: { label: 'Abono a cuenta', tone: 'green', icon: 'bi-plus-circle' },
  LEDGER_DEBIT: { label: 'Cargo a cuenta', tone: 'amber', icon: 'bi-dash-circle' },
  CLOSE_DAY: { label: 'Cierre de caja', tone: 'blue', icon: 'bi-lock' },
  PAYMENT_VOID: { label: 'Pago anulado', tone: 'red', icon: 'bi-x-octagon' },
  PAYMENT_VOID_FAILED: { label: 'Anulación fallida', tone: 'red', icon: 'bi-x-octagon' },
  TOGGLE_ACTIVE: { label: 'Estado de usuario', tone: 'amber', icon: 'bi-toggle2-on' }
};
const BY_ENTITY = {
  CREATE: {
    product: { label: 'Producto agregado', tone: 'green', icon: 'bi-box-seam' },
    customer: { label: 'Cliente registrado', tone: 'green', icon: 'bi-person-plus' },
    payment: { label: 'Pago registrado', tone: 'green', icon: 'bi-cash-coin' },
    expense: { label: 'Gasto registrado', tone: 'amber', icon: 'bi-bag-dash' },
    user: { label: 'Usuario creado', tone: 'blue', icon: 'bi-person-plus' }
  },
  UPDATE: {
    product: { label: 'Producto editado', tone: 'amber', icon: 'bi-pencil-square' },
    customer: { label: 'Cliente editado', tone: 'amber', icon: 'bi-pencil-square' }
  },
  ARCHIVE: {
    product: { label: 'Producto eliminado', tone: 'red', icon: 'bi-trash3' },
    customer: { label: 'Cliente archivado', tone: 'red', icon: 'bi-archive' }
  }
};

const FIELD = { name: 'Nombre', category: 'Categoría', price: 'Precio', stock: 'Stock', first_name: 'Nombre', last_name: 'Apellido', phone: 'Teléfono', address: 'Dirección', payment_type: 'Modalidad' };
const PAY_TYPE = { monthly: 'mensualidad', daily: 'pase diario' };
const METHOD = { cash: 'efectivo', transfer: 'transferencia', balance: 'saldo a favor' };
const ROLE = { admin: 'administrador', operator: 'operador' };
const REPORT = { inventario: 'inventario', usuarios: 'usuarios', clientes: 'clientes', mensual: 'financiero mensual' };

const fmtMoney = n => new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP', maximumFractionDigits: 0 }).format(Number(n || 0));
const parse = text => { try { return text ? JSON.parse(text) : {}; } catch (e) { return {}; } };
const pad = n => String(n).padStart(2, '0');
const toDate = utc => new Date(String(utc || '').replace(' ', 'T') + 'Z');
const short = (s, n = 90) => (String(s ?? '').length > n ? String(s).slice(0, n - 1) + '…' : String(s ?? ''));

function whenParts(utc) {
  const d = toDate(utc);
  if (isNaN(d)) return { day: String(utc || ''), time: '' };
  const now = new Date();
  const start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86400000);
  const day = diff === 0 ? 'Hoy' : diff === 1 ? 'Ayer' : d.toLocaleDateString('es-DO', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });
  return { day, time, full: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` };
}

function lookups(rows) {
  const ids = { customer: new Set(), product: new Set(), payment: new Set(), user: new Set() };
  rows.forEach(r => {
    const d = parse(r.details);
    if (d.customer_id) ids.customer.add(d.customer_id);
    if (r.entity === 'customer' && r.entity_id) ids.customer.add(r.entity_id);
    if (r.entity === 'product' && r.entity_id) ids.product.add(r.entity_id);
    if (r.entity === 'payment' && r.entity_id) ids.payment.add(r.entity_id);
    if (r.entity === 'user' && r.entity_id) ids.user.add(r.entity_id);
  });
  const find = (sql, set) => {
    const list = [...set];
    return list.length ? db.prepare(sql.replace('?', list.map(() => '?').join(','))).all(...list) : [];
  };
  const customers = new Map(find('SELECT id, first_name, last_name FROM customers WHERE id IN (?)', ids.customer).map(c => [c.id, `${c.first_name} ${c.last_name}`]));
  const products = new Map(find('SELECT id, name FROM products WHERE id IN (?)', ids.product).map(p => [p.id, p.name]));
  const users = new Map(find('SELECT id, full_name FROM users WHERE id IN (?)', ids.user).map(u => [u.id, u.full_name]));
  const payments = new Map(find('SELECT p.id, c.first_name, c.last_name FROM payments p LEFT JOIN customers c ON c.id = p.customer_id WHERE p.id IN (?)', ids.payment).map(p => [p.id, p.first_name ? `${p.first_name} ${p.last_name}` : 'cliente archivado']));
  return { customers, products, users, payments };
}

const changes = (before = {}, after = {}) => {
  const out = [];
  Object.keys(after).forEach(k => {
    if (!FIELD[k] || String(before[k] ?? '') === String(after[k] ?? '')) return;
    const show = v => {
      if (k === 'price') return fmtMoney(v);
      if (k === 'phone') return v ? formatPhone(v) : 'vacío';
      if (k === 'payment_type') return PAY_TYPE[v] || v;
      return v === '' || v === null || v === undefined ? 'vacío' : short(v, 40);
    };
    out.push(`${FIELD[k]}: ${show(before[k])} → ${show(after[k])}`);
  });
  return out;
};

function describe(r, d, lk) {
  const customerName = id => lk.customers.get(Number(id)) || 'un cliente';
  switch (r.action) {
    case 'LOGIN': return { text: 'Entró al sistema.', chips: d.ip ? [`IP ${d.ip}`] : [] };
    case 'LOGOUT': return { text: 'Cerró su sesión.', chips: [] };
    case 'LOGIN_FAILED': return { text: `Alguien intentó entrar con el usuario «${short(d.username, 40)}» y no lo logró.`, chips: d.ip ? [`IP ${d.ip}`] : [] };
    case 'PASSWORD_CHANGED': return { text: 'Cambió su propia contraseña.', chips: [] };
    case 'PASSWORD_CHANGE_FAILED': return { text: 'Intentó cambiar su contraseña pero escribió mal la contraseña actual.', chips: [] };
    case 'REPORT_EXPORT': {
      const kind = REPORT[d.tipo] || (d.mes ? 'financiero mensual' : 'general');
      const fmt = d.formato === 'pdf' ? 'PDF' : 'Excel';
      const extra = [];
      if (Array.isArray(d.filtros) && d.filtros.length) d.filtros.forEach(f => extra.push(f));
      else if (d.mes) extra.push(`Mes ${d.mes}`);
      if (typeof d.registros === 'number') extra.push(`${d.registros} registros`);
      return { text: `Descargó el reporte ${kind} en ${fmt}.`, chips: extra };
    }
    case 'RECEIPT_VIEW': return { text: `Abrió la factura N.º ${String(r.entity_id).padStart(6, '0')} de ${lk.payments.get(r.entity_id) || 'un cliente'}${d.copy ? ' (como copia)' : ' (primera vez, original)'}.`, chips: [] };
    case 'SALE': return { text: `Vendió ${d.units} unidad${d.units === 1 ? '' : 'es'} (${d.lines} producto${d.lines === 1 ? '' : 's'}) por ${fmtMoney(d.total)}.`, chips: [METHOD[d.method] || d.method].filter(Boolean) };
    case 'LEDGER_CREDIT': return { text: `Registró un abono de ${fmtMoney(d.amount)} a la cuenta de ${customerName(r.entity_id)}.`, chips: [METHOD[d.method], d.concept && `Concepto: ${short(d.concept, 50)}`].filter(Boolean) };
    case 'LEDGER_DEBIT': return { text: `Descontó ${fmtMoney(d.amount)} del saldo de ${customerName(r.entity_id)}.`, chips: [d.concept && `Motivo: ${short(d.concept, 50)}`].filter(Boolean) };
    case 'CLOSE_DAY': {
      const diff = Number(d.difference || 0);
      const note = diff === 0 ? 'La caja cuadró exacta.' : diff > 0 ? `Sobraron ${fmtMoney(diff)}.` : `Faltaron ${fmtMoney(-diff)}.`;
      return { text: `Cerró la caja del ${d.date}. Esperado ${fmtMoney(d.cash_expected)}, contado ${fmtMoney(d.cash_counted)}. ${note}`, chips: [d.notes && `Nota: ${short(d.notes, 60)}`].filter(Boolean) };
    }
    case 'PAYMENT_VOID': return { text: `Anuló el pago N.º ${String(r.entity_id).padStart(6, '0')} de ${customerName(d.customer_id)} por ${fmtMoney(d.amount)}.`, chips: [d.reason && `Motivo: ${short(d.reason, 70)}`].filter(Boolean) };
    case 'PAYMENT_VOID_FAILED': return { text: `Intentó anular el pago N.º ${String(r.entity_id).padStart(6, '0')} pero la contraseña de confirmación era incorrecta.`, chips: [] };
    case 'TOGGLE_ACTIVE': return { text: `Activó o desactivó la cuenta de ${lk.users.get(r.entity_id) || 'otro usuario'}.`, chips: [] };
    case 'CREATE':
      if (r.entity === 'product') return { text: `Agregó el producto «${short(d.name, 50)}» al inventario.`, chips: [d.category, fmtMoney(d.price), `Stock inicial ${d.stock}`] };
      if (r.entity === 'customer') return { text: `Registró al cliente ${d.first_name} ${d.last_name}.`, chips: [PAY_TYPE[d.payment_type] || d.payment_type, d.has_phone ? 'Con teléfono' : 'Sin teléfono'] };
      if (r.entity === 'payment') return { text: `Cobró ${fmtMoney(d.amount)} a ${customerName(d.customer_id)}.`, chips: [METHOD[d.method] || d.method, d.expires_at && `Válido hasta ${d.expires_at}`].filter(Boolean) };
      if (r.entity === 'expense') return { text: `Registró un gasto de ${fmtMoney(d.amount)}: ${short(d.description, 60)}.`, chips: [METHOD[d.method] || d.method] };
      if (r.entity === 'user') return { text: `Creó la cuenta del usuario «${short(d.username, 30)}».`, chips: [ROLE[d.role] || d.role] };
      break;
    case 'UPDATE': {
      const list = r.entity === 'product' ? changes(d.before, d.after) : changes(d.before, d.after);
      const who = r.entity === 'product' ? `el producto «${short((d.before && d.before.name) || lk.products.get(r.entity_id) || '', 50)}»` : `al cliente ${customerName(r.entity_id)}`;
      return { text: list.length ? `Modificó ${who}.` : `Guardó ${who} sin cambiar nada.`, chips: list };
    }
    case 'ARCHIVE':
      if (r.entity === 'product') return { text: `Eliminó el producto «${short(d.name, 50)}» del inventario.`, chips: ['Las ventas anteriores se conservan'] };
      if (r.entity === 'customer') return { text: `Archivó al cliente ${d.before ? `${d.before.first_name} ${d.before.last_name}` : customerName(r.entity_id)}.`, chips: ['El historial de pagos se conserva'] };
      break;
    default:
  }
  return { text: `${r.action} · ${r.entity}`, chips: [] };
}

function meta(r) {
  if (ACTIONS[r.action]) return ACTIONS[r.action];
  const byEntity = BY_ENTITY[r.action] && BY_ENTITY[r.action][r.entity];
  return byEntity || { label: r.action, tone: 'slate', icon: 'bi-dot' };
}

exports.GROUPS = GROUPS;

exports.present = rows => {
  const lk = lookups(rows);
  return rows.map(r => {
    const d = parse(r.details);
    const m = meta(r);
    const info = describe(r, d, lk);
    const when = whenParts(r.created_at);
    return {
      id: r.id,
      day: when.day,
      time: when.time,
      full: when.full,
      userName: r.full_name || (r.action === 'LOGIN_FAILED' ? 'Sin identificar' : 'Sistema'),
      username: r.username || '',
      label: m.label,
      tone: m.tone,
      icon: m.icon,
      text: info.text,
      chips: (info.chips || []).filter(Boolean).map(c => String(c)),
      raw: r.details || ''
    };
  });
};