const db = require('../config/database');
const audit = require('../services/auditService');
const v = require('../utils/validators');
const { CATEGORIES, LIMITS, canonicalCategory } = require('../utils/limits');

const MAX_PRICE = LIMITS.productPrice;
const MAX_STOCK = LIMITS.productStock;

function readForm(body) {
  const name = v.label(body.name, 'Nombre del producto', 80);
  if (name.error) return { error: name.error };
  const category = canonicalCategory(body.category);
  if (!category) return { error: `Categoría: elige una de la lista (${CATEGORIES.join(', ')}).` };
  const price = v.integer(body.price, 'Precio', 1, MAX_PRICE);
  if (price.error) return { error: price.error };
  const stock = v.integer(body.stock, 'Stock', 0, MAX_STOCK);
  if (stock.error) return { error: stock.error };
  return { data: { name: name.value, category, price: price.value, stock: stock.value } };
}

const duplicateName = (name, exceptId = 0) =>
  db.prepare('SELECT id, name FROM products WHERE active=1 AND id<>?').all(exceptId).find(p => v.fold(p.name) === v.fold(name));

const LOW_STOCK = 5;

exports.index = (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const limite = Number(req.query.limite) === 50 ? 50 : 20;
  const categoria = canonicalCategory(req.query.categoria) || (req.query.categoria === 'otras' ? 'otras' : '');
  const stock = req.query.stock === 'bajo' ? 'bajo' : '';
  const like = `%${q.replace(/[%_\\]/g, ' ')}%`;

  const where = ['p.active=1', '(p.name LIKE ? OR p.category LIKE ?)'];
  const args = [like, like];
  if (categoria === 'otras') {
    where.push(`p.category NOT IN (${CATEGORIES.map(() => '?').join(',')})`);
    args.push(...CATEGORIES);
  } else if (categoria) {
    where.push('p.category = ?');
    args.push(categoria);
  }
  if (stock) {
    where.push('p.stock <= ?');
    args.push(LOW_STOCK);
  }
  const clause = where.join(' AND ');
  const products = db.prepare(
    `SELECT p.*, (SELECT u.full_name FROM audit_log a JOIN users u ON u.id = a.user_id
                   WHERE a.entity = 'product' AND a.action = 'CREATE' AND a.entity_id = p.id ORDER BY a.id LIMIT 1) AS created_by
       FROM products p WHERE ${clause} ORDER BY p.category, p.name LIMIT ?`
  ).all(...args, limite);
  const total = db.prepare(`SELECT COUNT(*) AS n FROM products p WHERE ${clause}`).get(...args).n;

  const counts = new Map(db.prepare('SELECT category, COUNT(*) AS n FROM products WHERE active=1 GROUP BY category').all().map(r => [r.category, r.n]));
  const all = [...counts.values()].reduce((t, n) => t + n, 0);
  const legacy = [...counts.entries()].filter(([c]) => !CATEGORIES.includes(c)).reduce((t, [, n]) => t + n, 0);
  const lowTotal = db.prepare('SELECT COUNT(*) AS n FROM products WHERE active=1 AND stock <= ?').get(LOW_STOCK).n;

  const link = extra => {
    const p = new URLSearchParams();
    const next = { q, limite: limite === 50 ? 50 : '', categoria, stock, ...extra };
    Object.entries(next).forEach(([k, v]) => { if (v) p.set(k, v); });
    const s = p.toString();
    return '/productos' + (s ? '?' + s : '');
  };
  const chips = [
    { label: 'Todas', count: all, href: link({ categoria: '' }), active: !categoria },
    ...CATEGORIES.map(c => ({ label: c, count: counts.get(c) || 0, href: link({ categoria: c }), active: categoria === c }))
  ];
  if (legacy) chips.push({ label: 'Sin clasificar', count: legacy, href: link({ categoria: 'otras' }), active: categoria === 'otras' });

  res.render('products', {
    title: 'Productos e inventario', products, total, q, limite, categoria, stock, chips,
    lowChip: { count: lowTotal, active: !!stock, href: link({ stock: stock ? '' : 'bajo' }) },
    clearHref: '/productos',
    categories: CATEGORIES, maxPrice: MAX_PRICE, maxStock: MAX_STOCK, lowStock: LOW_STOCK, error: null
  });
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
  res.render('product-edit', { title: 'Editar producto', product, categories: CATEGORIES, maxPrice: MAX_PRICE, maxStock: MAX_STOCK, error: null });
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