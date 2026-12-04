const { chromium } = require('playwright');
const fs = require('fs');
const YO = { latitude: 19.432608, longitude: -99.133209, accuracy: 12 };
(async () => {
  const b = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  const c = await b.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 2, geolocation: YO, permissions: ['geolocation'], timezoneId: 'America/Mexico_City' });
  const tile = fs.readFileSync('tile.png');
  await c.route(/tile\.openstreetmap\.org/, r => r.fulfill({ body: tile, contentType: 'image/png' }));
  await c.addInitScript(() => localStorage.setItem('usuario', JSON.stringify({ id: 7, nombre: 'Vale', fname: 'Vale' })));
  const p = await c.newPage();
  await p.clock.setFixedTime(new Date('2026-11-23T18:00:00-06:00'));
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  const estado = async () => (await p.locator('.estado').innerText()).replace(/\s+/g, ' ');
  const poligonos = () => p.locator('.mapa path.leaflet-interactive').count();
  // Toca el mapa a (dx, dy) píxeles del centro, recalculando su posición cada vez
  const tocar = async (dx, dy) => {
    await p.locator('.mapa').evaluate(el => el.scrollIntoView({ block: 'center' })); await p.waitForTimeout(250);
    const k = await p.locator('.mapa').boundingBox();
    const x = k.x + k.width / 2 + dx, y = k.y + k.height / 2 + dy;
    const el = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + '.' + String(e.className.baseVal ?? e.className).slice(0, 40); }, [x, y]);
    await p.mouse.click(x, y); await p.waitForTimeout(350);

  };

  await p.goto('http://localhost:8123/geocercas'); await p.waitForTimeout(3000);
  console.log('1 inicio →', await estado());
  await p.screenshot({ path: 'shots5/01-mapa-ubicacion.png' });

  // Dibujar "Gimnasio" alrededor de la ubicación: 4 nodos tocando el mapa
  await p.getByRole('button', { name: /Nueva geocerca/ }).click(); await p.waitForTimeout(600);
  for (const [dx, dy] of [[-90, -70], [90, -80], [100, 70], [-80, 80]]) await tocar(dx, dy);
  await p.fill('.campo input:not([type=color])', 'Gimnasio');
  await p.locator('.colores .color').nth(2).click();
  console.log('2 medidas →', (await p.locator('.medidas').innerText()).replace(/\s+/g, ' '));
  await p.locator('.mapa-caja').scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'shots5/02-dibujando.png' });
  await p.getByRole('button', { name: /Guardar geocerca/ }).click(); await p.waitForTimeout(800);
  console.log('3 tras guardar →', await estado(), '| polígonos:', await poligonos());

  // Validación: intentar guardar con 2 nodos
  await p.getByRole('button', { name: /Nueva geocerca/ }).click(); await p.waitForTimeout(400);
  await tocar(105, -190); await tocar(160, -190);
  await p.fill('.campo input:not([type=color])', 'Parque');
  await p.getByRole('button', { name: /Guardar geocerca/ }).click(); await p.waitForTimeout(400);
  console.log('4 validación →', await p.locator('.error').innerText());
  await tocar(140, -125);
  console.log('4b nodos →', (await p.locator('.medidas').innerText()).replace(/\s+/g, ' '));
  await p.screenshot({ path: 'shots5/debug.png' });
  await p.locator('.colores .color').nth(1).click();
  await p.getByRole('button', { name: /Guardar geocerca/ }).click(); await p.waitForTimeout(800);
  console.log('4c error →', await p.locator('.error').innerText().catch(() => 'ninguno'));
  console.log('5 lista →', (await p.locator('.lista').innerText()).replace(/\s+/g, ' '), '| polígonos:', await poligonos());
  await p.locator('.mapa-caja').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await p.screenshot({ path: 'shots5/03-dos-geocercas.png' });
  await p.locator('.lista').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await p.screenshot({ path: 'shots5/04-lista.png' });

  // Desactivar Gimnasio
  await p.locator('.lista li', { hasText: 'Gimnasio' }).locator('.interruptor').click(); await p.waitForTimeout(600);
  console.log('6 Gimnasio desactivada →', await estado(), '| polígonos:', await poligonos());
  await p.locator('.mapa-caja').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await p.screenshot({ path: 'shots5/05-gimnasio-desactivada.png' });

  // Reglas de contexto: con Gimnasio desactivada y luego activada
  await p.goto('http://localhost:8123/contexto'); await p.waitForTimeout(2500);
  console.log('7 contexto (Gimnasio off) →', (await p.locator('.modo strong').innerText()), '|', (await p.locator('.variables .var').first().innerText()).replace(/\s+/g, ' '));
  await p.goto('http://localhost:8123/geocercas'); await p.waitForTimeout(2500);
  await p.locator('.lista li', { hasText: 'Gimnasio' }).locator('.interruptor').click(); await p.waitForTimeout(500);
  await p.goto('http://localhost:8123/contexto'); await p.waitForTimeout(2500);
  console.log('8 contexto (Gimnasio on) →', (await p.locator('.modo strong').innerText()), '|', (await p.locator('.variables .var').first().innerText()).replace(/\s+/g, ' '));
  await p.screenshot({ path: 'shots5/06-contexto-geocerca.png' });

  const datos = await p.evaluate(() => JSON.parse(localStorage.getItem('fh_datos_7'))['global|geocercas']);
  console.log('9 guardado →', JSON.stringify({ tipo: datos.tipo, fecha: datos.fecha, pendiente: datos.pendiente, geocercas: datos.contenido.map(g => ({ nombre: g.nombre, color: g.color, nodos: g.nodos.length, activa: g.activa })) }));
  await b.close();
})();
