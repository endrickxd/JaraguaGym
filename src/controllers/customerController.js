const db = require('../config/database');
const audit = require('../services/auditService');
const { normalizePhone } = require('../utils/phone');

const TYPES = ['monthly', 'daily'];

function readForm(body) {
  const first_name = String(body.first_name || '').trim().slice(0, 70);
  const last_name = String(body.last_name || '').trim().slice(0, 70);
  const address = String(body.address || '').trim().slice(0, 180);
  const payment_type = body.payment_type;
  if (!first_name || !last_name || !address || !TYPES.includes(payment_type)) {
    return { error: 'Completa todos los campos correctamente.' };
  }
  const phone = normalizePhone(body.phone);
  if (phone.error) return { error: phone.error };
  return { data: { first_name, last_name, address, payment_type, phone: phone.value } };
}

exports.index = (req, res) => {
  const list = type => db.prepare('SELECT * FROM customers WHERE active=1 AND payment_type=? ORDER BY first_name').all(type);
  res.render('customers', { title: 'Clientes', monthly: list('monthly'), daily: list('daily') });
};

exports.create = (req, res) => {
  const { data, error } = readForm(req.body);
  if (error) return res.status(400).send(error);
  const r = db.prepare('INSERT INTO customers(first_name,last_name,address,payment_type,phone) VALUES(?,?,?,?,?)')
    .run(data.first_name, data.last_name, data.address, data.payment_type, data.phone);
  audit.log(req.session.user.id, 'CREATE', 'customer', r.lastInsertRowid, {
    first_name: data.first_name, last_name: data.last_name, payment_type: data.payment_type, has_phone: !!data.phone
  });
  res.redirect('/clientes');
};

exports.edit = (req, res) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id=? AND active=1').get(Number(req.params.id));
  if (!customer) return res.status(404).send('Cliente no encontrado.');
  res.render('customer-edit', { title: 'Editar cliente', customer });
};

exports.update = (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
  if (!old) return res.status(404).send('Cliente no encontrado.');
  const { data, error } = readForm(req.body);
  if (error) return res.status(400).send(error);
  db.prepare('UPDATE customers SET first_name=?,last_name=?,address=?,payment_type=?,phone=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(data.first_name, data.last_name, data.address, data.payment_type, data.phone, id);
  audit.log(req.session.user.id, 'UPDATE', 'customer', id, { before: old, after: data });
  res.redirect('/clientes');
};

exports.archive = (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
  if (old) {
    db.prepare('UPDATE customers SET active=0,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(id);
    audit.log(req.session.user.id, 'ARCHIVE', 'customer', id, { before: old });
  }
  res.redirect('/clientes');
};