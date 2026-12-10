const db = require('../config/database');
const audit = require('../services/auditService');
const { today } = require('../utils/dates');
const v = require('../utils/validators');

const MAX_PRICE = 100000;
const MAX_STOCK = 100000;

function readForm(body) {
  const name = v.label(body.name, 'Nombre del producto', 80);
  if (name.error) return { error: name.error };
  const category = v.personName(body.category, 'Categoría');
  if (category.error) return { error: category.error.replace('entre 2 y 70', 'entre 2 y 50') };
  if (category.value.length > 50) return { error: 'Categoría: máximo 50 caracteres.' };
  const price = v.integer(body.price, 'Precio', 1, MAX_PRICE);
  if (price.error) return { error: price.error };
  const stock = v.integer(body.stock, 'Stock', 0, MAX_STOCK);
  if (stock.error) return { error: stock.error };
  return { data: { name: name.value, category: category.value, price: price.value, stock: stock.value } };
}

const duplicateName = (name, exceptId = 0) =>
  db.prepare('SELECT id, name FROM products WHERE active=1 AND id<>?').all(exceptId).find(p => v.fold(p.name) === v.fold(name));

const page = (error = null) => ({
  title: 'Productos e inventario',
  error,
  products: db.prepare('SELECT * FROM products WHERE active=1 ORDER BY category,name').all(),
  sales: db.prepare('SELECT s.*,p.name FROM sales s JOIN products p ON p.id=s.product_id ORDER BY s.id DESC LIMIT 15').all(),
  categoryDaily: db.prepare('SELECT p.category,p.name,s.sold_at,SUM(s.quantity) quantity,SUM(s.total) total FROM sales s JOIN products p ON p.id=s.product_id GROUP BY p.category,p.name,s.sold_at ORDER BY s.sold_at DESC,p.category,p.name LIMIT 40').all()
});
const renderIndex = (res, status = 200, error = null) => res.status(status).render('products', page(error));

exports.index = (req, res) => renderIndex(res);

exports.create = (req, res) => {
  const { data, error } = readForm(req.body);
  if (error) return renderIndex(res, 400, error);
  if (duplicateName(data.name)) return renderIndex(res, 409, 'Ya existe un producto activo con ese nombre. Edítalo en lugar de crearlo otra vez.');
  const r = db.prepare('INSERT INTO products(name,category,price,stock) VALUES(?,?,?,?)').run(data.name, data.category, data.price, data.stock);
  audit.log(req.session.user.id, 'CREATE', 'product', r.lastInsertRowid, data);
  res.redirect('/productos');
};

exports.edit = (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(Number(req.params.id));
  if (!product) return res.status(404).send('Producto no encontrado.');
  res.render('product-edit', { title: 'Editar producto', product, error: null });
};

exports.update = (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
  if (!old) return res.status(404).send('Producto no encontrado.');
  const back = (status, error) => res.status(status).render('product-edit', {
    title: 'Editar producto', error,
    product: { ...old, name: req.body.name ?? old.name, category: req.body.category ?? old.category, price: req.body.price ?? old.price, stock: req.body.stock ?? old.stock }
  });
  const { data, error } = readForm(req.body);
  if (error) return back(400, error);
  if (duplicateName(data.name, id)) return back(409, 'Ya existe otro producto activo con ese nombre.');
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
  if (!p || !Number.isInteger(qty) || qty < 1 || !['cash', 'transfer'].includes(method)) {
    return renderIndex(res, 400, 'Producto, cantidad o método de pago inválido.');
  }
  if (qty > p.stock) return renderIndex(res, 400, `Solo quedan ${p.stock} unidades de ${p.name}.`);
  const soldAt = today();
  if (db.prepare('SELECT id FROM daily_closings WHERE closing_date=?').get(soldAt)) return renderIndex(res, 409, 'La caja de hoy ya está cerrada.');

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
  const old = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
  if (old) {
    db.prepare('UPDATE products SET active=0 WHERE id=?').run(id);
    audit.log(req.session.user.id, 'ARCHIVE', 'product', id, { name: old.name });
  }
  res.redirect('/productos');
};