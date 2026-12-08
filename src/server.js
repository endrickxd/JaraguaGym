require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const db = require('./config/database');

const app = express();
const isProd = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;
// Por seguridad, por defecto solo escucha en esta computadora. Para entrar desde el teléfono en la misma red: HOST=0.0.0.0
const host = process.env.HOST || '127.0.0.1';
const backupDir = path.join(__dirname, '../backups');
const modules = path.join(__dirname, '../node_modules');
fs.mkdirSync(backupDir, { recursive: true });

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('Configura SESSION_SECRET con al menos 32 caracteres en .env');
  process.exit(1);
}

const uiFiles = [
  'bootstrap/dist/css/bootstrap.min.css',
  'bootstrap/dist/js/bootstrap.bundle.min.js',
  'bootstrap-icons/font/bootstrap-icons.min.css',
  '@fontsource/inter/400.css',
  '@fontsource/manrope/700.css'
];
const missingUi = uiFiles.filter(f => !fs.existsSync(path.join(modules, f)));
if (missingUi.length) {
  console.warn('\n[AVISO] Faltan archivos de interfaz. Ejecuta "npm install" en esta carpeta:');
  missingUi.forEach(f => console.warn('  - node_modules/' + f));
  console.warn('');
}
if (!fs.existsSync(path.join(__dirname, '../public/css/tailwind.css'))) {
  console.warn('[AVISO] Falta public/css/tailwind.css. Ejecuta "npm run build:css" (o inicia con "npm start").\n');
}

app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      formAction: ["'self'"],
      upgradeInsecureRequests: isProd ? [] : null
    }
  }
}));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

app.use(express.static(path.join(__dirname, '../public')));
app.use('/vendor/bootstrap', express.static(path.join(modules, 'bootstrap/dist')));
app.use('/vendor/bootstrap-icons', express.static(path.join(modules, 'bootstrap-icons/font')));
app.use('/vendor/fonts', express.static(path.join(modules, '@fontsource')));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: path.join(__dirname, '../data') }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: (Number(process.env.SESSION_MAX_AGE_DAYS) || 1) * 86400000
  }
}));
app.use(require('./middleware/sessionGuard'));
app.use(require('./middleware/locals'));
app.use(require('./middleware/csrf'));
app.use('/', require('./routes'));

app.use((req, res) => res.status(404).send('Página no encontrada.'));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send('Ocurrió un error interno. Revisa la consola del servidor.');
});

function backup() {
  try {
    const date = new Date().toISOString().replace(/[:.]/g, '-');
    db.pragma('wal_checkpoint(TRUNCATE)');
    fs.copyFileSync(path.join(__dirname, '../data/jaragua-gym.db'), path.join(backupDir, `jaragua-gym-${date}.db`));
    const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.db')).sort().reverse();
    for (const old of files.slice(14)) fs.unlinkSync(path.join(backupDir, old));
  } catch (e) {
    console.error('Error creando respaldo:', e.message);
  }
}
backup();

const server = app.listen(port, host, () => {
  console.log(`Jaragua Gym disponible en http://localhost:${port}`);
  if (host !== '127.0.0.1' && host !== 'localhost') {
    console.warn(`[AVISO] El servidor escucha en ${host}:${port} y es accesible desde la red local.`);
    if (!isProd) console.warn('[AVISO] Sin HTTPS, las contraseñas viajan sin cifrar por la red. Úsalo solo en una red de confianza.');
  }
});
function shutdown() { backup(); server.close(() => process.exit(0)); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);