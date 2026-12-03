'use strict';
// Versión de prueba: módulo TFM (preparador) y pantalla del deportista. Datos de ejemplo solo para la prueba.
// Uso: node test/ui-tfm.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-tfm'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-ES' });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(m.text()));
  const shot = async (n, full = false) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, n + '.png'), fullPage: full }); };
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return { s: r.status, j: await r.json() }; }, [u, o]);
  const base = `http://127.0.0.1:${s.address().port}/artifact`;
  await p.goto(base); await p.waitForSelector('.tile', { timeout: 90000 });
  const pl = (await api('/players?category=senior')).j[3];
  const acc = (await api('/users', { method: 'POST', body: JSON.stringify({ player_id: pl.id }) })).j;
  await p.click('nav >> text=TFM'); await p.waitForSelector('text=Deportista'); await shot('f0-sin-configurar');
  // Ajustes
  await p.selectOption('.card select', String(pl.id)); await p.fill('input[type=date] >> nth=0', '2026-11-02');
  await p.click('.seg button:text-is("Izquierda")'); await p.fill('input[placeholder="p. ej. Reconstrucción de LCA"]', 'Reconstrucción de LCA'); await p.fill('input[type=date] >> nth=1', '2026-06-15');
  await shot('f1-ajustes', true);
  await p.click('button:has-text("Guardar ajustes")'); await p.waitForTimeout(800);
  const cfg = (await api('/tfm/config')).j; console.log('Config:', cfg.player_name, cfg.injuredSide, '· wellness', cfg.wellnessTime, cfg.wellnessDays.join(''), '· RPE', cfg.rpeTime, cfg.rpeDays.join(''));
  // Datos de ejemplo (solo prueba): sesiones, wellness y CMJ
  const ses = [['2026-11-03', 1, 'Fuerza tren inferior'], ['2026-11-05', 1, 'Pliometría básica'], ['2026-11-10', 0, 'Fuerza tren inferior'], ['2026-11-12', 1, 'Fuerza + carrera'], ['2026-11-17', 1, 'Fuerza tren inferior'], ['2026-11-19', 1, 'Pliometría'], ['2026-11-24', 1, 'Fuerza'], ['2026-11-26', 1, 'Cambios de dirección']];
  for (const [d, a, t] of ses) await api('/tfm/sessions', { method: 'POST', body: JSON.stringify({ date: d, title: t, attended: !!a, exercises: [{ name: 'Sentadilla', sets: 4, reps: '6', load: 70, rir: 2 }, { name: 'Extensión de cuádriceps', sets: 3, reps: '10', load: 25 }, { name: 'Curl femoral', sets: 3, reps: '10', load: 30, rir: 3 }] }) });
  const W = [['2026-11-03', 78], ['2026-11-05', 80], ['2026-11-12', 76], ['2026-11-17', 82], ['2026-11-19', 79], ['2026-11-24', 81], ['2026-11-26', 70]];
  for (const [d, x] of W) await api('/tfm/wellness/' + d, { method: 'PUT', body: JSON.stringify({ score: x }) });
  const C = [['2026-11-05', 31.2], ['2026-11-12', 31.8], ['2026-11-17', 32.4], ['2026-11-19', 32.0], ['2026-11-24', 32.9], ['2026-11-26', 30.4]];
  for (const [d, x] of C) await api('/tfm/tests', { method: 'POST', body: JSON.stringify({ date: d, kind: 'cmj', values: { bil: x + 1.4, bil_media: x, uni_d: x * 0.58, uni_d_media: x * 0.55, uni_i: x * 0.5, uni_i_media: x * 0.47 } }) });
  await api('/tfm/tests', { method: 'POST', body: JSON.stringify({ date: '2026-11-24', kind: 'fuerza', values: { sq_w: 80, sq_r: 6, ext_d_w: 35, ext_d_r: 10, ext_i_w: 25, ext_i_r: 12, curl_d_w: 30, curl_d_r: 10, curl_i_w: 27.5, curl_i_r: 10 } }) });
  await api('/tfm/tests', { method: 'POST', body: JSON.stringify({ date: '2026-11-24', kind: 'perimetros', values: { muslo5_d: 44, muslo5_i: 42, muslo10_d: 49, muslo10_i: 46.5, muslo15_d: 53, muslo15_i: 50, gemelo_d: 38, gemelo_i: 37, cintura: 81, cadera: 97, talla: 178, peso: 74 } }) });
  await api('/tfm/tests', { method: 'POST', body: JSON.stringify({ date: '2026-11-24', kind: 'ybt', values: { long_d: 92, long_i: 92, ant_d: 66, ant_i: 61, pm_d: 102, pm_i: 96, pl_d: 99, pl_i: 93 } }) });
  await p.reload(); await p.waitForSelector('.tile', { timeout: 60000 }); await p.click('nav >> text=TFM'); await p.waitForSelector('.tfm-kpis'); await shot('f2-sesiones');
  // Nueva sesión desde el formulario
  await p.click('button:has-text("+ Nueva sesión")'); await p.waitForSelector('.tfm-exr');
  await p.fill('.tfm-exr:not(.head) input >> nth=0', 'Sentadilla búlgara'); await p.fill('.tfm-exr:not(.head) input >> nth=1', '3'); await p.fill('.tfm-exr:not(.head) input >> nth=2', '8'); await p.fill('.tfm-exr:not(.head) input >> nth=3', '20'); await p.fill('.tfm-exr:not(.head) input >> nth=4', '2');
  await shot('f3-nueva-sesion');
  await p.click('.modal button:has-text("Guardar sesión")'); await p.waitForTimeout(700);
  console.log('Asistencia:', JSON.stringify((await api('/tfm/summary')).j.attendance));
  // Wellness
  await p.click('.seg button:text-is("Wellness")'); await p.waitForTimeout(500); await shot('f4-wellness');
  // Evaluación: movilidad desde el formulario (con LSI en vivo)
  await p.click('.seg button:text-is("Evaluación")'); await p.waitForTimeout(500);
  await p.click('button:has-text("+ Movilidad")'); await p.waitForSelector('.tfm-pairs');
  const mi = p.locator('.tfm-pairs input'); const mv = ['138', '124', '4', '12', '110', '102', '42', '38'];
  for (let i = 0; i < mv.length; i++) await mi.nth(i).fill(mv[i]);
  console.log('LSI en vivo:', (await p.locator('.tfm-lsi').allTextContents()).join(' | '));
  await shot('f5-movilidad-form');
  await p.click('.modal button:has-text("Guardar test")'); await p.waitForTimeout(700);
  await p.click('button:has-text("+ Fuerza")'); await p.waitForSelector('.tfm-pairs'); await p.locator('.tfm-singles input').nth(0).fill('85'); await p.locator('.tfm-singles input').nth(1).fill('15');
  console.log('1RM en vivo (85 kg × 15):', await p.locator('.tfm-rm').first().textContent()); await shot('f6-fuerza-form'); await p.click('.modal button:has-text("Cancelar")');
  await p.click('button:has-text("+ CMJ")'); await p.waitForSelector('.tfm-singles');
  await p.locator('.tfm-singles input').nth(0).fill('31.6'); await p.locator('.tfm-singles input').nth(1).fill('33.0');
  const ci = p.locator('.tfm-pairs input'); await ci.nth(0).fill('17.4'); await ci.nth(1).fill('18.5'); await ci.nth(2).fill('14.9'); await ci.nth(3).fill('16.2');
  console.log('LSI CMJ en vivo (media 14,9/17,4 = 85,6):', await p.locator('.tfm-lsi').first().textContent()); await shot('f6b-cmj-form');
  await p.click('.modal button:has-text("Guardar test")'); await p.waitForTimeout(700);
  const cmjCard = p.locator('.card:has(h3:text-is("CMJ"))'); await cmjCard.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await cmjCard.locator('.tfm-res').first().screenshot({ path: require('path').join(out, 'f6c-cmj-resultado.png') });
  await shot('f7-evaluacion', true);
  // Readiness
  await p.click('.seg button:text-is("Readiness")'); await p.waitForTimeout(500); await shot('f8-readiness', true);
  const rd = (await api('/tfm/readiness')).j.rows[0]; console.log('Readiness 26/11:', JSON.stringify({ w: rd.wellness, c: rd.cmj, g: rd.global }));
  // Pantalla del deportista (móvil)
  await api('/auth/logout', { method: 'POST' });
  await p.evaluate(id => window.__scpfDemo.db.prepare('UPDATE users SET must_change_pin=0 WHERE player_id=?').run(id), pl.id);
  console.log('Login deportista:', (await api('/auth/login', { method: 'POST', body: JSON.stringify({ name: acc.username, pin: acc.pin }) })).s);
  await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await p.waitForSelector('.pl-home', { timeout: 60000 }); await p.waitForTimeout(1200); await shot('p1-inicio');
  const hrefs = await p.locator('.qtile').evaluateAll(a => a.map(x => x.getAttribute('href'))); console.log('Botones:', hrefs.join(' | '));
  await p.click('.pl-nav button:has-text("Mi progreso")'); await p.waitForTimeout(1000); await shot('p2-progreso');
  await p.mouse.wheel(0, 900); await p.waitForTimeout(400); await shot('p3-progreso-tests');
  const fm = await api('/tfm/readiness'); console.log('Deportista → readiness:', fm.s);
  console.log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
