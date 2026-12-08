const db = require('../config/database');
const audit = require('../services/auditService');
const { today } = require('../utils/dates');

function readForm(body) {
  const name = String(body.name || '').trim().slice(0, 80);
  const category = String(body.category || '').trim().slice(0, 50);
  const price = Number(body.price);
  const stock = Number(body.stock);
  if (!name || !category || !Number.isInteger(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
    return { error: 'Revisa nombre, categoría, precio y stock.' };
  }
  return { data: { name, category, price, stock } };
}

exports.index = (req, res) => res.render('products', {
  title: 'Productos e inventario',
  products: db.prepare('SELECT * FROM products WHERE active=1 ORDER BY category,name').all(),
  sales: db.prepare('SELECT s.*,p.name FROM sales s JOIN products p ON p.id=s.product_id ORDER BY s.id DESC LIMIT 15').all(),
  categoryDaily: db.prepare('SELECT p.category,p.name,s.sold_at,SUM(s.quantity) quantity,SUM(s.total) total FROM sales s JOIN products p ON p.id=s.product_id GROUP BY p.category,p.name,s.sold_at ORDER BY s.sold_at DESC,p.category,p.name LIMIT 40').all()
});

exports.create = (req, res) => {
  const { data, error } = readForm(req.body);
  if (error) return res.status(400).send(error);
  const r = db.prepare('INSERT INTO products(name,category,price,stock) VALUES(?,?,?,?)').run(data.name, data.category, data.price, data.stock);
  audit.log(req.session.user.id, 'CREATE', 'product', r.lastInsertRowid, data);
  res.redirect('/productos');
};

exports.edit = (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(Number(req.params.id));
  if (!product) return res.status(404).send('Producto no encontrado.');
  res.render('product-edit', { title: 'Editar producto', product });
};

exports.update = (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
  if (!old) return res.status(404).send('Producto no encontrado.');
  const { data, error } = readForm(req.body);
  if (error) return res.status(400).send(error);
  db.prepare('UPDATE products SET name=?,category=?,price=?,stock=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(data.name, data.category, data.price, data.stock, id);
  audit.log(req.session.user.id, 'UPDATE', 'product', id, {
    before: { name: old.name, category: old.category, price: old.price, stock: old.stock },
    after: data
  });
  res.redirect('/productos');
};

exports.sale = (req, res) => {
  const id = Number(req.body.product_id);
  const qty = Number(req.body.quantity);
  const method = req.body.method;
  const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
  if (!p || !Number.isInteger(qty) || qty < 1 || qty > p.stock || !['cash', 'transfer'].includes(method)) {
    return res.status(400).send('Producto, cantidad o método de pago inválido.');
  }
  const soldAt = today();
  if (db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(soldAt)) return res.status(409).send('La caja de hoy ya está cerrada.');

  const total = p.price * qty;
  db.transaction(() => {
    db.prepare('INSERT INTO sales(product_id,quantity,unit_price,total,method,sold_at,created_by) VALUES(?,?,?,?,?,?,?)')
      .run(id, qty, p.price, total, method, soldAt, req.session.user.id);
    db.prepare('UPDATE products SET stock=stock-?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(qty, id);
  })();
  audit.log(req.session.user.id, 'SALE', 'product', id, { quantity: qty, total, method });
  res.redirect('/productos');
};

exports.archive = (req, res) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE products SET active=0 WHERE id=?').run(id);
  audit.log(req.session.user.id, 'ARCHIVE', 'product', id);
  res.redirect('/productos');
};