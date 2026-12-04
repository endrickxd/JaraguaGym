const { formatPhone, waLink } = require('../utils/phone');
const assetV = Date.now();

const fmtDateTime = value => {
  if (!value) return '';
  const d = new Date(String(value).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return String(value);
  return d.toLocaleString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

module.exports = (req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.money = n => new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP', maximumFractionDigits: 0 }).format(Number(n || 0));
  res.locals.path = req.path;
  res.locals.assetV = assetV;
  res.locals.formatPhone = formatPhone;
  res.locals.waLink = waLink;
  res.locals.fmtDateTime = fmtDateTime;
  next();
};