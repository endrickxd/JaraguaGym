
const IDLE_MS = (Number(process.env.SESSION_IDLE_MINUTES) || 30) * 60000;

module.exports = (req, res, next) => {
  const s = req.session;
  if (!s || !s.user) return next();

  const now = Date.now();
  if (s.lastSeen && now - s.lastSeen > IDLE_MS) {
    return req.session.destroy(() => {
      res.clearCookie('connect.sid');
      res.redirect('/login?expirada=1');
    });
  }

  s.lastSeen = now;
  res.set('Cache-Control', 'no-store');
  next();
};