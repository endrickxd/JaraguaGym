const audit = require('../services/auditService');
const reportData = require('../services/reportData');
const reportService = require('../services/reportService');
const exporter = require('../services/reportExport');
const { CATEGORIES } = require('../utils/limits');
const { today } = require('../utils/dates');
const { showStamp, showDate } = reportData;

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const STATUS_TONE = { Disponible: 'ok', Vigente: 'ok', Activo: 'ok', Agotado: 'bad', Vencida: 'bad', Inactivo: 'bad', 'Stock bajo': 'warn', 'Por vencer': 'warn', 'Sin pagos': 'warn' };

const asTipo = value => (reportData.TYPES.includes(value) ? value : 'inventario');

function queryOf(filters) {
  const p = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => { if (v && k !== 'tipo') p.set(k, v); });
  p.set('tipo', filters.tipo);
  return p.toString();
}

function cellText(col, row) {
  const v = row[col.key];
  if (v === null || v === undefined || v === '') return '';
  if (col.type === 'money') return new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP', maximumFractionDigits: 0 }).format(v);
  if (col.type === 'int') return String(v);
  if (col.type === 'date') return showDate(v);
  if (col.type === 'datetime') return showStamp(v);
  return String(v);
}

exports.index = (req, res) => {
  const tipo = asTipo(req.query.tipo);
  const data = reportData.build(tipo, req.query);
  const limit = 100;
  const preview = data.rows.slice(0, limit).map(row => data.columns.map(col => ({
    text: cellText(col, row),
    align: col.align || 'left',
    tone: col.key === 'status' ? STATUS_TONE[row[col.key]] || '' : '',
    strong: col.key === 'name' || col.key === 'full_name'
  })));
  const qs = queryOf(data.filters);
  const kpis = data.kpis.map(k => ({ ...k, text: k.kind === 'money' ? cellText({ key: 'v', type: 'money' }, { v: k.value }) : String(k.value) }));
  res.render('reports-center', {
    title: 'Centro de reportes',
    tipo, data, kpis, preview, limit,
    types: reportData.TYPES.map(key => ({ key, label: reportData.TYPE_LABEL[key], active: key === tipo })),
    categories: CATEGORIES,
    f: data.filters,
    pdfHref: `/reportes/exportar?${qs}&formato=pdf`,
    xlsxHref: `/reportes/exportar?${qs}&formato=xlsx`
  });
};

exports.exportar = (req, res) => {
  const tipo = asTipo(req.query.tipo);
  const formato = req.query.formato === 'pdf' ? 'pdf' : 'xlsx';
  const data = reportData.build(tipo, req.query);
  const user = req.session.user;
  let buffer;
  if (formato === 'pdf') buffer = exporter.toPdf(data, user.fullName);
  else if (tipo === 'mensual') buffer = reportService.buildMonthly(data.mes, user.fullName);
  else buffer = exporter.toXlsx(data, user.fullName);
  audit.log(user.id, 'REPORT_EXPORT', 'report', null, { tipo, formato, mes: data.mes || undefined, filtros: data.filterText, registros: data.rows.length });
  res.setHeader('Content-Type', formato === 'pdf' ? 'application/pdf' : XLSX_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="${exporter.fileName(data, formato)}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
};

exports.monthly = (req, res) => {
  const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.mes || '')) ? req.query.mes : today().slice(0, 7);
  const user = req.session.user;
  const buffer = reportService.buildMonthly(mes, user.fullName);
  audit.log(user.id, 'REPORT_EXPORT', 'report', null, { tipo: 'mensual', formato: 'xlsx', mes });
  res.setHeader('Content-Type', XLSX_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="Jaragua-Gym-Reporte-${mes}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
};