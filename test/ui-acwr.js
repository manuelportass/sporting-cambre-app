'use strict';
// Versión de prueba: 0 automático («sin confirmar») y motivo de los ACWR «n/c».
// Solo en la demo: se desplazan las fechas para que acaben hoy y se borran RPE de un jugador para simular
// sesiones sin RPE ni asistencia (dos ya fuera de plazo y la de hoy, aún en plazo).
// Uso: node test/ui-acwr.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-acwr'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(m.text()));
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return { s: r.status, j: await r.json() }; }, [u, o]);
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  const info = await p.evaluate(() => {
    const db = window.__scpfDemo.db; const last = db.prepare('SELECT max(date) d FROM team_sessions').get().d; const t = new Date();
    const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const n = Math.round((Date.parse(today) - Date.parse(last)) / 864e5);
    if (n > 0) for (const tb of ['team_sessions', 'load_entries', 'matches', 'wellness_entries']) { db.prepare(`UPDATE ${tb} SET date = date(date, '+${n + 1000} days')`).run(); db.prepare(`UPDATE ${tb} SET date = date(date, '-1000 days')`).run(); }
    return { n, today };
  });
  console.log('Fechas de la demo desplazadas', info.n, 'días · hoy', info.today);
  const players = (await api('/players?category=senior')).j;
  const pl = players[2];
  const dels = await p.evaluate(([id, today]) => {
    const db = window.__scpfDemo.db;
    const wd = db.prepare("SELECT strftime('%w',date) w FROM team_sessions WHERE date < ? AND session_type != 'Partido' ORDER BY date DESC LIMIT 1").get(today).w;
    const rows = db.prepare(`SELECT date FROM load_entries WHERE player_id=? AND kind='colectivo' AND date < ? AND strftime('%w',date)=? ORDER BY date DESC LIMIT 2`).all(id, today, wd).map(x => x.date);
    const hasToday = db.prepare("SELECT 1 FROM team_sessions WHERE date=? AND session_type != 'Partido'").get(today);
    if (hasToday) rows.push(today);
    for (const d of rows) db.prepare("DELETE FROM load_entries WHERE player_id=? AND kind='colectivo' AND date=?").run(id, d);
    db.prepare('DELETE FROM team_attendance WHERE player_id=?').run(id);
    return rows;
  }, [pl.id, info.today]);
  console.log('Jugador de prueba:', pl.first_name, pl.last_name, '· sesiones sin RPE ni asistencia (simulado):', dels.join(', '));
  const ser = (await api(`/team/players/${pl.id}/load`)).j;
  for (const x of ser.series.slice(-10)) console.log(' ', x.date, x.state.padEnd(13), 'ACWR', String(x.acwr ?? 'n/c').padEnd(5), x.acwr == null ? '→ ' + x.reasons.join(' · ') : (x.note || ''));
  console.log('Indicador ACWR:', ser.indicators.acwr.value ?? 'n/c', '·', ser.indicators.acwr.short || '', '·', ser.indicators.acwr.explain);
  // Ficha del jugador
  await p.click('nav >> text=Primer equipo'); await p.waitForSelector('.tile'); await p.click('.tile:has-text("Jugadores")'); await p.waitForTimeout(900);
  const chip = p.locator(`.pg:has-text("${pl.last_name}")`).first(); await chip.scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
  await p.locator('.pg-grid, .pg').first().evaluate(() => {}).catch(() => {});
  await p.screenshot({ path: path.join(out, 'c-plantilla.png'), clip: await chip.evaluate(el => { const r = el.getBoundingClientRect(); return { x: Math.max(0, r.x - 440), y: Math.max(0, r.y - 10), width: r.width + 460, height: r.height + 20 }; }) });
  await chip.click(); await p.waitForSelector('text=ACWR · últimas 12 semanas', { timeout: 15000 }); await p.waitForTimeout(900);
  await p.screenshot({ path: path.join(out, 'd-ficha.png') });
  const card = p.locator('.card:has(h3:text-is("ACWR · últimas 12 semanas"))'); await card.scrollIntoViewIfNeeded();
  const pts = await card.locator('svg circle').evaluateAll(cs => cs.map(c => c.getAttribute('fill')));
  console.log('Gráfica: puntos', pts.length, '· huecos (semana con sesión sin confirmar):', pts.filter(f => f === '#fff').length);
  const bb = await card.locator('svg circle').last().boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(500);
  await card.screenshot({ path: path.join(out, 'e-grafica-hueco.png') });
  // Tooltip en el día n/c (hoy): a la derecha del último punto
  const svgb = await card.locator('svg.recharts-surface').first().boundingBox(); let found = false;
  for (let x = svgb.x + svgb.width - 4; x > svgb.x + svgb.width - 60 && !found; x -= 2) { await p.mouse.move(x, svgb.y + svgb.height / 2); await p.waitForTimeout(120); found = await card.locator('text=No se calcula').count() > 0; }
  console.log('Tooltip del día n/c con motivo:', found);
  await card.screenshot({ path: path.join(out, 'f-grafica-nc.png') });
  // Cubrir sesiones sin confirmar (solo preparador): una «Vino» con RPE 6 × 90′, otra «No vino»
  const unc = p.locator('.card.unc'); await unc.scrollIntoViewIfNeeded(); await unc.screenshot({ path: path.join(out, 'j-sin-confirmar.png') });
  console.log('Sin confirmar en la ficha:', await unc.locator('.unc-row').count());
  await unc.locator('.unc-row').first().locator("button:has-text(\"cubrir RPE\")").click();
  const avgTxt = await unc.locator('.unc-avg').innerText(); console.log('Media mostrada:', avgTxt.replace(/\s+/g, ' '));
  const exp = await p.evaluate(([id, d]) => window.__scpfDemo.db.prepare("SELECT COUNT(*) n, ROUND(AVG(rpe),1) rpe, ROUND(AVG(duration_min)) min FROM load_entries WHERE status='valido' AND kind='colectivo' AND player_id != ? AND date = ?").get(id, d), [pl.id, dels[0]]);
  console.log('Media esperada (consulta directa):', JSON.stringify(exp));
  if (await unc.locator('button:has-text("Usar la media")').count()) await unc.locator('button:has-text("Usar la media")').click();
  console.log('RPE propuesto:', await unc.locator('.unc-b.on').innerText(), '· minutos:', await unc.locator('.unc-form input[type=number]').inputValue());
  await unc.screenshot({ path: path.join(out, 'k-cubrir-rpe.png') });
  await unc.locator('button:has-text("Guardar")').click(); await p.waitForTimeout(1200);
  if (await p.locator('.card.unc').count()) { await p.locator('.card.unc .unc-row').first().locator('button:has-text("No vino")').click(); await p.waitForTimeout(1200); }
  console.log('Sin confirmar tras cubrir:', await p.locator('.card.unc .unc-row').count());
  const after = (await api(`/team/players/${pl.id}/load`)).j.series.slice(-10);
  for (const x of after) console.log(' ', x.date, x.state.padEnd(13), 'ACWR', String(x.acwr ?? 'n/c').padEnd(5), x.autoZero ? '(hueco)' : '');
  const reg = await p.evaluate(id => window.__scpfDemo.db.prepare("SELECT l.date, l.rpe, l.duration_min, l.notes, a.status FROM load_entries l LEFT JOIN team_attendance a ON a.session_id=l.team_session_id AND a.player_id=l.player_id WHERE l.player_id=? ORDER BY l.id DESC LIMIT 1").get(id), pl.id);
  console.log('Registro creado:', JSON.stringify(reg));
  await p.screenshot({ path: path.join(out, 'l-ficha-tras-cubrir.png') });
  // Asistencia y pestaña de carga
  const att = p.locator('.card:has(h3:text-is("Asistencia a entrenamientos"))'); await att.scrollIntoViewIfNeeded(); await att.screenshot({ path: path.join(out, 'g-asistencia.png') });
  await p.click('.tabs button:has-text("Carga")').catch(() => {}); await p.waitForTimeout(900); await p.screenshot({ path: path.join(out, 'h-carga.png'), fullPage: false });
  // Ajustes
  await p.click('nav >> text=Configuración'); await p.waitForTimeout(800); await p.click('.tabs button:has-text("Carga y colores")');
  await p.locator('.card:has(h3:text-is("Método de cálculo"))').screenshot({ path: path.join(out, 'i-ajustes.png') });
  console.log('Errores:', errs.length ? errs : 'ninguno');
  await b.close(); s.close();
})().catch(e => { console.error(e); process.exit(1); });
