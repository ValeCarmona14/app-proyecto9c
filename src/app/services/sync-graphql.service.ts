import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { BehaviorSubject } from 'rxjs';
import { BdLocalService, HabitoBd } from './bd-local.service';
import { ServidorService } from './servidor.service';

/**
 *  - 'en-linea'     hay red y el servidor GraphQL responde
 *  - 'sin-servidor' hay red, pero el servidor GraphQL no contesta (apagado, IP mal…)
 *  - 'sin-internet' el teléfono no tiene red
 */
export type EstadoRed = 'en-linea' | 'sin-servidor' | 'sin-internet';

const CLAVE_PUERTO = 'fh_puerto_graphql';
const CAMPOS = 'id usuario_id nombre descripcion categoria meta_diaria unidad icono color activo creado_en actualizado_en';

/**
 * Indicador de red + sincronización con el servidor GraphQL (Node.js).
 *
 * 1. Escucha la red con @capacitor/network (cambia solo al activar/desactivar wifi o datos).
 * 2. Cuando hay red hace un "ping" al servidor GraphQL para saber si de verdad responde.
 * 3. Al volver la conexión sube a MySQL los cambios que se hicieron sin internet
 *    (mutación `sincronizar`) y luego baja la lista actualizada (`todosLosHabitos`).
 */
@Injectable({ providedIn: 'root' })
export class SyncGraphqlService {
  readonly estado$ = new BehaviorSubject<EstadoRed>('sin-internet');
  readonly tipoRed$ = new BehaviorSubject<string>('');
  readonly sincronizando$ = new BehaviorSubject<boolean>(false);
  readonly pendientes$ = new BehaviorSubject<number>(0);
  readonly ultimaSync$ = new BehaviorSubject<Date | null>(null);
  /** Avisa a la pantalla que cambió la base local (para recargar la tabla). */
  readonly cambios$ = new BehaviorSubject<number>(0);
  ultimoError: string | null = null;

  private iniciado = false;
  private reintento?: ReturnType<typeof setInterval>;
  private readonly dispositivo = `${Capacitor.getPlatform()} · ${navigator.userAgent.match(/\(([^)]+)\)/)?.[1]?.split(';')[0] ?? 'navegador'}`;

  constructor(private bd: BdLocalService, private servidor: ServidorService) {}

  /** Arranca el indicador de red (se llama al abrir la pantalla). */
  async iniciar() {
    if (this.iniciado) return;
    this.iniciado = true;
    const status = await Network.getStatus();
    this.tipoRed$.next(status.connectionType);
    await this.alCambiarRed(status.connected);
    Network.addListener('networkStatusChange', s => {
      this.tipoRed$.next(s.connectionType);
      this.alCambiarRed(s.connected);
    });
    // Mientras haya red pero el servidor no conteste, reintentamos cada 15 s
    this.reintento = setInterval(() => {
      if (this.estado$.value === 'sin-servidor') this.verificar().then(ok => { if (ok) this.sincronizar(); });
    }, 15000);
    this.actualizarPendientes();
  }

  private async alCambiarRed(conectado: boolean) {
    if (!conectado) {
      this.estado$.next('sin-internet');
      return;
    }
    if (await this.verificar()) await this.sincronizar();
  }

  // ======================== SERVIDOR ========================

  get puerto(): number {
    return Number(localStorage.getItem(CLAVE_PUERTO)) || 4000;
  }
  set puerto(p: number) {
    localStorage.setItem(CLAVE_PUERTO, String(p));
  }

  /** http://<IP de "Origen de datos">:4000/graphql */
  async url(): Promise<string> {
    const c = await this.servidor.conexion();
    return `${c.protocolo}://${c.ip}:${this.puerto}/graphql`;
  }

  /** Manda una consulta GraphQL (POST con JSON). */
  async gql<T>(query: string, variables: Record<string, unknown> = {}, ms = 8000): Promise<T> {
    const control = new AbortController();
    const t = setTimeout(() => control.abort(), ms);
    try {
      const resp = await fetch(await this.url(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: control.signal,
      });
      const json = await resp.json();
      if (json.errors?.length) throw new Error(json.errors[0].message);
      return json.data as T;
    } finally {
      clearTimeout(t);
    }
  }

  /** ¿El servidor GraphQL (y su MySQL) responde? */
  async verificar(): Promise<boolean> {
    const red = await Network.getStatus();
    if (!red.connected) {
      this.estado$.next('sin-internet');
      return false;
    }
    try {
      await this.gql<{ ping: string }>('{ ping }', {}, 4000);
      this.estado$.next('en-linea');
      this.ultimoError = null;
      return true;
    } catch (e: any) {
      this.ultimoError = e?.name === 'AbortError' ? 'El servidor GraphQL tardó demasiado en responder.' : (e?.message ?? String(e));
      this.estado$.next('sin-servidor');
      return false;
    }
  }

  // ======================== SINCRONIZACIÓN ========================

  /**
   * Sube los pendientes y baja la lista del servidor.
   * Devuelve cuántos cambios se subieron, o null si no había conexión.
   */
  async sincronizar(): Promise<number | null> {
    if (this.sincronizando$.value) return null;
    if (this.estado$.value !== 'en-linea' && !(await this.verificar())) return null;
    this.sincronizando$.next(true);
    let subidos = 0;
    try {
      const pendientes = await this.bd.pendientes();
      if (pendientes.length) {
        const operaciones = pendientes.map(h => ({
          local_id: h.local_id,
          accion: h.estado_sync === 'nuevo' ? 'CREAR' : h.estado_sync === 'editado' ? 'ACTUALIZAR' : 'ELIMINAR',
          id: h.id,
          datos: h.estado_sync === 'eliminado' ? null : this.aInput(h),
        }));
        const { sincronizar } = await this.gql<{ sincronizar: { local_id: string; ok: boolean; id: number | null; habito: any; error: string | null }[] }>(
          `mutation Sincronizar($operaciones: [OperacionInput!]!, $dispositivo: String) {
             sincronizar(operaciones: $operaciones, dispositivo: $dispositivo) { local_id ok id error habito { ${CAMPOS} } }
           }`,
          { operaciones, dispositivo: this.dispositivo }, 20000);
        for (const r of sincronizar) {
          const original = pendientes.find(p => p.local_id === r.local_id)!;
          if (r.ok) {
            await this.bd.confirmar(r.local_id, original.estado_sync, r.habito);
            subidos++;
          } else {
            await this.bd.marcarError(r.local_id, r.error ?? 'Error desconocido');
          }
        }
      }
      // Bajamos lo que hay en MySQL (por si alguien cambió algo desde otro lado)
      const { todosLosHabitos } = await this.gql<{ todosLosHabitos: Partial<HabitoBd>[] }>(
        `{ todosLosHabitos { ${CAMPOS} } }`);
      await this.bd.reemplazarConServidor(todosLosHabitos);
      this.ultimaSync$.next(new Date());
      this.ultimoError = null;
      return subidos;
    } catch (e: any) {
      this.ultimoError = e?.message ?? String(e);
      this.estado$.next('sin-servidor');
      return null;
    } finally {
      this.sincronizando$.next(false);
      await this.actualizarPendientes();
      this.cambios$.next(Date.now());
    }
  }

  /** Después de un cambio local: si hay conexión se sube enseguida. */
  async despuesDeCambio() {
    await this.actualizarPendientes();
    this.cambios$.next(Date.now());
    if (this.estado$.value === 'en-linea') this.sincronizar();
  }

  async actualizarPendientes() {
    this.pendientes$.next(await this.bd.contarPendientes().catch(() => 0));
  }

  /** Últimos movimientos de la tabla auditoria (solo con conexión). */
  async auditoria(porPagina = 6) {
    const { auditoria } = await this.gql<{ auditoria: { items: any[] } }>(
      `query ($pp: Int) { auditoria(pagina: 1, por_pagina: $pp) { items { id registro_id accion origen dispositivo fecha datos_despues datos_antes } } }`,
      { pp: porPagina });
    return auditoria.items;
  }

  private aInput(h: HabitoBd) {
    return {
      usuario_id: h.usuario_id,
      nombre: h.nombre,
      descripcion: h.descripcion,
      categoria: h.categoria,
      meta_diaria: Number(h.meta_diaria),
      unidad: h.unidad,
      icono: h.icono,
      color: h.color,
      activo: !!Number(h.activo),
    };
  }
}
