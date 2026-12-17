const db = require('../config/database');
const audit = require('../services/auditService');
const v = require('../utils/validators');
const { today } = require('../utils/dates');

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isClosed = date => !!db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(date);

const split = (sql, date) => db.prepare(sql).get(date);
const paymentTotals = date => split(
  `SELECT COALESCE(SUM(amount),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN amount END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN amount END),0) transfer
     FROM payments WHERE paid_at=? AND voided_at IS NULL AND from_balance=0`, date);
const depositTotals = date => split(
  `SELECT COALESCE(SUM(amount),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN amount END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN amount END),0) transfer
     FROM customer_ledger WHERE entry_date=? AND kind='credit' AND method IS NOT NULL`, date);
const saleTotals = date => split(
  `SELECT COALESCE(SUM(total),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN total END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN total END),0) transfer
     FROM sales WHERE sold_at=?`, date);
const expenseTotals = date => split(
  `SELECT COALESCE(SUM(amount),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN amount END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN amount END),0) transfer
     FROM expenses WHERE spent_at=?`, date);

const daySummary = date => {
  const pay = paymentTotals(date);
  const dep = depositTotals(date);
  const sale = saleTotals(date);
  const exp = expenseTotals(date);
  const cashIn = pay.cash + dep.cash + sale.cash;
  const transferIn = pay.transfer + dep.transfer + sale.transfer;
  return {
    payments: pay.total,
    deposits: dep.total,
    sales: sale.total,
    expenses: exp.total,
    cash: cashIn,
    transfer: transferIn,
    cashExpenses: exp.cash,
    transferExpenses: exp.transfer,
    cashExpected: cashIn - exp.cash,
    transferNet: transferIn - exp.transfer,
    net: pay.total + dep.total + sale.total - exp.total
  };
};

exports.index = (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : today();
  const summary = daySummary(date);
  const closing = db.prepare(
    'SELECT c.*, u.full_name AS closer FROM daily_closings c LEFT JOIN users u ON u.id=c.closed_by WHERE c.closing_date=?'
  ).get(date);
  const expenses = db.prepare('SELECT * FROM expenses WHERE spent_at=? ORDER BY id DESC').all(date);
  res.render('finance', { title: 'Caja y gastos', date, summary, closing, expenses, error: null });
};

exports.expense = (req, res) => {
  const back = '/caja';
  const amount = v.integer(req.body.amount, 'Monto', 1, 10000000);
  if (amount.error) return res.notify('error', amount.error, back);
  const description = v.label(req.body.description, 'Descripción', 120);
  if (description.error) return res.notify('error', description.error, back);
  const method = req.body.method;
  if (!['cash', 'transfer'].includes(method)) return res.notify('error', 'Método de pago inválido.', back);
  const spentAt = isDate(req.body.spent_at) ? req.body.spent_at : today();
  if (spentAt > today()) return res.notify('error', 'No se permiten gastos con fecha futura.', back);
  if (isClosed(spentAt)) return res.notify('error', 'Ese día ya está cerrado.', back);
  const r = db.prepare('INSERT INTO expenses(description,amount,method,spent_at,created_by) VALUES(?,?,?,?,?)')
    .run(description.value, amount.value, method, spentAt, req.session.user.id);
  audit.log(req.session.user.id, 'CREATE', 'expense', r.lastInsertRowid, { description: description.value, amount: amount.value, method });
  res.notify('success', 'Gasto registrado.', `/caja?date=${spentAt}`);
};

exports.close = (req, res) => {
  const date = isDate(req.body.closing_date) ? req.body.closing_date : today();
  const back = `/caja?date=${date}`;
  if (date > today()) return res.notify('error', 'No se puede cerrar una fecha futura.', back);
  if (isClosed(date)) return res.notify('error', 'Este día ya fue cerrado.', back);

  const counted = v.integer(req.body.cash_counted, 'Efectivo contado', 0, 100000000);
  if (counted.error) return res.notify('error', counted.error, back);

  const s = daySummary(date);
  const difference = counted.value - s.cashExpected;
  const notes = String(req.body.notes || '').trim().replace(/\s+/g, ' ').slice(0, 200);
  if (difference !== 0 && notes.length < 5) {
    return res.notify('error', `Hay una diferencia de RD$${difference.toLocaleString('es-DO')} entre el efectivo esperado y el contado. Escribe una nota que la explique.`, back);
  }

  const summary = { payments: s.payments, deposits: s.deposits, sales: s.sales, expenses: s.expenses, cashExpenses: s.cashExpenses, transferExpenses: s.transferExpenses };
  db.prepare(
    `INSERT INTO daily_closings(closing_date,cash_income,transfer_income,expenses,cash_expected,transfer_total,summary_json,closed_by,cash_counted,cash_difference,closing_notes)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`
  ).run(date, s.cash, s.transfer, s.expenses, s.cashExpected, s.transferNet, JSON.stringify(summary), req.session.user.id, counted.value, difference, notes || null);
  audit.log(req.session.user.id, 'CLOSE_DAY', 'daily_closing', null, { date, cash_expected: s.cashExpected, cash_counted: counted.value, difference, notes: notes || null });
  res.notify('success', 'Caja cerrada. Imprime el reporte de 80 mm para entregarlo junto con el efectivo.', `/caja/reporte?date=${date}`);
};

exports.report = (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : today();
  const summary = daySummary(date);
  const closing = db.prepare(
    'SELECT c.*, u.full_name AS closer FROM daily_closings c LEFT JOIN users u ON u.id=c.closed_by WHERE c.closing_date=?'
  ).get(date);
  const payments = db.prepare(
    `SELECT p.id, p.amount, p.method, p.payment_type, p.from_balance, p.created_at, c.first_name, c.last_name
       FROM payments p LEFT JOIN customers c ON c.id=p.customer_id
      WHERE p.paid_at=? AND p.voided_at IS NULL ORDER BY p.id`
  ).all(date);
  const voided = db.prepare(
    `SELECT p.id, p.amount, p.void_reason, c.first_name, c.last_name
       FROM payments p LEFT JOIN customers c ON c.id=p.customer_id
      WHERE p.paid_at=? AND p.voided_at IS NOT NULL ORDER BY p.id`
  ).all(date);
  const deposits = db.prepare(
    `SELECT l.id, l.amount, l.method, l.concept, c.first_name, c.last_name
       FROM customer_ledger l JOIN customers c ON c.id=l.customer_id
      WHERE l.entry_date=? AND l.kind='credit' AND l.method IS NOT NULL ORDER BY l.id`
  ).all(date);
  const charges = db.prepare(
    `SELECT l.id, l.amount, l.concept, c.first_name, c.last_name
       FROM customer_ledger l JOIN customers c ON c.id=l.customer_id
      WHERE l.entry_date=? AND l.kind='debit' AND l.payment_id IS NULL ORDER BY l.id`
  ).all(date);
  const sales = db.prepare(
    `SELECT s.id, s.quantity, s.unit_price, s.total, s.method, p.name
       FROM sales s JOIN products p ON p.id=s.product_id WHERE s.sold_at=? ORDER BY s.id`
  ).all(date);
  const expenses = db.prepare('SELECT id, description, amount, method FROM expenses WHERE spent_at=? ORDER BY id').all(date);
  res.render('cash-report', {
    title: 'Reporte de caja', date, summary, closing, payments, voided, deposits, charges, sales, expenses, printedBy: req.session.user.fullName
  });
};

exports.audit = (req, res) => res.render('audit', {
  title: 'Bitácora',
  logs: db.prepare('SELECT a.*,u.username FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 150').all()
});