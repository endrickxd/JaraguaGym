const db = require('../config/database');
const { today, addDays, daysBetween, monthRange } = require('../utils/dates');

exports.getDashboard = () => {
  const { start, end } = monthRange();
  const memberships = db.prepare('SELECT COALESCE(SUM(amount),0) total FROM payments WHERE voided_at IS NULL AND from_balance=0 AND paid_at BETWEEN ? AND ?').get(start, end).total;
  const deposits = db.prepare("SELECT COALESCE(SUM(amount),0) total FROM customer_ledger WHERE kind='credit' AND method IS NOT NULL AND entry_date BETWEEN ? AND ?").get(start, end).total;
  const payments = memberships + deposits;
  const sales = db.prepare('SELECT COALESCE(SUM(total),0) total FROM sales WHERE sold_at BETWEEN ? AND ?').get(start, end).total;
  const expenses = db.prepare('SELECT COALESCE(SUM(amount),0) total FROM expenses WHERE spent_at BETWEEN ? AND ?').get(start, end).total;
  const customers = db.prepare('SELECT COUNT(*) total FROM customers WHERE active=1').get().total;
  const monthly = db.prepare("SELECT COUNT(*) total FROM customers WHERE active=1 AND payment_type='monthly'").get().total;
  const daily = db.prepare("SELECT COUNT(*) total FROM customers WHERE active=1 AND payment_type='daily'").get().total;

  const t = today();
  const due = db.prepare(
    `SELECT c.id, c.first_name, c.last_name, c.phone, p.expires_at
       FROM customers c
       JOIN (SELECT customer_id, MAX(expires_at) expires_at FROM payments
              WHERE payment_type='monthly' AND expires_at IS NOT NULL AND voided_at IS NULL GROUP BY customer_id) p ON p.customer_id = c.id
      WHERE c.active=1 AND c.payment_type='monthly' AND p.expires_at BETWEEN ? AND ?
      ORDER BY p.expires_at`
  ).all(addDays(t, -7), addDays(t, 5)).map(c => ({ ...c, days_left: daysBetween(t, c.expires_at) }));

  const recent = db.prepare("SELECT 'Pago' kind, amount, paid_at date FROM payments WHERE voided_at IS NULL AND from_balance=0 UNION ALL SELECT 'Abono', amount, entry_date FROM customer_ledger WHERE kind='credit' AND method IS NOT NULL UNION ALL SELECT 'Venta',total,sold_at FROM sales ORDER BY date DESC LIMIT 7").all();
  return {
    payments, sales, expenses, net: payments + sales - expenses, customers, monthly, daily, due, recent,
    monthLabel: new Date().toLocaleDateString('es-DO', { month: 'long', year: 'numeric' })
  };
};