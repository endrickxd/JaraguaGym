const db = require('../config/database');
const { today, monthRange } = require('../utils/dates');
exports.getDashboard = () => {
 const {start,end}=monthRange();
 const payments=db.prepare('SELECT COALESCE(SUM(amount),0) total FROM payments WHERE paid_at BETWEEN ? AND ?').get(start,end).total;
 const sales=db.prepare('SELECT COALESCE(SUM(total),0) total FROM sales WHERE sold_at BETWEEN ? AND ?').get(start,end).total;
 const expenses=db.prepare('SELECT COALESCE(SUM(amount),0) total FROM expenses WHERE spent_at BETWEEN ? AND ?').get(start,end).total;
 const customers=db.prepare('SELECT COUNT(*) total FROM customers WHERE active=1').get().total;
 const monthly=db.prepare("SELECT COUNT(*) total FROM customers WHERE active=1 AND payment_type='monthly'").get().total;
 const daily=db.prepare("SELECT COUNT(*) total FROM customers WHERE active=1 AND payment_type='daily'").get().total;
 const due=db.prepare("SELECT c.id,c.first_name,c.last_name,p.expires_at FROM customers c JOIN (SELECT customer_id,MAX(expires_at) expires_at FROM payments WHERE payment_type='monthly' AND expires_at IS NOT NULL GROUP BY customer_id) p ON p.customer_id=c.id WHERE c.active=1 AND c.payment_type='monthly' AND p.expires_at BETWEEN ? AND ? ORDER BY p.expires_at").all(today(), new Date(Date.now()+5*86400000).toISOString().slice(0,10));
 const recent=db.prepare("SELECT 'Pago' kind, amount, paid_at date FROM payments UNION ALL SELECT 'Venta',total,sold_at FROM sales ORDER BY date DESC LIMIT 7").all();
 return {payments,sales,expenses,net:payments+sales-expenses,customers,monthly,daily,due,recent,monthLabel:new Date().toLocaleDateString('es-DO',{month:'long',year:'numeric'})};
};
