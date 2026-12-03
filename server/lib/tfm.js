'use strict';
// MÓDULO TFM · seguimiento de un deportista para el Trabajo Fin de Máster.
// Definición de los tests, cálculo de LSI respecto al lado lesionado, 1RM (Brzycki) y readiness.
const r1 = x => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);

// Tests. pairs = derecha/izquierda (con LSI); singles = un valor. deficit: menos es mejor (LSI sobre 180° − déficit).
const TESTS = {
  movilidad: { name: 'Movilidad', pairs: [
    { key: 'rodilla', label: 'Flexión de rodilla', unit: '°', angle: 'knee' },
    { key: 'ake', label: 'Extensión activa de rodilla (AKE) · déficit', unit: '°', angle: 'ake', deficit: true },
    { key: 'cadera_act', label: 'Flexión de cadera activa', unit: '°', angle: 'hip' },
    { key: 'wblt', label: 'Dorsiflexión de tobillo (WBLT)', unit: '°', angle: 'tibia' },
  ], singles: [] },
  perimetros: { name: 'Perímetros y antropometría', pairs: [
    { key: 'muslo5', label: 'Muslo a 5 cm', unit: 'cm' }, { key: 'muslo10', label: 'Muslo a 10 cm', unit: 'cm' },
    { key: 'muslo15', label: 'Muslo a 15 cm', unit: 'cm' }, { key: 'gemelo', label: 'Gemelo', unit: 'cm' },
  ], singles: [
    { key: 'cintura', label: 'Cintura', unit: 'cm' }, { key: 'cadera', label: 'Cadera', unit: 'cm' },
    { key: 'talla', label: 'Talla', unit: 'cm' }, { key: 'peso', label: 'Peso', unit: 'kg' },
  ], computed: [{ key: 'icc', label: 'Índice cintura-cadera', unit: '' }, { key: 'imc', label: 'IMC', unit: 'kg/m²' }],
    note: 'Muslo a 5, 10 y 15 cm por encima del polo superior de la rótula.' },
  cmj: { name: 'CMJ', pairs: [{ key: 'uni', label: 'CMJ unilateral', unit: 'cm', jump: true }],
    singles: [{ key: 'bil', label: 'CMJ bilateral', unit: 'cm', jump: true }] },
  ybt: { name: 'Y-Balance', pairs: [
    { key: 'long', label: 'Longitud de la pierna', unit: 'cm', noLsi: true },
    { key: 'ant', label: 'Anterior', unit: 'cm' }, { key: 'pm', label: 'Posteromedial', unit: 'cm' }, { key: 'pl', label: 'Posterolateral', unit: 'cm' },
  ], singles: [], computed: [{ key: 'comp', label: 'Puntuación compuesta', unit: '%', pair: true }] },
  fuerza: { name: 'Fuerza · 1RM estimado (Brzycki)', rm: true, pairs: [
    { key: 'ext', label: 'Extensión de cuádriceps', unit: 'kg' }, { key: 'curl', label: 'Curl femoral', unit: 'kg' },
  ], singles: [{ key: 'sq', label: 'Sentadilla bilateral', unit: 'kg' }],
    note: '1RM = peso / (1,0278 − 0,0278 × repeticiones) (Brzycki, 1993). Se calcula también por encima de 10 repeticiones, aunque ahí la estimación es menos precisa.' },
};
// Brzycki: válido hasta 36 repeticiones (en 37 la fórmula se indetermina)
const brzycki = (w, reps) => (w > 0 && reps >= 1 && reps <= 36 ? w / (1.0278 - 0.0278 * reps) : null);
const sideKeys = inj => (inj === 'izquierda' ? ['i', 'd'] : ['d', 'i']); // [lesionado, sano]
const lsiOf = (les, sano, deficit) => {
  if (les == null || sano == null) return null;
  const a = deficit ? 180 - les : les, b = deficit ? 180 - sano : sano;
  return b > 0 ? r1(a / b * 100) : null;
};
const n = v => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

// Valores ya calculados de un test: por cada par, derecha / izquierda / lesionado / sano / LSI
function evaluate(kind, values, injured) {
  const t = TESTS[kind]; if (!t) return null;
  const v = values || {}, [L, S] = sideKeys(injured), out = { pairs: [], singles: [], computed: [] };
  // CMJ: el dato principal (LSI y readiness) es la MEDIA de los 3 saltos; si solo hay mejor salto, se usa ese
  const val = (k, jump) => (t.rm ? r1(brzycki(n(v[k + '_w']), n(v[k + '_r']))) : jump ? n(v[k + '_media']) ?? n(v[k]) : n(v[k]));
  for (const p of t.pairs) {
    const d = val(`${p.key}_d`, p.jump), i = val(`${p.key}_i`, p.jump), side = { d, i };
    out.pairs.push({ ...p, d, i, les: side[L], sano: side[S], lsi: p.noLsi ? null : lsiOf(side[L], side[S], p.deficit),
      ...(t.rm ? { w_d: n(v[p.key + '_d_w']), r_d: n(v[p.key + '_d_r']), w_i: n(v[p.key + '_i_w']), r_i: n(v[p.key + '_i_r']) } : {}),
      ...(p.jump ? { best_d: n(v[p.key + '_d']), best_i: n(v[p.key + '_i']), onlyBest: (n(v[p.key + '_d']) != null && n(v[p.key + '_d_media']) == null) || (n(v[p.key + '_i']) != null && n(v[p.key + '_i_media']) == null) } : {}) });
  }
  for (const s of t.singles) out.singles.push({ ...s, value: val(s.key, s.jump), ...(t.rm ? { w: n(v[s.key + '_w']), r: n(v[s.key + '_r']) } : {}), ...(s.jump ? { best: n(v[s.key]), onlyBest: n(v[s.key]) != null && n(v[s.key + '_media']) == null } : {}) });
  if (kind === 'perimetros') {
    const ci = n(v.cintura), ca = n(v.cadera), ta = n(v.talla), pe = n(v.peso);
    out.computed.push({ key: 'icc', label: 'Índice cintura-cadera', unit: '', value: ci && ca ? Math.round(ci / ca * 100) / 100 : null });
    out.computed.push({ key: 'imc', label: 'IMC', unit: 'kg/m²', value: ta && pe ? r1(pe / (ta / 100) ** 2) : null });
  }
  if (kind === 'ybt') {
    const comp = s => { const a = ['ant', 'pm', 'pl'].map(k => n(v[`${k}_${s}`])), Lg = n(v['long_' + s]); return a.every(x => x != null) && Lg ? r1((a[0] + a[1] + a[2]) / (3 * Lg) * 100) : null; };
    const c = { d: comp('d'), i: comp('i') };
    out.computed.push({ key: 'comp', label: 'Puntuación compuesta', unit: '%', d: c.d, i: c.i, les: c[L], sano: c[S], lsi: lsiOf(c[L], c[S]) });
    const ad = n(v.ant_d), ai = n(v.ant_i);
    out.computed.push({ key: 'diff_ant', label: 'Diferencia anterior (D − I)', unit: 'cm', value: ad != null && ai != null ? r1(Math.abs(ad - ai)) : null });
  }
  return out;
}

// Readiness: valor del día frente a la media de las N medidas ANTERIORES (no hace falta un periodo fijo de días,
// porque el deportista entrena pocas veces). Cambio en % y semáforo con umbrales configurables.
// Bajada de «amber» % o más → amarillo; de «red» % o más → rojo (p. ej. −10 % y −20 %)
function zoneOf(pct, amber, red) { return pct == null ? 'gris' : pct > amber ? 'verde' : pct > red ? 'amarillo' : 'rojo'; }
function series(list, date, cfg) { // list: [{date, value}] ordenada por fecha
  const prev = list.filter(x => x.date < date).slice(-cfg.n), today = list.find(x => x.date === date)?.value ?? null;
  const base = prev.length >= cfg.min ? prev.reduce((a, x) => a + x.value, 0) / prev.length : null;
  const pct = today != null && base ? r1((today - base) / base * 100) : null;
  return { today, base: r1(base), n: prev.length, pct };
}
function readiness(wellness, cmj, date, cfg) {
  const w = series(wellness, date, cfg), c = series(cmj, date, cfg);
  w.zone = zoneOf(w.pct, cfg.wellAmber, cfg.wellRed); c.zone = zoneOf(c.pct, cfg.cmjAmber, cfg.cmjRed);
  const z = [w.zone, c.zone].filter(x => x !== 'gris');
  const global = !z.length ? 'gris' : z.includes('rojo') ? 'rojo' : z.includes('amarillo') ? 'amarillo' : 'verde';
  return { date, wellness: w, cmj: c, global };
}
module.exports = { TESTS, evaluate, brzycki, readiness, sideKeys, lsiOf };
