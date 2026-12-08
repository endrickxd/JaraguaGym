
const MAX_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS) || 5;
const LOCK_MS = (Number(process.env.LOGIN_LOCK_MINUTES) || 15) * 60000;
const MAX_PER_IP = MAX_ATTEMPTS * 4;
const store = new Map();

const userKey = (ip, username) => `u:${ip}|${String(username || '').toLowerCase().slice(0, 80)}`;
const ipKey = ip => `ip:${ip}`;

function current(key, now) {
  const e = store.get(key);
  if (e && !(e.lockedUntil > now) && now - e.first > LOCK_MS) {
    store.delete(key);
    return null;
  }
  return e || null;
}

function remainingLock(key, now) {
  const e = current(key, now);
  return e && e.lockedUntil > now ? e.lockedUntil - now : 0;
}

function hit(key, max, now) {
  let e = current(key, now);
  if (!e || (e.lockedUntil && e.lockedUntil <= now)) {
    e = { count: 0, first: now, lockedUntil: 0 };
    store.set(key, e);
  }
  e.count += 1;
  if (e.count >= max) e.lockedUntil = now + LOCK_MS;
  return e;
}

exports.check = (ip, username) => {
  const now = Date.now();
  const ms = Math.max(remainingLock(userKey(ip, username), now), remainingLock(ipKey(ip), now));
  return ms > 0 ? { locked: true, minutes: Math.ceil(ms / 60000) } : { locked: false, minutes: 0 };
};

exports.fail = (ip, username) => {
  const now = Date.now();
  const u = hit(userKey(ip, username), MAX_ATTEMPTS, now);
  hit(ipKey(ip), MAX_PER_IP, now);
  const locked = u.lockedUntil > now;
  return {
    locked,
    remaining: Math.max(MAX_ATTEMPTS - u.count, 0),
    minutes: locked ? Math.ceil((u.lockedUntil - now) / 60000) : 0
  };
};

/** Limpia el contador del usuario tras un acceso correcto. */
exports.reset = (ip, username) => { store.delete(userKey(ip, username)); };

setInterval(() => {
  const now = Date.now();
  for (const [k, e] of store) if (!(e.lockedUntil > now) && now - e.first > LOCK_MS) store.delete(k);
}, 10 * 60000).unref();