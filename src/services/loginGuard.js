

const db = require('../config/database');

const MAX_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS) || 5;
const LOCK_MS = (Number(process.env.LOGIN_LOCK_MINUTES) || 15) * 60000;
const MAX_PER_IP = MAX_ATTEMPTS * 4;

db.exec(`CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  first_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
)`);

const subjectKey = (scope, subject) => `s:${scope}|${String(subject || '').toLowerCase().slice(0, 80)}`;
const ipKey = (scope, ip) => `ip:${scope}|${ip}`;

function load(key, now) {
  const e = db.prepare('SELECT * FROM login_attempts WHERE key=?').get(key);
  if (e && !(e.locked_until > now) && now - e.first_at > LOCK_MS) {
    db.prepare('DELETE FROM login_attempts WHERE key=?').run(key);
    return null;
  }
  return e || null;
}

function remaining(key, now) {
  const e = load(key, now);
  return e && e.locked_until > now ? e.locked_until - now : 0;
}

function hit(key, max, now) {
  let e = load(key, now);
  if (!e || (e.locked_until && e.locked_until <= now)) e = { count: 0, first_at: now, locked_until: 0 };
  e.count += 1;
  if (e.count >= max) e.locked_until = now + LOCK_MS;
  db.prepare(
    `INSERT INTO login_attempts(key,count,first_at,locked_until) VALUES(?,?,?,?)
     ON CONFLICT(key) DO UPDATE SET count=excluded.count, first_at=excluded.first_at, locked_until=excluded.locked_until`
  ).run(key, e.count, e.first_at, e.locked_until);
  return e;
}

exports.check = (scope, subject, ip) => {
  const now = Date.now();
  const ms = Math.max(remaining(subjectKey(scope, subject), now), ip ? remaining(ipKey(scope, ip), now) : 0);
  return ms > 0 ? { locked: true, minutes: Math.ceil(ms / 60000) } : { locked: false, minutes: 0 };
};

exports.fail = (scope, subject, ip) => {
  const now = Date.now();
  const u = hit(subjectKey(scope, subject), MAX_ATTEMPTS, now);
  if (ip) hit(ipKey(scope, ip), MAX_PER_IP, now);
  const locked = u.locked_until > now;
  return {
    locked,
    remaining: Math.max(MAX_ATTEMPTS - u.count, 0),
    minutes: locked ? Math.ceil((u.locked_until - now) / 60000) : 0
  };
};

exports.reset = (scope, subject) => {
  db.prepare('DELETE FROM login_attempts WHERE key=?').run(subjectKey(scope, subject));
};

// Limpieza de registros viejos
const purge = () => db.prepare('DELETE FROM login_attempts WHERE locked_until <= ? AND first_at < ?').run(Date.now(), Date.now() - LOCK_MS);
purge();
setInterval(purge, 10 * 60000).unref();