// Pruebas de las reglas de contexto.
// Ejecutar:  node --test pruebas/reglas.test.ts   (Node 22.18 o superior)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidir, franja, zonaPorDistancia, type Contexto } from '../src/app/services/reglas-contexto.ts';

const ctx = (c: Partial<Contexto>): Contexto =>
  ({ zona: 'fuera', lugar: 'Gym Sport City', distancia: 1200, red: 'en-linea', hora: 12, ...c });

test('Escenario 1: en el gimnasio con internet → R1 modo gimnasio en línea', () => {
  const d = decidir(ctx({ zona: 'en-zona', distancia: 40, red: 'en-linea', hora: 18 }));
  assert.equal(d.regla?.id, 'R1');
  assert.equal(d.modo, 'gimnasio-en-linea');
  assert.equal(d.funciones.checkIn, true);
  assert.equal(d.funciones.checkInInmediato, true);
  assert.equal(d.funciones.mapa, true);
});

test('Escenario 2: en el gimnasio sin internet → R2 modo gimnasio sin conexión', () => {
  const d = decidir(ctx({ zona: 'en-zona', distancia: 40, red: 'sin-conexion', hora: 18 }));
  assert.equal(d.regla?.id, 'R2');
  assert.equal(d.funciones.checkIn, true);
  assert.equal(d.funciones.checkInInmediato, false); // se queda pendiente
  assert.equal(d.funciones.mapa, false);             // el mapa necesita internet
});

test('Escenario 3: en casa de noche → R3 modo descanso', () => {
  const d = decidir(ctx({ zona: 'fuera', distancia: 2500, red: 'en-linea', hora: 22 }));
  assert.equal(d.regla?.id, 'R3');
  assert.equal(d.funciones.sonidos, false);
  assert.equal(d.funciones.sugerirDiario, true);
  assert.equal(d.funciones.checkIn, false);
});

test('Escenario 4: fuera de la zona de día → modo normal (ninguna regla)', () => {
  const d = decidir(ctx({ zona: 'fuera', distancia: 1200, red: 'en-linea', hora: 12 }));
  assert.equal(d.regla, null);
  assert.equal(d.modo, 'normal');
  assert.match(d.mensaje, /1\.2 km/);
});

test('Prioridad: en el gimnasio de noche gana R1 (el modo gimnasio va primero)', () => {
  const d = decidir(ctx({ zona: 'en-zona', distancia: 20, red: 'en-linea', hora: 22 }));
  assert.equal(d.regla?.id, 'R1');
  assert.deepEqual(d.evaluacion.map(e => e.cumple), [true, false, false]);
});

test('Sin permiso de ubicación (zona desconocida) de noche → R3', () => {
  const d = decidir(ctx({ zona: 'desconocida', distancia: null, red: 'sin-conexion', hora: 2 }));
  assert.equal(d.regla?.id, 'R3');
});

test('Límites de las variables', () => {
  assert.equal(zonaPorDistancia(150), 'en-zona');
  assert.equal(zonaPorDistancia(151), 'fuera');
  assert.equal(zonaPorDistancia(null), 'desconocida');
  assert.equal(franja(20), 'dia');
  assert.equal(franja(21), 'noche');
  assert.equal(franja(5), 'noche');
  assert.equal(franja(6), 'dia');
});
