const db = require('../config/database');
const audit = require('../services/auditService');
const ledger = require('../services/ledgerService');
const v = require('../utils/validators');
const { today } = require('../utils/dates');

const MAX_AMOUNT = 1000000;
const FILTERS = { todos: '', abonos: "AND l.kind='credit' AND l.method IS NOT NULL", cargos: "AND l.kind='debit'" };

const loadCustomer = id => db.prepare('SELECT * FROM customers WHERE id=?').get(id);
const isClosed = date => !!db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(date);

exports.show = (req, res) => {
  const customer = loadCustomer(Number(req.params.id));
  if (!customer) return res.status(404).send('Cliente no encontrado.');
  const tipo = Object.prototype.hasOwnProperty.call(FILTERS, req.query.tipo) ? req.query.tipo : 'todos';
  const limite = Number(req.query.limite) === 50 ? 50 : 20;
  const entries = db.prepare(
    `SELECT l.*, u.full_name AS user_name FROM customer_ledger l LEFT JOIN users u ON u.id=l.created_by
      WHERE l.customer_id=? ${FILTERS[tipo]} ORDER BY l.id DESC LIMIT ?`
  ).all(customer.id, limite);
  const totals = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN kind='credit' AND method IS NOT NULL THEN amount END),0) AS deposited,
            COALESCE(SUM(CASE WHEN kind='debit' THEN amount END),0) AS spent
       FROM customer_ledger WHERE customer_id=?`
  ).get(customer.id);
  res.render('customer-account', {
    title: 'Cuenta del cliente', customer, balance: ledger.balance(customer.id), entries, totals, tipo, limite, error: null
  });
};

exports.deposit = (req, res) => {
  const customer = loadCustomer(Number(req.params.id));
  if (!customer || !customer.active) return res.notify('error', 'Cliente no encontrado.', '/clientes');
  const back = `/clientes/${customer.id}/cuenta`;
  const amount = v.integer(req.body.amount, 'Monto', 1, MAX_AMOUNT);
  if (amount.error) return res.notify('error', amount.error, back);
  if (!['cash', 'transfer'].includes(req.body.method)) return res.notify('error', 'Método de pago inválido.', back);
  let concept = 'Abono a la cuenta';
  if (String(req.body.concept || '').trim()) {
    const c = v.label(req.body.concept, 'Concepto', 120);
    if (c.error) return res.notify('error', c.error, back);
    concept = c.value;
  }
  const date = today();
  if (isClosed(date)) return res.notify('error', 'La caja de hoy ya está cerrada.', back);
  const id = ledger.add({ customerId: customer.id, kind: 'credit', amount: amount.value, method: req.body.method, concept, date, userId: req.session.user.id });
  audit.log(req.session.user.id, 'LEDGER_CREDIT', 'customer', customer.id, { entry: id, amount: amount.value, method: req.body.method, concept });
  res.notify('success', `Abono de RD$${amount.value.toLocaleString('es-DO')} registrado.`, back);
};

exports.charge = (req, res) => {
  const customer = loadCustomer(Number(req.params.id));
  if (!customer || !customer.active) return res.notify('error', 'Cliente no encontrado.', '/clientes');
  const back = `/clientes/${customer.id}/cuenta`;
  const amount = v.integer(req.body.amount, 'Monto', 1, MAX_AMOUNT);
  if (amount.error) return res.notify('error', amount.error, back);
  const concept = v.label(req.body.concept, 'Motivo', 120);
  if (concept.error) return res.notify('error', concept.error, back);
  if (concept.value.length < 5) return res.notify('error', 'Motivo: describe el motivo con al menos 5 caracteres.', back);
  const id = ledger.add({ customerId: customer.id, kind: 'debit', amount: amount.value, concept: concept.value, date: today(), userId: req.session.user.id });
  audit.log(req.session.user.id, 'LEDGER_DEBIT', 'customer', customer.id, { entry: id, amount: amount.value, concept: concept.value });
  res.notify('success', `Cargo de RD$${amount.value.toLocaleString('es-DO')} registrado.`, back);
};