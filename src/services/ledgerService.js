const db = require('../config/database');

const balance = customerId => db.prepare(
  "SELECT COALESCE(SUM(CASE WHEN kind='credit' THEN amount ELSE -amount END),0) AS total FROM customer_ledger WHERE customer_id=?"
).get(customerId).total;

const add = ({ customerId, kind, amount, method = null, concept, date, paymentId = null, userId }) => db.prepare(
  'INSERT INTO customer_ledger(customer_id,kind,amount,method,concept,entry_date,payment_id,created_by) VALUES(?,?,?,?,?,?,?,?)'
).run(customerId, kind, amount, method, concept, date, paymentId, userId).lastInsertRowid;

module.exports = { balance, add };