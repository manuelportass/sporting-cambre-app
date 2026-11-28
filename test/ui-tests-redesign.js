'use strict';
// Versión de prueba: tests físicos rediseñados (registro por jugador, movilidad por articulación, equipo por grupos),
// vínculo con los tests de la lesión y marcado manual de vídeo / foto.
// Uso: node test/ui-tests-redesign.js <carpeta capturas> <vídeo salto mp4> <vídeo sentadilla webm> <foto jpg>
const fs = require('fs'), http = require('http'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || '/tmp/shots-tests'); fs.mkdirSync(out, { recursive: true });
const [, , , JUMP, SQUAT, FOTO] = process.argv;
const root = path.join(__dirname, '..', 'client', 'dist-demo');
const html = fs.readFileSync(path.join(root, 'demo.html'), 'utf8');
const s = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (q.url.startsWith('/ffmpeg/') && fs.existsSync(f)) { r.setHeader('content-type', f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'); return r.end(fs.readFileSync(f)); }
  r.setHeader('content-type', 'text/html'); r.end(html);
}).listen(0);
const log = (...a) => console.log(...a);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'es-ES' });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|404/.test(m.text()) && errs.push(m.text()));
  const shot = async (n, full = true) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, n + '.png'), fullPage: full }); };
  const api = (u, o = {}) => p.evaluate(async ([u, o]) => { const r = await fetch('/api' + u, { ...o, headers: { 'x-requested-with': 'scpf', 'content-type': 'application/json' } }); return r.json(); }, [u, o]);
  const base = `http://127.0.0.1:${s.address().port}/artifact`;
  await p.goto(base); await p.waitForSelector('.tile', { timeout: 90000 });
  const goTests = async () => { await p.click('nav >> text=Primer equipo'); await p.click('.tile:has-text("Tests físicos")'); await p.waitForSelector('.tsel select'); };
  await goTests(); await shot('01-tests-pantalla');

  if (process.env.ONLY_SQUAT) { await squat(); log(errs.join('\n') || 'Sin errores'); await b.close(); s.close(); return process.exit(0); }
  // 1) Registrar test a un jugador: Movilidad con varias articulaciones
  await p.click('button:has-text("+ Registrar test")'); await p.waitForSelector('.te-pl'); await shot('02-elegir-jugador', false);
  const pname = (await p.locator('.te-pl b').first().textContent()).trim();
  await p.locator('.te-pl').first().click(); await p.waitForSelector('.te-t'); await shot('03-elegir-test', false);
  await p.click('.te-t:has-text("Movilidad")'); await p.waitForSelector('.te-joint');
  const sides = p.locator('.te-side input');
  await sides.nth(0).fill('135'); await sides.nth(1).fill('121');
  await p.click('.te-chips .chip:has-text("Tobillo")'); await sides.nth(0).fill('41'); await sides.nth(1).fill('36');
  await p.click('.te-chips .chip:has-text("cadera activa")');
  await shot('04-movilidad-articulaciones', false);
  const nInputs = await p.locator('.modal input[type=number]').count();
  log('Casillas numéricas visibles en Movilidad:', nInputs);
  await p.click('button:has-text("Guardar test")'); await p.waitForSelector('.te-done'); await shot('05-guardado', false);
  const types = await api('/team/test-types'); const T = n => types.find(t => t.name === n);
  const pid = (await api('/players?category=senior')).find(x => x.full_name === pname).id;
  const mov = await api(`/team/tests?type_id=${T('Movilidad').id}&player_id=${pid}`);
  log('Movilidad guardada:', JSON.stringify(mov[0].values));
  if (mov[0].values.rodilla_d !== 135 || mov[0].values.wblt_i !== 36 || mov[0].values.cadera_act_d !== null) errs.push('Movilidad mal guardada');

  // 2) Otro test del mismo jugador: Y-Balance (tabla D/I) y CMJ unilateral (2 registros)
  await p.click('button:has-text("Otro test de")'); await p.click('.te-t:has-text("Y-Balance")'); await p.waitForSelector('.te-table');
  const yb = p.locator('.te-table input'); const yv = ['92', '91', '70', '66', '105', '98', '100', '93'];
  for (let i = 0; i < yv.length; i++) await yb.nth(i).fill(yv[i]);
  await shot('06-ybalance', false);
  await p.click('button:has-text("Guardar test")'); await p.waitForSelector('.te-done');
  await p.click('button:has-text("Otro test de")'); await p.click('.te-t:has-text("CMJ unilateral")'); await p.waitForSelector('.te-table');
  const cj = p.locator('.te-table input'); await cj.nth(0).fill('24.5'); await cj.nth(1).fill('21.2'); await cj.nth(2).fill('23.1'); await cj.nth(3).fill('20.4');
  await shot('07-cmj-unilateral', false);
  await p.click('button:has-text("Guardar test")'); await p.waitForSelector('.te-done');
  const cd = await api(`/team/tests?type_id=${T('CMJ pierna derecha').id}&player_id=${pid}`), ci = await api(`/team/tests?type_id=${T('CMJ pierna izquierda').id}&player_id=${pid}`);
  log('CMJ D/I:', cd[0]?.values, ci[0]?.values);
  if (cd[0]?.values.altura !== 24.5 || ci[0]?.values.altura !== 21.2) errs.push('CMJ unilateral mal guardado');
  await p.click('button:has-text("Terminar")');

  // 3) Registrar a todo el equipo: columnas por grupo (Movilidad → una articulación cada vez)
  await p.selectOption('.tsel select', String(T('Movilidad').id)); await p.waitForTimeout(500); await shot('08-resultados-movilidad');
  await p.click('button:has-text("Registrar a todo el equipo")'); await p.waitForSelector('.modal .tr-grid');
  await p.selectOption('.modal .tsel select', String(T('Movilidad').id)); await p.waitForTimeout(300);
  const cols = await p.locator('.modal .tr-grid thead th').allTextContents(); log('Columnas del equipo (Movilidad):', cols.join(' | '));
  if (cols.length > 3) errs.push('Demasiadas columnas en el registro de equipo');
  await shot('09-equipo-movilidad', false);
  await p.click('.modal .x, .modal button[aria-label="Cerrar"]').catch(() => p.keyboard.press('Escape'));
  await p.keyboard.press('Escape').catch(() => {});

  // 4) Vínculo con la lesión: lesión en la rodilla DERECHA desde el 1 de noviembre
  const inj = await api('/injuries', { method: 'POST', body: JSON.stringify({ player_id: pid, injury_date: '2026-11-01', zone: 'Rodilla', diagnosis: 'Prueba de tests vinculados', laterality: 'derecha' }) });
  log('Lesión creada:', inj.id || JSON.stringify(inj));
  await p.click('nav >> text=Lesiones'); await p.locator(`.lrow:has-text("${pname.split(' ')[0]}")`).first().click(); await p.waitForSelector('.tabs');
  await p.click('.tabs button:has-text("Tests")'); await p.waitForSelector('.it-head');
  await shot('10-lesion-tests-vinculados');
  const linked = await p.locator('.it-src').count(); log('Grupos vinculados en la lesión:', linked);
  if (linked < 3) errs.push('La lesión no muestra los tests del jugador');
  const det = await api('/injuries/' + inj.id); const m = det.tests.find(t => t.kind === 'movilidad' && t.data.test === 'rodilla_flexion');
  log('Rodilla en la lesión (lesionada = derecha):', JSON.stringify(m?.data));
  if (m?.data.les !== 135 || m?.data.sano !== 121) errs.push('Lado lesionado/sano mal convertido');
  // Registrar desde la lesión → va a los tests del jugador
  await p.click('button:has-text("+ Perímetros")'); await p.waitForSelector('.te-table');
  const heads = await p.locator('.te-pair.head span').allTextContents(); log('Columnas desde la lesión:', heads.join(' | '));
  const pr = p.locator('.te-table input'); await pr.nth(0).fill('52.5'); await pr.nth(1).fill('55'); await pr.nth(2).fill('36'); await pr.nth(3).fill('37.2');
  await shot('11-lesion-registrar-perimetros', false);
  await p.click('button:has-text("Guardar test")'); await p.waitForSelector('.te-done'); await p.click('button:has-text("Terminar")'); await p.waitForTimeout(800);
  const per = await api(`/team/tests?type_id=${T('Perímetros').id}&player_id=${pid}`); log('Perímetros en los tests del jugador:', JSON.stringify(per[0]?.values));
  if (per[0]?.values.muslo_d !== 52.5) errs.push('El test registrado desde la lesión no está en los tests del jugador');
  await shot('12-lesion-con-perimetros');
  // Borrar SOLO la rodilla desde la lesión: el tobillo sigue en los tests del jugador
  const card = p.locator('.it-card:has-text("Flexión de rodilla")'); await card.locator('button[aria-label="Eliminar"]').first().click(); await p.click('.modal button:has-text("Eliminar")'); await p.waitForTimeout(900);
  const mov2 = await api(`/team/tests?type_id=${T('Movilidad').id}&player_id=${pid}`); log('Movilidad tras borrar la rodilla:', JSON.stringify(mov2[0]?.values));
  if (mov2[0]?.values.rodilla_d != null || mov2[0]?.values.wblt_d !== 41) errs.push('Borrado parcial incorrecto');

  // 5) Ángulo sobre foto: puntos a mano con lupa
  await goTests(); await p.click('button:has-text("+ Registrar test")'); await p.locator('.te-pl').nth(1).click(); await p.click('.te-t:has-text("Movilidad")'); await p.waitForSelector('.te-joint');
  await p.locator('.te-side button:has-text("Medir")').first().click(); await p.waitForSelector('.pc-opts');
  await shot('13-angulo-opciones', false);
  await p.locator('.modal input[type=file][accept="image/*"]').nth(1).setInputFiles(FOTO); await p.waitForSelector('.it-photo img'); await p.waitForTimeout(500);
  const box = await p.locator('.it-photo').boundingBox();
  const pts = [[0.45, 0.2], [0.5, 0.5], [0.3, 0.8]];
  for (let i = 0; i < 3; i++) {
    const [x, y] = pts[i]; await p.mouse.move(box.x + x * box.width, box.y + y * box.height); await p.mouse.down();
    await p.mouse.move(box.x + x * box.width + 6, box.y + y * box.height + 4, { steps: 3 });
    if (i === 2) { const lu = await p.locator('.it-loupe').count(); log('Lupa visible al arrastrar:', lu); if (!lu) errs.push('No aparece la lupa'); await shot('14-angulo-lupa', false); }
    await p.mouse.up();
  }
  const ang = await p.locator('.it-ang').textContent(); log('Ángulo medido:', ang);
  await shot('15-angulo-medido', false);
  await p.click('.modal button:has-text("Usar")'); await p.waitForTimeout(300);
  log('Valor en la casilla:', await p.locator('.te-side input').first().inputValue());
  await p.keyboard.press('Escape');

  // 6) Salto con vídeo: marcado manual (vídeo real: salto 1 = fotogramas 218 → 291, grabado a 120 fps)
  if (JUMP) {
    await p.click('button:has-text("+ Registrar test")'); await p.locator('.te-pl').nth(2).click(); await p.click('.te-t:has-text("CMJ bilateral")'); await p.waitForSelector('.te-vid');
    const t0 = Date.now();
    await p.locator('.modal input[type=file][accept="video/*"]').setInputFiles(JUMP);
    await p.waitForSelector('.fs-img canvas', { timeout: 240000 }); log('Visor abierto en', ((Date.now() - t0) / 1000).toFixed(1), 's');
    await p.waitForSelector('.fv-strip img', { timeout: 60000 }); log('Miniaturas en', ((Date.now() - t0) / 1000).toFixed(1), 's');
    log('Info vídeo:', await p.locator('.fs-fps summary').textContent());
    await p.click('.fs-fps summary'); await p.fill('.fs-fps input', '120');
    const go = async k => { await p.locator('.fv-range').fill(String(k)); await p.waitForTimeout(700); };
    await go(218); await p.click('button:has-text("Marcar despegue aquí")');
    await go(291); await p.click('button:has-text("Marcar aterrizaje aquí")'); await p.waitForTimeout(500);
    await shot('16-salto-manual', false);
    const h1 = await p.locator('.mj-row').first().locator('.mj-h').textContent(); log('Salto 1:', h1);
    if (!/45[,.]4/.test(h1)) errs.push('Altura del salto 1 distinta de 45,4 cm: ' + h1);
    await p.keyboard.press('Escape');
  }

  await squat();
  async function squat() {
  const types = await api('/team/test-types'); const T = n => types.find(t => t.name === n);
  // 7) Sentadilla: velocidad con marcado manual del disco (vídeo sintético: disco Ø 88 px sube 200 px en 0,5 s)
  if (SQUAT) {
    await goTests(); await p.selectOption('.tsel select', String(T('Sentadilla · perfil carga–velocidad').id));
    await p.click('button:has-text("Registrar a todo el equipo")'); await p.selectOption('.modal .tsel select', String(T('Sentadilla · perfil carga–velocidad').id));
    await p.click('.modal button:has-text("Abrir")'); await p.waitForSelector('.modal >> nth=1');
    const sel = p.locator('.modal').last().locator('select').first(); await sel.selectOption({ index: 1 });
    const rmIn = p.locator('.modal').last().locator('.sq-rm input'); await rmIn.nth(0).fill('100'); await rmIn.nth(1).fill('5'); await p.click('button:has-text("Guardar 1RM")'); await p.waitForTimeout(800);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.sq-load').first().locator('button:has-text("Adjuntar")').click()]);
    await fc.setFiles(SQUAT); await p.waitForSelector('.fs-img canvas', { timeout: 60000 });
    log('Info vídeo sentadilla:', await p.locator('.fs-fps summary').textContent());
    const img = async () => p.locator('.fs-img').boundingBox();
    const tapV = async (x, y) => { const bb = await img(); await p.mouse.click(bb.x + x / 640 * bb.width, bb.y + y / 480 * bb.height); await p.waitForTimeout(250); };
    const go = async k => { await p.locator('.fv-range').fill(String(k)); await p.waitForTimeout(500); };
    await go(0); await tapV(320, 351); await tapV(320, 439); // bordes del disco (centro y = 395 en t = 0)
    for (let r = 0; r < 5; r++) { await go(r * 60); await tapV(320, 395); await go(r * 60 + 30); await tapV(320, 195); }
    await p.waitForTimeout(500); await shot('17-sentadilla-manual', false);
    const sum = await p.locator('.jl-sum').last().textContent(); log('Sentadilla:', sum.replace(/\s+/g, ' '));
    if (!/2[,.]0\d/.test(sum)) errs.push('Velocidad de la sentadilla inesperada (≈ 2,05 m/s): ' + sum);
  }
  }

  log(errs.length ? 'ERRORES:\n' + errs.join('\n') : 'Sin errores');
  await b.close(); s.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
