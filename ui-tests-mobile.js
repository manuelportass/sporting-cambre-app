'use strict';
// Capturas en móvil del registro de tests (versión de prueba)
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-tests-m'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'es-ES', isMobile: true, hasTouch: true })).newPage();
  p.on('pageerror', e => errs.push(e.message));
  const shot = async n => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, n + '.png') }); };
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  await p.setViewportSize({ width: 1300, height: 900 }); await p.click('nav >> text=Primer equipo'); await p.click('.tile:has-text("Tests físicos")'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForSelector('.tsel select'); await shot('m1-tests');
  await p.click('button:has-text("+ Registrar test")'); await p.locator('.te-pl').first().click(); await shot('m2-elegir-test');
  await p.click('.te-t:has-text("Movilidad")'); await p.locator('.te-side input').first().fill('132'); await shot('m3-movilidad');
  await p.click('button:has-text("Cambiar de test")'); await p.click('.te-t:has-text("Y-Balance")'); await shot('m4-ybalance');
  console.log(errs.join('\n') || 'Sin errores'); await b.close(); s.close();
})();
