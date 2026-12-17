const db = require('../config/database');
const audit = require('../services/auditService');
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

exports.index = (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const limite = Number(req.query.limite) === 50 ? 50 : 20;
  const like = `%${q.replace(/[%_\\]/g, ' ')}%`;
  const products = db.prepare('SELECT * FROM products WHERE active=1 AND (name LIKE ? OR category LIKE ?) ORDER BY category,name LIMIT ?').all(like, like, limite);
  const total = db.prepare('SELECT COUNT(*) AS n FROM products WHERE active=1 AND (name LIKE ? OR category LIKE ?)').get(like, like).n;
  res.render('products', { title: 'Productos e inventario', products, total, q, limite, error: null });
};

exports.create = (req, res) => {
  const { data, error } = readForm(req.body);
  if (error) return res.notify('error', error, '/productos');
  if (duplicateName(data.name)) return res.notify('error', 'Ya existe un producto activo con ese nombre. Edítalo en lugar de crearlo otra vez.', '/productos');
  const r = db.prepare('INSERT INTO products(name,category,price,stock) VALUES(?,?,?,?)').run(data.name, data.category, data.price, data.stock);
  audit.log(req.session.user.id, 'CREATE', 'product', r.lastInsertRowid, data);
  res.notify('success', 'Producto agregado al inventario.', '/productos');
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
  const back = `/productos/${id}/editar`;
  const { data, error } = readForm(req.body);
  if (error) return res.notify('error', error, back);
  if (duplicateName(data.name, id)) return res.notify('error', 'Ya existe otro producto activo con ese nombre.', back);
  db.prepare('UPDATE products SET name=?,category=?,price=?,stock=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
    .run(data.name, data.category, data.price, data.stock, id);
  audit.log(req.session.user.id, 'UPDATE', 'product', id, {
    before: { name: old.name, category: old.category, price: old.price, stock: old.stock },
    after: data
  });
  res.notify('success', 'Producto actualizado.', '/productos');
};

exports.archive = (req, res) => {
  const id = Number(req.params.id);
  const old = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(id);
  if (old) {
    db.prepare('UPDATE products SET active=0 WHERE id=?').run(id);
    audit.log(req.session.user.id, 'ARCHIVE', 'product', id, { name: old.name });
  }
  res.notify('success', 'Producto eliminado del inventario.', '/productos');
};