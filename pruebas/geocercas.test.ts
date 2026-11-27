// Pruebas de la geometría de geocercas.  node --test pruebas/geocercas.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { area, contiene, geocercasQueContienen, perimetro, validar, type Geocerca } from '../src/app/services/geocercas-geo.ts';

// Cuadrado de ~100 m × ~100 m alrededor de un gimnasio en CDMX
const gym = [
  { lat: 19.4320, lng: -99.1337 },
  { lat: 19.4320, lng: -99.13275 },
  { lat: 19.4329, lng: -99.13275 },
  { lat: 19.4329, lng: -99.1337 },
];

test('un punto en el centro está dentro', () => {
  assert.equal(contiene({ lat: 19.43245, lng: -99.1332 }, gym), true);
});

test('un punto a 2 km está fuera', () => {
  assert.equal(contiene({ lat: 19.45, lng: -99.1332 }, gym), false);
});

test('funciona con polígonos cóncavos (forma de L)', () => {
  const L = [
    { lat: 0, lng: 0 }, { lat: 0, lng: 2 }, { lat: 1, lng: 2 },
    { lat: 1, lng: 1 }, { lat: 2, lng: 1 }, { lat: 2, lng: 0 },
  ];
  assert.equal(contiene({ lat: 0.5, lng: 1.5 }, L), true);   // en el brazo de abajo
  assert.equal(contiene({ lat: 1.5, lng: 1.5 }, L), false);  // en el hueco de la L
});

test('menos de 3 nodos no forma geocerca', () => {
  assert.equal(contiene({ lat: 19.4324, lng: -99.1332 }, gym.slice(0, 2)), false);
  assert.equal(validar('Gym', '#610f7f', gym.slice(0, 2)), 'Una geocerca necesita al menos 3 nodos.');
});

test('área y perímetro del cuadrado de ~100 m', () => {
  const a = area(gym), p = perimetro(gym);
  assert.ok(a > 9000 && a < 11000, `área ${a}`);      // ≈ 10,000 m²
  assert.ok(p > 380 && p < 420, `perímetro ${p}`);    // ≈ 400 m
});

test('solo cuentan las geocercas activas', () => {
  const g = (activa: boolean): Geocerca => ({ id: 'x', nombre: 'Gym', color: '#610f7f', nodos: gym, activa, creada: 0, actualizada: 0 });
  const p = { lat: 19.43245, lng: -99.1332 };
  assert.equal(geocercasQueContienen(p, [g(true)]).length, 1);
  assert.equal(geocercasQueContienen(p, [g(false)]).length, 0);
});

test('validación de etiqueta y color', () => {
  assert.equal(validar('  ', '#610f7f', gym), 'Ponle una etiqueta a la geocerca.');
  assert.equal(validar('Gym', 'morado', gym), 'Elige un color válido.');
  assert.equal(validar('Gym', '#610f7f', gym), null);
});
