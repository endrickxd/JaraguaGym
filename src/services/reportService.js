const db = require('../config/database');
const { monthRange } = require('../utils/dates');
const { formatPhone } = require('../utils/phone');
const { buildXlsx } = require('../utils/xlsx');
const reportData = require('./reportData');

const METHOD = { cash: 'Efectivo', transfer: 'Transferencia' };
const BALANCE_LABEL = 'Saldo del cliente';
const TYPE = { monthly: 'Mensualidad', daily: 'Pase diario' };
const H = text => ({ v: text, s: 'header' });
const D = v => ({ v, s: 'date' });
const M = v => ({ v, s: 'money' });
const sum = (rows, i) => rows.reduce((t, r) => t + (Number(r[i]) || 0), 0);

function withTotals(rows, header, sumCols) {
  const last = Math.max(rows.length, 1) + 1;
  const totalRow = header.map((_, i) => {
    if (i === 0) return { v: 'TOTAL', s: 'totalLabel' };
    if (!sumCols.includes(i)) return { v: '', s: 'totalLabel' };
    const col = String.fromCharCode(65 + i);
    return { v: sum(rows.map(r => r.map(c => (c && c.v !== undefined ? c.v : c))), i), s: 'totalMoney', f: `SUM(${col}2:${col}${last})` };
  });
  return [header, ...rows, [], totalRow];
}

function monthName(mes) {
  const label = new Date(`${mes}-01T12:00:00`).toLocaleDateString('es-DO', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

exports.buildMonthly = (mes, generatedBy) => {
  const { start, end } = monthRange(`${mes}-01`);

  const payments = db.prepare(
    `SELECT p.id, p.paid_at, c.first_name, c.last_name, p.payment_type, p.method, p.amount, p.expires_at, p.reference, p.notes, p.from_balance, u.full_name AS issuer
       FROM payments p LEFT JOIN customers c ON c.id = p.customer_id LEFT JOIN users u ON u.id = p.created_by
      WHERE p.voided_at IS NULL AND p.paid_at BETWEEN ? AND ? ORDER BY p.paid_at, p.id`
  ).all(start, end);
  const voided = db.prepare(
    `SELECT p.id, p.paid_at, c.first_name, c.last_name, p.payment_type, p.method, p.amount, p.voided_at, p.void_reason, vu.full_name AS voider
       FROM payments p LEFT JOIN customers c ON c.id = p.customer_id LEFT JOIN users vu ON vu.id = p.voided_by
      WHERE p.voided_at IS NOT NULL AND p.paid_at BETWEEN ? AND ? ORDER BY p.paid_at, p.id`
  ).all(start, end);
  const sales = db.prepare(
    `SELECT s.sold_at, pr.name, pr.category, s.quantity, s.unit_price, s.total, s.method, u.full_name AS issuer
       FROM sales s JOIN products pr ON pr.id = s.product_id LEFT JOIN users u ON u.id = s.created_by
      WHERE s.sold_at BETWEEN ? AND ? ORDER BY s.sold_at, s.id`
  ).all(start, end);
  const expenses = db.prepare(
    `SELECT e.spent_at, e.description, e.method, e.amount, u.full_name AS issuer
       FROM expenses e LEFT JOIN users u ON u.id = e.created_by
      WHERE e.spent_at BETWEEN ? AND ? ORDER BY e.spent_at, e.id`
  ).all(start, end);
  const closings = db.prepare(
    `SELECT d.closing_date, d.cash_income, d.transfer_income, d.expenses, d.cash_expected, d.transfer_total, d.cash_counted, d.cash_difference, d.closing_notes, u.full_name AS issuer
       FROM daily_closings d LEFT JOIN users u ON u.id = d.closed_by
      WHERE d.closing_date BETWEEN ? AND ? ORDER BY d.closing_date`
  ).all(start, end);
  const ledgerRows = db.prepare(
    `SELECT l.entry_date, c.first_name, c.last_name, l.kind, l.method, l.payment_id, l.amount, l.concept, u.full_name AS issuer
       FROM customer_ledger l JOIN customers c ON c.id = l.customer_id LEFT JOIN users u ON u.id = l.created_by
      WHERE l.entry_date BETWEEN ? AND ? ORDER BY l.entry_date, l.id`
  ).all(start, end);
  const customers = db.prepare(
    `SELECT c.first_name, c.last_name, c.payment_type, c.phone, c.address,
            (SELECT COALESCE(SUM(CASE WHEN l.kind='credit' THEN l.amount ELSE -l.amount END),0) FROM customer_ledger l WHERE l.customer_id = c.id) AS balance,
            (SELECT MAX(p.expires_at) FROM payments p WHERE p.customer_id = c.id AND p.payment_type = 'monthly' AND p.voided_at IS NULL) AS expires_at
       FROM customers c WHERE c.active = 1 ORDER BY c.payment_type, c.first_name, c.last_name`
  ).all();

  const payRows = payments.map(p => [
    String(p.id).padStart(6, '0'), D(p.paid_at), p.first_name ? `${p.first_name} ${p.last_name}` : 'Cliente archivado',
    TYPE[p.payment_type] || p.payment_type, p.from_balance ? BALANCE_LABEL : (METHOD[p.method] || p.method), M(p.amount), D(p.expires_at), p.reference || '', p.issuer || '', p.notes || ''
  ]);
  const voidRows = voided.map(p => [
    String(p.id).padStart(6, '0'), D(p.paid_at), p.first_name ? `${p.first_name} ${p.last_name}` : 'Cliente archivado',
    TYPE[p.payment_type] || p.payment_type, METHOD[p.method] || p.method, M(p.amount), p.void_reason || '', p.voider || '', p.voided_at || ''
  ]);
  const voidHeader = ['Factura N.º', 'Fecha de pago', 'Cliente', 'Concepto', 'Método', 'Monto', 'Motivo de anulación', 'Anulado por', 'Fecha de anulación (UTC)'].map(H);
  const payHeader = ['Factura N.º', 'Fecha de pago', 'Cliente', 'Concepto', 'Método', 'Monto', 'Válido hasta', 'Referencia', 'Registrado por', 'Notas'].map(H);

  const saleRows = sales.map(s => [D(s.sold_at), s.name, s.category, s.quantity, M(s.unit_price), M(s.total), METHOD[s.method] || s.method, s.issuer || '']);
  const saleHeader = ['Fecha', 'Producto', 'Categoría', 'Cantidad', 'Precio unitario', 'Total', 'Método', 'Registrado por'].map(H);

  const expRows = expenses.map(e => [D(e.spent_at), e.description, METHOD[e.method] || e.method, M(e.amount), e.issuer || '']);
  const expHeader = ['Fecha', 'Descripción', 'Método', 'Monto', 'Registrado por'].map(H);

  const closeRows = closings.map(c => [D(c.closing_date), M(c.cash_income), M(c.transfer_income), M(c.expenses), M(c.cash_expected), M(c.transfer_total), c.cash_counted === null || c.cash_counted === undefined ? '' : M(c.cash_counted), c.cash_difference === null || c.cash_difference === undefined ? '' : M(c.cash_difference), c.closing_notes || '', c.issuer || '']);
  const closeHeader = ['Fecha', 'Ingresos en efectivo', 'Ingresos por transferencia', 'Gastos', 'Efectivo esperado', 'Transferencias netas', 'Efectivo contado', 'Diferencia', 'Nota del cierre', 'Cerrado por'].map(H);

  const ledgerKind = l => (l.kind === 'credit' ? (l.method ? 'Abono' : 'Ajuste a favor') : (l.payment_id ? 'Pago con saldo' : 'Cargo'));
  const ledgerSheet = ledgerRows.map(l => [D(l.entry_date), `${l.first_name} ${l.last_name}`, ledgerKind(l), l.method ? METHOD[l.method] : '', M(l.amount), l.concept, l.issuer || '']);
  const ledgerHeader = ['Fecha', 'Cliente', 'Tipo', 'Método', 'Monto', 'Concepto', 'Registrado por'].map(H);
  const depositTotal = ledgerRows.filter(l => l.kind === 'credit' && l.method).reduce((t, l) => t + l.amount, 0);

  const custRows = customers.map(c => [`${c.first_name} ${c.last_name}`, TYPE[c.payment_type] || c.payment_type, c.phone ? formatPhone(c.phone) : '', c.address, D(c.expires_at), M(c.balance)]);
  const custHeader = ['Cliente', 'Tipo', 'Teléfono', 'Dirección', 'Mensualidad vigente hasta', 'Saldo a favor'].map(H);

  const endOf = rows => Math.max(rows.length, 1) + 1;
  const paidReal = payments.filter(p => !p.from_balance);
  const payTotal = paidReal.reduce((t, p) => t + p.amount, 0);
  const payCash = paidReal.filter(p => p.method === 'cash').reduce((t, p) => t + p.amount, 0);
  const payTransfer = payTotal - payCash;
  const saleTotal = sales.reduce((t, s) => t + s.total, 0);
  const expTotal = expenses.reduce((t, e) => t + e.amount, 0);
  const pe = endOf(payRows), se = endOf(saleRows), xe = endOf(expRows), le = endOf(ledgerSheet);
  const line = (label, value, f, s = 'money') => [{ v: label, s: 'text' }, { v: value, s, f }];

  const resumen = [
    [{ v: `Jaragua Gym · Reporte de ${monthName(mes)}`, s: 'title' }],
    [{ v: 'Si tienes salud, tienes el mundo', s: 'note' }],
    [{ v: `Generado el ${new Date().toLocaleString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} por ${generatedBy}`, s: 'note' }],
    [],
    [H('Concepto'), H('Monto')],
    line('Ingresos por mensualidades y pases', payTotal, `SUMIF(Pagos!E2:E${pe},"<>${BALANCE_LABEL}",Pagos!F2:F${pe})`),
    line('   En efectivo', payCash, `SUMIF(Pagos!E2:E${pe},"Efectivo",Pagos!F2:F${pe})`),
    line('   Por transferencia', payTransfer, `SUMIF(Pagos!E2:E${pe},"Transferencia",Pagos!F2:F${pe})`),
    line('Abonos de clientes', depositTotal, `SUMIF(Cuentas!C2:C${le},"Abono",Cuentas!E2:E${le})`),
    line('Ventas de productos', saleTotal, `SUM(Ventas!F2:F${se})`),
    line('Gastos registrados', expTotal, `SUM(Gastos!D2:D${xe})`),
    [{ v: 'RESULTADO DEL MES (ingresos - gastos)', s: 'totalLabel' }, { v: payTotal + depositTotal + saleTotal - expTotal, s: 'totalMoney', f: 'B6+B9+B10-B11' }],
    [],
    [H('Actividad'), H('Cantidad')],
    [{ v: 'Pagos registrados', s: 'text' }, payments.length],
    [{ v: 'Ventas registradas', s: 'text' }, sales.length],
    [{ v: 'Gastos registrados', s: 'text' }, expenses.length],
    [{ v: 'Cierres de caja realizados', s: 'text' }, closings.length],
    [{ v: 'Clientes activos (hoy)', s: 'text' }, customers.length],
    [{ v: 'Pagos anulados (no incluidos en los ingresos)', s: 'text' }, voided.length],
    [{ v: 'Monto anulado', s: 'text' }, M(voided.reduce((t, p) => t + p.amount, 0))]
  ];

  const month = reportData.monthly({ mes });
  const blank = { v: '', s: 'default' };
  const place = (rowIndex, cells) => {
    const row = resumen[rowIndex];
    while (row.length < 3) row.push(blank);
    cells.forEach(c => row.push(c));
  };
  place(4, [H('Origen del dinero'), H('Monto')]);
  place(5, [{ v: 'Mensualidades y pases', s: 'text' }, { v: payTotal, s: 'money', f: 'B6' }]);
  place(6, [{ v: 'Abonos de clientes', s: 'text' }, { v: depositTotal, s: 'money', f: 'B9' }]);
  place(7, [{ v: 'Ventas de productos', s: 'text' }, { v: saleTotal, s: 'money', f: 'B10' }]);
  place(8, [{ v: 'Gastos', s: 'text' }, { v: expTotal, s: 'money', f: 'B11' }]);
  place(10, [H('Método (mensualidades y pases)'), H('Monto')]);
  place(11, [{ v: 'Efectivo', s: 'text' }, { v: payCash, s: 'money', f: 'B7' }]);
  place(12, [{ v: 'Transferencia', s: 'text' }, { v: payTransfer, s: 'money', f: 'B8' }]);

  const MONEY_FMT = '"RD$"#,##0';
  const resumenCharts = [
    { type: 'col', title: 'Ingresos y gastos del mes', numFmt: MONEY_FMT, anchor: { col: 6, row: 3, cols: 8, rows: 17 }, series: [{ name: 'Monto', cats: ['Mensualidades y pases', 'Abonos de clientes', 'Ventas de productos', 'Gastos'], values: [payTotal, depositTotal, saleTotal, expTotal], catCol: 3, valCol: 4, fromRow: 6, toRow: 9 }] },
    { type: 'pie', title: 'Mensualidades y pases por método', numFmt: MONEY_FMT, anchor: { col: 6, row: 21, cols: 8, rows: 17 }, series: [{ name: 'Monto', cats: ['Efectivo', 'Transferencia'], values: [payCash, payTransfer], catCol: 3, valCol: 4, fromRow: 12, toRow: 13 }] }
  ];

  const dayRows = month.days.map((d, i) => [
    { v: d.label, s: 'center' }, D(d.date), M(d.income), M(d.expenses), { v: d.net, s: 'money', f: `C${i + 2}-D${i + 2}` }
  ]);
  const dayLast = Math.max(dayRows.length, 1) + 1;
  const dayHeader = ['Día', 'Fecha', 'Ingresos', 'Gastos', 'Resultado'].map(H);
  const dayTotal = [
    { v: 'TOTAL', s: 'totalLabel' }, { v: '', s: 'totalLabel' },
    { v: month.days.reduce((t, d) => t + d.income, 0), s: 'totalMoney', f: `SUM(C2:C${dayLast})` },
    { v: month.days.reduce((t, d) => t + d.expenses, 0), s: 'totalMoney', f: `SUM(D2:D${dayLast})` },
    { v: month.days.reduce((t, d) => t + d.net, 0), s: 'totalMoney', f: `SUM(E2:E${dayLast})` }
  ];
  const dayChart = {
    type: 'line', title: 'Ingresos y gastos por día', numFmt: MONEY_FMT, labels: false, anchor: { col: 6, row: 1, cols: 10, rows: 20 },
    series: [
      { name: 'Ingresos', color: '059669', cats: month.days.map(d => d.label), values: month.days.map(d => d.income), catCol: 0, valCol: 2, fromRow: 2, toRow: dayLast },
      { name: 'Gastos', color: 'DC2626', cats: month.days.map(d => d.label), values: month.days.map(d => d.expenses), catCol: 0, valCol: 3, fromRow: 2, toRow: dayLast }
    ]
  };

  return buildXlsx([
    { name: 'Resumen', rows: resumen, widths: [46, 20, 4, 32, 16], hideGrid: true, charts: resumenCharts },
    { name: 'Por día', rows: [dayHeader, ...dayRows, [], dayTotal], widths: [8, 14, 16, 16, 16], freezeHeader: true, charts: [dayChart] },
    { name: 'Pagos', rows: withTotals(payRows, payHeader, [5]), widths: [12, 14, 28, 15, 15, 14, 14, 20, 22, 28], freezeHeader: true, filterRows: payRows.length },
    { name: 'Anulaciones', rows: [voidHeader, ...voidRows], widths: [12, 14, 28, 15, 15, 14, 40, 22, 24], freezeHeader: true, filterRows: voidRows.length },
    { name: 'Cuentas', rows: [ledgerHeader, ...ledgerSheet], widths: [14, 28, 18, 15, 14, 44, 22], freezeHeader: true, filterRows: ledgerSheet.length },
    { name: 'Ventas', rows: withTotals(saleRows, saleHeader, [5]), widths: [14, 28, 18, 11, 16, 14, 15, 22], freezeHeader: true, filterRows: saleRows.length },
    { name: 'Gastos', rows: withTotals(expRows, expHeader, [3]), widths: [14, 40, 15, 14, 22], freezeHeader: true, filterRows: expRows.length },
    { name: 'Cierres de caja', rows: withTotals(closeRows, closeHeader, [1, 2, 3, 4, 5]), widths: [14, 20, 24, 14, 18, 20, 18, 14, 34, 22], freezeHeader: true, filterRows: closeRows.length },
    { name: 'Clientes', rows: [custHeader, ...custRows], widths: [30, 15, 20, 36, 24, 16], freezeHeader: true, filterRows: custRows.length }
  ]);
};

exports.monthName = monthName;