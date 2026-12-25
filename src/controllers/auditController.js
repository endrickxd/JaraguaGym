const db = require('../config/database');
const { GROUPS, present } = require('../services/auditPresenter');

const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const SIZES = [25, 50, 100];

function filtersFrom(query) {
  const grupo = Object.prototype.hasOwnProperty.call(GROUPS, query.grupo) ? query.grupo : '';
  const usuario = /^\d+$/.test(String(query.usuario || '')) ? Number(query.usuario) : 0;
  const desde = isDate(query.desde) ? query.desde : '';
  const hasta = isDate(query.hasta) ? query.hasta : '';
  const q = String(query.q || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const size = SIZES.includes(Number(query.tam)) ? Number(query.tam) : 50;
  return { grupo, usuario, desde, hasta, q, size };
}

function whereOf(f, skipGroup = false) {
  const where = [];
  const args = [];
  if (f.grupo && !skipGroup) where.push(`(${GROUPS[f.grupo].sql})`);
  if (f.usuario) { where.push('a.user_id = ?'); args.push(f.usuario); }
  if (f.desde) { where.push("date(a.created_at, 'localtime') >= ?"); args.push(f.desde); }
  if (f.hasta) { where.push("date(a.created_at, 'localtime') <= ?"); args.push(f.hasta); }
  if (f.q) {
    where.push("(a.details LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\' OR u.username LIKE ? ESCAPE '\\')");
    const like = `%${f.q.replace(/[%_\\]/g, ' ')}%`;
    args.push(like, like, like);
  }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

const prefix = sql => sql.replace(/\b(action|entity)\b/g, 'a.$1');

exports.index = (req, res) => {
  const f = filtersFrom(req.query);
  const { sql, args } = whereOf(f);
  const from = 'FROM audit_log a LEFT JOIN users u ON u.id = a.user_id';
  const total = db.prepare(`SELECT COUNT(*) n ${from} ${prefixWhere(sql)}`).get(...args).n;
  const pages = Math.max(1, Math.ceil(total / f.size));
  const page = Math.min(Math.max(Number(req.query.pagina) || 1, 1), pages);
  const rows = db.prepare(
    `SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.created_at, u.full_name, u.username ${from} ${prefixWhere(sql)} ORDER BY a.id DESC LIMIT ? OFFSET ?`
  ).all(...args, f.size, (page - 1) * f.size);

  const base = whereOf(f, true);
  const counts = {};
  Object.keys(GROUPS).forEach(k => {
    const g = whereOf({ ...f, grupo: '' }, true);
    const extra = prefixWhere(g.sql ? `${g.sql} AND (${GROUPS[k].sql})` : `WHERE (${GROUPS[k].sql})`);
    counts[k] = db.prepare(`SELECT COUNT(*) n ${from} ${extra}`).get(...g.args).n;
  });
  const allCount = db.prepare(`SELECT COUNT(*) n ${from} ${prefixWhere(base.sql)}`).get(...base.args).n;

  const params = new URLSearchParams();
  if (f.grupo) params.set('grupo', f.grupo);
  if (f.usuario) params.set('usuario', f.usuario);
  if (f.desde) params.set('desde', f.desde);
  if (f.hasta) params.set('hasta', f.hasta);
  if (f.q) params.set('q', f.q);
  if (f.size !== 50) params.set('tam', f.size);
  const linkTo = (extra = {}) => {
    const p = new URLSearchParams(params);
    Object.entries(extra).forEach(([k, v]) => (v === '' || v === null ? p.delete(k) : p.set(k, v)));
    const s = p.toString();
    return '/bitacora' + (s ? '?' + s : '');
  };

  res.render('audit', {
    title: 'Bitácora de actividad',
    entries: present(rows),
    f, total, page, pages, sizes: SIZES,
    groups: Object.entries(GROUPS).map(([key, g]) => ({ key, label: g.label, icon: g.icon, tone: g.tone, count: counts[key], href: linkTo({ grupo: key, pagina: '' }), active: f.grupo === key })),
    allHref: linkTo({ grupo: '', pagina: '' }),
    allCount,
    prevHref: page > 1 ? linkTo({ pagina: page - 1 }) : null,
    nextHref: page < pages ? linkTo({ pagina: page + 1 }) : null,
    users: db.prepare('SELECT id, full_name, username FROM users ORDER BY full_name').all(),
    hasFilters: !!(f.grupo || f.usuario || f.desde || f.hasta || f.q)
  });
};

function prefixWhere(sql) {
  return prefix(sql).replace(/a\.a\./g, 'a.');
}