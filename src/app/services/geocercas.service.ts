import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { DatosService } from './datos.service';
import { nuevoId } from './utiles';
import { Geocerca, Nodo, validar } from './geocercas-geo';

/**
 * Guarda las geocercas de la usuaria. Se guardan como un registro "global" de
 * tipo `geocercas` en DatosService: funcionan sin internet y se sincronizan con
 * sync.php igual que los hábitos.
 */
@Injectable({ providedIn: 'root' })
export class GeocercasService {
  readonly lista$ = new BehaviorSubject<Geocerca[]>([]);

  constructor(private datos: DatosService) {
    this.recargar();
    // Si llegan cambios del servidor (otro dispositivo), se vuelve a leer
    this.datos.cambios$.subscribe(() => this.recargar());
  }

  get lista() { return this.lista$.value; }
  get activas() { return this.lista.filter(g => g.activa); }

  recargar() {
    this.lista$.next(this.datos.geocercas<Geocerca>());
  }

  /** Crea o actualiza. Devuelve el error de validación, o null si se guardó. */
  guardar(datos: { id?: string; nombre: string; color: string; nodos: Nodo[] }): string | null {
    const error = validar(datos.nombre, datos.color, datos.nodos);
    if (error) return error;
    const ahora = Date.now();
    const nodos = datos.nodos.map(n => ({ lat: Number(n.lat.toFixed(6)), lng: Number(n.lng.toFixed(6)) }));
    const existente = datos.id ? this.lista.find(g => g.id === datos.id) : undefined;
    const lista = existente
      ? this.lista.map(g => g.id === datos.id ? { ...g, nombre: datos.nombre.trim(), color: datos.color, nodos, actualizada: ahora } : g)
      : [...this.lista, { id: nuevoId(), nombre: datos.nombre.trim(), color: datos.color, nodos, activa: true, creada: ahora, actualizada: ahora }];
    this.persistir(lista);
    return null;
  }

  /** Activar = visible en el mapa y usada por las reglas de contexto. */
  alternar(id: string, activa: boolean) {
    this.persistir(this.lista.map(g => g.id === id ? { ...g, activa, actualizada: Date.now() } : g));
  }

  eliminar(id: string) {
    this.persistir(this.lista.filter(g => g.id !== id));
  }

  private persistir(lista: Geocerca[]) {
    this.datos.guardarGeocercas(lista);
    this.lista$.next(lista);
  }
}
