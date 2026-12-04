// ============================================================
//  Resolvers: aquí está la lógica de cada consulta y mutación.
//  Cada cambio a fh_habitos se hace en una TRANSACCIÓN junto con su
//  registro en auditoria (si algo falla, no se guarda ninguno de los dos).
// ============================================================
const { GraphQLError } = require('graphql');
const { pool, enTransaccion } = require('./db');

const COLUMNAS = 'id, usuario_id, nombre, descripcion, categoria, meta_diaria, unidad, icono, color, activo, creado_en, actualizado_en';

// ---------------- utilidades ----------------

function error(mensaje, codigo = 'DATOS_INVALIDOS') {
  return new GraphQLError(mensaje, { extensions: { code: codigo } });
}

/** Convierte la fila de MySQL al tipo Habito de GraphQL. */
function aHabito(fila) {
  return fila && { ...fila, activo: !!fila.activo };
}

function paginacion(pagina, porPagina, maximo = 100) {
  const p = Math.max(1, Number(pagina) || 1);
  const pp = Math.min(maximo, Math.max(1, Number(porPagina) || 10));
  return { pagina: p, porPagina: pp, offset: (p - 1) * pp };
}

/** Valida y limpia los datos que llegan antes de tocar la base. */
function validar(datos, creando) {
  const d = {
    usuario_id: datos.usuario_id != null ? String(datos.usuario_id).trim() : undefined,
    nombre: String(datos.nombre ?? '').trim(),
    descripcion: String(datos.descripcion ?? '').trim(),
    categoria: datos.categoria,
    meta_diaria: Number(datos.meta_diaria),
    unidad: String(datos.unidad ?? '').trim(),
    icono: String(datos.icono ?? 'sparkles-outline').trim() || 'sparkles-outline',
    color: String(datos.color ?? '#7b5ea7').trim() || '#7b5ea7',
    activo: datos.activo === undefined || datos.activo === null ? true : !!datos.activo,
  };
  if (creando && !d.usuario_id) throw error('Falta usuario_id.');
  if (d.usuario_id !== undefined && d.usuario_id.length > 150) throw error('usuario_id: máximo 150 caracteres.');
  if (!d.nombre) throw error('El nombre es obligatorio.');
  if (d.nombre.length > 80) throw error('El nombre admite máximo 80 caracteres.');
  if (d.descripcion.length > 255) throw error('La descripción admite máximo 255 caracteres.');
  if (!Number.isInteger(d.meta_diaria) || d.meta_diaria < 1 || d.meta_diaria > 10000) throw error('La meta diaria debe ser un entero entre 1 y 10000.');
  if (!d.unidad || d.unidad.length > 30) throw error('La unidad es obligatoria (máximo 30 caracteres).');
  if (d.icono.length > 40) throw error('El icono admite máximo 40 caracteres.');
  if (!/^#[0-9a-fA-F]{6}$/.test(d.color)) throw error('El color debe tener el formato #RRGGBB.');
  return d;
}

async function buscar(conn, id, bloquear = false) {
  const [filas] = await conn.query(`SELECT ${COLUMNAS} FROM fh_habitos WHERE id = ?${bloquear ? ' FOR UPDATE' : ''}`, [id]);
  return aHabito(filas[0]) ?? null;
}

async function auditar(conn, { registroId, accion, antes, despues, origen, dispositivo, usuarioId }) {
  await conn.query(
    `INSERT INTO auditoria (tabla, registro_id, accion, datos_antes, datos_despues, origen, dispositivo, usuario_id)
     VALUES ('fh_habitos', ?, ?, ?, ?, ?, ?, ?)`,
    [registroId, accion, antes ? JSON.stringify(antes) : null, despues ? JSON.stringify(despues) : null,
      origen || 'online', dispositivo ? String(dispositivo).slice(0, 100) : null, usuarioId ?? null],
  );
}

// ---------------- operaciones (se usan en las mutaciones y en sincronizar) ----------------

async function crear(conn, datos, origen, dispositivo) {
  const d = validar(datos, true);
  const [r] = await conn.query(
    `INSERT INTO fh_habitos (usuario_id, nombre, descripcion, categoria, meta_diaria, unidad, icono, color, activo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.usuario_id, d.nombre, d.descripcion, d.categoria, d.meta_diaria, d.unidad, d.icono, d.color, d.activo ? 1 : 0],
  );
  const nuevo = await buscar(conn, r.insertId);
  await auditar(conn, { registroId: nuevo.id, accion: 'CREAR', despues: nuevo, origen, dispositivo, usuarioId: nuevo.usuario_id });
  return nuevo;
}

async function actualizar(conn, id, datos, origen, dispositivo) {
  const antes = await buscar(conn, id, true);
  if (!antes) return null;
  const d = validar(datos, false);
  await conn.query(
    `UPDATE fh_habitos SET usuario_id = ?, nombre = ?, descripcion = ?, categoria = ?, meta_diaria = ?,
       unidad = ?, icono = ?, color = ?, activo = ? WHERE id = ?`,
    [d.usuario_id || antes.usuario_id, d.nombre, d.descripcion, d.categoria, d.meta_diaria, d.unidad, d.icono, d.color, d.activo ? 1 : 0, id],
  );
  const despues = await buscar(conn, id);
  await auditar(conn, { registroId: id, accion: 'ACTUALIZAR', antes, despues, origen, dispositivo, usuarioId: despues.usuario_id });
  return despues;
}

async function eliminar(conn, id, origen, dispositivo) {
  const antes = await buscar(conn, id, true);
  if (!antes) return false;
  await conn.query('DELETE FROM fh_habitos WHERE id = ?', [id]);
  await auditar(conn, { registroId: id, accion: 'ELIMINAR', antes, origen, dispositivo, usuarioId: antes.usuario_id });
  return true;
}

// ---------------- resolvers ----------------

module.exports = {
  Query: {
    async ping() {
      await pool.query('SELECT 1');
      return 'pong';
    },

    async habitos(_, { pagina, por_pagina, usuario_id }) {
      const { pagina: p, porPagina, offset } = paginacion(pagina, por_pagina);
      const where = usuario_id ? 'WHERE usuario_id = ?' : '';
      const params = usuario_id ? [usuario_id] : [];
      const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM fh_habitos ${where}`, params);
      const [filas] = await pool.query(
        `SELECT ${COLUMNAS} FROM fh_habitos ${where} ORDER BY id LIMIT ? OFFSET ?`, [...params, porPagina, offset]);
      return { items: filas.map(aHabito), total, pagina: p, por_pagina: porPagina, total_paginas: Math.max(1, Math.ceil(total / porPagina)) };
    },

    async todosLosHabitos(_, { usuario_id }) {
      const [filas] = usuario_id
        ? await pool.query(`SELECT ${COLUMNAS} FROM fh_habitos WHERE usuario_id = ? ORDER BY id`, [usuario_id])
        : await pool.query(`SELECT ${COLUMNAS} FROM fh_habitos ORDER BY id`);
      return filas.map(aHabito);
    },

    habito: (_, { id }) => buscar(pool, id),

    async auditoria(_, { pagina, por_pagina, registro_id }) {
      const { pagina: p, porPagina, offset } = paginacion(pagina, por_pagina);
      const where = registro_id ? 'WHERE registro_id = ?' : '';
      const params = registro_id ? [registro_id] : [];
      const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM auditoria ${where}`, params);
      const [filas] = await pool.query(
        `SELECT * FROM auditoria ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, porPagina, offset]);
      return { items: filas, total, pagina: p, por_pagina: porPagina, total_paginas: Math.max(1, Math.ceil(total / porPagina)) };
    },
  },

  Mutation: {
    crearHabito: (_, { datos, origen, dispositivo }) =>
      enTransaccion(conn => crear(conn, datos, origen, dispositivo)),

    async actualizarHabito(_, { id, datos, origen, dispositivo }) {
      const r = await enTransaccion(conn => actualizar(conn, id, datos, origen, dispositivo));
      if (!r) throw error(`No existe el hábito con id ${id}.`, 'NO_ENCONTRADO');
      return r;
    },

    async eliminarHabito(_, { id, origen, dispositivo }) {
      const r = await enTransaccion(conn => eliminar(conn, id, origen, dispositivo));
      if (!r) throw error(`No existe el hábito con id ${id}.`, 'NO_ENCONTRADO');
      return true;
    },

    /**
     * Recibe la cola de cambios hechos sin internet y los aplica EN ORDEN.
     * Cada operación va en su propia transacción: si una falla (datos inválidos),
     * las demás sí se guardan y el teléfono sabe cuál falló.
     */
    async sincronizar(_, { operaciones, dispositivo }) {
      const resultados = [];
      for (const op of operaciones) {
        try {
          const r = await enTransaccion(async conn => {
            if (op.accion === 'CREAR' || (op.accion === 'ACTUALIZAR' && !op.id)) {
              if (!op.datos) throw error('Faltan los datos del hábito.');
              const h = await crear(conn, op.datos, 'offline', dispositivo);
              return { ok: true, id: h.id, habito: h };
            }
            if (op.accion === 'ACTUALIZAR') {
              if (!op.datos) throw error('Faltan los datos del hábito.');
              // Si alguien lo borró en el servidor mientras estábamos sin internet, se vuelve a crear
              const h = (await actualizar(conn, op.id, op.datos, 'offline', dispositivo))
                ?? (await crear(conn, op.datos, 'offline', dispositivo));
              return { ok: true, id: h.id, habito: h };
            }
            // ELIMINAR: si ya no existía, para el teléfono también es un éxito
            if (op.id) await eliminar(conn, op.id, 'offline', dispositivo);
            return { ok: true, id: op.id ?? null, habito: null };
          });
          resultados.push({ local_id: op.local_id, ...r, error: null });
        } catch (e) {
          resultados.push({ local_id: op.local_id, ok: false, id: op.id ?? null, habito: null, error: e.message });
        }
      }
      return resultados;
    },
  },
};
