const { chromium } = require('playwright');
const fs = require('fs');
const RUTAS = ['inicio', 'progreso', 'perfil', 'editar-foto', 'habitos', 'lugares', 'base-local', 'movimiento', 'contexto', 'geocercas', 'origen-datos'];
const ignorar = /Failed to load resource|net::ERR|ERR_CONNECTION|tab1_api|fithabitos_api|:4000|wasm streaming|ArrayBuffer/;
(async () => {
  const b = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  const c = await b.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 1, geolocation: { latitude: 19.4326, longitude: -99.1332, accuracy: 15 }, permissions: ['geolocation'] });
  const tile = fs.readFileSync('tile.png');
  await c.route(/tile\.openstreetmap\.org/, r => r.fulfill({ body: tile, contentType: 'image/png' }));
  const resultados = [];

  // 1) Sin sesión: debe mandar al login
  {
    const p = await c.newPage(); const errores = [];
    p.on('pageerror', e => errores.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !ignorar.test(m.text())) errores.push(m.text().slice(0, 160)); });
    await p.goto('http://localhost:8123/inicio'); await p.waitForTimeout(2500);
    resultados.push({ prueba: 'Sin sesión → /inicio redirige a login', url: new URL(p.url()).pathname, errores });
    await p.screenshot({ path: 'shots6/login.png' }); await p.close();
  }
  await c.addInitScript(() => localStorage.setItem('usuario', JSON.stringify({ id: 7, nombre: 'Vale', fname: 'Vale', email: 'vale@demo.com' })));
  for (const r of RUTAS) {
    const p = await c.newPage(); const errores = [];
    p.on('pageerror', e => errores.push('PAGEERR ' + e.message.slice(0, 200)));
    p.on('console', m => { if (m.type() === 'error' && !ignorar.test(m.text())) errores.push(m.text().slice(0, 200)); });
    const t0 = Date.now();
    await p.goto('http://localhost:8123/' + r); await p.waitForTimeout(2800);
    const pag = p.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)'); const titulo = (await pag.locator('h1, ion-title').count()) ? await pag.locator('h1, ion-title').first().innerText() : '(sin título)';
    const ancho = await p.evaluate(async () => { const c = document.querySelector('ion-router-outlet > .ion-page:not(.ion-page-hidden) ion-content'); if (!c) return null; const el = await c.getScrollElement(); return el.scrollWidth - el.clientWidth; });
    resultados.push({ prueba: '/' + r, url: new URL(p.url()).pathname, titulo: titulo.replace(/\s+/g, ' ').slice(0, 30), desbordeHorizontal: ancho, ms: Date.now() - t0, errores });
    await p.screenshot({ path: `shots6/${r}.png` }); await p.close();
  }
  // 3) Ruta inexistente
  { const p = await c.newPage(); await p.goto('http://localhost:8123/no-existe'); await p.waitForTimeout(2000); resultados.push({ prueba: 'Ruta inexistente', url: new URL(p.url()).pathname, errores: [] }); await p.close(); }
  // 4) Sin internet: inicio sigue funcionando
  { const p = await c.newPage(); const errores = []; p.on('pageerror', e => errores.push(e.message));
    await p.goto('http://localhost:8123/inicio'); await p.waitForTimeout(2500); await c.setOffline(true); await p.waitForTimeout(1500);
    const aviso = await p.locator('app-aviso-conexion').innerText().catch(() => ''); const ctx = await p.locator('.aviso-contexto').innerText().catch(() => '');
    resultados.push({ prueba: 'Inicio sin internet', aviso: aviso.replace(/\s+/g, ' ').slice(0, 60), contexto: ctx.replace(/\s+/g, ' ').slice(0, 70), errores });
    await p.screenshot({ path: 'shots6/inicio-offline.png' }); await c.setOffline(false); await p.close(); }
  console.log(JSON.stringify(resultados, null, 1));
  await b.close();
})();
