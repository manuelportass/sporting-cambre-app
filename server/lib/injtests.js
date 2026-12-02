'use strict';
// Tests de evolución de lesionados (mensuales): movilidad (ángulo por foto), Y-Balance, fuerza, salto y perímetros.
// Siempre lado lesionado frente a lado sano. LSI (índice de simetría) = lesionado / sano × 100.
const { bad } = require('./util');

const MOB = {
  rodilla_flexion: 'Flexión de rodilla',
  tobillo_wblt: 'Flexión dorsal de tobillo (WBLT)',
  cadera_flexion_activa: 'Flexión de cadera activa',
  cadera_flexion_pasiva: 'Flexión de cadera pasiva',
  rodilla_extension_ake: 'Extensión activa de rodilla (AKE) · déficit',
};
// En los tests de déficit (menos es mejor) el LSI se calcula sobre la extensión alcanzada (180° − déficit)
const DEFICIT = new Set(['rodilla_extension_ake']);
const lsiMob = (test, les, sano) => (DEFICIT.has(test) ? lsi(180 - les, 180 - sano) : lsi(les, sano));
const r1 = x => Math.round(x * 10) / 10;
const lsi = (les, sano) => (les != null && sano ? r1(les / sano * 100) : null);
const n = (v, label, min, max) => {
  if (v === '' || v === null || v === undefined) throw bad(`Falta: ${label}.`);
  const x = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(x) || x < min || x > max) throw bad(`${label}: valor no válido (${min}–${max}).`);
  return x;
};
const brz = (peso, reps) => r1(peso / (1.0278 - 0.0278 * reps));

function clean(kind, b) {
  if (kind === 'movilidad') {
    if (!MOB[b.test]) throw bad('Elige el test de movilidad.');
    const les = n(b.les, 'ángulo del lado lesionado', 0, 180), sano = n(b.sano, 'ángulo del lado sano', 0, 180);
    return { test: b.test, label: MOB[b.test], les: r1(les), sano: r1(sano), lsi: lsiMob(b.test, les, sano) };
  }
  if (kind === 'ybt') {
    const side = (o, nm) => ({ ant: n(o?.ant, `alcance anterior (${nm})`, 0, 250), pm: n(o?.pm, `alcance posteromedial (${nm})`, 0, 250), pl: n(o?.pl, `alcance posterolateral (${nm})`, 0, 250) });
    const leg_les = n(b.leg_les, 'longitud de la pierna lesionada', 40, 140), leg_sano = n(b.leg_sano, 'longitud de la pierna sana', 40, 140);
    const les = side(b.les, 'lesionada'), sano = side(b.sano, 'sana');
    // Puntuación compuesta (%) = (anterior + posteromedial + posterolateral) / (3 × longitud de la pierna) × 100
    const comp = (s, L) => r1((s.ant + s.pm + s.pl) / (3 * L) * 100);
    const c_les = comp(les, leg_les), c_sano = comp(sano, leg_sano);
    return { leg_les, leg_sano, les, sano, comp_les: c_les, comp_sano: c_sano,
      lsi: { ant: lsi(les.ant, sano.ant), pm: lsi(les.pm, sano.pm), pl: lsi(les.pl, sano.pl), comp: lsi(c_les, c_sano) },
      diff_ant: r1(Math.abs(les.ant - sano.ant)) };
  }
  if (kind === 'fuerza') {
    const exercise = String(b.exercise || '').trim().slice(0, 80);
    if (!exercise) throw bad('Indica el ejercicio.');
    if (b.mode === '1rm') {
      const s = (o, nm) => { const peso = n(o?.peso, `peso (${nm})`, 0, 1000), reps = n(o?.reps, `repeticiones (${nm})`, 1, 10); if (!Number.isInteger(reps)) throw bad('Las repeticiones deben ser un número entero (1–10).'); return { peso, reps, rm: brz(peso, reps) }; };
      const les = s(b.les, 'lado lesionado'), sano = s(b.sano, 'lado sano');
      return { mode: '1rm', exercise, unit: 'kg', les, sano, lsi: lsi(les.rm, sano.rm) };
    }
    if (b.mode === 'iso') {
      const unit = b.unit === 'N' ? 'N' : 'kg';
      const les = n(b.les, 'fuerza del lado lesionado', 0, 20000), sano = n(b.sano, 'fuerza del lado sano', 0, 20000);
      return { mode: 'iso', exercise, unit, les: r1(les), sano: r1(sano), lsi: lsi(les, sano) };
    }
    throw bad('Elige el tipo de test de fuerza.');
  }
  if (kind === 'salto') {
    const les = n(b.les, 'altura del lado lesionado', 0, 100), sano = n(b.sano, 'altura del lado sano', 0, 100);
    const opt = (v, l) => (v === '' || v === null || v === undefined ? null : r1(n(v, l, 0, 100)));
    const saltos = x => (Array.isArray(x) ? x.slice(0, 5).map(j => ({ h: r1(n(j?.h, 'altura de un salto', 0, 100)), ms: Math.round(n(j?.ms, 'duración de un salto', 50, 1500)) })) : null);
    const les_media = opt(b.les_media, 'media del lado lesionado'), sano_media = opt(b.sano_media, 'media del lado sano');
    return { test: 'cmj_unilateral', les: r1(les), sano: r1(sano), lsi: lsi(les, sano), les_media, sano_media, lsi_media: lsi(les_media, sano_media),
      saltos_les: saltos(b.saltos_les), saltos_sano: saltos(b.saltos_sano), method: b.method === 'video' ? 'video' : 'manual' };
  }
  if (kind === 'perimetro') {
    // Perímetros (cm) de muslo y gemelo, lado lesionado frente a sano. LSI = lesionado / sano × 100
    const seg = (o, nm) => {
      const empty = x => x === '' || x === null || x === undefined;
      if (!o || (empty(o.les) && empty(o.sano))) return null;
      const les = n(o.les, `perímetro de ${nm} (lado lesionado)`, 10, 120), sano = n(o.sano, `perímetro de ${nm} (lado sano)`, 10, 120);
      const alt = empty(o.alt) ? null : n(o.alt, `altura de medición del ${nm}`, 0, 40);
      return { les: r1(les), sano: r1(sano), diff: r1(les - sano), lsi: lsi(les, sano), alt };
    };
    const muslo = seg(b.muslo, 'muslo'), gemelo = seg(b.gemelo, 'gemelo');
    if (!muslo && !gemelo) throw bad('Introduce al menos el perímetro del muslo o del gemelo.');
    return { muslo, gemelo };
  }
  throw bad('Tipo de test no válido.');
}
module.exports = { clean, MOB };

// ---------- Vínculo con los tests del primer equipo ----------
// Los tests de movilidad, Y-Balance, salto unilateral y perímetros se guardan una sola vez, en los tests del jugador
// (derecha / izquierda). La lesión los muestra convertidos a «lado lesionado / lado sano» según su lateralidad,
// desde la fecha de la lesión hasta su cierre (o hasta hoy si sigue abierta).
const TEAM = { mov: 'Movilidad', ybt: 'Y-Balance Test', per: 'Perímetros', cmjD: 'CMJ pierna derecha', cmjI: 'CMJ pierna izquierda' };
const MOB_PAIR = { rodilla: 'rodilla_flexion', ake: 'rodilla_extension_ake', wblt: 'tobillo_wblt', cadera_act: 'cadera_flexion_activa', cadera_pas: 'cadera_flexion_pasiva' };
const PAIR_MOB = Object.fromEntries(Object.entries(MOB_PAIR).map(([a, b]) => [b, a]));
const typeIds = db => Object.fromEntries(Object.entries(TEAM).map(([k, name]) => [k, db.prepare('SELECT id FROM test_types WHERE name=?').get(name)?.id]));
// Lado lesionado → sufijo (_d / _i). Sin lateralidad derecha/izquierda se muestra derecha («les») frente a izquierda («sano»).
const sideKeys = lat => (lat === 'izquierda' ? ['i', 'd'] : ['d', 'i']);

function teamTests(db, inj) {
  const ids = typeIds(db);
  const to = inj.closed_at ? String(inj.closed_at).slice(0, 10) : '9999-12-31';
  const rows = db.prepare(`SELECT * FROM test_results WHERE player_id=? AND date>=? AND date<=? AND test_type_id IN (${Object.values(ids).filter(Boolean).join(',') || 0}) ORDER BY date DESC, id DESC`)
    .all(inj.player_id, inj.injury_date, to).map(r => ({ ...r, v: JSON.parse(r.values_json) }));
  const [L, S] = sideKeys(inj.laterality);
  const sides = inj.laterality === 'derecha' || inj.laterality === 'izquierda' ? 'ls' : 'di';
  const out = [];
  const item = (r, kind, data, part) => out.push({ id: `t${r.id}${part ? ':' + part : ''}`, team_id: r.id, part: part || null, source: 'team', sides, date: r.date, kind, data, notes: r.notes || null });
  for (const r of rows) {
    const v = r.v, g = k => (v[k] == null ? null : Number(v[k]));
    if (r.test_type_id === ids.mov) for (const [p, test] of Object.entries(MOB_PAIR)) {
      const les = g(`${p}_${L}`), sano = g(`${p}_${S}`);
      if (les != null && sano != null) item(r, 'movilidad', { test, label: MOB[test], les: r1(les), sano: r1(sano), lsi: lsiMob(test, les, sano), deficit: DEFICIT.has(test) || undefined }, p);
    }
    if (r.test_type_id === ids.ybt) {
      const s = x => ({ ant: g('ant_' + x), pm: g('pm_' + x), pl: g('pl_' + x) });
      const les = s(L), sano = s(S), leg_les = g('long_' + L), leg_sano = g('long_' + S);
      if ([les.ant, les.pm, les.pl, sano.ant, sano.pm, sano.pl].every(x => x != null) && leg_les && leg_sano) {
        const comp = (o, Lg) => r1((o.ant + o.pm + o.pl) / (3 * Lg) * 100), cl = comp(les, leg_les), cs = comp(sano, leg_sano);
        item(r, 'ybt', { leg_les, leg_sano, les, sano, comp_les: cl, comp_sano: cs, lsi: { ant: lsi(les.ant, sano.ant), pm: lsi(les.pm, sano.pm), pl: lsi(les.pl, sano.pl), comp: lsi(cl, cs) }, diff_ant: r1(Math.abs(les.ant - sano.ant)) });
      }
    }
    if (r.test_type_id === ids.per) {
      const seg = p => { const les = g(`${p}_${L}`), sano = g(`${p}_${S}`); return les != null && sano != null ? { les: r1(les), sano: r1(sano), diff: r1(les - sano), lsi: lsi(les, sano), alt: null } : null; };
      const muslo = seg('muslo'), gemelo = seg('gemelo');
      if (muslo || gemelo) item(r, 'perimetro', { muslo, gemelo });
    }
  }
  // Salto: CMJ pierna derecha + CMJ pierna izquierda del mismo día
  const byDate = new Map();
  for (const r of rows) if (r.test_type_id === ids.cmjD || r.test_type_id === ids.cmjI) {
    const s = r.test_type_id === ids.cmjD ? 'd' : 'i';
    if (!byDate.has(r.date)) byDate.set(r.date, {});
    const o = byDate.get(r.date); if (!o[s]) o[s] = r;
  }
  for (const [date, o] of byDate) {
    if (!o.d || !o.i) continue;
    const les = o[L], sano = o[S], a = x => (x.v.altura == null ? null : Number(x.v.altura)), m = x => (x.v.media == null ? null : Number(x.v.media));
    if (a(les) == null || a(sano) == null) continue;
    out.push({ id: `t${o.d.id}-${o.i.id}`, team_id: null, team_ids: [o.d.id, o.i.id], source: 'team', sides, date, kind: 'salto',
      data: { test: 'cmj_unilateral', les: r1(a(les)), sano: r1(a(sano)), lsi: lsi(a(les), a(sano)), les_media: m(les), sano_media: m(sano), lsi_media: lsi(m(les), m(sano)), method: /vídeo/i.test(les.device || '') ? 'video' : 'manual' },
      notes: [les.notes, sano.notes].filter(Boolean).join(' · ') || null });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// Una sola vez: los tests de lesionados antiguos (movilidad, Y-Balance, salto y perímetros) de lesiones con lado derecho
// o izquierdo pasan a los tests del jugador, para que haya un único registro. Los de fuerza se quedan en la lesión.
function migrateLegacy(db) {
  const ids = typeIds(db);
  if (Object.values(ids).some(x => !x)) return 0;
  const proto = id => db.prepare('SELECT protocol FROM test_types WHERE id=?').get(id)?.protocol || null;
  const ins = db.prepare('INSERT INTO test_results(test_type_id,player_id,date,values_json,protocol,notes) VALUES (?,?,?,?,?,?)');
  const list = db.prepare(`SELECT t.*, i.player_id, i.laterality FROM injury_tests t JOIN injuries i ON i.id=t.injury_id
    WHERE t.kind IN ('movilidad','ybt','salto','perimetro') AND i.laterality IN ('derecha','izquierda')`).all();
  let n = 0;
  db.transaction(() => {
    for (const t of list) {
      const d = JSON.parse(t.data), [L, S] = sideKeys(t.laterality), note = ['Registrado desde la lesión', t.notes].filter(Boolean).join(' · ');
      const put = (typeId, values) => ins.run(typeId, t.player_id, t.date, JSON.stringify(values), proto(typeId), note);
      if (t.kind === 'movilidad' && PAIR_MOB[d.test]) put(ids.mov, { [`${PAIR_MOB[d.test]}_${L}`]: d.les, [`${PAIR_MOB[d.test]}_${S}`]: d.sano });
      else if (t.kind === 'ybt') put(ids.ybt, { [`long_${L}`]: d.leg_les, [`long_${S}`]: d.leg_sano, [`ant_${L}`]: d.les.ant, [`pm_${L}`]: d.les.pm, [`pl_${L}`]: d.les.pl, [`ant_${S}`]: d.sano.ant, [`pm_${S}`]: d.sano.pm, [`pl_${S}`]: d.sano.pl, [`comp_${L}`]: d.comp_les, [`comp_${S}`]: d.comp_sano });
      else if (t.kind === 'perimetro') put(ids.per, { [`muslo_${L}`]: d.muslo?.les ?? null, [`muslo_${S}`]: d.muslo?.sano ?? null, [`gemelo_${L}`]: d.gemelo?.les ?? null, [`gemelo_${S}`]: d.gemelo?.sano ?? null });
      else if (t.kind === 'salto') {
        const leg = s => (s === 'd' ? ids.cmjD : ids.cmjI);
        put(leg(L), { altura: d.les, media: d.les_media ?? null }); put(leg(S), { altura: d.sano, media: d.sano_media ?? null });
      } else continue;
      db.prepare('DELETE FROM injury_tests WHERE id=?').run(t.id); n++;
    }
  })();
  return n;
}
module.exports.teamTests = teamTests;
module.exports.migrateLegacy = migrateLegacy;
module.exports.TEAM = TEAM;
