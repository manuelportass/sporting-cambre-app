'use strict';
// Versión de prueba: módulo Tareas · cronómetro de tests (fases, tiempos, pausa, IMTP).
// Uso: node test/ui-tareas.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-tareas'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'es-ES' });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const shot = async n => p.screenshot({ path: path.join(out, n + '.png') });
  const st = async () => p.evaluate(() => ({ phase: document.querySelector('.tt-clock').dataset.phase, txt: document.querySelector('.tt-phase').textContent, num: document.querySelector('.tt-num').textContent, sub: document.querySelector('.tt-sub').textContent, btn: document.querySelector('.tt-main').textContent }));
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  await p.click('nav >> text=Tareas'); await p.waitForSelector('.tile:has-text("Cronómetro")'); await shot('t1-tareas');
  await p.click('.tile:has-text("Cronómetro")'); await p.waitForSelector('.tt-clock'); await shot('t2-cronometro-inicio');
  const expect = (x, phase, what) => { if (x.phase !== phase) errs.push(`${what}: fase ${x.phase} (esperada ${phase})`); };
  await p.click('.tt-main'); const t0 = Date.now(); const at = async ms => p.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
  await at(2500); let x = await st(); console.log('2,5 s:', JSON.stringify(x)); expect(x, 'prep', 'cuenta atrás'); await shot('t3-cuenta-atras');
  await at(5900); x = await st(); console.log('5,9 s:', JSON.stringify(x)); expect(x, 'go', 'salto 1'); await shot('t4-salta');
  await at(9500); x = await st(); console.log('9,5 s:', JSON.stringify(x)); expect(x, 'rest', 'descanso'); await shot('t5-descanso');
  // Pausa 2 s: el descanso no debe avanzar
  await p.click('.tt-main'); const n1 = (await st()).num; await p.waitForTimeout(2000); const n2 = (await st()).num; console.log('Pausa:', n1, '→', n2, '·', (await st()).btn);
  if (n1 !== n2) errs.push('El tiempo avanza en pausa');
  await p.click('.tt-main');
  console.log('Pasos:', (await p.locator('.tt-steps li').allTextContents()).join(' | '));
  // IMTP
  await p.click('.tt-tabs button:has-text("IMTP")'); await p.click('.tt-main'); const t1 = Date.now();
  await p.waitForTimeout(6500 - (Date.now() - t1)); x = await st(); console.log('IMTP 6,5 s:', JSON.stringify(x)); expect(x, 'go', 'IMTP esfuerzo'); await shot('t6-imtp-fuerza');
  await p.click('button:has-text("Reiniciar")');
  // Tablet en vertical
  await p.setViewportSize({ width: 820, height: 1180 }); await p.click('.tt-tabs button:has-text("Salto")'); await p.waitForTimeout(300); await shot('t7-tablet-vertical');
  console.log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
