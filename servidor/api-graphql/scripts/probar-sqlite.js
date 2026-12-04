// ============================================================
//  npm run probar-sqlite
//  Toma sql/fh_habitos.sql (exportado de phpMyAdmin) y lo usa como
//  PRIMERA CARGA de una base SQLite local (datos-local.sqlite) con el
//  paquete sqlite3. Es lo mismo que hace la app en el celular.
// ============================================================
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { extraerInsert, CREAR_TABLA_SQLITE } = require('./convertir-sql');

const dump = fs.readFileSync(path.join(__dirname, '..', 'sql', 'fh_habitos.sql'), 'utf8');
const insert = extraerInsert(dump);
const archivo = path.join(__dirname, '..', 'datos-local.sqlite');
if (fs.existsSync(archivo)) fs.unlinkSync(archivo);

const db = new sqlite3.Database(archivo);
db.serialize(() => {
  db.exec(CREAR_TABLA_SQLITE);
  db.exec(insert, err => { if (err) { console.error('Error al cargar el SQL:', err.message); process.exit(1); } });
  db.all('SELECT id, usuario_id, nombre, categoria, meta_diaria, unidad, estado_sync FROM fh_habitos ORDER BY id', (err, filas) => {
    if (err) throw err;
    console.log(`✔ SQLite cargada desde fh_habitos.sql → ${path.basename(archivo)} (${filas.length} registros)`);
    console.table(filas);
    db.close();
  });
});
