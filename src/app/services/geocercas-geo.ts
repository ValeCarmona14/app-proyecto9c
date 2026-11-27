/**
 * Geometría de las geocercas. Sin Angular ni Leaflet: se prueba sola
 * (pruebas/geocercas.test.ts).
 *
 * Una geocerca es un polígono cerrado: una lista de nodos (lat, lng) conectados
 * en orden, y el último se une con el primero.
 */

export interface Nodo { lat: number; lng: number; }

export interface Geocerca {
  id: string;
  nombre: string;        // etiqueta que se ve sobre el mapa
  color: string;         // #RRGGBB
  nodos: Nodo[];         // mínimo 3
  activa: boolean;       // visible en el mapa y usada por las reglas de contexto
  creada: number;
  actualizada: number;
}

export const MIN_NODOS = 3;

/** Colores sugeridos en el panel (la usuaria también puede elegir cualquiera). */
export const PALETA = ['#610f7f', '#e4572e', '#2a9d8f', '#3a86ff', '#f4a261', '#d62868', '#43aa8b', '#6d597a'];

/**
 * ¿El punto está dentro del polígono? Algoritmo del rayo (ray casting):
 * se traza una línea horizontal desde el punto y se cuentan los cruces con
 * los lados; un número impar de cruces = adentro.
 */
export function contiene(p: Nodo, nodos: Nodo[]): boolean {
  if (nodos.length < MIN_NODOS) return false;
  let dentro = false;
  for (let i = 0, j = nodos.length - 1; i < nodos.length; j = i++) {
    const a = nodos[i], b = nodos[j];
    const cruza = (a.lat > p.lat) !== (b.lat > p.lat) &&
      p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng;
    if (cruza) dentro = !dentro;
  }
  return dentro;
}

/** Convierte a metros (proyección plana alrededor del primer nodo: exacta para cercas pequeñas). */
function aMetros(nodos: Nodo[]): { x: number; y: number }[] {
  const R = 6371000, rad = Math.PI / 180;
  const lat0 = nodos[0]?.lat ?? 0;
  return nodos.map(n => ({ x: n.lng * rad * R * Math.cos(lat0 * rad), y: n.lat * rad * R }));
}

/** Área en m² (fórmula del zapato / shoelace). */
export function area(nodos: Nodo[]): number {
  if (nodos.length < MIN_NODOS) return 0;
  const m = aMetros(nodos);
  let suma = 0;
  for (let i = 0; i < m.length; i++) {
    const a = m[i], b = m[(i + 1) % m.length];
    suma += a.x * b.y - b.x * a.y;
  }
  return Math.abs(suma) / 2;
}

/** Perímetro en metros (suma de los lados, cerrando el polígono). */
export function perimetro(nodos: Nodo[]): number {
  if (nodos.length < 2) return 0;
  const m = aMetros(nodos);
  let total = 0;
  const lados = nodos.length >= MIN_NODOS ? m.length : m.length - 1;
  for (let i = 0; i < lados; i++) {
    const a = m[i], b = m[(i + 1) % m.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/** Centro aproximado (promedio de los nodos), donde va la etiqueta. */
export function centro(nodos: Nodo[]): Nodo {
  const n = nodos.length || 1;
  return { lat: nodos.reduce((s, p) => s + p.lat, 0) / n, lng: nodos.reduce((s, p) => s + p.lng, 0) / n };
}

/** Geocercas activas que contienen el punto (la primera de la lista es la que cuenta). */
export function geocercasQueContienen(p: Nodo, lista: Geocerca[]): Geocerca[] {
  return lista.filter(g => g.activa && contiene(p, g.nodos));
}

export function textoArea(m2: number): string {
  return m2 >= 10000 ? `${(m2 / 10000).toFixed(2)} ha` : `${Math.round(m2).toLocaleString('es-MX')} m²`;
}

export function textoLongitud(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

/** Valida los datos antes de guardar. Devuelve el error o null. */
export function validar(nombre: string, color: string, nodos: Nodo[]): string | null {
  if (!nombre.trim()) return 'Ponle una etiqueta a la geocerca.';
  if (nombre.trim().length > 40) return 'La etiqueta admite máximo 40 caracteres.';
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return 'Elige un color válido.';
  if (nodos.length < MIN_NODOS) return `Una geocerca necesita al menos ${MIN_NODOS} nodos.`;
  return null;
}
