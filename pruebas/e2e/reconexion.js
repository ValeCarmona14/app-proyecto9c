const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  const c = await b.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 2,
    geolocation: { latitude: 19.4326, longitude: -99.1332, accuracy: 12 }, permissions: ['geolocation'] });
  const tile = fs.readFileSync('tile.png');
  await c.route(/tile\.openstreetmap\.org/, r => r.fulfill({ body: tile, contentType: 'image/png' }));
  // sync.php simulado: guarda lo que la app envía y responde como el servidor real
  const subidas = [];
  await c.route(/sync\.php/, r => { const body = r.request().postDataJSON(); subidas.push(body);
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, ahora: Date.now(), registros: [] }) }); });
  await c.route(/fithabitos_api|perfil\.php/, r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, data: [] }) }));
  await c.addInitScript(() => { if (!localStorage.getItem('usuario')) localStorage.setItem('usuario', JSON.stringify({ id: 7, nombre: 'Vale', fname: 'Vale', email: 'vale@demo.com' })); });
  const p = await c.newPage();
  const errores = []; p.on('pageerror', e => errores.push(e.message));
  const aviso = async () => (await p.locator('app-aviso-conexion').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  const pendientes = () => p.evaluate(() => { let n = 0; for (const k of Object.keys(localStorage)) { try { const v = JSON.parse(localStorage[k]);
    if (v && typeof v === 'object') for (const r of Object.values(v)) if (r && r.pendiente === true && r.tipo) n++; } catch {} } return n; });

  await p.goto('http://localhost:8123/geocercas'); await p.waitForTimeout(3000);
  console.log('1 en línea · pendientes:', await pendientes());

  await c.setOffline(true); await p.waitForTimeout(1200);
  console.log('2 sin internet → aviso:', JSON.stringify(await aviso()));
  // crear una geocerca desde la pantalla, sin internet
  await p.getByRole('button', { name: /Nueva geocerca/ }).click(); await p.waitForTimeout(600);
  const tocar = async (dx, dy) => { await p.locator('.mapa').evaluate(el => el.scrollIntoView({ block: 'center' })); await p.waitForTimeout(250);
    const k = await p.locator('.mapa').boundingBox(); await p.mouse.click(k.x + k.width / 2 + dx, k.y + k.height / 2 + dy); await p.waitForTimeout(350); };
  await tocar(-70, -60); await tocar(70, -60); await tocar(70, 60); await tocar(-70, 60);
  await p.fill('.campo input:not([type=color])', 'Creada sin internet');
  await p.getByRole('button', { name: /Guardar geocerca/ }).click(); await p.waitForTimeout(800);
  console.log('3 geocerca guardada offline · pendientes:', await pendientes(), '· subidas a sync.php hasta ahora:', subidas.length);
  await p.screenshot({ path: 'shots7/1-guardado-sin-conexion.png' });

  await c.setOffline(false); await p.waitForTimeout(4500);
  const conDatos = subidas.find(x => x.registros && x.registros.length);
  const llego = !!conDatos && JSON.stringify(conDatos).includes('Creada sin internet');
  console.log('4 vuelve internet → aviso:', JSON.stringify(await aviso()));
  console.log('  sync.php recibió', subidas.length, 'envío(s); tipos:', conDatos ? conDatos.registros.map(r => r.tipo) : [], '· incluye la geocerca:', llego);
  console.log('  pendientes después:', await pendientes());
  await p.screenshot({ path: 'shots7/2-reconectado-sincronizado.png' });
  console.log('errores de página:', errores.length);
  await b.close();
})();
