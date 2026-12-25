const { Pdf, money, int, PALETTE } = require('../utils/pdf');
const { buildXlsx } = require('../utils/xlsx');
const { showStamp, showDate, monthLabel } = require('./reportData');

const MONEY_FMT = '"RD$"#,##0';
const GOOD = '047857';
const BAD = 'DC2626';
const WARN = 'B45309';
const STATUS_COLOR = { Disponible: GOOD, Vigente: GOOD, Activo: GOOD, Agotado: BAD, Vencida: BAD, Inactivo: BAD, 'Stock bajo': WARN, 'Por vencer': WARN, 'Sin pagos': WARN };

const formatValue = (type, v) => {
  if (v === null || v === undefined || v === '') return '';
  if (type === 'money') return money(v);
  if (type === 'int') return int(v);
  if (type === 'date') return showDate(v);
  if (type === 'datetime') return showStamp(v);
  return String(v);
};

const fileStamp = () => new Date().toISOString().slice(0, 10);

function subtitleOf(data) {
  return data.filterText.length ? data.filterText.join('  ·  ') : 'Sin filtros: todos los registros';
}

function pdfColumns(data) {
  return data.columns.map(c => ({
    key: c.key,
    label: c.label,
    w: c.w,
    align: c.align,
    format: v => formatValue(c.type, v),
    bold: c.key === 'name' || c.key === 'full_name',
    color: c.key === 'status' ? (v => STATUS_COLOR[v] || '0F172A') : undefined
  }));
}

function totalsOf(data) {
  if (!data.sums || !data.sums.length) return null;
  const totals = { [data.columns[0].key]: 'TOTAL' };
  data.sums.forEach(k => {
    const col = data.columns.find(c => c.key === k);
    totals[k] = formatValue(col.type, data.rows.reduce((t, r) => t + (Number(r[k]) || 0), 0));
  });
  return totals;
}

const kpiPdf = data => data.kpis.map(k => ({ label: k.label, value: k.kind === 'money' ? money(k.value) : int(k.value), tone: k.tone }));

function pdfInventory(doc, data) {
  doc.kpis(kpiPdf(data));
  const labels = data.groups.map(g => g.label);
  doc.charts(190, [
    { kind: 'bar', title: 'Unidades en stock por categoría', labels, values: data.groups.map(g => g.units), format: 'int' },
    { kind: 'pie', title: 'Valor del inventario por categoría', labels, values: data.groups.map(g => g.value), format: 'money' }
  ]);
}

function pdfUsers(doc, data) {
  doc.kpis(kpiPdf(data));
  const g = data.groups;
  doc.charts(180, [
    { kind: 'pie', title: 'Usuarios por rol', labels: g.roles.map(r => r.label), values: g.roles.map(r => r.count), format: 'int' },
    { kind: 'bar', title: 'Usuarios creados por mes', labels: g.months.map(m => m.label), values: g.months.map(m => m.count), format: 'int' }
  ]);
}

function pdfCustomers(doc, data) {
  doc.kpis(kpiPdf(data));
  const g = data.groups;
  doc.charts(190, [
    { kind: 'pie', title: 'Clientes por modalidad', labels: g.types.map(r => r.label), values: g.types.map(r => r.count), format: 'int' },
    { kind: 'bar', title: 'Estado de los clientes', labels: g.states.map(r => r.label), values: g.states.map(r => r.count), format: 'int' }
  ]);
}

function pdfMonthly(doc, data) {
  const s = data.summary;
  doc.kpis(kpiPdf(data));
  doc.charts(190, [
    { kind: 'bar', title: 'Ingresos y gastos del mes', labels: ['Membresías', 'Abonos', 'Ventas', 'Gastos'], values: [s.memberships, s.deposits, s.sales, s.expenses], colors: ['059669', '2563EB', '7C3AED', 'DC2626'], format: 'money' },
    { kind: 'pie', title: 'Ingresos por método de pago', labels: ['Efectivo', 'Transferencia'], values: [s.cash, s.transfer], format: 'money', colors: ['059669', '2563EB'] }
  ]);
  doc.charts(200, [{
    kind: 'line', title: 'Ingresos y gastos por día', labels: data.days.map(d => d.label),
    series: [{ name: 'Ingresos', values: data.days.map(d => d.income), color: '059669' }, { name: 'Gastos', values: data.days.map(d => d.expenses), color: 'DC2626' }], format: 'money'
  }]);
  doc.charts(190, [
    { kind: 'hbar', title: 'Productos más vendidos (RD$)', labels: data.topProducts.map(p => p.label), values: data.topProducts.map(p => p.value), format: 'money' },
    { kind: 'pie', title: 'Ventas por categoría', labels: data.byCategory.map(p => p.label), values: data.byCategory.map(p => p.value), format: 'money' }
  ]);
  doc.paragraph(`Pagos registrados: ${data.counts.payments}  ·  Pagos anulados: ${data.counts.voided}  ·  Ventas: ${data.counts.sales}  ·  Cierres de caja: ${data.counts.closings}`, { color: '64748B', size: 8.5 });
}

exports.toPdf = (data, generatedBy) => {
  const doc = new Pdf({
    landscape: data.tipo !== 'mensual',
    title: data.title,
    subtitle: subtitleOf(data),
    meta: `Generado por ${generatedBy}`
  });
  ({ inventario: pdfInventory, usuarios: pdfUsers, clientes: pdfCustomers, mensual: pdfMonthly })[data.tipo](doc, data);
  doc.heading(data.tipo === 'mensual' ? 'Movimiento por día' : 'Detalle', `${data.rows.length} registro${data.rows.length === 1 ? '' : 's'}`);
  doc.table({ columns: pdfColumns(data), rows: data.rows, totals: totalsOf(data) });
  return doc.build();
};

const H = text => ({ v: text, s: 'header' });
const line = (label, value, s = 'int') => [{ v: label, s: 'text' }, { v: value, s }];

function cellFor(col, row) {
  const v = row[col.key];
  const blank = v === null || v === undefined || v === '';
  if (col.type === 'money') return { v: blank ? 0 : v, s: 'money' };
  if (col.type === 'int') return { v: blank ? 0 : v, s: 'int' };
  if (col.type === 'date') return { v: blank ? '' : v, s: 'date' };
  if (col.type === 'datetime') return { v: blank ? '' : v, s: 'datetime' };
  return { v: blank ? '' : String(v), s: col.align === 'center' ? 'center' : 'text' };
}

function detailSheet(data) {
  const header = data.columns.map(c => H(c.label));
  const body = data.rows.map(r => data.columns.map(c => cellFor(c, r)));
  const last = Math.max(body.length, 1) + 1;
  const rows = [header, ...body];
  if (data.sums && data.sums.length) {
    const totalRow = data.columns.map((c, i) => {
      if (i === 0) return { v: 'TOTAL', s: 'totalLabel' };
      if (!data.sums.includes(c.key)) return { v: '', s: 'totalLabel' };
      const col = String.fromCharCode(65 + i);
      return { v: data.rows.reduce((t, r) => t + (Number(r[c.key]) || 0), 0), s: c.type === 'money' ? 'totalMoney' : 'totalLabel', f: `SUM(${col}2:${col}${last})` };
    });
    rows.push([], totalRow);
  }
  return { name: 'Detalle', rows, widths: data.columns.map(c => c.xw), freezeHeader: true, filterRows: body.length };
}

function pushTable(rows, headers, items) {
  rows.push(headers.map(H));
  const fromRow = rows.length + 1;
  items.forEach(it => rows.push(it));
  const toRow = rows.length;
  rows.push([]);
  return { fromRow, toRow: Math.max(toRow, fromRow) };
}

function summarySheet(data, generatedBy, build) {
  const rows = [
    [{ v: `Jaragua Gym · ${data.title}`, s: 'title' }],
    [{ v: subtitleOf(data), s: 'note' }],
    [{ v: `Generado el ${new Date().toLocaleString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} por ${generatedBy}`, s: 'note' }],
    []
  ];
  rows.push([H('Indicador'), H('Valor')]);
  data.kpis.forEach(k => rows.push(line(k.label, k.value, k.kind === 'money' ? 'money' : 'int')));
  rows.push([]);
  const charts = build(rows);
  return { name: 'Resumen', rows, widths: [34, 16, 16, 18], hideGrid: true, charts };
}

function inventoryExtras(data) {
  return rows => {
    const items = data.groups.map(g => [{ v: g.label, s: 'text' }, { v: g.products, s: 'int' }, { v: g.units, s: 'int' }, { v: g.value, s: 'money' }]);
    const t = pushTable(rows, ['Categoría', 'Productos', 'Unidades', 'Valor en stock'], items);
    const cats = data.groups.map(g => g.label);
    return [
      { type: 'col', title: 'Unidades en stock por categoría', anchor: { col: 5, row: 3, cols: 8, rows: 17 }, series: [{ name: 'Unidades', cats, values: data.groups.map(g => g.units), catCol: 0, valCol: 2, fromRow: t.fromRow, toRow: t.toRow }] },
      { type: 'pie', title: 'Valor del inventario por categoría', anchor: { col: 5, row: 21, cols: 8, rows: 17 }, numFmt: MONEY_FMT, series: [{ name: 'Valor', cats, values: data.groups.map(g => g.value), catCol: 0, valCol: 3, fromRow: t.fromRow, toRow: t.toRow }] }
    ];
  };
}

function usersExtras(data) {
  return rows => {
    const g = data.groups;
    const roles = pushTable(rows, ['Rol', 'Usuarios'], g.roles.map(r => [{ v: r.label, s: 'text' }, { v: r.count, s: 'int' }]));
    const states = pushTable(rows, ['Estado', 'Usuarios'], g.states.map(r => [{ v: r.label, s: 'text' }, { v: r.count, s: 'int' }]));
    const months = pushTable(rows, ['Mes de creación', 'Usuarios creados'], g.months.length ? g.months.map(r => [{ v: r.label, s: 'text' }, { v: r.count, s: 'int' }]) : [[{ v: 'Sin datos', s: 'text' }, { v: 0, s: 'int' }]]);
    return [
      { type: 'pie', title: 'Usuarios por rol', anchor: { col: 5, row: 3, cols: 8, rows: 17 }, series: [{ name: 'Usuarios', cats: g.roles.map(r => r.label), values: g.roles.map(r => r.count), catCol: 0, valCol: 1, fromRow: roles.fromRow, toRow: roles.toRow }] },
      { type: 'pie', title: 'Usuarios activos e inactivos', anchor: { col: 5, row: 21, cols: 8, rows: 17 }, series: [{ name: 'Usuarios', cats: g.states.map(r => r.label), values: g.states.map(r => r.count), catCol: 0, valCol: 1, fromRow: states.fromRow, toRow: states.toRow }] },
      { type: 'col', title: 'Usuarios creados por mes', anchor: { col: 5, row: 39, cols: 8, rows: 17 }, series: [{ name: 'Usuarios', cats: g.months.length ? g.months.map(r => r.label) : ['Sin datos'], values: g.months.length ? g.months.map(r => r.count) : [0], catCol: 0, valCol: 1, fromRow: months.fromRow, toRow: months.toRow }] }
    ];
  };
}

function customersExtras(data) {
  return rows => {
    const g = data.groups;
    const types = pushTable(rows, ['Modalidad', 'Clientes'], g.types.map(r => [{ v: r.label, s: 'text' }, { v: r.count, s: 'int' }]));
    const states = pushTable(rows, ['Estado', 'Clientes'], g.states.map(r => [{ v: r.label, s: 'text' }, { v: r.count, s: 'int' }]));
    const months = pushTable(rows, ['Mes de registro', 'Clientes nuevos'], g.months.length ? g.months.map(r => [{ v: r.label, s: 'text' }, { v: r.count, s: 'int' }]) : [[{ v: 'Sin datos', s: 'text' }, { v: 0, s: 'int' }]]);
    return [
      { type: 'pie', title: 'Clientes por modalidad', anchor: { col: 5, row: 3, cols: 8, rows: 17 }, series: [{ name: 'Clientes', cats: g.types.map(r => r.label), values: g.types.map(r => r.count), catCol: 0, valCol: 1, fromRow: types.fromRow, toRow: types.toRow }] },
      { type: 'col', title: 'Estado de los clientes', anchor: { col: 5, row: 21, cols: 8, rows: 17 }, series: [{ name: 'Clientes', cats: g.states.map(r => r.label), values: g.states.map(r => r.count), catCol: 0, valCol: 1, fromRow: states.fromRow, toRow: states.toRow }] },
      { type: 'col', title: 'Clientes nuevos por mes', anchor: { col: 5, row: 39, cols: 8, rows: 17 }, series: [{ name: 'Clientes', cats: g.months.length ? g.months.map(r => r.label) : ['Sin datos'], values: g.months.length ? g.months.map(r => r.count) : [0], catCol: 0, valCol: 1, fromRow: months.fromRow, toRow: months.toRow }] }
    ];
  };
}

exports.toXlsx = (data, generatedBy) => {
  const extras = { inventario: inventoryExtras, usuarios: usersExtras, clientes: customersExtras }[data.tipo];
  return buildXlsx([summarySheet(data, generatedBy, extras(data)), detailSheet(data)]);
};

exports.fileName = (data, ext) => {
  const base = { inventario: 'Inventario', usuarios: 'Usuarios', clientes: 'Clientes', mensual: `Financiero-${data.mes || ''}` }[data.tipo];
  return `Jaragua-Gym-${base}-${fileStamp()}.${ext}`;
};

exports.PALETTE = PALETTE;
exports.monthLabel = monthLabel;