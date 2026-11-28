'use strict';
// Versión de prueba: multas de wellness y media móvil del wellness (7 d / 28 d).
// Uso: node test/ui-wellness-fines.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-wf'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
const log = (...a) => console.log(...a);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-ES' })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(m.text()));
  const shot = async (n, full = true) => { await p.waitForTimeout(600); await p.screenshot({ path: path.join(out, n + '.png'), fullPage: full }); };
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return r.json(); }, [u, o]);
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  // Datos de ejemplo SOLO para la prueba: respuestas de wellness de 6 jugadores durante 5 semanas (hora de entrega variable)
  await p.waitForFunction(() => window.__scpfDemo?.db);
  const nIns = await p.evaluate(() => {
    const db = window.__scpfDemo.db;
    const pl = db.prepare("SELECT p.id FROM players p JOIN categories c ON c.id=p.category_id WHERE c.code='senior' AND p.active=1 ORDER BY p.id LIMIT 6").all();
    const keys = ['sueno', 'fatiga', 'dolor', 'estres', 'animo', 'recuperacion'], iso = t => new Date(t).toISOString().slice(0, 10);
    // cuentas de jugador de prueba (las multas solo se aplican a jugadores con cuenta en la app)
    pl.forEach(x => { if (!db.prepare('SELECT 1 FROM users WHERE player_id=?').get(x.id)) db.prepare("INSERT INTO users(username_key,display_name,pin_hash,role,player_id,active,created_at) VALUES (?,?,?,'player',?,1,'2026-11-01 00:00:00')").run('prueba ' + x.id, 'Prueba ' + x.id, 'x', x.id); });
    let n = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    pl.forEach((x, i) => { for (let k = 69; k >= 0; k--) { if (rnd() < 0.15) continue; const d = iso(Date.now() - k * 864e5);
      const drop = i === 0 && k < 7 ? 1.6 : i === 1 && k < 7 ? 0.8 : 0; // dos jugadores peor la última semana
      const sc = Object.fromEntries(keys.map(key => [key, Math.max(1, Math.min(5, Math.round(3.8 + rnd() * 1.2 - drop)))]));
      const hh = 8 + Math.floor(rnd() * 8); // entre las 8 y las 15 (UTC) → algunas tarde
      db.prepare("INSERT INTO wellness_entries(player_id,date,scores,notes,created_at) VALUES (?,?,?,?,?)").run(x.id, d, JSON.stringify(sc), 'Ejemplo', `${d} ${String(hh).padStart(2, '0')}:15:00`); n++; } });
    return n;
  });
  console.log('Respuestas de ejemplo insertadas en la prueba:', nIns);
  const fines0 = (await api('/settings')).fines; log('Multas wellness tras instalar:', JSON.stringify(fines0.wellness));
  // 1) Wellness con media móvil
  await p.click('nav >> text=Primer equipo'); await p.click('.tile:has-text("Wellness")'); await p.waitForSelector('.ck-top');
  await p.waitForTimeout(800);
  const roll = await api('/team/wellness-rolling?date=' + new Date().toISOString().slice(0, 10)); log('Jugadores con media móvil:', roll.length, 'ejemplo:', JSON.stringify(roll[0]));
  // comprobación independiente de un jugador: media de 28 días calculada desde /team/wellness
  const d = new Date().toISOString().slice(0, 10), f28 = new Date(Date.now() - 28 * 864e5).toISOString().slice(0, 10), f7 = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const all = await api(`/team/wellness?from=${f28}&to=${d}&player_id=${roll[0].player_id}`);
  const by = new Map(); for (const w of [...all].reverse()) if (w.summary.total != null) by.set(w.date, w.summary.total);
  const v = [...by.entries()], m = a => a.reduce((x, y) => x + y, 0) / a.length;
  const prev = v.filter(x => x[0] < d), a28 = m(prev.map(x => x[1])), a7 = m(v.filter(x => x[0] >= f7).map(x => x[1])); // referencia: 28 días previos (sin hoy)
  log('Comprobación independiente → 4 sem.', a28.toFixed(1), '· semana', a7.toFixed(1), '· relación', (a7 / a28).toFixed(2));
  if (Math.abs(a28 - roll[0].avg28) > 0.11 || Math.abs(a7 / a28 - roll[0].ratio) > 0.011) errs.push('Media móvil no coincide');
  // Columna «Hoy vs 4 sem.»: hoy − media de 28 días, y z = diferencia / desviación típica de esos días
  const r0 = roll[0], sd = Math.sqrt(prev.map(x => x[1]).reduce((a, x) => a + (x - a28) ** 2, 0) / (prev.length - 1));
  log('Hoy vs 4 sem. →', r0.diff, 'puntos ·', r0.z, 'DT · zona', r0.dayZone, '| independiente:', (r0.today - a28).toFixed(1), 'puntos ·', ((r0.today - a28) / sd).toFixed(2), 'DT');
  if (Math.abs(r0.today - a28 - r0.diff) > 0.11 || Math.abs((r0.today - a28) / sd - r0.z) > 0.011) errs.push('Comparación hoy vs 4 sem. no coincide');
  await shot('01-wellness-media-movil');
  // Gráfica individual del jugador con la bajada más fuerte
  const worst = [...roll].sort((a, b) => (a.z ?? 9) - (b.z ?? 9))[0];
  const hist = await api(`/team/wellness-history?player_id=${worst.player_id}&to=${d}&weeks=8`);
  const lastH = hist.series[hist.series.length - 1];
  log('Gráfica:', hist.player, '· hoy', lastH.score, '% · media', lastH.mean, '· zona óptima', lastH.lo, '–', lastH.hi, '· puntos por zona:', JSON.stringify(hist.series.filter(x => x.score != null).reduce((o, x) => (o[x.zone] = (o[x.zone] || 0) + 1, o), {})));
  await p.locator(`.ck-who-btn:has-text("${hist.player}")`).click(); await p.waitForSelector('.recharts-surface'); await p.waitForTimeout(900);
  await shot('05-grafica-wellness', false);
  await p.locator('.modal .seg button:text-is("12 sem.")').click(); await p.waitForTimeout(900); await shot('06-grafica-wellness-12sem', false);
  await p.locator('.recharts-scatter-symbol').last().hover().catch(() => {}); await p.waitForTimeout(400); await shot('07-grafica-detalle-dia', false);
  await p.keyboard.press('Escape'); await p.click('.modal button[aria-label="Cerrar"], .modal .x').catch(() => {});
  // 2) Multas: en la prueba se adelanta el inicio de las multas de wellness para ver ejemplos (en la app real empiezan mañana)
  await api('/settings/fines', { method: 'PUT', body: JSON.stringify({ value: { ...fines0, wellness: { ...fines0.wellness, startDate: '2026-11-17' } } }) });
  await p.click('nav >> text=Primer equipo'); await p.click('.tile:has-text("Multas")'); await p.waitForSelector('.fine-rule');
  const fl = await api('/team/fines'); const wl = fl.list.filter(f => f.kind === 'wellness');
  log('Multas de wellness generadas (datos de prueba):', wl.length, '·', [...new Set(wl.map(f => f.reason))].join(' | '));
  log('Días con multa de wellness:', [...new Set(wl.map(f => new Date(f.date + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long' })))].join(', '));
  await shot('02-multas', false);
  await p.click('.seg button:text-is("Wellness")'); await p.waitForTimeout(400);
  log('Filas con el filtro «Wellness»:', await p.locator('.fine-row').count(), '· todas de wellness:', (await p.locator('.fine-row .fine-ty').allTextContents()).every(t => t.startsWith('Wellness')));
  await p.locator('.fine-row').first().scrollIntoViewIfNeeded(); await shot('03-multas-solo-wellness', false);
  await p.click('button:has-text("Ajustes")'); await p.waitForSelector('.modal'); await shot('04-ajustes-multas', false);
  log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
