const db = require('../config/database');
const bcrypt = require('bcryptjs');
const audit = require('../services/auditService');
const guard = require('../services/loginGuard');

const DUMMY_HASH = bcrypt.hashSync('contraseña-de-relleno-no-valida', 12);

const view = (extra = {}) => ({ title: 'Iniciar sesión', error: null, notice: null, loggedOut: false, ...extra });

exports.login = (req, res) =>
  res.render('login', view({
    loggedOut: req.query.salio === '1',
    notice: req.query.expirada === '1' ? 'Tu sesión se cerró por inactividad. Inicia sesión de nuevo.' : null
  }));

exports.authenticate = (req, res) => {
  const ip = req.ip;
  const username = String(req.body.username || '').trim().slice(0, 80);
  const password = String(req.body.password || '').slice(0, 200);

  const lock = guard.check('login', username, ip);
  if (lock.locked) {
    return res.status(429).render('login', view({
      error: `Demasiados intentos fallidos. Intenta de nuevo en ${lock.minutes} minuto${lock.minutes === 1 ? '' : 's'}.`
    }));
  }

  const user = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
  const valid = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH) && !!user;

  if (!valid) {
    const f = guard.fail('login', username, ip);
    audit.log(user ? user.id : null, 'LOGIN_FAILED', 'users', user ? user.id : null, { username, ip });
    const error = f.locked
      ? `Demasiados intentos fallidos. Acceso bloqueado por ${f.minutes} minutos.`
      : 'Usuario o contraseña incorrectos.' + (f.remaining <= 2 ? (f.remaining === 1 ? ' Te queda 1 intento.' : ` Te quedan ${f.remaining} intentos.`) : '');
    return res.status(f.locked ? 429 : 401).render('login', view({ error }));
  }

  guard.reset('login', username);
  req.session.regenerate(err => {
    if (err) return res.status(500).send('No se pudo iniciar sesión.');
    req.session.user = { id: user.id, username: user.username, fullName: user.full_name, role: user.role };
    req.session.lastSeen = Date.now();
    audit.log(user.id, 'LOGIN', 'users', user.id, { ip });
    res.redirect('/');
  });
};

exports.logout = (req, res) => {
  const id = req.session.user?.id;
  if (id) audit.log(id, 'LOGOUT', 'users', id);
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/login?salio=1');
  });
};