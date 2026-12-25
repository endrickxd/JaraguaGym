const db = require('../config/database');
const { CATEGORIES, canonicalCategory } = require('../utils/limits');
const { formatPhone } = require('../utils/phone');
const { today, addDays, daysBetween, monthRange } = require('../utils/dates');

const LOW_STOCK = 5;
const TYPES = ['inventario', 'usuarios', 'clientes', 'mensual'];
const TYPE_LABEL = { inventario: 'Inventario', usuarios: 'Usuarios', clientes: 'Clientes', mensual: 'Financiero mensual' };
const PAY_TYPE = { monthly: 'Mensualidad', daily: 'Pase diario' };
const ROLE = { admin: 'Administrador', operator: 'Operador' };
const METHOD = { cash: 'Efectivo', transfer: 'Transferencia' };

const pad = n => String(n).padStart(2, '0');
const isIsoDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || ''));

const localStamp = utc => {
  if (!utc) return '';
  const d = new Date(String(utc).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const showStamp = stamp => (stamp ? `${stamp.slice(8, 10)}/${stamp.slice(5, 7)}/${stamp.slice(0, 4)} ${stamp.slice(11, 16)}` : '');
const showDate = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const clean = (v, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const pick = (v, list) => (list.includes(v) ? v : '');

const monthLabel = mes => {
  const label = new Date(`${mes}-01T12:00:00`).toLocaleDateString('es-DO', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

function parseFilters(tipo, q = {}) {
  const f = { tipo };
  f.desde = isIsoDate(q.desde) ? q.desde : '';
  f.hasta = isIsoDate(q.hasta) ? q.hasta : '';
  f.q = clean(q.q);
  if (tipo === 'inventario') {
    const cat = canonicalCategory(q.categoria);
    f.categoria = cat || (q.categoria === 'otras' ? 'otras' : '');
    f.stock = pick(q.stock, ['bajo', 'agotado', 'disponible']);
  }
  if (tipo === 'usuarios') {
    f.rol = pick(q.rol, ['admin', 'operator']);
    f.estado = pick(q.estado, ['activo', 'inactivo']);
  }
  if (tipo === 'clientes') {
    f.modalidad = pick(q.modalidad, ['monthly', 'daily']);
    f.estado = pick(q.estado, ['vigente', 'por_vencer', 'vencida', 'sin_pagos']);
  }
  if (tipo === 'mensual') {
    f.mes = isMonth(q.mes) ? q.mes : today().slice(0, 7);
  }
  return f;
}

function describeFilters(f) {
  const out = [];
  if (f.tipo === 'mensual') out.push(`Mes: ${monthLabel(f.mes)}`);
  if (f.categoria) out.push(`Categoría: ${f.categoria === 'otras' ? 'Sin clasificar' : f.categoria}`);
  if (f.stock) out.push(`Stock: ${{ bajo: 'bajo (5 o menos)', agotado: 'agotado', disponible: 'disponible' }[f.stock]}`);
  if (f.rol) out.push(`Rol: ${ROLE[f.rol]}`);
  if (f.modalidad) out.push(`Modalidad: ${PAY_TYPE[f.modalidad]}`);
  if (f.estado && f.tipo === 'usuarios') out.push(`Estado: ${f.estado === 'activo' ? 'Activo' : 'Inactivo'}`);
  if (f.estado && f.tipo === 'clientes') out.push(`Estado: ${{ vigente: 'Vigente', por_vencer: 'Por vencer', vencida: 'Vencida', sin_pagos: 'Sin pagos' }[f.estado]}`);
  if (f.q) out.push(`Búsqueda: “${f.q}”`);
  if (f.desde) out.push(`Registrados desde: ${showDate(f.desde)}`);
  if (f.hasta) out.push(`Registrados hasta: ${showDate(f.hasta)}`);
  return out;
}

const inRange = (stamp, f) => {
  const d = stamp.slice(0, 10);
  if (f.desde && d < f.desde) return false;
  if (f.hasta && d > f.hasta) return false;
  return true;
};

const countBy = (rows, keyFn) => {
  const map = new Map();
  rows.forEach(r => map.set(keyFn(r), (map.get(keyFn(r)) || 0) + 1));
  return map;
};

const monthKey = stamp => stamp.slice(0, 7);
const byMonth = rows => {
  const map = countBy(rows.filter(r => r.created_local), r => monthKey(r.created_local));
  return [...map.entries()].sort().slice(-12).map(([k, n]) => ({ label: monthLabel(k).replace(/ de /, ' '), count: n }));
};

function inventory(f) {
  const raw = db.prepare(
    `SELECT p.id, p.name, p.category, p.price, p.stock, p.created_at, p.updated_at,
            (SELECT u.full_name FROM audit_log a JOIN users u ON u.id = a.user_id
              WHERE a.entity = 'product' AND a.action = 'CREATE' AND a.entity_id = p.id ORDER BY a.id LIMIT 1) AS created_by
       FROM products p WHERE p.active = 1 ORDER BY p.category, p.name`
  ).all();
  const rows = raw.map(p => ({
    ...p,
    value: p.price * p.stock,
    status: p.stock <= 0 ? 'Agotado' : p.stock <= LOW_STOCK ? 'Stock bajo' : 'Disponible',
    created_local: localStamp(p.created_at),
    updated_local: localStamp(p.updated_at),
    created_by: p.created_by || ''
  })).filter(p => {
    if (f.categoria === 'otras' && CATEGORIES.includes(p.category)) return false;
    if (f.categoria && f.categoria !== 'otras' && p.category !== f.categoria) return false;
    if (f.stock === 'bajo' && !(p.stock > 0 && p.stock <= LOW_STOCK)) return false;
    if (f.stock === 'agotado' && p.stock > 0) return false;
    if (f.stock === 'disponible' && p.stock <= LOW_STOCK) return false;
    if (f.q && !p.name.toLowerCase().includes(f.q.toLowerCase())) return false;
    return inRange(p.created_local, f);
  });

  const labels = [...CATEGORIES];
  if (rows.some(r => !CATEGORIES.includes(r.category))) labels.push('Sin clasificar');
  const groups = labels.map(label => {
    const items = rows.filter(r => (label === 'Sin clasificar' ? !CATEGORIES.includes(r.category) : r.category === label));
    return { label, products: items.length, units: items.reduce((t, r) => t + r.stock, 0), value: items.reduce((t, r) => t + r.value, 0) };
  });
  const units = rows.reduce((t, r) => t + r.stock, 0);
  const value = rows.reduce((t, r) => t + r.value, 0);
  return {
    tipo: 'inventario', title: 'Reporte de inventario', rows, groups,
    kpis: [
      { label: 'Productos', value: rows.length, kind: 'int' },
      { label: 'Unidades en stock', value: units, kind: 'int' },
      { label: 'Valor del inventario', value, kind: 'money', tone: 'dark' },
      { label: 'Stock bajo', value: rows.filter(r => r.status === 'Stock bajo').length, kind: 'int', tone: 'warn' },
      { label: 'Agotados', value: rows.filter(r => r.status === 'Agotado').length, kind: 'int', tone: 'bad' }
    ],
    columns: [
      { key: 'name', label: 'Producto', w: 3.2, type: 'text', xw: 30 },
      { key: 'category', label: 'Categoría', w: 1.6, type: 'text', xw: 16 },
      { key: 'price', label: 'Precio', w: 1.1, type: 'money', align: 'right', xw: 13 },
      { key: 'stock', label: 'Stock', w: 0.9, type: 'int', align: 'center', xw: 9 },
      { key: 'value', label: 'Valor en stock', w: 1.4, type: 'money', align: 'right', xw: 16 },
      { key: 'status', label: 'Estado', w: 1.2, type: 'text', align: 'center', xw: 13 },
      { key: 'created_local', label: 'Agregado el', w: 1.7, type: 'datetime', xw: 18 },
      { key: 'created_by', label: 'Agregado por', w: 1.6, type: 'text', xw: 20 },
      { key: 'updated_local', label: 'Última edición', w: 1.7, type: 'datetime', xw: 18 }
    ],
    sums: ['stock', 'value']
  };
}

function users(f) {
  const raw = db.prepare(
    `SELECT u.id, u.username, u.full_name, u.role, u.active, u.created_at,
            (SELECT cu.full_name FROM audit_log a JOIN users cu ON cu.id = a.user_id
              WHERE a.entity = 'user' AND a.action = 'CREATE' AND a.entity_id = u.id ORDER BY a.id LIMIT 1) AS created_by,
            (SELECT MAX(a.created_at) FROM audit_log a WHERE a.user_id = u.id AND a.action = 'LOGIN') AS last_login
       FROM users u ORDER BY u.id`
  ).all();
  const rows = raw.map(u => ({
    ...u,
    role_label: ROLE[u.role] || u.role,
    status: u.active ? 'Activo' : 'Inactivo',
    created_local: localStamp(u.created_at),
    last_local: localStamp(u.last_login),
    created_by: u.created_by || 'Instalación del sistema'
  })).filter(u => {
    if (f.rol && u.role !== f.rol) return false;
    if (f.estado === 'activo' && !u.active) return false;
    if (f.estado === 'inactivo' && u.active) return false;
    if (f.q && !`${u.full_name} ${u.username}`.toLowerCase().includes(f.q.toLowerCase())) return false;
    return inRange(u.created_local, f);
  });
  const roles = ['admin', 'operator'].map(r => ({ label: ROLE[r], count: rows.filter(u => u.role === r).length }));
  const states = [{ label: 'Activos', count: rows.filter(u => u.active).length }, { label: 'Inactivos', count: rows.filter(u => !u.active).length }];
  return {
    tipo: 'usuarios', title: 'Reporte de usuarios del sistema', rows, groups: { roles, states, months: byMonth(rows) },
    kpis: [
      { label: 'Usuarios', value: rows.length, kind: 'int' },
      { label: 'Activos', value: states[0].count, kind: 'int', tone: 'good' },
      { label: 'Inactivos', value: states[1].count, kind: 'int', tone: 'bad' },
      { label: 'Administradores', value: roles[0].count, kind: 'int' },
      { label: 'Operadores', value: roles[1].count, kind: 'int' }
    ],
    columns: [
      { key: 'full_name', label: 'Nombre', w: 2.6, type: 'text', xw: 28 },
      { key: 'username', label: 'Usuario', w: 1.7, type: 'text', xw: 18 },
      { key: 'role_label', label: 'Rol', w: 1.4, type: 'text', align: 'center', xw: 15 },
      { key: 'status', label: 'Estado', w: 1.1, type: 'text', align: 'center', xw: 11 },
      { key: 'created_local', label: 'Creado el', w: 1.8, type: 'datetime', xw: 18 },
      { key: 'created_by', label: 'Creado por', w: 2, type: 'text', xw: 24 },
      { key: 'last_local', label: 'Último acceso', w: 1.8, type: 'datetime', xw: 18 }
    ],
    sums: []
  };
}

function customers(f) {
  const t = today();
  const raw = db.prepare(
    `SELECT c.id, c.first_name, c.last_name, c.payment_type, c.phone, c.address, c.created_at,
            (SELECT COALESCE(SUM(CASE WHEN l.kind='credit' THEN l.amount ELSE -l.amount END),0) FROM customer_ledger l WHERE l.customer_id = c.id) AS balance,
            (SELECT MAX(p.expires_at) FROM payments p WHERE p.customer_id = c.id AND p.payment_type = 'monthly' AND p.voided_at IS NULL) AS expires_at,
            (SELECT MAX(p.paid_at) FROM payments p WHERE p.customer_id = c.id AND p.voided_at IS NULL) AS last_paid,
            (SELECT u.full_name FROM audit_log a JOIN users u ON u.id = a.user_id
              WHERE a.entity = 'customer' AND a.action = 'CREATE' AND a.entity_id = c.id ORDER BY a.id LIMIT 1) AS created_by
       FROM customers c WHERE c.active = 1 ORDER BY c.first_name, c.last_name`
  ).all();
  const statusOf = c => {
    if (!c.last_paid) return { key: 'sin_pagos', label: 'Sin pagos' };
    if (c.payment_type === 'daily') return { key: 'diario', label: 'Pase diario' };
    if (!c.expires_at) return { key: 'sin_pagos', label: 'Sin pagos' };
    if (c.expires_at < t) return { key: 'vencida', label: 'Vencida' };
    if (daysBetween(t, c.expires_at) <= 5) return { key: 'por_vencer', label: 'Por vencer' };
    return { key: 'vigente', label: 'Vigente' };
  };
  const rows = raw.map(c => {
    const st = statusOf(c);
    return {
      ...c,
      full_name: `${c.first_name} ${c.last_name}`,
      type_label: PAY_TYPE[c.payment_type] || c.payment_type,
      phone_label: c.phone ? formatPhone(c.phone) : '',
      status_key: st.key,
      status: st.label,
      valid_until: c.payment_type === 'monthly' ? (c.expires_at || '') : '',
      last_paid: c.last_paid || '',
      created_local: localStamp(c.created_at),
      created_by: c.created_by || ''
    };
  }).filter(c => {
    if (f.modalidad && c.payment_type !== f.modalidad) return false;
    if (f.estado === 'vigente' && !['vigente', 'por_vencer'].includes(c.status_key)) return false;
    if (f.estado && f.estado !== 'vigente' && c.status_key !== f.estado) return false;
    if (f.q && !`${c.full_name} ${c.phone || ''}`.toLowerCase().includes(f.q.toLowerCase())) return false;
    return inRange(c.created_local, f);
  });
  const types = ['monthly', 'daily'].map(k => ({ label: PAY_TYPE[k], count: rows.filter(c => c.payment_type === k).length }));
  const statusLabels = ['Vigente', 'Por vencer', 'Vencida', 'Sin pagos', 'Pase diario'];
  const states = statusLabels.map(label => ({ label, count: rows.filter(c => c.status === label).length }));
  return {
    tipo: 'clientes', title: 'Reporte de clientes', rows, groups: { types, states, months: byMonth(rows) },
    kpis: [
      { label: 'Clientes activos', value: rows.length, kind: 'int' },
      { label: 'Mensualidad', value: types[0].count, kind: 'int' },
      { label: 'Pase diario', value: types[1].count, kind: 'int' },
      { label: 'Mensualidades vencidas', value: states[2].count, kind: 'int', tone: 'bad' },
      { label: 'Saldo a favor total', value: rows.reduce((s, c) => s + c.balance, 0), kind: 'money', tone: 'dark' }
    ],
    columns: [
      { key: 'full_name', label: 'Cliente', w: 2.4, type: 'text', xw: 28 },
      { key: 'type_label', label: 'Modalidad', w: 1.4, type: 'text', xw: 15 },
      { key: 'phone_label', label: 'Teléfono', w: 1.8, type: 'text', xw: 19 },
      { key: 'address', label: 'Dirección', w: 2.6, type: 'text', xw: 34 },
      { key: 'status', label: 'Estado', w: 1.2, type: 'text', align: 'center', xw: 13 },
      { key: 'valid_until', label: 'Vigente hasta', w: 1.4, type: 'date', align: 'center', xw: 15 },
      { key: 'balance', label: 'Saldo a favor', w: 1.3, type: 'money', align: 'right', xw: 15 },
      { key: 'created_local', label: 'Registrado el', w: 1.7, type: 'datetime', xw: 18 },
      { key: 'created_by', label: 'Registrado por', w: 1.7, type: 'text', xw: 20 }
    ],
    sums: ['balance']
  };
}

function monthly(f) {
  const { start, end } = monthRange(`${f.mes}-01`);
  const sumOf = (sql, ...a) => db.prepare(sql).get(...a).t;
  const memberships = sumOf('SELECT COALESCE(SUM(amount),0) t FROM payments WHERE voided_at IS NULL AND from_balance=0 AND paid_at BETWEEN ? AND ?', start, end);
  const deposits = sumOf("SELECT COALESCE(SUM(amount),0) t FROM customer_ledger WHERE kind='credit' AND method IS NOT NULL AND entry_date BETWEEN ? AND ?", start, end);
  const sales = sumOf('SELECT COALESCE(SUM(total),0) t FROM sales WHERE sold_at BETWEEN ? AND ?', start, end);
  const expenses = sumOf('SELECT COALESCE(SUM(amount),0) t FROM expenses WHERE spent_at BETWEEN ? AND ?', start, end);
  const cash = sumOf("SELECT COALESCE(SUM(amount),0) t FROM payments WHERE voided_at IS NULL AND from_balance=0 AND method='cash' AND paid_at BETWEEN ? AND ?", start, end)
    + sumOf("SELECT COALESCE(SUM(amount),0) t FROM customer_ledger WHERE kind='credit' AND method='cash' AND entry_date BETWEEN ? AND ?", start, end)
    + sumOf("SELECT COALESCE(SUM(total),0) t FROM sales WHERE method='cash' AND sold_at BETWEEN ? AND ?", start, end);
  const income = memberships + deposits + sales;

  const days = [];
  const last = Number(end.slice(8, 10));
  for (let d = 1; d <= last; d++) days.push({ date: `${f.mes}-${pad(d)}`, label: String(d), income: 0, expenses: 0 });
  const addTo = (rows, field) => rows.forEach(r => { const day = days.find(x => x.date === r.d); if (day) day[field] += r.t; });
  addTo(db.prepare('SELECT paid_at d, SUM(amount) t FROM payments WHERE voided_at IS NULL AND from_balance=0 AND paid_at BETWEEN ? AND ? GROUP BY paid_at').all(start, end), 'income');
  addTo(db.prepare("SELECT entry_date d, SUM(amount) t FROM customer_ledger WHERE kind='credit' AND method IS NOT NULL AND entry_date BETWEEN ? AND ? GROUP BY entry_date").all(start, end), 'income');
  addTo(db.prepare('SELECT sold_at d, SUM(total) t FROM sales WHERE sold_at BETWEEN ? AND ? GROUP BY sold_at').all(start, end), 'income');
  addTo(db.prepare('SELECT spent_at d, SUM(amount) t FROM expenses WHERE spent_at BETWEEN ? AND ? GROUP BY spent_at').all(start, end), 'expenses');
  days.forEach(d => { d.net = d.income - d.expenses; });

  const topProducts = db.prepare(
    `SELECT pr.name label, SUM(s.quantity) units, SUM(s.total) value
       FROM sales s JOIN products pr ON pr.id = s.product_id WHERE s.sold_at BETWEEN ? AND ?
      GROUP BY pr.id ORDER BY value DESC LIMIT 6`
  ).all(start, end);
  const byCategory = db.prepare(
    `SELECT pr.category label, SUM(s.total) value FROM sales s JOIN products pr ON pr.id = s.product_id
      WHERE s.sold_at BETWEEN ? AND ? GROUP BY pr.category ORDER BY value DESC`
  ).all(start, end);
  const counts = {
    payments: sumOf('SELECT COUNT(*) t FROM payments WHERE voided_at IS NULL AND paid_at BETWEEN ? AND ?', start, end),
    voided: sumOf('SELECT COUNT(*) t FROM payments WHERE voided_at IS NOT NULL AND paid_at BETWEEN ? AND ?', start, end),
    sales: sumOf('SELECT COUNT(*) t FROM sales WHERE sold_at BETWEEN ? AND ?', start, end),
    closings: sumOf('SELECT COUNT(*) t FROM daily_closings WHERE closing_date BETWEEN ? AND ?', start, end)
  };
  return {
    tipo: 'mensual', title: `Reporte financiero · ${monthLabel(f.mes)}`, mes: f.mes,
    summary: { memberships, deposits, sales, expenses, income, net: income - expenses, cash, transfer: income - cash },
    days, topProducts, byCategory, counts,
    kpis: [
      { label: 'Membresías', value: memberships, kind: 'money' },
      { label: 'Abonos', value: deposits, kind: 'money' },
      { label: 'Ventas', value: sales, kind: 'money' },
      { label: 'Gastos', value: expenses, kind: 'money', tone: 'bad' },
      { label: 'Resultado del mes', value: income - expenses, kind: 'money', tone: 'dark' }
    ],
    rows: days.filter(d => d.income || d.expenses),
    columns: [
      { key: 'date', label: 'Fecha', w: 1.4, type: 'date', align: 'center', xw: 14 },
      { key: 'income', label: 'Ingresos', w: 1.4, type: 'money', align: 'right', xw: 16 },
      { key: 'expenses', label: 'Gastos', w: 1.4, type: 'money', align: 'right', xw: 16 },
      { key: 'net', label: 'Resultado', w: 1.4, type: 'money', align: 'right', xw: 16 }
    ],
    sums: ['income', 'expenses', 'net']
  };
}

const BUILDERS = { inventario: inventory, usuarios: users, clientes: customers, mensual: monthly };

function build(tipo, query) {
  if (!TYPES.includes(tipo)) tipo = 'inventario';
  const f = parseFilters(tipo, query);
  const data = BUILDERS[tipo](f);
  data.filters = f;
  data.filterText = describeFilters(f);
  return data;
}

module.exports = { build, parseFilters, TYPES, TYPE_LABEL, LOW_STOCK, localStamp, showStamp, showDate, monthLabel, monthly, PAY_TYPE, METHOD };