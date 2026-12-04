// Conexión a MySQL (XAMPP) con un "pool": varias conexiones reutilizables.
const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,   // las fechas llegan como texto "2026-10-12 18:33:17"
  charset: 'utf8mb4',
});

/** Ejecuta una función dentro de una TRANSACCIÓN: o se guarda todo, o nada. */
async function enTransaccion(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

/** Crea la tabla auditoria si todavía no existe. */
async function prepararTablas() {
  const fs = require('fs');
  const path = require('path');
  const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', 'auditoria.sql'), 'utf8')
    .split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  await pool.query(sql);
}

module.exports = { pool, enTransaccion, prepararTablas };
