/**
 * Reglas de contexto de FitHábitos.
 *
 * Este archivo NO depende de Angular ni de Capacitor: recibe el contexto y
 * devuelve la decisión. Por eso se puede probar solo (pruebas/reglas.test.ts).
 *
 * Variables de contexto:
 *   1. zona  → ¿estás a menos de 150 m de uno de tus lugares de entreno?
 *   2. red   → ¿hay conexión a internet?
 *   3. hora  → de día o de noche (noche = de 21:00 a 5:59)
 *
 * Las reglas se revisan EN ORDEN y gana la primera que se cumple.
 * Si ninguna se cumple, la app queda en "modo normal".
 */

export type Zona = 'en-zona' | 'fuera' | 'desconocida';
export type Red = 'en-linea' | 'sin-conexion';
export type Franja = 'dia' | 'noche';
export type Modo = 'gimnasio-en-linea' | 'gimnasio-sin-conexion' | 'descanso' | 'normal';

export interface Contexto {
  zona: Zona;
  /** Nombre del lugar de entreno más cercano (si hay alguno guardado). */
  lugar: string | null;
  /** Metros al lugar de entreno más cercano (null si no se conoce la ubicación). */
  distancia: number | null;
  red: Red;
  /** Hora del día, 0 a 23. */
  hora: number;
}

/** Lo que la app habilita o deshabilita según el modo. */
export interface Funciones {
  checkIn: boolean;              // botón "Hacer check-in" en el lugar de entreno
  checkInInmediato: boolean;     // el check-in se sube al servidor en ese momento
  accesoRapidoEntreno: boolean;  // atajos al contador de pasos y al temporizador
  mapa: boolean;                 // el mapa necesita internet para dibujar el fondo
  sonidos: boolean;              // sonidos del temporizador y de los logros
  sugerirDiario: boolean;        // invitación a escribir el diario del día
}

export interface Regla {
  id: 'R1' | 'R2' | 'R3';
  nombre: string;
  /** La condición escrita en palabras (se muestra en la pantalla y en el diagrama). */
  condicion: string;
  modo: Modo;
  cumple: (c: Contexto) => boolean;
  funciones: Partial<Funciones>;
  mensaje: (c: Contexto) => string;
}

export interface Decision {
  modo: Modo;
  /** La regla que ganó (null = modo normal). */
  regla: Regla | null;
  funciones: Funciones;
  mensaje: string;
  /** Resultado de cada regla, para mostrar en pantalla cuáles se cumplieron. */
  evaluacion: { id: Regla['id']; cumple: boolean }[];
}

/** A partir de qué distancia (en metros) se considera que estás "en la zona". */
export const RADIO_ZONA_M = 150;
export const HORA_NOCHE = 21;   // desde las 21:00…
export const HORA_DIA = 6;      // …hasta las 5:59

export function franja(hora: number): Franja {
  return hora >= HORA_NOCHE || hora < HORA_DIA ? 'noche' : 'dia';
}

export function zonaPorDistancia(distancia: number | null): Zona {
  if (distancia === null) return 'desconocida';
  return distancia <= RADIO_ZONA_M ? 'en-zona' : 'fuera';
}

/** "850 m" o "3.2 km". */
export function textoDistancia(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

const nombreLugar = (c: Contexto) => c.lugar || 'tu lugar de entreno';

export const REGLAS: Regla[] = [
  {
    id: 'R1',
    nombre: 'Modo gimnasio en línea',
    condicion: 'Estás en tu zona de entreno Y hay conexión',
    modo: 'gimnasio-en-linea',
    cumple: c => c.zona === 'en-zona' && c.red === 'en-linea',
    funciones: { checkIn: true, checkInInmediato: true, accesoRapidoEntreno: true, mapa: true },
    mensaje: c => `Estás en ${nombreLugar(c)}. Haz check-in y se guarda en el servidor al instante.`,
  },
  {
    id: 'R2',
    nombre: 'Modo gimnasio sin conexión',
    condicion: 'Estás en tu zona de entreno Y NO hay conexión',
    modo: 'gimnasio-sin-conexion',
    cumple: c => c.zona === 'en-zona' && c.red === 'sin-conexion',
    funciones: { checkIn: true, checkInInmediato: false, accesoRapidoEntreno: true, mapa: false },
    mensaje: c => `Estás en ${nombreLugar(c)} sin internet. El check-in se guarda en el teléfono y se sube al volver la conexión.`,
  },
  {
    id: 'R3',
    nombre: 'Modo descanso',
    condicion: 'Es de noche (21:00 a 5:59) Y NO estás en tu zona de entreno',
    modo: 'descanso',
    cumple: c => franja(c.hora) === 'noche' && c.zona !== 'en-zona',
    funciones: { sonidos: false, sugerirDiario: true },
    mensaje: () => 'Ya es de noche: los sonidos quedan en silencio y te sugerimos escribir tu diario antes de dormir.',
  },
];

/** Funciones del modo normal (cuando ninguna regla se cumple). */
function funcionesBase(c: Contexto): Funciones {
  return {
    checkIn: false,
    checkInInmediato: false,
    accesoRapidoEntreno: false,
    mapa: c.red === 'en-linea',
    sonidos: true,
    sugerirDiario: false,
  };
}

function mensajeNormal(c: Contexto): string {
  if (c.red === 'sin-conexion') return 'Sin conexión: la app sigue funcionando con tus datos guardados.';
  if (c.distancia !== null && c.lugar) return `Tu lugar de entreno más cercano (${c.lugar}) está a ${textoDistancia(c.distancia)}.`;
  if (c.zona === 'desconocida') return 'Activa la ubicación para que la app sepa si estás en tu zona de entreno.';
  return 'Todo en orden. Guarda dónde entrenas en "Lugares" para activar el modo gimnasio.';
}

/** Revisa las reglas en orden y devuelve la decisión. */
export function decidir(c: Contexto): Decision {
  const evaluacion = REGLAS.map(r => ({ id: r.id, cumple: r.cumple(c) }));
  const regla = REGLAS.find(r => r.cumple(c)) ?? null;
  const base = funcionesBase(c);
  if (!regla) {
    return { modo: 'normal', regla: null, funciones: base, mensaje: mensajeNormal(c), evaluacion };
  }
  return { modo: regla.modo, regla, funciones: { ...base, ...regla.funciones }, mensaje: regla.mensaje(c), evaluacion };
}
