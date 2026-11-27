import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';

/** Estado de sincronización de cada fila guardada en SQLite. */
export type EstadoSync = 'ok' | 'nuevo' | 'editado' | 'eliminado';

/** Una fila de fh_habitos en SQLite (mismas columnas que MySQL + columnas de sincronización). */
export interface HabitoBd {
  local_id: string;          // id propio del teléfono (existe aunque no haya internet)
  id: number | null;         // id en MySQL (null = creado sin internet, aún no se sube)
  usuario_id: string;
  nombre: string;
  descripcion: string;
  categoria: 'hidratacion' | 'ejercicio' | 'alimentacion' | 'mental' | 'sueno';
  meta_diaria: number;
  unidad: string;
  icono: string;
  color: string;
  activo: number;            // 1 / 0 (SQLite no tiene booleanos)
  creado_en: string | null;
  actualizado_en: string | null;
  estado_sync: EstadoSync;
  error_sync: string | null;
}

export type DatosHabito = Pick<HabitoBd,
  'nombre' | 'descripcion' | 'categoria' | 'meta_diaria' | 'unidad' | 'icono' | 'color' | 'activo'>;

export interface Pagina<T> {
  items: T[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

const NOMBRE_BD = 'fithabitos_local';
const SQL_PRIMERA_CARGA = 'assets/sql/fh_habitos.sql';

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS fh_habitos (
  local_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  id             INTEGER UNIQUE,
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
  estado_sync    TEXT NOT NULL DEFAULT 'ok',
  error_sync     TEXT
);
CREATE TABLE IF NOT EXISTS meta (
  clave TEXT PRIMARY KEY,
  valor TEXT
);`;

/** "2026-11-05 17:40:03" (mismo formato que MySQL). */
export function ahoraSql(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * Convierte el INSERT del respaldo de phpMyAdmin (MySQL) a SQL que SQLite entiende.
 * SQLite acepta las comillas invertidas y los INSERT de varias filas; solo cambian
 * los escapes de MySQL (\' → '').
 */
export function extraerInsert(dump: string): string {
  const m = dump.match(/INSERT INTO `fh_habitos`[\s\S]*?\)\s*;/);
  if (!m) throw new Error('El archivo SQL no trae un INSERT INTO `fh_habitos`.');
  return m[0].replace(/\\\\/g, '\u0000').replace(/\\'/g, "''").replace(/\\"/g, '"').replace(/\u0000/g, '\\');
}

/**
 * Base de datos SQLite dentro del teléfono (@capacitor-community/sqlite).
 *
 *  - Primera carga: la primera vez que se abre, lee assets/sql/fh_habitos.sql
 *    (exportado de phpMyAdmin) y lo inserta en SQLite.
 *  - Todo lo que hace la pantalla (consultar, crear, editar, borrar) es contra
 *    SQLite, así funciona igual con o sin internet.
 *  - Cada cambio queda marcado (estado_sync) hasta que se sube al servidor GraphQL.
 */
@Injectable({ providedIn: 'root' })
export class BdLocalService {
  private readonly sqlite = new SQLiteConnection(CapacitorSQLite);
  private readonly web = !Capacitor.isNativePlatform();
  private db?: SQLiteDBConnection;
  private abriendo?: Promise<SQLiteDBConnection>;

  /** Abre (o crea) la base y hace la primera carga si hace falta. */
  async abrir(): Promise<SQLiteDBConnection> {
    if (this.db) return this.db;
    this.abriendo ??= this.conectar();
    try {
      this.db = await this.abriendo;
      return this.db;
    } finally {
      this.abriendo = undefined;
    }
  }

  private async conectar(): Promise<SQLiteDBConnection> {
    if (this.web) {
      await customElements.whenDefined('jeep-sqlite');
      await this.sqlite.initWebStore();
    }
    await this.sqlite.checkConnectionsConsistency().catch(() => undefined);
    const existe = (await this.sqlite.isConnection(NOMBRE_BD, false)).result;
    const db = existe
      ? await this.sqlite.retrieveConnection(NOMBRE_BD, false)
      : await this.sqlite.createConnection(NOMBRE_BD, false, 'no-encryption', 1, false);
    await db.open();
    await db.execute(ESQUEMA, false);
    if (!(await this.leerMeta(db, 'primera_carga'))) await this.primeraCarga(db);
    return db;
  }

  /** Lee el SQL exportado de phpMyAdmin y lo carga en SQLite (en una transacción). */
  private async primeraCarga(db: SQLiteDBConnection) {
    const resp = await fetch(SQL_PRIMERA_CARGA);
    if (!resp.ok) throw new Error(`No se encontró ${SQL_PRIMERA_CARGA}`);
    const insert = extraerInsert(await resp.text());
    await db.executeSet([
      { statement: 'DELETE FROM fh_habitos', values: [] },
      { statement: insert, values: [] },
      { statement: 'INSERT OR REPLACE INTO meta (clave, valor) VALUES (?, ?)', values: ['primera_carga', ahoraSql()] },
    ], true);
    await this.guardarWeb();
  }

  /** Borra todo y vuelve a cargar el SQL original (útil para la demostración). */
  async reiniciar() {
    const db = await this.abrir();
    await db.executeSet([
      { statement: 'DELETE FROM fh_habitos', values: [] },
      { statement: 'DELETE FROM meta', values: [] },
    ], true);
    await this.primeraCarga(db);
  }

  async infoPrimeraCarga(): Promise<string | null> {
    return this.leerMeta(await this.abrir(), 'primera_carga');
  }

  // ======================== CONSULTAS ========================

  async listar(pagina: number, porPagina: number): Promise<Pagina<HabitoBd>> {
    const db = await this.abrir();
    const total = Number((await db.query(
      "SELECT COUNT(*) AS total FROM fh_habitos WHERE estado_sync != 'eliminado'")).values?.[0]?.total ?? 0);
    const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
    const p = Math.min(Math.max(1, pagina), totalPaginas);
    const items = (await db.query(
      `SELECT * FROM fh_habitos WHERE estado_sync != 'eliminado'
       ORDER BY CASE WHEN id IS NULL THEN 1 ELSE 0 END, id, creado_en
       LIMIT ? OFFSET ?`, [porPagina, (p - 1) * porPagina])).values as HabitoBd[] ?? [];
    return { items, total, pagina: p, porPagina, totalPaginas };
  }

  /** Filas con cambios que todavía no llegan al servidor (en el orden en que se hicieron). */
  async pendientes(): Promise<HabitoBd[]> {
    const db = await this.abrir();
    return ((await db.query(
      "SELECT * FROM fh_habitos WHERE estado_sync != 'ok' ORDER BY actualizado_en, creado_en")).values ?? []) as HabitoBd[];
  }

  async contarPendientes(): Promise<number> {
    const db = await this.abrir();
    return Number((await db.query(
      "SELECT COUNT(*) AS n FROM fh_habitos WHERE estado_sync != 'ok'")).values?.[0]?.n ?? 0);
  }

  // ======================== CAMBIOS (funcionan sin internet) ========================

  async crear(usuarioId: string, d: DatosHabito) {
    const db = await this.abrir();
    const ahora = ahoraSql();
    await db.run(
      `INSERT INTO fh_habitos (usuario_id, nombre, descripcion, categoria, meta_diaria, unidad, icono, color, activo,
         creado_en, actualizado_en, estado_sync) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nuevo')`,
      [usuarioId, d.nombre, d.descripcion, d.categoria, d.meta_diaria, d.unidad, d.icono, d.color, d.activo, ahora, ahora], true);
    await this.guardarWeb();
  }

  async actualizar(localId: string, d: DatosHabito) {
    const db = await this.abrir();
    // Si todavía no existe en el servidor sigue siendo "nuevo"; si ya existía pasa a "editado"
    await db.run(
      `UPDATE fh_habitos SET nombre = ?, descripcion = ?, categoria = ?, meta_diaria = ?, unidad = ?, icono = ?,
         color = ?, activo = ?, actualizado_en = ?, error_sync = NULL,
         estado_sync = CASE WHEN estado_sync = 'nuevo' THEN 'nuevo' ELSE 'editado' END
       WHERE local_id = ?`,
      [d.nombre, d.descripcion, d.categoria, d.meta_diaria, d.unidad, d.icono, d.color, d.activo, ahoraSql(), localId], true);
    await this.guardarWeb();
  }

  async eliminar(h: HabitoBd) {
    const db = await this.abrir();
    if (h.id === null) {
      // Nunca llegó al servidor: se borra y listo
      await db.run('DELETE FROM fh_habitos WHERE local_id = ?', [h.local_id], true);
    } else {
      // Se marca para borrarlo en el servidor cuando haya conexión
      await db.run("UPDATE fh_habitos SET estado_sync = 'eliminado', actualizado_en = ? WHERE local_id = ?",
        [ahoraSql(), h.local_id], true);
    }
    await this.guardarWeb();
  }

  // ======================== RESULTADOS DE LA SINCRONIZACIÓN ========================

  /** El servidor aceptó el cambio: se guarda el id de MySQL y la fila queda "ok". */
  async confirmar(localId: string, estado: EstadoSync, servidor: Partial<HabitoBd> | null) {
    const db = await this.abrir();
    if (estado === 'eliminado' || !servidor) {
      await db.run('DELETE FROM fh_habitos WHERE local_id = ?', [localId], true);
    } else {
      // Si otra fila (ya sincronizada) tenía ese id, la quitamos para no duplicar
      await db.executeSet([
        { statement: "DELETE FROM fh_habitos WHERE id = ? AND local_id != ? AND estado_sync = 'ok'", values: [servidor.id, localId] },
        {
          statement: `UPDATE fh_habitos SET id = ?, usuario_id = ?, nombre = ?, descripcion = ?, categoria = ?, meta_diaria = ?,
                        unidad = ?, icono = ?, color = ?, activo = ?, creado_en = ?, actualizado_en = ?,
                        estado_sync = 'ok', error_sync = NULL WHERE local_id = ?`,
          values: [servidor.id, servidor.usuario_id, servidor.nombre, servidor.descripcion, servidor.categoria,
            servidor.meta_diaria, servidor.unidad, servidor.icono, servidor.color, servidor.activo ? 1 : 0,
            servidor.creado_en ?? null, servidor.actualizado_en ?? null, localId],
        },
      ], true);
    }
    await this.guardarWeb();
  }

  async marcarError(localId: string, mensaje: string) {
    const db = await this.abrir();
    await db.run('UPDATE fh_habitos SET error_sync = ? WHERE local_id = ?', [mensaje, localId], true);
    await this.guardarWeb();
  }

  /**
   * Copia en SQLite lo que hay en MySQL (cambios hechos desde otro dispositivo o desde
   * phpMyAdmin). Las filas con cambios pendientes NO se tocan.
   */
  async reemplazarConServidor(lista: Partial<HabitoBd>[]) {
    const db = await this.abrir();
    const locales = ((await db.query('SELECT local_id, id, estado_sync FROM fh_habitos')).values ?? []) as HabitoBd[];
    const porId = new Map(locales.filter(l => l.id !== null).map(l => [Number(l.id), l]));
    const idsServidor = new Set(lista.map(h => Number(h.id)));
    const set: { statement: string; values: any[] }[] = [];

    for (const h of lista) {
      const local = porId.get(Number(h.id));
      const valores = [h.usuario_id, h.nombre, h.descripcion, h.categoria, h.meta_diaria, h.unidad, h.icono, h.color,
        h.activo ? 1 : 0, h.creado_en ?? null, h.actualizado_en ?? null];
      if (!local) {
        set.push({
          statement: `INSERT INTO fh_habitos (id, usuario_id, nombre, descripcion, categoria, meta_diaria, unidad, icono, color,
                        activo, creado_en, actualizado_en, estado_sync) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ok')`,
          values: [h.id, ...valores],
        });
      } else if (local.estado_sync === 'ok') {
        set.push({
          statement: `UPDATE fh_habitos SET usuario_id = ?, nombre = ?, descripcion = ?, categoria = ?, meta_diaria = ?,
                        unidad = ?, icono = ?, color = ?, activo = ?, creado_en = ?, actualizado_en = ? WHERE local_id = ?`,
          values: [...valores, local.local_id],
        });
      }
    }
    // Lo que ya no existe en el servidor (y no tiene cambios pendientes) se quita
    for (const l of locales) {
      if (l.id !== null && l.estado_sync === 'ok' && !idsServidor.has(Number(l.id))) {
        set.push({ statement: 'DELETE FROM fh_habitos WHERE local_id = ?', values: [l.local_id] });
      }
    }
    if (set.length) await db.executeSet(set, true);
    await this.guardarWeb();
  }

  // ======================== UTILIDADES ========================

  private async leerMeta(db: SQLiteDBConnection, clave: string): Promise<string | null> {
    const r = await db.query('SELECT valor FROM meta WHERE clave = ?', [clave]);
    return (r.values?.[0]?.valor as string) ?? null;
  }

  /** En el navegador la base vive en memoria: hay que guardarla en IndexedDB. */
  private async guardarWeb() {
    if (this.web) await this.sqlite.saveToStore(NOMBRE_BD).catch(() => undefined);
  }
}
