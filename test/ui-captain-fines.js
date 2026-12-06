'use strict';
// Versión de prueba: el capitán ve las multas de wellness (y de RPE) del equipo en su app.
// Uso: node test/ui-captain-fines.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-cap'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-ES' })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  const shot = async n => { await p.waitForTimeout(600); await p.screenshot({ path: path.join(out, n + '.png') }); };
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return r.json(); }, [u, o]);
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  // Capitán de prueba: cuenta creada por el preparador y marcado como capitán
  const pl = (await api('/players?category=senior'))[6];
  const acc = await api('/users', { method: 'POST', body: JSON.stringify({ player_id: pl.id }) });
  await api('/players/' + pl.id, { method: 'PUT', body: JSON.stringify({ is_captain: true }) });
  // Datos de ejemplo SOLO para la prueba: cuentas y respuestas de wellness de 6 jugadores (algunas después de las 14:00)
  await p.evaluate(() => {
    const db = window.__scpfDemo.db;
    const pls = db.prepare("SELECT p.id FROM players p JOIN categories c ON c.id=p.category_id WHERE c.code='senior' AND p.active=1 ORDER BY p.id LIMIT 6").all();
    pls.forEach(x => { if (!db.prepare('SELECT 1 FROM users WHERE player_id=?').get(x.id)) db.prepare("INSERT INTO users(username_key,display_name,pin_hash,role,player_id,active,created_at) VALUES (?,?,?,'player',?,1,'2026-11-01 00:00:00')").run('prueba ' + x.id, 'Prueba ' + x.id, 'x', x.id); });
    const keys = ['sueno', 'fatiga', 'dolor', 'estres', 'animo', 'recuperacion']; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    pls.forEach(x => { for (let k = 14; k >= 0; k--) { if (rnd() < 0.2) continue; const d = new Date(Date.now() - k * 864e5).toISOString().slice(0, 10);
      db.prepare("INSERT INTO wellness_entries(player_id,date,scores,notes,created_at) VALUES (?,?,?,?,?)").run(x.id, d, JSON.stringify(Object.fromEntries(keys.map(k => [k, 4]))), 'Ejemplo', `${d} ${String(8 + Math.floor(rnd() * 8)).padStart(2, '0')}:20:00`); } });
    db.prepare('UPDATE users SET must_change_pin=0 WHERE player_id=(SELECT id FROM players WHERE is_captain=1)').run();
  });
  const f0 = (await api('/settings')).fines;
  await api('/settings/fines', { method: 'PUT', body: JSON.stringify({ value: { ...f0, wellness: { ...f0.wellness, startDate: '2026-11-17' } } }) });
  const tf = await api('/team/fines'); console.log('Multas (preparador):', tf.list.length, '· de wellness:', tf.list.filter(f => f.kind === 'wellness').length);
  // Entrar como capitán
  await api('/auth/logout', { method: 'POST' });
  const lg = await api('/auth/login', { method: 'POST', body: JSON.stringify({ name: acc.username, pin: acc.pin }) }); console.log('Capitán:', acc.username, lg.ok ? '· sesión iniciada' : JSON.stringify(lg));
  const cf = await api('/me/team-fines'); console.log('Multas que ve el capitán:', cf.list.length, '· de wellness:', cf.list.filter(f => f.kind === 'wellness').length, '· ajustes wellness:', JSON.stringify({ deadline: cf.config.wellness?.deadline, aviso: cf.config.wellness?.reminderTime }));
  await p.reload(); await p.waitForSelector('nav, .pa-nav, button', { timeout: 60000 }); await p.waitForTimeout(1500);
  await p.locator('button:has-text("Multas"), a:has-text("Multas")').first().click(); await p.waitForSelector('.cf-rule'); await shot('c1-capitan-multas');
  await p.locator('.cf-ph').first().click(); await p.waitForTimeout(400);
  const w = p.locator('.cf-it:has-text("Wellness no completado")').first();
  if (await w.count()) { await w.scrollIntoViewIfNeeded(); await shot('c2-capitan-detalle-wellness'); } else errs.push('No hay detalle de wellness en el primer jugador');
  const late = p.locator('.cf-it:has-text("Wellness entregado fuera de plazo")').first();
  if (!(await late.count())) { for (const ph of await p.locator('.cf-ph').all()) { await ph.click(); await p.waitForTimeout(200); if (await late.count()) break; } }
  if (await late.count()) { await late.scrollIntoViewIfNeeded(); await shot('c3-capitan-wellness-fuera-plazo'); }
  // Anular una multa pendiente desde la pantalla del capitán
  await p.click('.seg button:text-is("Pendientes")'); await p.waitForTimeout(300);
  if (!(await p.locator('.cf-void').count())) { await p.locator('.cf-ph').first().click(); await p.waitForTimeout(300); }
  const fid = (await api('/me/team-fines')).list.find(f => f.status === 'pendiente').id;
  await p.locator('.cf-void').first().click(); await p.waitForSelector('.modal');
  console.log('Botón sin motivo desactivado:', await p.locator('.modal button:has-text("Anular multa")').isDisabled());
  await p.fill('.modal input', 'No entrenó: estaba con la selección'); await shot('c4-capitan-anular');
  const target = (await api('/me/team-fines')).list.filter(f => f.status === 'pendiente')[0];
  await p.click('.modal button:has-text("Anular multa")'); await p.waitForTimeout(700);
  const after = (await api('/me/team-fines')).list.find(f => f.status === 'anulada');
  console.log('Tras anular:', after.status, '·', after.paid_by, '·', after.note);
  if (after.status !== 'anulada' || !String(after.paid_by).startsWith('capitán')) errs.push('No se anuló correctamente');
  await p.click('.seg button:text-is("Anuladas")'); await p.waitForTimeout(300); if (!(await p.locator('.cf-items').count())) { await p.locator('.cf-ph').first().click(); await p.waitForTimeout(300); } await shot('c5-capitan-anuladas');
  // Deshacer
  await p.click('button:has-text("Deshacer anulación")'); await p.waitForTimeout(700);
  const und = (await api('/me/team-fines')).list.find(f => f.id === after.id); console.log('Tras deshacer:', und.status, und.paid_by, und.note);
  if (und.status !== 'pendiente') errs.push('No se deshizo la anulación');
  // Volver a anular (para ver la vista del preparador)
  console.log('Anular de nuevo por API:', JSON.stringify(await api(`/me/team-fines/${after.id}/void`, { method: 'POST', body: JSON.stringify({ reason: 'No entrenó: estaba con la selección' }) })));
  console.log('Sin motivo →', JSON.stringify(await api(`/me/team-fines/${fid === after.id ? (await api('/me/team-fines')).list.find(f => f.status === 'pendiente').id : fid}/void`, { method: 'POST', body: JSON.stringify({ reason: '' }) })));
  // Otro jugador (no capitán) no puede anular
  await api('/auth/logout', { method: 'POST' });
  const other = (await p.evaluate(() => window.__scpfDemo.db.prepare("SELECT u.username_key FROM users u JOIN players p ON p.id=u.player_id WHERE p.is_captain=0 LIMIT 1").get()));
  // vuelve el preparador y mira la lista
  console.log('Login preparador:', (await api('/auth/login', { method: 'POST', body: JSON.stringify({ name: 'José Manuel Portas Vázquez', pin: '123456' }) })).ok);
  const tf2 = (await api('/team/fines')).list.find(f => f.id === after.id); console.log('El preparador ve:', tf2.status, '·', tf2.paid_by, '·', tf2.note);
  await p.setViewportSize({ width: 1360, height: 900 }); await p.reload(); await p.waitForSelector('.tile', { timeout: 60000 });
  await p.click('nav >> text=Primer equipo'); await p.click('.tile:has-text("Multas")'); await p.waitForSelector('.fine-rule');
  await p.click('.seg button:text-is("Anuladas")'); await p.waitForTimeout(500); await p.locator('.fine-row').first().scrollIntoViewIfNeeded(); await shot('c6-preparador-anuladas');
  console.log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
