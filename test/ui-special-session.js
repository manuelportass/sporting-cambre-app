'use strict';
// Sesión especial (día no habitual, p. ej. un lunes): el jugador puede registrar el RPE de ese día.
// Uso: node test/ui-special-session.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-sp'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/40[09]/.test(m.text()) && errs.push(m.text()));
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  const r = await p.evaluate(async () => {
    const h = { 'x-requested-with': 'scpf', 'content-type': 'application/json' };
    const t = new Date(); const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // Último lunes (día no habitual) y último miércoles (sin sesión) anteriores a hoy
    const back = wd => { const d = new Date(t); do d.setDate(d.getDate() - 1); while (d.getDay() !== wd); return iso(d); };
    const mon = back(1), wed = back(3);
    const db = window.__scpfDemo.db; db.prepare('DELETE FROM team_sessions WHERE date IN (?, ?)').run(mon, wed);
    const cr = await (await fetch('/api/team/sessions', { method: 'POST', headers: h, body: JSON.stringify({ date: mon, session_type: 'Entrenamiento', planned_minutes: 75 }) })).json();
    const pl = await (await fetch('/api/players', { headers: h })).json();
    const bruno = pl.find(x => x.first_name === 'Bruno');
    db.prepare("DELETE FROM load_entries WHERE player_id=? AND date IN (?, ?)").run(bruno.id, mon, wed);
    const u = await (await fetch('/api/users', { method: 'POST', headers: h, body: JSON.stringify({ player_id: bruno.id }) })).json();
    await fetch('/api/auth/logout', { method: 'POST', headers: h });
    return { pin: u.pin, mon, wed, created: cr };
  });
  console.log('Sesión especial creada el lunes', r.mon, JSON.stringify(r.created));
  await p.reload(); await p.waitForSelector('input[autocomplete=username]');
  await p.fill('input[autocomplete=username]', 'Bruno González'); await p.fill('input[type=password]', r.pin); await p.click('button:has-text("Entrar")');
  await p.waitForSelector('text=Crea tu PIN'); const pw = p.locator('input[type=password]');
  await pw.nth(0).fill(r.pin); await pw.nth(1).fill('2468'); await pw.nth(2).fill('2468'); await p.click('button:has-text("Guardar PIN")');
  await p.waitForSelector('.qtile');
  const ses = await p.evaluate(async () => (await (await fetch('/api/me/rpe-sessions', { headers: { 'x-requested-with': 'scpf' } })).json()));
  console.log('Días para el RPE:', ses.map(x => `${x.weekday} ${x.date}${x.special ? ' (especial)' : ''}`).join(' · '));
  await p.click('.qtile:has-text("RPE")'); await p.waitForSelector('.day-pick button');
  await p.click(`.day-pick button:has-text("lunes")`);
  await p.selectOption('select', { index: 0 }); await p.fill('input[type=number]', '75').catch(() => {});
  await p.locator('.rpe-scale button, .rpe button, button.rpe-b').nth(6).click().catch(() => {});
  await p.waitForTimeout(400); await p.screenshot({ path: path.join(out, 'rpe-lunes.png'), fullPage: true });
  // Envío por API (mismo endpoint que el formulario) y comprobación del rechazo de un día sin sesión
  const post = d => p.evaluate(async d => { const r = await fetch('/api/me/rpe', { method: 'POST', headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' }, body: JSON.stringify({ date: d, session_type: 'Entrenamiento', duration_min: 75, rpe: 6, notes: 'prueba' }) }); return { s: r.status, j: await r.json() }; }, d);
  const a = await post(r.mon), w = await post(r.wed);
  console.log('RPE del lunes (sesión especial):', a.s, a.j.entry ? `guardado ${a.j.entry.load_au} UA, sesión ${a.j.entry.team_session_id}` : JSON.stringify(a.j));
  console.log('RPE del miércoles (sin sesión):', w.s, w.j.error || '');
  console.log('Errores:', errs.length ? errs : 'ninguno');
  await b.close(); s.close();
})().catch(e => { console.error(e); process.exit(1); });
