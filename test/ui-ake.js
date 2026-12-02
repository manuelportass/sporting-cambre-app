'use strict';
// Versión de prueba: extensión activa de rodilla (AKE) en Movilidad, medida sobre una foto con puntos de referencia.
// Uso: node test/ui-ake.js <carpeta capturas> <foto jpg 1600x1200>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-ake'); fs.mkdirSync(out, { recursive: true });
const FOTO = process.argv[3];
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-ES' })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  const shot = async (n, full = false) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, n + '.png'), fullPage: full }); };
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return r.json(); }, [u, o]);
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  const mov = (await api('/team/test-types')).find(t => t.name === 'Movilidad');
  console.log('Campos de Movilidad:', mov.fields.map(f => f.key).join(', '));
  await p.click('nav >> text=Primer equipo'); await p.click('.tile:has-text("Tests físicos")'); await p.waitForSelector('.tsel select');
  await p.click('button:has-text("+ Registrar test")'); const pname = (await p.locator('.te-pl b').first().textContent()).trim();
  await p.locator('.te-pl').first().click(); await p.click('.te-t:has-text("Movilidad")'); await p.waitForSelector('.te-joint');
  console.log('Articulaciones:', (await p.locator('.te-chips .chip').allTextContents()).join(' | '));
  await p.click('.te-chips .chip:has-text("extensión (AKE)")'); await p.waitForTimeout(300); await shot('a1-movilidad-ake');
  // Foto: puntos con un ángulo conocido → rodilla a 160° = déficit de 20°
  await p.locator('.te-side button:has-text("Medir")').first().click(); await p.waitForSelector('.pc-opts');
  await p.locator('.modal input[type=file][accept="image/*"]').nth(1).setInputFiles(FOTO); await p.waitForSelector('.it-photo img'); await p.waitForTimeout(500);
  console.log('Guía de puntos:', (await p.locator('.it-step').allTextContents()).join(' | '));
  const box = await p.locator('.it-photo').boundingBox(), W = 1600, H = 1200, a = 20 * Math.PI / 180;
  const pts = [[400, 500], [900, 500], [900 + 500 * Math.cos(a), 500 + 500 * Math.sin(a)]];
  for (const [x, y] of pts) { await p.mouse.click(box.x + x / W * box.width, box.y + y / H * box.height); await p.waitForTimeout(150); }
  const ang = await p.locator('.it-ang').textContent(); console.log('Resultado en la foto:', ang, '(esperado: déficit 20°)');
  if (!/Déficit (19[,.][5-9]|20[,.][0-5])/.test(ang)) errs.push('Ángulo AKE inesperado: ' + ang);
  await shot('a2-foto-puntos-ake');
  await p.click('.modal button:has-text("Usar")'); await p.waitForTimeout(300);
  await p.locator('.te-side input').nth(1).fill('8'); await p.waitForTimeout(200);
  console.log('Valores D / I:', await p.locator('.te-side input').nth(0).inputValue(), '/', await p.locator('.te-side input').nth(1).inputValue(), '·', await p.locator('.te-lsi.big').textContent());
  await shot('a3-ake-valores');
  await p.click('button:has-text("Guardar test")'); await p.waitForSelector('.te-done'); await p.click('button:has-text("Terminar")');
  const pid = (await api('/players?category=senior')).find(x => x.full_name === pname).id;
  const r = (await api(`/team/tests?type_id=${mov.id}&player_id=${pid}`))[0]; console.log('Guardado:', JSON.stringify({ ake_d: r.values.ake_d, ake_i: r.values.ake_i }));
  // Resultados del equipo: vista de la extensión AKE
  await p.selectOption('.tsel select', String(mov.id)); await p.waitForTimeout(600);
  const vopt = p.locator('button:has-text("Extensión activa de rodilla")').first();
  if (await vopt.count()) { await vopt.click(); await p.waitForTimeout(500); }
  await shot('a4-resultados-ake', true);
  console.log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
