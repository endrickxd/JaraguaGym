const router = require('express').Router();
const auth = require('../middleware/auth');

const a = require('../controllers/authController');
const d = require('../controllers/dashboardController');
const c = require('../controllers/customerController');
const p = require('../controllers/paymentController');
const pr = require('../controllers/productController');
const f = require('../controllers/financeController');
const u = require('../controllers/userController');
const acc = require('../controllers/accountController');
const rep = require('../controllers/reportController');

// Públicas
router.get('/login', a.login);
router.post('/login', a.authenticate);
router.post('/logout', auth.requireAuth, a.logout);

router.use(auth.requireAuth);
router.get('/', d.index);

router.get('/cuenta', acc.index);
router.post('/cuenta/password', acc.changePassword);

router.get('/clientes', c.index);
router.post('/clientes', c.create);
router.get('/clientes/:id/editar', c.edit);
router.post('/clientes/:id/actualizar', c.update);
router.post('/clientes/:id/archivar', auth.requireAdmin, c.archive);

router.get('/pagos', p.index);
router.post('/pagos', p.create);
router.get('/pagos/:id/factura', p.receipt);
router.get('/pagos/:id/anular', auth.requireAdmin, p.voidForm);
router.post('/pagos/:id/anular', auth.requireAdmin, p.voidPayment);

router.get('/productos', pr.index);
router.post('/productos', auth.requireAdmin, pr.create);
router.get('/productos/:id/editar', auth.requireAdmin, pr.edit);
router.post('/productos/:id/actualizar', auth.requireAdmin, pr.update);
router.post('/productos/venta', pr.sale);
router.post('/productos/:id/archivar', auth.requireAdmin, pr.archive);

router.get('/caja', f.index);
router.post('/caja/gastos', f.expense);
router.post('/caja/cierre', auth.requireAdmin, f.close);
router.get('/bitacora', auth.requireAdmin, f.audit);

router.get('/reportes', auth.requireAdmin, rep.index);
router.get('/reportes/mensual', auth.requireAdmin, rep.monthly);

router.get('/usuarios', auth.requireAdmin, u.index);
router.post('/usuarios', auth.requireAdmin, u.create);
router.post('/usuarios/:id/estado', auth.requireAdmin, u.toggle);

module.exports = router;