// Limpia los datos de prueba
// Ejecutar con el servidor detenido:  node src/scripts/reset-data.js
// Ojo, es importante Conservar siempre los usuarios y sus contraseñas Antes de borrar, guarda una copia de seguridad.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const db = require('../config/database');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
const ask = async q => { process.stdout.write(q); const { value } = await lines.next(); return String(value ?? '').trim(); };
const yes = a => /^(s|si|sí|y|yes)$/i.test(a);
const count = table => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

(async () => {
  try {
    console.log('\nLIMPIEZA DE DATOS DE PRUEBA - Jaragua Gym\n');
    console.log('Se borrará siempre:  pagos (' + count('payments') + '), ventas (' + count('sales') + '), gastos (' + count('expenses') +
      '), cierres de caja (' + count('daily_closings') + ') y bitácora (' + count('audit_log') + ').');
    console.log('Los usuarios del sistema NO se tocan.\n');

    const delCustomers = yes(await ask('¿Borrar también todos los clientes (' + count('customers') + ')? (s/n): '));
    const delProducts = yes(await ask('¿Borrar también todos los productos (' + count('products') + ')? (s/n): '));

    console.log('\nEsta acción no se puede deshacer (salvo restaurando la copia de seguridad que se crea ahora).');
    if ((await ask('Escribe BORRAR en mayúsculas para continuar: ')) !== 'BORRAR') {
      console.log('Cancelado. No se borró nada.');
      return;
    }

    // Copia de seguridad previa
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
      const source = path.join(__dirname, '../../data/jaragua-gym.db');
      if (fs.existsSync(source)) {
        const dir = path.join(__dirname, '../../backups');
        fs.mkdirSync(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const copy = path.join(dir, `jaragua-gym-antes-de-limpiar-${stamp}.db`);
        fs.copyFileSync(source, copy);
        console.log('Copia de seguridad guardada en: ' + copy);
      }
    } catch (e) {
      console.log('No se pudo crear la copia de seguridad (' + e.message + '). Se cancela por seguridad.');
      return;
    }

    const tables = ['sales', 'payments', 'expenses', 'daily_closings', 'audit_log'];
    if (delCustomers) tables.push('customers');
    if (delProducts) tables.push('products');

    db.transaction(() => {
      for (const t of tables) db.prepare(`DELETE FROM ${t}`).run();
      // Reinicia la numeración (la primera factura vuelve a ser la 000001)
      for (const t of tables) db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(t);
    })();

    console.log('\nListo. Se limpiaron: ' + tables.join(', ') + '.');
    if (!delProducts) console.log('Aviso: los productos conservados mantienen el stock actual. Ajústalo desde Productos > Editar si hace falta.');
  } catch (e) {
    console.error('Error: ' + e.message);
  } finally {
    rl.close();
    db.close();
  }
})();