const db = require('../config/database');
const audit = require('../services/auditService');
const { today } = require('../utils/dates');

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const isClosed = date => !!db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(date);

const paymentTotals = date => db.prepare(
  `SELECT COALESCE(SUM(amount),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN amount END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN amount END),0) transfer
     FROM payments WHERE paid_at=? AND voided_at IS NULL`
).get(date);
const saleTotals = date => db.prepare(
  `SELECT COALESCE(SUM(total),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN total END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN total END),0) transfer
     FROM sales WHERE sold_at=?`
).get(date);
const expenseTotals = date => db.prepare(
  `SELECT COALESCE(SUM(amount),0) total,
          COALESCE(SUM(CASE WHEN method='cash' THEN amount END),0) cash,
          COALESCE(SUM(CASE WHEN method='transfer' THEN amount END),0) transfer
     FROM expenses WHERE spent_at=?`
).get(date);

exports.index = (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : today();
  const pay = paymentTotals(date);
  const sale = saleTotals(date);
  const summary = {
    payments: pay.total,
    sales: sale.total,
    expenses: expenseTotals(date).total,
    cash: pay.cash + sale.cash,
    transfer: pay.transfer + sale.transfer
  };
  const closing = db.prepare('SELECT * FROM daily_closings WHERE closing_date=?').get(date);
  const expenses = db.prepare('SELECT * FROM expenses WHERE spent_at=? ORDER BY id DESC').all(date);
  res.render('finance', { title: 'Caja y gastos', date, summary, closing, expenses });
};

exports.expense = (req, res) => {
  const amount = Number(req.body.amount);
  const description = String(req.body.description || '').trim().slice(0, 120);
  const method = req.body.method;
  const spentAt = isDate(req.body.spent_at) ? req.body.spent_at : today();
  if (!description || !Number.isInteger(amount) || amount <= 0 || !['cash', 'transfer'].includes(method)) {
    return res.status(400).send('Datos de gasto inválidos.');
  }
  if (isClosed(spentAt)) return res.status(409).send('Ese día ya está cerrado.');
  const r = db.prepare('INSERT INTO expenses(description,amount,method,spent_at,created_by) VALUES(?,?,?,?,?)')
    .run(description, amount, method, spentAt, req.session.user.id);
  audit.log(req.session.user.id, 'CREATE', 'expense', r.lastInsertRowid, { description, amount, method });
  res.redirect('/caja');
};

exports.close = (req, res) => {
  const date = isDate(req.body.closing_date) ? req.body.closing_date : today();
  if (isClosed(date)) return res.status(409).send('Este día ya fue cerrado.');

  const pay = paymentTotals(date);
  const sale = saleTotals(date);
  const exp = expenseTotals(date);
  const cash = pay.cash + sale.cash;
  const transfer = pay.transfer + sale.transfer;
  const summary = { payments: pay.total, sales: sale.total, expenses: exp.total, cashExpenses: exp.cash, transferExpenses: exp.transfer };

  db.prepare('INSERT INTO daily_closings(closing_date,cash_income,transfer_income,expenses,cash_expected,transfer_total,summary_json,closed_by) VALUES(?,?,?,?,?,?,?,?)')
    .run(date, cash, transfer, exp.total, cash - exp.cash, transfer - exp.transfer, JSON.stringify(summary), req.session.user.id);
  audit.log(req.session.user.id, 'CLOSE_DAY', 'daily_closing', null, { date, cash, transfer, expenses: exp.total });
  res.redirect(`/caja?date=${date}`);
};

exports.audit = (req, res) => res.render('audit', {
  title: 'Bitácora',
  logs: db.prepare('SELECT a.*,u.username FROM audit_log a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 150').all()
});