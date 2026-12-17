const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '../../data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'jaragua-gym.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

 db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, full_name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','operator')) DEFAULT 'operator',
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS customers (
 id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT NOT NULL, last_name TEXT NOT NULL,
 address TEXT NOT NULL, payment_type TEXT NOT NULL CHECK(payment_type IN ('monthly','daily')),
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS payments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER REFERENCES customers(id),
 payment_type TEXT NOT NULL CHECK(payment_type IN ('monthly','daily')),
 amount INTEGER NOT NULL CHECK(amount >= 0), method TEXT NOT NULL CHECK(method IN ('cash','transfer')),
 reference TEXT, paid_at TEXT NOT NULL, expires_at TEXT, notes TEXT,
 created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL,
 price INTEGER NOT NULL CHECK(price >= 0), stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
 active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sales (
 id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id),
 quantity INTEGER NOT NULL CHECK(quantity > 0), unit_price INTEGER NOT NULL,
 total INTEGER NOT NULL, method TEXT NOT NULL CHECK(method IN ('cash','transfer')),
 sold_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS expenses (
 id INTEGER PRIMARY KEY AUTOINCREMENT, description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
 method TEXT NOT NULL CHECK(method IN ('cash','transfer')), spent_at TEXT NOT NULL,
 created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS daily_closings (
 id INTEGER PRIMARY KEY AUTOINCREMENT, closing_date TEXT NOT NULL UNIQUE,
 cash_income INTEGER NOT NULL, transfer_income INTEGER NOT NULL, expenses INTEGER NOT NULL,
 cash_expected INTEGER NOT NULL, transfer_total INTEGER NOT NULL,
 summary_json TEXT NOT NULL, closed_by INTEGER REFERENCES users(id), closed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id),
 action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, details TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at);
CREATE INDEX IF NOT EXISTS idx_sales_sold_at ON sales(sold_at);
CREATE INDEX IF NOT EXISTS idx_customers_payment_type ON customers(payment_type, active);
`);

const customerColumns = db.prepare('PRAGMA table_info(customers)').all().map(c => c.name);
if (!customerColumns.includes('phone')) db.exec('ALTER TABLE customers ADD COLUMN phone TEXT');
const paymentColumns = db.prepare('PRAGMA table_info(payments)').all().map(c => c.name);
if (!paymentColumns.includes('voided_at')) db.exec('ALTER TABLE payments ADD COLUMN voided_at TEXT');
if (!paymentColumns.includes('voided_by')) db.exec('ALTER TABLE payments ADD COLUMN voided_by INTEGER');
if (!paymentColumns.includes('void_reason')) db.exec('ALTER TABLE payments ADD COLUMN void_reason TEXT');
if (!paymentColumns.includes('from_balance')) db.exec('ALTER TABLE payments ADD COLUMN from_balance INTEGER NOT NULL DEFAULT 0');

const closingColumns = db.prepare('PRAGMA table_info(daily_closings)').all().map(c => c.name);
if (!closingColumns.includes('cash_counted')) db.exec('ALTER TABLE daily_closings ADD COLUMN cash_counted INTEGER');
if (!closingColumns.includes('cash_difference')) db.exec('ALTER TABLE daily_closings ADD COLUMN cash_difference INTEGER');
if (!closingColumns.includes('closing_notes')) db.exec('ALTER TABLE daily_closings ADD COLUMN closing_notes TEXT');

db.exec(`
CREATE TABLE IF NOT EXISTS customer_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  kind TEXT NOT NULL CHECK(kind IN ('credit','debit')),
  amount INTEGER NOT NULL CHECK(amount > 0),
  method TEXT CHECK(method IN ('cash','transfer')),
  concept TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  payment_id INTEGER REFERENCES payments(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ledger_customer ON customer_ledger(customer_id);
CREATE INDEX IF NOT EXISTS idx_ledger_date ON customer_ledger(entry_date);
`);
module.exports = db;
const paymentCols = db.prepare('PRAGMA table_info(payments)').all().map(c => c.name);
if (!paymentCols.includes('voided_at')) db.exec('ALTER TABLE payments ADD COLUMN voided_at TEXT');
if (!paymentCols.includes('voided_by')) db.exec('ALTER TABLE payments ADD COLUMN voided_by INTEGER');
if (!paymentCols.includes('void_reason')) db.exec('ALTER TABLE payments ADD COLUMN void_reason TEXT');