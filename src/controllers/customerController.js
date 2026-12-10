const db = require('../config/database');
const audit = require('../services/auditService');
const { normalizePhone } = require('../utils/phone');
const v = require('../utils/validators');

const TYPES = ['monthly', 'daily'];

function readForm(body) {
  const first = v.personName(body.first_name, 'Nombre');
  if (first.error) return { error: first.error };
  const last = v.personName(body.last_name, 'Apellido');
  if (last.error) return { error: last.error };
  const address = v.address(body.address);
  if (address.error) return { error: address.error };
  const phone = normalizePhone(body.phone);
  if (phone.error) return { error: phone.error };
  if (!TYPES.includes(body.payment_type)) return { error: 'Tipo de pago: selecciona una opción válida.' };
  return { data: { first_name: first.value, last_name: last.value, address: address.value, payment_type: body.payment_type, phone: phone.value } };
}

function findDuplicate(data, exceptId = 0) {
  const key = v.fold(`${data.first_name} ${data.last_name}`);
  return db.prepare('SELECT id, first_name, last_name FROM customers WHERE active=1 AND phone=? AND id<>?')
    .all(data.phone, exceptId)
    .find(c => v.fold(`${c.first_name} ${c.last_name}`) === key);
}

const lists = () => {
  const list = type => db.prepare('SELECT * FROM customers WHERE active=1 AND payment_type=? ORDER BY first_name').all(type);
  return { monthly: list('monthly'), daily: list('daily') };
};
const renderIndex = (res, status = 200, error = null) =>
  res.status(status).render('customers', { title: 'Clientes', ...lists(), error });

exports.index = (req, res) => renderIndex(res);

exports.create = (req, res) => {
  const { data, error } = readForm(req.body);
  if (error) return renderIndex(res, 400, error);
  if (findDuplicate(data)) return renderIndex(res, 409, 'Ya existe un cliente con ese nombre y ese teléfono.');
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
  res.render('customer-edit', { title: 'Editar cliente', customer, error: null });
};

exports.update = (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM customers WHERE id=?').get(id);
  if (!old) return res.status(404).send('Cliente no encontrado.');
  const back = (status, error) => res.status(status).render('customer-edit', {
    title: 'Editar cliente', error,
    customer: { ...old, first_name: req.body.first_name ?? old.first_name, last_name: req.body.last_name ?? old.last_name, address: req.body.address ?? old.address, phone: String(req.body.phone ?? old.phone ?? ''), payment_type: req.body.payment_type ?? old.payment_type }
  });
  const { data, error } = readForm(req.body);
  if (error) return back(400, error);
  if (findDuplicate(data, id)) return back(409, 'Ya existe otro cliente con ese nombre y ese teléfono.');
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