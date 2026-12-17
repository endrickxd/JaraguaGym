const { formatPhone, waLink } = require('../utils/phone');

const assetV = Date.now();

const fmtDateTime = value => {
  if (!value) return '';
  const d = new Date(String(value).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return String(value);
  return d.toLocaleString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const backTarget = req => {
  const ref = req.get('referer');
  if (ref) {
    try {
      const u = new URL(ref);
      if (u.host === req.get('host') && u.pathname !== req.path) return u.pathname + u.search;
    } catch (e) {
      return '/';
    }
  }
  return '/';
};

module.exports = (req, res, next) => {
  const session = req.session;
  res.locals.currentUser = session && session.user || null;
  res.locals.money = n => new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP', maximumFractionDigits: 0 }).format(Number(n || 0));
  res.locals.path = req.path;
  res.locals.assetV = assetV;
  res.locals.formatPhone = formatPhone;
  res.locals.waLink = waLink;
  res.locals.fmtDateTime = fmtDateTime;

  res.locals.flash = null;
  if (session && session.flash) {
    res.locals.flash = session.flash;
    delete session.flash;
  }

  res.notify = (type, message, url) => {
    if (session) session.flash = { type, message };
    res.redirect(303, url || backTarget(req));
  };

  const send = res.send;
  res.send = function (body) {
    const plainError = this.statusCode >= 400 && typeof body === 'string' && !/^\s*</.test(body);
    if (plainError && session && session.user && !req.xhr && req.accepts('html')) {
      const target = backTarget(req);
      if (target !== '/' || req.path !== '/') {
        this.send = send;
        session.flash = { type: 'error', message: body };
        return this.redirect(303, target);
      }
    }
    return send.call(this, body);
  };
  next();
};