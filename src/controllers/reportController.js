const audit = require('../services/auditService');
const reports = require('../services/reportService');
const { today } = require('../utils/dates');

exports.index = (req, res) => res.render('reports', { title: 'Reportes', defaultMonth: today().slice(0, 7) });

exports.monthly = (req, res) => {
  let mes = String(req.query.mes || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) mes = today().slice(0, 7);

  const file = reports.buildMonthly(mes, req.session.user.fullName);
  audit.log(req.session.user.id, 'REPORT_EXPORT', 'report', null, { mes });

  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="Jaragua-Gym-${mes}.xlsx"`,
    'Content-Length': file.length,
    'Cache-Control': 'no-store'
  });
  res.send(file);
};