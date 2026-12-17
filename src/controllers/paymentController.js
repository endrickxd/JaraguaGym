const bcrypt = require('bcryptjs');
const db = require('../config/database');
const audit = require('../services/auditService');
const guard = require('../services/loginGuard');
const ledger = require('../services/ledgerService');
const { today, addDays, daysBetween } = require('../utils/dates');

const PRICES = { monthly: 800, daily: 75 };
const BACKDATE_DAYS = Number(process.env.PAYMENT_BACKDATE_DAYS) || 3;
const RENEW_WINDOW_DAYS = Number(process.env.PAYMENT_RENEW_WINDOW_DAYS) || 7;
const isValidDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
const num = id => String(id).padStart(6, '0');

const loadPayment = id => db.prepare(
  `SELECT p.*, c.first_name, c.last_name, u.full_name AS issuer_name, vu.full_name AS void_by_name
     FROM payments p
     LEFT JOIN customers c ON c.id = p.customer_id
     LEFT JOIN users u ON u.id = p.created_by
     LEFT JOIN users vu ON vu.id = p.voided_by
    WHERE p.id = ?`
).get(id);

const describe = (c, t) => {
  if (c.payment_type === 'daily') return 'Pase diario';
  if (!c.expires_at) return 'Sin pagos registrados';
  const left = daysBetween(t, c.expires_at);
  if (left < 0) return `Vencida hace ${-left} ${left === -1 ? 'día' : 'días'}`;
  if (left === 0) return 'Vence hoy';
  return `Vence en ${left} ${left === 1 ? 'día' : 'días'}`;
};

const payableCustomers = (showAll) => {
  const t = today();
  const rows = db.prepare(
    `SELECT c.*,
            (SELECT MAX(p.expires_at) FROM payments p WHERE p.customer_id=c.id AND p.payment_type='monthly' AND p.voided_at IS NULL) AS expires_at,
            (SELECT COUNT(*) FROM payments p WHERE p.customer_id=c.id AND p.paid_at=? AND p.voided_at IS NULL) AS paid_today,
            (SELECT COALESCE(SUM(CASE WHEN l.kind='credit' THEN l.amount ELSE -l.amount END),0) FROM customer_ledger l WHERE l.customer_id=c.id) AS balance
       FROM customers c WHERE c.active=1 ORDER BY c.first_name, c.last_name`
  ).all(t);
  const limit = addDays(t, RENEW_WINDOW_DAYS);
  const eligible = rows.filter(c => c.paid_today === 0 && (c.payment_type === 'daily' || !c.expires_at || c.expires_at <= limit));
  return { list: (showAll ? rows : eligible).map(c => ({ ...c, status: describe(c, t) })), hidden: rows.length - eligible.length };
};

const renderIndex = (req, res, status = 200, error = null) => {
  const isAdmin = req.session.user.role === 'admin';
  const showAll = isAdmin && req.query.todos === '1';
  const { list, hidden } = payableCustomers(showAll);
  res.status(status).render('payments', {
    title: 'Registrar pago',
    error,
    today: today(),
    isAdmin,
    showAll,
    hidden,
    window: RENEW_WINDOW_DAYS,
    customers: list,
    recent: db.prepare(
      `SELECT p.*, c.first_name, c.last_name FROM payments p LEFT JOIN customers c ON c.id=p.customer_id ORDER BY p.id DESC LIMIT 20`
    ).all()
  });
};

exports.index = (req, res) => renderIndex(req, res);

exports.create = (req, res) => {
  const user = req.session.user;
  const fail = (status, error) => renderIndex(req, res, status, error);

  const customerId = Number(req.body.customer_id);
  const customer = db.prepare('SELECT * FROM customers WHERE id=? AND active=1').get(customerId);
  if (!customer) return fail(400, 'Selecciona un cliente válido.');

  const useBalance = req.body.method === 'balance';
  const method = useBalance ? 'cash' : req.body.method;
  if (!['cash', 'transfer'].includes(method)) return fail(400, 'Método de pago inválido.');

  const type = customer.payment_type;
  const amount = PRICES[type];

  const paid = String(req.body.paid_at || '').trim() || today();
  if (!isValidDate(paid)) return fail(400, 'La fecha de pago no es válida.');
  if (paid > today()) return fail(400, 'No se permiten pagos con fecha futura.');
  if (user.role !== 'admin' && daysBetween(paid, today()) > BACKDATE_DAYS) {
    return fail(403, `Solo un administrador puede registrar pagos con más de ${BACKDATE_DAYS} días de antigüedad.`);
  }
  if (db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(paid)) return fail(409, 'Ese día ya está cerrado.');

  const sameDay = db.prepare('SELECT id FROM payments WHERE customer_id=? AND paid_at=? AND voided_at IS NULL ORDER BY id DESC LIMIT 1').get(customerId, paid);
  if (sameDay) {
    return fail(409, `${customer.first_name} ${customer.last_name} ya tiene un pago registrado el ${paid} (factura N.º ${num(sameDay.id)}). No se permite más de un pago por cliente el mismo día. Si fue un error, un administrador puede anularlo.`);
  }

  if (useBalance && ledger.balance(customerId) < amount) {
    return fail(409, `El saldo de ${customer.first_name} (RD$${ledger.balance(customerId).toLocaleString('es-DO')}) no alcanza para pagar RD$${amount}.`);
  }

  const reference = useBalance ? null : String(req.body.reference || '').trim().replace(/\s+/g, ' ').slice(0, 80) || null;
  if (!useBalance && method === 'transfer' && (!reference || reference.length < 4)) {
    return fail(400, 'Las transferencias necesitan el número de referencia (mínimo 4 caracteres).');
  }
  if (reference) {
    const usedRef = db.prepare('SELECT id FROM payments WHERE voided_at IS NULL AND LOWER(reference)=LOWER(?) LIMIT 1').get(reference);
    if (usedRef) return fail(409, `La referencia "${reference}" ya fue usada en la factura N.º ${num(usedRef.id)}.`);
  }
  const notes = String(req.body.notes || '').trim().slice(0, 180) || null;

  let expires = null;
  if (type === 'monthly') {
    const current = db.prepare(
      "SELECT MAX(expires_at) AS expires_at FROM payments WHERE customer_id=? AND payment_type='monthly' AND voided_at IS NULL"
    ).get(customerId);
    if (user.role !== 'admin' && current?.expires_at && daysBetween(paid, current.expires_at) > RENEW_WINDOW_DAYS) {
      return fail(409, `La mensualidad de ${customer.first_name} sigue vigente hasta el ${current.expires_at}. Solo se puede renovar cuando falten ${RENEW_WINDOW_DAYS} días o menos para el vencimiento.`);
    }
    const previous = db.prepare(
      "SELECT expires_at FROM payments WHERE customer_id=? AND payment_type='monthly' AND voided_at IS NULL AND expires_at>=? ORDER BY expires_at DESC LIMIT 1"
    ).get(customerId, paid);
    expires = addDays(previous?.expires_at || paid, 30);
  }

  const id = db.transaction(() => {
    const r = db.prepare(
      'INSERT INTO payments(customer_id,payment_type,amount,method,reference,paid_at,expires_at,notes,created_by,from_balance) VALUES(?,?,?,?,?,?,?,?,?,?)'
    ).run(customerId, type, amount, method, reference, paid, expires, notes, user.id, useBalance ? 1 : 0);
    if (useBalance) {
      ledger.add({
        customerId, kind: 'debit', amount, concept: `Pago de ${type === 'monthly' ? 'mensualidad' : 'pase diario'} (factura N.º ${num(r.lastInsertRowid)})`,
        date: paid, paymentId: r.lastInsertRowid, userId: user.id
      });
    }
    return r.lastInsertRowid;
  })();

  audit.log(user.id, 'CREATE', 'payment', id, { customer_id: customerId, amount, method: useBalance ? 'balance' : method, paid_at: paid, expires_at: expires });
  res.redirect(`/pagos/${id}/factura`);
};

exports.receipt = (req, res) => {
  const id = Number(req.params.id);
  const p = loadPayment(id);
  if (!p) return res.status(404).send('Factura no encontrada.');

  const previousViews = db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='RECEIPT_VIEW' AND entity='payment' AND entity_id=?").get(id).n;
  audit.log(req.session.user.id, 'RECEIPT_VIEW', 'payment', id, { copy: previousViews > 0 });

  res.render('receipt', { title: 'Factura', p, copyNumber: previousViews });
};

exports.voidForm = (req, res) => {
  const p = loadPayment(Number(req.params.id));
  if (!p) return res.status(404).send('Pago no encontrado.');
  if (p.voided_at) return res.redirect(`/pagos/${p.id}/factura`);
  res.render('payment-void', { title: 'Anular pago', p, error: null, reason: '' });
};

exports.voidPayment = (req, res) => {
  const user = req.session.user;
  const id = Number(req.params.id);
  const p = loadPayment(id);
  if (!p) return res.status(404).send('Pago no encontrado.');
  if (p.voided_at) return res.redirect(`/pagos/${id}/factura`);

  const reason = String(req.body.reason || '').trim().slice(0, 200);
  const fail = (status, error) => res.status(status).render('payment-void', { title: 'Anular pago', p, error, reason });

  const lock = guard.check('anular', 'u' + user.id);
  if (lock.locked) return fail(429, `Demasiados intentos. Intenta de nuevo en ${lock.minutes} minuto${lock.minutes === 1 ? '' : 's'}.`);

  if (reason.length < 5) return fail(400, 'Escribe el motivo de la anulación (mínimo 5 caracteres).');

  const me = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(user.id);
  if (!me || !bcrypt.compareSync(String(req.body.password || ''), me.password_hash)) {
    guard.fail('anular', 'u' + user.id);
    audit.log(user.id, 'PAYMENT_VOID_FAILED', 'payment', id, { reason: 'contraseña incorrecta' });
    return fail(400, 'La contraseña no es correcta.');
  }

  if (db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(p.paid_at)) {
    return fail(409, 'No se puede anular: la caja de ese día ya está cerrada.');
  }
  if (p.payment_type === 'monthly') {
    const later = db.prepare("SELECT id FROM payments WHERE customer_id=? AND payment_type='monthly' AND voided_at IS NULL AND id>?").get(p.customer_id, id);
    if (later) return fail(409, 'Solo se puede anular la última mensualidad del cliente. Anula primero los pagos más recientes.');
  }

  db.transaction(() => {
    db.prepare('UPDATE payments SET voided_at=CURRENT_TIMESTAMP, voided_by=?, void_reason=? WHERE id=? AND voided_at IS NULL').run(user.id, reason, id);
    if (p.from_balance) {
      ledger.add({ customerId: p.customer_id, kind: 'credit', amount: p.amount, concept: `Devolución por anulación de la factura N.º ${num(id)}`, date: today(), paymentId: id, userId: user.id });
    }
  })();
  guard.reset('anular', 'u' + user.id);
  audit.log(user.id, 'PAYMENT_VOID', 'payment', id, { reason, amount: p.amount, customer_id: p.customer_id, paid_at: p.paid_at });
  res.redirect(`/pagos/${id}/factura`);
};