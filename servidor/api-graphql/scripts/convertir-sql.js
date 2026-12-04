// Convierte el INSERT de un respaldo de phpMyAdmin (MySQL) a algo que SQLite entiende.
// SQLite acepta las comillas invertidas `...` y los INSERT de varias filas; solo hay que
// cambiar los escapes de MySQL (\' y \") por los de SQL estándar ('' y ").

const CREAR_TABLA_SQLITE = `
CREATE TABLE IF NOT EXISTS fh_habitos (
  local_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  id             INTEGER UNIQUE,                 -- id en MySQL (NULL si se creó sin internet)
  usuario_id     TEXT NOT NULL,
  nombre         TEXT NOT NULL,
  descripcion    TEXT NOT NULL DEFAULT '',
  categoria      TEXT NOT NULL CHECK (categoria IN ('hidratacion','ejercicio','alimentacion','mental','sueno')),
  meta_diaria    INTEGER NOT NULL DEFAULT 1,
  unidad         TEXT NOT NULL DEFAULT 'veces',
  icono          TEXT NOT NULL DEFAULT 'sparkles-outline',
  color          TEXT NOT NULL DEFAULT '#7b5ea7',
  activo         INTEGER NOT NULL DEFAULT 1,
  creado_en      TEXT,
  actualizado_en TEXT,
  estado_sync    TEXT NOT NULL DEFAULT 'ok'      -- ok | nuevo | editado | eliminado
);`;

function extraerInsert(dump) {
  const m = dump.match(/INSERT INTO `fh_habitos`[\s\S]*?\)\s*;/);
  if (!m) throw new Error('El archivo no trae un INSERT INTO `fh_habitos`.');
  return m[0].replace(/\\\\/g, '\u0000').replace(/\\'/g, "''").replace(/\\"/g, '"').replace(/\u0000/g, '\\');
}

module.exports = { extraerInsert, CREAR_TABLA_SQLITE };
