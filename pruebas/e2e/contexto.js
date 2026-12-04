const { chromium } = require('playwright');
const GYM = { latitude: 19.432608, longitude: -99.133209 };
const CERCA = { latitude: 19.43290, longitude: -99.13340, accuracy: 15 };   // ~40 m del gym
const CASA = { latitude: 19.4125, longitude: -99.1450, accuracy: 15 };     // ~2.5 km del gym
const fecha = (h) => new Date(`2026-11-22T${String(h).padStart(2, '0')}:00:00-06:00`);

(async () => {
  const b = await chromium.launch({ ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) });
  const salida = [];
  async function escenario(nombre, { geo, hora, offline }, archivo, extra) {
    const c = await b.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 2, geolocation: geo, permissions: ['geolocation'], timezoneId: 'America/Mexico_City' });
    await c.addInitScript(({ g }) => {
      localStorage.setItem('usuario', JSON.stringify({ id: 7, nombre: 'Vale', fname: 'Vale' }));
      if (!localStorage.getItem('fh_datos_7')) localStorage.setItem('fh_datos_7', JSON.stringify({
        '2026-11-18|ubicacion': { fecha: '2026-11-18', tipo: 'ubicacion', contenido: [{ id: 'g1', lat: g.latitude, lng: g.longitude, precision: 12, hora: 1794000000000, nota: 'Gym Sport City' }], actualizado: 1, pendiente: false },
      }));
    }, { g: GYM });
    const p = await c.newPage();
    await p.clock.setFixedTime(fecha(hora));
    p.on('pageerror', e => console.log('PAGEERR', e.message));
    await p.goto('http://localhost:8123/contexto'); await p.waitForTimeout(2500);
    if (offline) { await c.setOffline(true); await p.waitForTimeout(1200); }
    const modo = (await p.locator('.modo').innerText()).replace(/\s+/g, ' ');
    const vars = (await p.locator('.variables').innerText()).replace(/\s+/g, ' ');
    const reglas = (await p.locator('.reglas').innerText()).replace(/\s+/g, ' ');
    const funciones = (await p.locator('.funciones li.si span').allInnerTexts()).join(' | ');
    salida.push({ nombre, modo, vars, reglas, funciones });
    await p.screenshot({ path: `shots4/${archivo}.png` });
    if (extra) await extra(p, c);
    await c.close();
  }

  await escenario('E1 en el gym con internet, 18:00', { geo: CERCA, hora: 18 }, '01-gym-en-linea', async (p) => {
    await p.getByRole('button', { name: /Hacer check-in/ }).click(); await p.waitForTimeout(900);
    const datos = await p.evaluate(() => JSON.parse(localStorage.getItem('fh_datos_7')));
    console.log('E1 check-in →', JSON.stringify(Object.values(datos).filter(r => r.tipo === 'ubicacion' && r.fecha === '2026-11-22').map(r => ({ nota: r.contenido[0].nota, pendiente: r.pendiente }))));
    await p.goto('http://localhost:8123/inicio'); await p.waitForTimeout(2500);
    await p.screenshot({ path: 'shots4/05-inicio-gym.png' });
  });
  await escenario('E2 en el gym sin internet, 18:00', { geo: CERCA, hora: 18, offline: true }, '02-gym-sin-conexion', async (p) => {
    await p.getByRole('button', { name: /Hacer check-in/ }).click(); await p.waitForTimeout(900);
    console.log('E2 toast →', await p.locator('ion-toast').evaluate(t => t.message).catch(() => '?'));
  });
  await escenario('E3 en casa a las 22:00', { geo: CASA, hora: 22 }, '03-casa-noche', async (p) => {
    await p.goto('http://localhost:8123/inicio'); await p.waitForTimeout(2500);
    await p.screenshot({ path: 'shots4/06-inicio-noche.png' });
  });
  await escenario('E4 en casa a las 12:00', { geo: CASA, hora: 12 }, '04-casa-dia');

  for (const s of salida) console.log(`\n## ${s.nombre}\nMODO: ${s.modo}\nVARIABLES: ${s.vars}\nREGLAS: ${s.reglas}\nHABILITADO: ${s.funciones}`);
  await b.close();
})();
