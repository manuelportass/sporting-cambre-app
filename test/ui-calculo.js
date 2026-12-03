'use strict';
// Versión de prueba: tarea cognitivo-motora de cálculo mental (secuencia, resultado y comprobación de la respuesta).
// Uso: node test/ui-calculo.js <carpeta capturas>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-calc'); fs.mkdirSync(out, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '..', 'client', 'dist-demo', 'demo.html'), 'utf8');
const s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'es-ES' })).newPage(); p.on('pageerror', e => errs.push(e.message));
  const shot = async n => p.screenshot({ path: path.join(out, n + '.png') });
  await p.goto(`http://127.0.0.1:${s.address().port}/artifact`); await p.waitForSelector('.tile', { timeout: 90000 });
  await p.click('nav >> text=Tareas'); await p.waitForSelector('.tile:has-text("Cálculo mental")'); await shot('m1-tareas');
  await p.click('.tile:has-text("Cálculo mental")'); await p.waitForSelector('.md-cfg');
  await p.selectOption('.md-cfg select >> nth=0', '20'); await p.selectOption('.md-cfg select >> nth=1', '2');
  await shot('m2-ajustes');
  await p.click('.md-start'); await p.waitForTimeout(1200); await shot('m3-preparate');
  // Se apuntan las operaciones tal como salen en pantalla
  const seen = []; let startN = null; const t0 = Date.now();
  while (Date.now() - t0 < 26000) {
    const st = await p.evaluate(() => ({ big: document.querySelector('.md-big')?.textContent, start: document.querySelector('.md-start-n')?.textContent, done: !!document.querySelector('.md-res') }));
    if (st.done) break;
    if (st.start && startN == null) { startN = Number(st.start); await shot('m4-empieza'); }
    if (st.big && /^[+−]/.test(st.big) && seen[seen.length - 1] !== st.big + '#' + seen.length) { const last = seen.length ? seen[seen.length - 1].split('#')[0] : null; if (st.big !== last || 0) seen.push(st.big + '#' + seen.length); }
    if (seen.length === 5 && !fs.existsSync(path.join(out, 'm5-operacion.png'))) await shot('m5-operacion');
    await p.waitForTimeout(250);
  }
  await p.waitForSelector('.md-res', { timeout: 10000 });
  if (await p.locator('.md-ok').count()) errs.push('El resultado se ve antes de comprobar');
  await shot('m6a-resultado-oculto');
  await p.click('button:has-text("Ver resultado")');
  const chips = await p.locator('.md-seq .md-chip:not(.st) b').allTextContents(), totals = (await p.locator('.md-seq .md-chip small').allTextContents()).map(x => Number(x.replace('= ', '')));
  const st0 = Number(await p.locator('.md-chip.st').textContent()), res = Number(await p.locator('.md-ok b').textContent());
  let acc = st0; const calc = chips.map(c => (acc += (c[0] === '+' ? 1 : -1) * Number(c.slice(1)))); 
  console.log('Partida', st0, '· operaciones', chips.join(' '), '· resultado', res, '· recalculado', acc, '· mínimo parcial', Math.min(...totals));
  if (acc !== res || calc.some((v, i) => v !== totals[i])) errs.push('El resultado no cuadra con la secuencia');
  if (chips.length !== 10) errs.push('Se esperaban 10 operaciones (20 s, una cada 2 s): ' + chips.length);
  if (Math.min(...totals) < 0) errs.push('El total ha bajado de 0');
  if (startN !== st0) errs.push(`Número de partida en pantalla ${startN} ≠ ${st0}`);
  console.log('Vistas en pantalla:', seen.length, 'de', chips.length);
  await p.fill('.md-reveal input', String(res + 3)); await p.click('button:has-text("Comprobar")'); await p.waitForTimeout(200); console.log('Respuesta +3:', await p.locator('.md-verdict').textContent()); await shot('m6-resultado-incorrecto');
  await p.fill('.md-reveal input', String(res)); await p.click('button:has-text("Comprobar")'); await p.waitForTimeout(200); console.log('Respuesta exacta:', await p.locator('.md-verdict').textContent()); await shot('m7-resultado-correcto');
  console.log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
