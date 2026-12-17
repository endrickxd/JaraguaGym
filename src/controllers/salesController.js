const db = require('../config/database');
const audit = require('../services/auditService');
const { today, addDays } = require('../utils/dates');

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && addDays(String(s), 0) === String(s);

exports.pos = (req, res) => {
  const products = db.prepare('SELECT * FROM products WHERE active=1 ORDER BY category,name').all();
  const categories = [...new Set(products.map(p => p.category))];
  res.render('pos', { title: 'Registrar venta', products, categories, error: null });
};

exports.checkout = (req, res) => {
  const user = req.session.user;
  const back = '/ventas';
  let items;
  try {
    items = JSON.parse(String(req.body.items || '[]'));
  } catch (e) {
    return res.notify('error', 'El carrito no es válido. Vuelve a intentarlo.', back);
  }
  if (!Array.isArray(items) || !items.length) return res.notify('error', 'Agrega al menos un producto al carrito.', back);
  if (items.length > 40) return res.notify('error', 'El carrito tiene demasiados productos.', back);
  const method = req.body.method;
  if (!['cash', 'transfer'].includes(method)) return res.notify('error', 'Método de pago inválido.', back);

  const wanted = new Map();
  for (const it of items) {
    const id = Number(it && it.id);
    const qty = Number(it && it.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 1000) return res.notify('error', 'Hay una cantidad inválida en el carrito.', back);
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }

  const soldAt = today();
  if (db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(soldAt)) return res.notify('error', 'La caja de hoy ya está cerrada.', back);

  let total = 0;
  let units = 0;
  const run = db.transaction(() => {
    for (const [id, qty] of wanted) {
      const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
      if (!p) throw new Error('Un producto del carrito ya no está disponible.');
      if (qty > p.stock) throw new Error(`Solo quedan ${p.stock} unidades de ${p.name}.`);
      const line = p.price * qty;
      db.prepare('INSERT INTO sales(product_id,quantity,unit_price,total,method,sold_at,created_by) VALUES(?,?,?,?,?,?,?)')
        .run(id, qty, p.price, line, method, soldAt, user.id);
      db.prepare('UPDATE products SET stock=stock-?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(qty, id);
      total += line;
      units += qty;
    }
  });
  try {
    run();
  } catch (e) {
    return res.notify('error', e.message, back);
  }
  audit.log(user.id, 'SALE', 'product', null, { lines: wanted.size, units, total, method });
  res.notify('success', `Venta registrada: ${units} ${units === 1 ? 'unidad' : 'unidades'} por RD$${total.toLocaleString('es-DO')}.`, back);
};

exports.history = (req, res) => {
  const hasta = isDate(req.query.hasta) ? req.query.hasta : today();
  const desde = isDate(req.query.desde) ? req.query.desde : addDays(hasta, -6);
  const limite = Number(req.query.limite) === 50 ? 50 : 20;
  const q = String(req.query.q || '').trim().slice(0, 60);
  const like = `%${q.replace(/[%_\\]/g, ' ')}%`;
  const range = [desde, hasta, like, like];
  const where = "s.sold_at BETWEEN ? AND ? AND (p.name LIKE ? OR p.category LIKE ?)";

  const sales = db.prepare(
    `SELECT s.*, p.name, p.category, u.full_name AS user_name
       FROM sales s JOIN products p ON p.id=s.product_id LEFT JOIN users u ON u.id=s.created_by
      WHERE ${where} ORDER BY s.id DESC LIMIT ?`
  ).all(...range, limite);
  const grouped = db.prepare(
    `SELECT s.sold_at, p.category, p.name, SUM(s.quantity) AS quantity, SUM(s.total) AS total
       FROM sales s JOIN products p ON p.id=s.product_id
      WHERE ${where} GROUP BY s.sold_at, p.category, p.name ORDER BY s.sold_at DESC, p.category, p.name LIMIT ?`
  ).all(...range, limite);
  const totals = db.prepare(
    `SELECT COUNT(*) AS lines, COALESCE(SUM(s.quantity),0) AS units, COALESCE(SUM(s.total),0) AS total
       FROM sales s JOIN products p ON p.id=s.product_id WHERE ${where}`
  ).get(...range);
  res.render('sales-history', { title: 'Historial de ventas', sales, grouped, totals, desde, hasta, limite, q, error: null });
};