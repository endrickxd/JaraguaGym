const db = require('../config/database');
const audit = require('../services/auditService');
const { today, addDays, daysBetween } = require('../utils/dates');

const PRICES = { monthly: 800, daily: 75 };
const BACKDATE_DAYS = Number(process.env.PAYMENT_BACKDATE_DAYS) || 3;
const isValidDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;

exports.index = (req, res) => res.render('payments', {
  title: 'Registrar pago',
  today: today(),
  customers: db.prepare('SELECT * FROM customers WHERE active=1 ORDER BY first_name').all(),
  recent: db.prepare('SELECT p.*,c.first_name,c.last_name FROM payments p LEFT JOIN customers c ON c.id=p.customer_id ORDER BY p.id DESC LIMIT 20').all()
});

exports.create = (req, res) => {
  const user = req.session.user;
  const customerId = Number(req.body.customer_id);
  const customer = db.prepare('SELECT * FROM customers WHERE id=? AND active=1').get(customerId);
  if (!customer) return res.status(400).send('Selecciona un cliente válido.');

  const method = req.body.method;
  if (!['cash', 'transfer'].includes(method)) return res.status(400).send('Método de pago inválido.');

  const type = customer.payment_type;
  const amount = PRICES[type];

  const paid = String(req.body.paid_at || '').trim() || today();
  if (!isValidDate(paid)) return res.status(400).send('La fecha de pago no es válida.');
  if (paid > today()) return res.status(400).send('No se permiten pagos con fecha futura.');
  if (user.role !== 'admin' && daysBetween(paid, today()) > BACKDATE_DAYS) {
    return res.status(403).send(`Solo un administrador puede registrar pagos con más de ${BACKDATE_DAYS} días de antigüedad.`);
  }
  if (db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(paid)) return res.status(409).send('Ese día ya está cerrado.');

  const duplicate = db.prepare(
    "SELECT id FROM payments WHERE customer_id=? AND paid_at=? AND created_by=? AND created_at >= datetime('now','-60 seconds') ORDER BY id DESC LIMIT 1"
  ).get(customerId, paid, user.id);
  if (duplicate) return res.redirect(`/pagos/${duplicate.id}/factura`);

  const reference = String(req.body.reference || '').trim().slice(0, 80) || null;
  const notes = String(req.body.notes || '').trim().slice(0, 180) || null;

  let expires = null;
  if (type === 'monthly') {
    const previous = db.prepare(
      "SELECT expires_at FROM payments WHERE customer_id=? AND payment_type='monthly' AND expires_at>=? ORDER BY expires_at DESC LIMIT 1"
    ).get(customerId, paid);
    expires = addDays(previous?.expires_at || paid, 30);
  }

  const r = db.prepare(
    'INSERT INTO payments(customer_id,payment_type,amount,method,reference,paid_at,expires_at,notes,created_by) VALUES(?,?,?,?,?,?,?,?,?)'
  ).run(customerId, type, amount, method, reference, paid, expires, notes, user.id);

  audit.log(user.id, 'CREATE', 'payment', r.lastInsertRowid, { customer_id: customerId, amount, method, paid_at: paid, expires_at: expires });
  res.redirect(`/pagos/${r.lastInsertRowid}/factura`);
};

exports.receipt = (req, res) => {
  const id = Number(req.params.id);
  const p = db.prepare(
    `SELECT p.*, c.first_name, c.last_name, u.full_name AS issuer_name
       FROM payments p
       LEFT JOIN customers c ON c.id = p.customer_id
       LEFT JOIN users u ON u.id = p.created_by
      WHERE p.id = ?`
  ).get(id);
  if (!p) return res.status(404).send('Factura no encontrada.');

  const previousViews = db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='RECEIPT_VIEW' AND entity='payment' AND entity_id=?").get(id).n;
  audit.log(req.session.user.id, 'RECEIPT_VIEW', 'payment', id, { copy: previousViews > 0 });

  res.render('receipt', { title: 'Factura', p, copyNumber: previousViews });
};