const db = require('../config/database');
const bcrypt = require('bcryptjs');
const audit = require('../services/auditService');
const guard = require('../services/loginGuard');

const IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES) || 30;

function page(req, extra = {}) {
  const uid = req.session.user.id;
  const me = db.prepare('SELECT id, username, full_name, role, created_at FROM users WHERE id=?').get(uid);
  const activity = db.prepare(
    "SELECT action, details, created_at FROM audit_log WHERE user_id=? AND action IN ('LOGIN','LOGIN_FAILED','PASSWORD_CHANGED') ORDER BY id DESC LIMIT 10"
  ).all(uid).map(row => {
    let ip = '';
    try { ip = JSON.parse(row.details || '{}').ip || ''; } catch (e) { /* detalles antiguos sin IP */ }
    return { action: row.action, created_at: row.created_at, ip };
  });
  return { title: 'Mi cuenta', me, activity, idleMinutes: IDLE_MINUTES, done: false, error: null, ...extra };
}

exports.index = (req, res) => res.render('account', page(req, { done: req.query.ok === '1' }));

exports.changePassword = (req, res) => {
  const uid = req.session.user.id;
  const current = String(req.body.current_password || '');
  const next = String(req.body.new_password || '');
  const confirm = String(req.body.confirm_password || '');
  const fail = (status, error) => res.status(status).render('account', page(req, { error }));

  const lock = guard.check('cuenta', 'u' + uid);
  if (lock.locked) return fail(429, `Demasiados intentos. Intenta de nuevo en ${lock.minutes} minuto${lock.minutes === 1 ? '' : 's'}.`);

  const user = db.prepare('SELECT * FROM users WHERE id=? AND active=1').get(uid);
  if (!user || !bcrypt.compareSync(current, user.password_hash)) {
    guard.fail('cuenta', 'u' + uid);
    audit.log(uid, 'PASSWORD_CHANGE_FAILED', 'users', uid, { reason: 'contraseña actual incorrecta' });
    return fail(400, 'La contraseña actual no es correcta.');
  }
  if (next.length < 10 || next.length > 100 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
    return fail(400, 'La nueva contraseña debe tener entre 10 y 100 caracteres e incluir letras y números.');
  }
  if (next === current) return fail(400, 'La nueva contraseña debe ser distinta de la actual.');
  if (next !== confirm) return fail(400, 'La confirmación no coincide con la nueva contraseña.');

  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(next, 12), uid);
  guard.reset('cuenta', 'u' + uid);
  audit.log(uid, 'PASSWORD_CHANGED', 'users', uid, { ip: req.ip });

  const sessionUser = req.session.user;
  req.session.regenerate(err => {
    if (err) return res.redirect('/login');
    req.session.user = sessionUser;
    req.session.lastSeen = Date.now();
    res.redirect('/cuenta?ok=1');
  });
};