'use strict';
// Versión de prueba: ACWR con sesiones sin RPE (modos estricto / imputar / conocidos).
// Simula un caso tipo «no viene los martes y no se marca la ausencia» borrando, solo en la demo, los RPE de los 2 últimos martes de un jugador.
// Uso: node test/ui-acwr.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-acwr'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-ES' });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(m.text()));
  const shot = async (n, full = false) => { await p.waitForTimeout(600); await p.screenshot({ path: path.join(out, n + '.png'), fullPage: full }); };
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return { s: r.status, j: await r.json() }; }, [u, o]);
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  // Solo prueba: la demo trae datos hasta el 23/10; se desplazan las fechas para que acaben hoy y la gráfica tenga datos recientes
  const shift = await p.evaluate(() => { const db = window.__scpfDemo.db; const last = db.prepare('SELECT max(date) d FROM load_entries').get().d; const t = new Date(); const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const n = Math.round((Date.parse(today) - Date.parse(last)) / 864e5) - 1; if (n <= 0) return 0;
    for (const tb of ['team_sessions', 'load_entries', 'matches', 'wellness_entries']) { db.prepare(`UPDATE ${tb} SET date = date(date, '+${n + 1000} days')`).run(); db.prepare(`UPDATE ${tb} SET date = date(date, '-1000 days')`).run(); }
    return n; });
  console.log('Fechas de la demo desplazadas', shift, 'días');
  const setMode = async m => { const cur = (await api('/settings')).j.load; const r = await api('/settings/load', { method: 'PUT', body: JSON.stringify({ value: { ...cur, missingMode: m } }) }); if (r.s !== 200) throw new Error(JSON.stringify(r.j)); };
  const players = (await api('/players?category=senior')).j;
  const census = async () => { let ok = 0, est = 0, none = 0; for (const pl of players) { const ser = (await api(`/team/players/${pl.id}/load`)).j.series; const last = ser[ser.length - 1]; if (last.acwr == null) none++; else if (last.estimated) est++; else ok++; } return { ok, est, none }; };
  for (const m of ['estricto', 'imputar', 'conocidos']) { await setMode(m); console.log('Hoy ·', m.padEnd(9), JSON.stringify(await census())); }
  // Caso tipo «falta los martes»: jugador con más RPE; se borran (solo en la demo) sus RPE colectivos de los 2 últimos martes
  const pl = players[2];
  const dels = await p.evaluate(id => { const db = window.__scpfDemo.db; const rows = db.prepare(`SELECT date FROM load_entries WHERE player_id=${id} AND kind='colectivo' AND strftime('%w',date)=(SELECT strftime('%w',date) FROM team_sessions ORDER BY date DESC LIMIT 1 OFFSET 1) ORDER BY date DESC LIMIT 2`).all().map(v => v.date); db.prepare(`DELETE FROM load_entries WHERE player_id=${id} AND kind='colectivo' AND date IN (${rows.map(d => `'${d}'`).join(',')})`).run(); return rows; }, pl.id);
  console.log('Jugador de prueba', pl.id, pl.first_name, pl.last_name, '· sesiones sin RPE ni ausencia (simulado):', dels.join(', '));
  for (const m of ['estricto', 'imputar', 'conocidos']) {
    await setMode(m);
    const ser = (await api(`/team/players/${pl.id}/load`)).j.series; const last = ser.slice(-8);
    console.log(m.padEnd(9), last.map(x => `${x.date.slice(5)}:${x.acwr ?? '—'}${x.estimated ? '*' : ''}`).join(' '));
    await p.click('nav >> text=Primer equipo'); await p.waitForTimeout(800);
    await p.waitForSelector('.tile'); console.log('   tiles:', (await p.locator('.tile').allTextContents()).map(t => t.slice(0, 20)).join(' | '));
    await p.click('.tile:has-text("Jugadores")'); await p.waitForTimeout(900);
    await p.locator(`text=${pl.last_name}`).first().click();
    await p.waitForSelector('text=ACWR · últimas 12 semanas', { timeout: 15000 }); await p.locator('text=ACWR · últimas 12 semanas').scrollIntoViewIfNeeded();
    const card = p.locator('.card:has(h3:text-is("ACWR · últimas 12 semanas"))'); await p.waitForTimeout(700);
    const pts = await card.locator('svg circle').evaluateAll(cs => cs.map(c => c.getAttribute('fill')));
    console.log('   puntos en la gráfica:', pts.length, '· huecos (estimados):', pts.filter(f => f === '#fff').length);
    // Tooltip sobre el último punto
    const bb = await card.locator('svg circle').last().boundingBox().catch(() => null); if (bb) await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await card.screenshot({ path: path.join(out, `a-${m}.png`) });
  }
  await setMode('imputar');
  await p.click('nav >> text=Configuración'); await p.waitForTimeout(800); await p.click('.tabs button:has-text("Carga y colores")'); await p.waitForTimeout(600);
  const sc = p.locator('.card:has(h3:text-is("Método de cálculo"))'); if (await sc.count()) await sc.screenshot({ path: path.join(out, 'b-ajustes.png') });
  console.log('Errores:', errs.length ? errs : 'ninguno');
  await b.close(); s.close();
})().catch(e => { console.error(e); process.exit(1); });
