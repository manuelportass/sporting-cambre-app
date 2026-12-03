'use strict';
// MÓDULO TFM · un deportista (jugador ya registrado en la app) para el Trabajo Fin de Máster.
// Preparador: ajustes, sesiones (ejercicios, series, repeticiones, carga, RIR), wellness, evaluación y readiness.
// Jugador: solo sus datos de «Mi progreso» (asistencia y tests con LSI). Wellness y RPE se rellenan en Google Forms.
const express = require('express');
const { db, settings, setSetting, audit } = require('../db');
const A = require('../auth');
const TF = require('../lib/tfm');
const { h, bad, notFound, reqDate, optDate, optText, num, oneOf, today } = require('../lib/util');

const r = express.Router();
const cfg = () => settings().tfm;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const days = (v, label) => { if (!Array.isArray(v) || v.some(d => !Number.isInteger(d) || d < 1 || d > 7)) throw bad(`Días no válidos (${label}).`); return [...new Set(v)].sort(); };
const url = (v, label) => { const s = String(v || '').trim(); if (!/^https:\/\/(forms\.gle|docs\.google\.com)\//.test(s)) throw bad(`${label}: tiene que ser un enlace de Google Forms (https://forms.gle/… o https://docs.google.com/forms/…).`); return s; };
const sessionRow = x => ({ ...x, attended: !!x.attended, exercises: JSON.parse(x.exercises || '[]') });
const testRow = (x, inj) => { const values = JSON.parse(x.values_json); delete x.values_json; return { ...x, values, result: TF.evaluate(x.kind, values, inj) }; };
const playerOf = id => (id ? db.prepare('SELECT p.id, p.first_name, p.last_name FROM players p WHERE p.id=?').get(id) : null);
const fullName = p => (p ? `${p.first_name} ${p.last_name}`.trim() : null);

// Asistencia: sesiones desde la fecha de inicio hasta hoy (las futuras aún no cuentan)
function attendance(c = cfg()) {
  const from = c.startDate || '0000-01-01', to = today();
  const row = db.prepare('SELECT COUNT(*) total, SUM(attended) attended FROM tfm_sessions WHERE date BETWEEN ? AND ?').get(from, to);
  const total = row.total || 0, att = row.attended || 0;
  return { from: c.startDate, total, attended: att, pct: total ? Math.round(att / total * 1000) / 10 : null };
}
function readinessData(c = cfg()) {
  const well = db.prepare('SELECT date, score AS value FROM tfm_wellness ORDER BY date').all();
  // CMJ bilateral: media de los 3 saltos (si solo se anotó el mejor salto, ese). Varias medidas el mismo día → la última
  const by = new Map();
  for (const t of db.prepare("SELECT date, values_json FROM tfm_tests WHERE kind='cmj' ORDER BY date, id").all()) {
    const x = JSON.parse(t.values_json), v = Number(x.bil_media ?? x.bil); if (Number.isFinite(v) && v > 0) by.set(t.date, v);
  }
  const cmj = [...by.entries()].map(([date, value]) => ({ date, value }));
  return { well, cmj };
}

// ---------------- Preparador ----------------
const admin = express.Router();
admin.use(A.requireAdmin);
admin.get('/meta', h((req, res) => res.json({ tests: TF.TESTS })));
admin.get('/config', h((req, res) => { const c = cfg(); const p = playerOf(c.player_id); res.json({ ...c, player_name: fullName(p) }); }));
admin.put('/config', h((req, res) => {
  const b = req.body || {}, old = cfg(), rd = b.readiness || {};
  const player_id = b.player_id == null || b.player_id === '' ? null : num(b.player_id, 'Jugador', { int: true, min: 1 });
  if (player_id && !db.prepare('SELECT 1 FROM players WHERE id=?').get(player_id)) throw bad('Ese jugador no existe.');
  if (player_id && !db.prepare("SELECT 1 FROM users WHERE player_id=? AND role='player'").get(player_id)) throw bad('Ese jugador aún no tiene cuenta en la app: créasela primero en su ficha para que pueda recibir los avisos.');
  for (const [k, l] of [['wellnessTime', 'Hora del aviso de wellness'], ['rpeTime', 'Hora del aviso de RPE']]) if (!HHMM.test(b[k] || '')) throw bad(`${l} no válida (HH:MM).`);
  const nn = num(rd.n, 'Medidas de referencia', { int: true, min: 2, max: 20, required: true }), mn = num(rd.min, 'Mínimo de medidas', { int: true, min: 1, max: 20, required: true });
  if (mn > nn) throw bad('El mínimo de medidas no puede ser mayor que las medidas de referencia.');
  const pct = (v, l) => num(v, l, { min: -100, max: 0, required: true });
  const R = { n: nn, min: mn, wellAmber: pct(rd.wellAmber, 'Wellness · amarillo'), wellRed: pct(rd.wellRed, 'Wellness · rojo'), cmjAmber: pct(rd.cmjAmber, 'CMJ · amarillo'), cmjRed: pct(rd.cmjRed, 'CMJ · rojo') };
  if (R.wellRed > R.wellAmber || R.cmjRed > R.cmjAmber) throw bad('El umbral rojo tiene que ser una bajada mayor que el amarillo.');
  const v = { player_id, startDate: optDate(b.startDate, 'Fecha de inicio'), injuredSide: oneOf(b.injuredSide, ['derecha', 'izquierda'], 'Lado lesionado'),
    injury: optText(b.injury, 200) || '', surgeryDate: optDate(b.surgeryDate, 'Fecha de la cirugía'),
    wellnessUrl: url(b.wellnessUrl, 'Enlace del wellness'), rpeUrl: url(b.rpeUrl, 'Enlace del RPE'),
    wellnessReminder: b.wellnessReminder !== false, wellnessTime: b.wellnessTime, wellnessDays: days(b.wellnessDays, 'wellness'),
    rpeReminder: b.rpeReminder !== false, rpeTime: b.rpeTime, rpeDays: days(b.rpeDays, 'RPE'), readiness: R };
  setSetting('tfm', v); audit('settings', null, 'update', { key: 'tfm', value: old }, { key: 'tfm', value: v }, req.user.id);
  res.json({ ...v, player_name: fullName(playerOf(v.player_id)) });
}));
admin.get('/summary', h((req, res) => {
  const c = cfg(), rd = readinessData(c), last = [...new Set([...rd.well, ...rd.cmj].map(x => x.date))].sort().pop();
  res.json({ player_name: fullName(playerOf(c.player_id)), attendance: attendance(c), sessions: db.prepare('SELECT COUNT(*) n FROM tfm_sessions').get().n,
    tests: db.prepare('SELECT COUNT(*) n FROM tfm_tests').get().n, readiness: last ? TF.readiness(rd.well, rd.cmj, last, c.readiness) : null });
}));
// Sesiones
const cleanSession = b => {
  const ex = Array.isArray(b.exercises) ? b.exercises : [];
  if (ex.length > 60) throw bad('Demasiados ejercicios.');
  return { date: reqDate(b.date), title: optText(b.title, 120), attended: b.attended === false ? 0 : 1, notes: optText(b.notes, 2000),
    exercises: JSON.stringify(ex.map((e, i) => ({ name: String(e.name || '').trim().slice(0, 120), sets: num(e.sets, `Series (ejercicio ${i + 1})`, { int: true, min: 0, max: 100 }),
      reps: optText(e.reps, 30), load: num(e.load, `Carga (ejercicio ${i + 1})`, { min: 0, max: 2000 }), rir: num(e.rir, `RIR (ejercicio ${i + 1})`, { min: 0, max: 10 }), notes: optText(e.notes, 300) })).filter(e => e.name)) };
};
admin.get('/sessions', h((req, res) => res.json(db.prepare('SELECT * FROM tfm_sessions ORDER BY date DESC, id DESC').all().map(sessionRow))));
admin.get('/exercise-names', h((req, res) => {
  const set = new Set(); for (const s of db.prepare('SELECT exercises FROM tfm_sessions').all()) for (const e of JSON.parse(s.exercises)) if (e.name) set.add(e.name);
  res.json([...set].sort((a, b) => a.localeCompare(b, 'es')));
}));
admin.post('/sessions', h((req, res) => {
  const v = cleanSession(req.body || {});
  const id = db.prepare('INSERT INTO tfm_sessions(date,title,attended,exercises,notes) VALUES (@date,@title,@attended,@exercises,@notes)').run(v).lastInsertRowid;
  audit('tfm_session', id, 'create', null, v, req.user.id); res.json(sessionRow(db.prepare('SELECT * FROM tfm_sessions WHERE id=?').get(id)));
}));
admin.put('/sessions/:id', h((req, res) => {
  const old = db.prepare('SELECT * FROM tfm_sessions WHERE id=?').get(req.params.id); if (!old) throw notFound();
  const v = cleanSession(req.body || {});
  db.prepare("UPDATE tfm_sessions SET date=@date,title=@title,attended=@attended,exercises=@exercises,notes=@notes,updated_at=datetime('now') WHERE id=@id").run({ ...v, id: old.id });
  audit('tfm_session', old.id, 'update', old, v, req.user.id); res.json(sessionRow(db.prepare('SELECT * FROM tfm_sessions WHERE id=?').get(old.id)));
}));
admin.delete('/sessions/:id', h((req, res) => {
  const old = db.prepare('SELECT * FROM tfm_sessions WHERE id=?').get(req.params.id); if (!old) throw notFound();
  db.prepare('DELETE FROM tfm_sessions WHERE id=?').run(old.id); audit('tfm_session', old.id, 'delete', old, null, req.user.id); res.json({ ok: true });
}));
// Wellness: puntuación combinada (0–100) que se calcula en la hoja de respuestas del formulario
admin.get('/wellness', h((req, res) => res.json(db.prepare('SELECT * FROM tfm_wellness ORDER BY date DESC').all())));
admin.put('/wellness/:date', h((req, res) => {
  const date = reqDate(req.params.date), score = num(req.body?.score, 'Puntuación', { min: 0, max: 100, required: true }), notes = optText(req.body?.notes, 1000);
  const old = db.prepare('SELECT * FROM tfm_wellness WHERE date=?').get(date);
  db.prepare('INSERT INTO tfm_wellness(date,score,notes) VALUES (?,?,?) ON CONFLICT(date) DO UPDATE SET score=excluded.score, notes=excluded.notes').run(date, score, notes);
  audit('tfm_wellness', null, old ? 'update' : 'create', old || null, { date, score, notes }, req.user.id); res.json({ date, score, notes });
}));
admin.delete('/wellness/:date', h((req, res) => {
  const old = db.prepare('SELECT * FROM tfm_wellness WHERE date=?').get(req.params.date); if (!old) throw notFound();
  db.prepare('DELETE FROM tfm_wellness WHERE date=?').run(old.date); audit('tfm_wellness', null, 'delete', old, null, req.user.id); res.json({ ok: true });
}));
// Evaluación (tests)
const cleanTest = b => {
  const kind = oneOf(b.kind, Object.keys(TF.TESTS), 'Test'), v = b.values && typeof b.values === 'object' ? b.values : {};
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (!/^[a-z0-9_]{1,30}$/.test(k)) continue;
    const n = num(x, `Valor (${k})`, { min: 0, max: 5000 }); if (n != null) out[k] = n;
  }
  for (const [k, x] of Object.entries(out)) if (/_r$/.test(k) && (x < 1 || x > 36)) throw bad('Las repeticiones tienen que estar entre 1 y 36 (la fórmula de Brzycki no sirve a partir de 37).');
  if (!Object.keys(out).length) throw bad('Introduce al menos un resultado.');
  return { date: reqDate(b.date), kind, values_json: JSON.stringify(out), notes: optText(b.notes, 2000) };
};
admin.get('/tests', h((req, res) => { const inj = cfg().injuredSide; res.json(db.prepare('SELECT * FROM tfm_tests ORDER BY date DESC, id DESC').all().map(x => testRow(x, inj))); }));
admin.post('/tests', h((req, res) => {
  const v = cleanTest(req.body || {});
  const id = db.prepare('INSERT INTO tfm_tests(date,kind,values_json,notes) VALUES (@date,@kind,@values_json,@notes)').run(v).lastInsertRowid;
  audit('tfm_test', id, 'create', null, v, req.user.id); res.json(testRow(db.prepare('SELECT * FROM tfm_tests WHERE id=?').get(id), cfg().injuredSide));
}));
admin.put('/tests/:id', h((req, res) => {
  const old = db.prepare('SELECT * FROM tfm_tests WHERE id=?').get(req.params.id); if (!old) throw notFound();
  const v = cleanTest(req.body || {});
  db.prepare("UPDATE tfm_tests SET date=@date,kind=@kind,values_json=@values_json,notes=@notes,updated_at=datetime('now') WHERE id=@id").run({ ...v, id: old.id });
  audit('tfm_test', old.id, 'update', old, v, req.user.id); res.json(testRow(db.prepare('SELECT * FROM tfm_tests WHERE id=?').get(old.id), cfg().injuredSide));
}));
admin.delete('/tests/:id', h((req, res) => {
  const old = db.prepare('SELECT * FROM tfm_tests WHERE id=?').get(req.params.id); if (!old) throw notFound();
  db.prepare('DELETE FROM tfm_tests WHERE id=?').run(old.id); audit('tfm_test', old.id, 'delete', old, null, req.user.id); res.json({ ok: true });
}));
// Readiness: cada día con wellness o CMJ bilateral, frente a la media de las N medidas anteriores
admin.get('/readiness', h((req, res) => {
  const c = cfg(), rd = readinessData(c);
  const dates = [...new Set([...rd.well, ...rd.cmj].map(x => x.date))].sort().reverse();
  res.json({ config: c.readiness, rows: dates.map(d => TF.readiness(rd.well, rd.cmj, d, c.readiness)) });
}));

// ---------------- Jugador del TFM ----------------
const me = express.Router();
me.use(A.requirePlayer);
const isTfm = req => { const c = cfg(); return c.player_id && req.user.player_id === c.player_id; };
me.get('/', h((req, res) => {
  if (!isTfm(req)) return res.json({ active: false });
  const c = cfg();
  const todays = db.prepare('SELECT title FROM tfm_sessions WHERE date=?').get(today());
  res.json({ active: true, wellnessUrl: c.wellnessUrl, rpeUrl: c.rpeUrl, injuredSide: c.injuredSide, injury: c.injury, surgeryDate: c.surgeryDate,
    rpeDays: c.rpeDays, todaySession: todays ? (todays.title || 'Sesión') : null, attendance: attendance(c) });
}));
me.get('/progress', h((req, res) => {
  if (!isTfm(req)) throw notFound();
  const c = cfg();
  res.json({ attendance: attendance(c), injuredSide: c.injuredSide, surgeryDate: c.surgeryDate, tests: db.prepare('SELECT * FROM tfm_tests ORDER BY date DESC, id DESC').all().map(x => testRow(x, c.injuredSide)), meta: TF.TESTS });
}));

r.use('/me', me);
r.use('/', admin);
module.exports = { router: r, attendance };
