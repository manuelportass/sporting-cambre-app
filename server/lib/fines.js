'use strict';
// MULTAS del primer equipo por no registrar el RPE a tiempo.
// Regla: los días de entrenamiento colectivo se envía el aviso de RPE a la hora configurada (Configuración → Avisos).
// Si pasadas 24 h desde ese aviso el jugador no ha registrado el RPE de ese día → multa (2 € por defecto).
// 23 h después del aviso se envía un último recordatorio («tienes 1 hora»).
// WELLNESS: los días de entrenamiento (martes, jueves y viernes por defecto) el wellness del día debe registrarse
// antes de las 14:00 (hora de Madrid). A las 13:00 se avisa a quien no lo ha hecho; a las 14:00, multa.
// Las multas se generan de forma idempotente (una por jugador, día y tipo) al consultar el apartado y cada minuto en el servidor.
const { db, settings, audit } = require('../db');
const { isoWeekday } = require('./util');

const HOUR = 3600e3;

// Fecha y hora de Madrid para un instante
function madridParts(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, sec: Number(p.second) };
}
// Instante (Date) correspondiente a una fecha y hora de Madrid
function madridToDate(date, time) {
  const [y, m, d] = date.split('-').map(Number), [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const p = madridParts(new Date(guess));
  const [py, pm, pd] = p.date.split('-').map(Number), [ph, pmin] = p.time.split(':').map(Number);
  const off = Date.UTC(py, pm - 1, pd, ph, pmin) - guess;
  return new Date(guess - off);
}
const sqlUtc = d => d.toISOString().slice(0, 19).replace('T', ' '); // formato de datetime('now')
const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// Horas (desde el aviso de RPE) hasta el último aviso y hasta la multa. Configurables en Multas → Ajustes.
function cfg(s = settings()) {
  const f = s.fines || {};
  const fineHours = Number(f.fineHours) > 0 ? Number(f.fineHours) : 24;
  let reminderHours = Number(f.reminderHours) > 0 ? Number(f.reminderHours) : fineHours - 1;
  if (reminderHours >= fineHours) reminderHours = Math.max(0.5, fineHours - 1);
  return { ...f, fineHours, reminderHours, rpeTime: s.notifications?.rpe?.time || '22:00' };
}

// Ajustes de las multas de wellness (Multas → Ajustes)
const W_DEF = { enabled: true, startDate: null, days: [2, 4, 5], deadline: '14:00', reminder: true, reminderTime: '13:00', amount: 2, amountLate: 2 };
function cfgW(s = settings()) {
  const w = { ...W_DEF, ...(s.fines?.wellness || {}) };
  return { ...w, enabled: !!(w.enabled && w.startDate), days: Array.isArray(w.days) ? w.days : W_DEF.days };
}
// Día con multa de wellness: día de la semana configurado y que no sea día de partido
function isWellnessDay(date, w = cfgW()) {
  if (!w.days.includes(isoWeekday(date))) return false;
  if (db.prepare('SELECT 1 FROM matches WHERE date=?').get(date)) return false;
  if (db.prepare("SELECT 1 FROM team_sessions WHERE date=? AND session_type='Partido'").get(date)) return false;
  return true;
}
// Primer registro de wellness de ese día (aunque luego se haya corregido)
const firstWellness = (pid, date) => db.prepare('SELECT MIN(created_at) AS at FROM wellness_entries WHERE player_id=? AND date=?').get(pid, date).at;

// Día de entrenamiento: hay sesión programada (no partido) o es día colectivo habitual sin partido ese día
function isTrainingDay(date, s = settings()) {
  if (db.prepare('SELECT 1 FROM matches WHERE date=?').get(date)) return false; // día de partido
  if (db.prepare("SELECT 1 FROM team_sessions WHERE date=? AND session_type!='Partido'").get(date)) return true;
  if (db.prepare("SELECT 1 FROM team_sessions WHERE date=? AND session_type='Partido'").get(date)) return false;
  return (s.collectiveDays || []).includes(isoWeekday(date));
}

// Jugadores del primer equipo obligados a registrar el RPE ese día (con cuenta activa, sin lesión, sin ausencia marcada)
function eligible(date, noticeAt) {
  return db.prepare(`SELECT p.id AS player_id, u.id AS user_id, p.first_name, p.last_name FROM users u
      JOIN players p ON p.id=u.player_id JOIN categories c ON c.id=p.category_id
    WHERE u.role='player' AND u.active=1 AND p.active=1 AND c.code='senior' AND u.created_at <= @notice
      AND (p.joined_at IS NULL OR p.joined_at <= @d)
      AND p.id != @tfm
      AND NOT EXISTS (SELECT 1 FROM injuries i WHERE i.player_id=p.id AND i.injury_date <= @d
        AND (i.status!='completada' OR (i.closed_at IS NOT NULL AND substr(i.closed_at,1,10) >= @d)))
      AND NOT EXISTS (SELECT 1 FROM team_attendance a JOIN team_sessions t ON t.id=a.session_id
        WHERE a.player_id=p.id AND t.date=@d AND a.status IN ('ausente','justificada','lesionado'))`).all({ d: date, notice: sqlUtc(noticeAt), tfm: settings().tfm?.player_id || -1 }); // el deportista del TFM no tiene multas del primer equipo
}
// Primer registro de RPE de la sesión de ese día (los rellenos automáticos no cuentan)
const firstRpe = (pid, date) => db.prepare(`SELECT MIN(created_at) AS at FROM load_entries WHERE player_id=? AND date=? AND kind='colectivo' AND notes!='Relleno automático'`).get(pid, date).at;

// Genera las multas vencidas. Devuelve cuántas se han creado.
function settle(now = new Date()) {
  const s = settings(), c = cfg(s);
  let created = settleWellness(now, s);
  if (!c.enabled || !c.startDate) return created;
  const today = madridParts(now).date;
  for (let d = c.startDate; d <= today; d = addDays(d, 1)) {
    if (!isTrainingDay(d, s)) continue;
    const notice = madridToDate(d, c.rpeTime), deadline = new Date(notice.getTime() + c.fineHours * HOUR);
    if (now < deadline) continue;
    for (const pl of eligible(d, notice)) {
      if (db.prepare("SELECT 1 FROM fines WHERE player_id=? AND date=? AND kind='rpe'").get(pl.player_id, d)) continue;
      const at = firstRpe(pl.player_id, d);
      if (at && at <= sqlUtc(deadline)) continue;
      const sub = at ? 'fuera_plazo' : 'no_completado';
      const id = db.prepare("INSERT INTO fines(player_id,date,kind,subtype,reason,amount,deadline,rpe_at) VALUES (?,?,'rpe',?,?,?,?,?)")
        .run(pl.player_id, d, sub, reasonFor(sub, c), amountFor(sub, c), sqlUtc(deadline), at || null).lastInsertRowid;
      audit('fine', id, 'auto_create', null, { player_id: pl.player_id, date: d, subtype: sub }, null);
      created++;
    }
  }
  // Si un jugador multado por no completar el RPE lo entrega después, la multa pasa a «fuera de plazo»
  for (const f of db.prepare("SELECT * FROM fines WHERE kind='rpe' AND subtype='no_completado' AND status='pendiente'").all()) {
    const at = firstRpe(f.player_id, f.date);
    if (!at) continue;
    db.prepare("UPDATE fines SET subtype='fuera_plazo', rpe_at=?, reason=?, amount=? WHERE id=?").run(at, reasonFor('fuera_plazo', c), amountFor('fuera_plazo', c), f.id);
    audit('fine', f.id, 'auto_late', { subtype: 'no_completado', amount: f.amount }, { subtype: 'fuera_plazo' }, null);
  }
  return created;
}
function settleWellness(now = new Date(), s = settings()) {
  const w = cfgW(s);
  if (!w.enabled) return 0;
  const today = madridParts(now).date;
  let created = 0;
  for (let d = w.startDate; d <= today; d = addDays(d, 1)) {
    if (!isWellnessDay(d, w)) continue;
    const deadline = madridToDate(d, w.deadline);
    if (now < deadline) continue;
    for (const pl of eligible(d, madridToDate(d, w.reminderTime))) {
      if (db.prepare("SELECT 1 FROM fines WHERE player_id=? AND date=? AND kind='wellness'").get(pl.player_id, d)) continue;
      const at = firstWellness(pl.player_id, d);
      if (at && at <= sqlUtc(deadline)) continue;
      const sub = at ? 'fuera_plazo' : 'no_completado';
      const id = db.prepare("INSERT INTO fines(player_id,date,kind,subtype,reason,amount,deadline,rpe_at) VALUES (?,?,'wellness',?,?,?,?,?)")
        .run(pl.player_id, d, sub, reasonW(sub, w), amountFor(sub, w), sqlUtc(deadline), at || null).lastInsertRowid;
      audit('fine', id, 'auto_create', null, { player_id: pl.player_id, date: d, kind: 'wellness', subtype: sub }, null);
      created++;
    }
  }
  for (const f of db.prepare("SELECT * FROM fines WHERE kind='wellness' AND subtype='no_completado' AND status='pendiente'").all()) {
    const at = firstWellness(f.player_id, f.date);
    if (!at) continue;
    db.prepare("UPDATE fines SET subtype='fuera_plazo', rpe_at=?, reason=?, amount=? WHERE id=?").run(at, reasonW('fuera_plazo', w), amountFor('fuera_plazo', w), f.id);
    audit('fine', f.id, 'auto_late', { subtype: 'no_completado', amount: f.amount }, { subtype: 'fuera_plazo' }, null);
  }
  return created;
}
const reasonW = (sub, w) => (sub === 'fuera_plazo' ? `Wellness entregado fuera de plazo (después de las ${w.deadline})` : `Wellness no completado antes de las ${w.deadline}`);
// Aviso «te queda 1 hora para el wellness»: hoy es día de multa y es la hora del aviso → fecha de hoy
function reminderDueW(now = new Date()) {
  const w = cfgW();
  if (!w.enabled || w.reminder === false) return null;
  const m = madridParts(now);
  return m.date >= w.startDate && m.time === w.reminderTime && isWellnessDay(m.date, w) ? m.date : null;
}
function reminderTargetsW(date) {
  const w = cfgW();
  return eligible(date, madridToDate(date, w.reminderTime)).filter(pl => !firstWellness(pl.player_id, date)
    && db.prepare('SELECT 1 FROM push_subscriptions WHERE user_id=?').get(pl.user_id));
}
const amountFor = (sub, c) => (sub === 'fuera_plazo' ? Number(c.amountLate ?? c.amount) : Number(c.amount)) || 0;
const reasonFor = (sub, c) => (sub === 'fuera_plazo'
  ? `RPE entregado fuera de plazo (después de las ${String(c.fineHours).replace('.', ',')} h)`
  : `RPE no completado en las ${String(c.fineHours).replace('.', ',')} h siguientes al aviso`);

// Jugadores (con avisos activados) a los que hay que recordar que queda 1 hora para el RPE del día `date`
function reminderTargets(date) {
  const notice = madridToDate(date, cfg().rpeTime);
  return eligible(date, notice).filter(pl => !firstRpe(pl.player_id, date)
    && db.prepare('SELECT 1 FROM push_subscriptions WHERE user_id=?').get(pl.user_id));
}
// ¿Toca enviar ahora el último aviso antes de la multa? Devuelve la fecha del entrenamiento o null.
function reminderDue(now = new Date()) {
  const s = settings(), c = cfg(s);
  if (!c.enabled || c.reminder === false) return null;
  const m = madridParts(now);
  for (let k = 0; k <= Math.ceil(c.reminderHours / 24) + 1; k++) {
    const date = addDays(m.date, -k);
    if (date < c.startDate || !isTrainingDay(date, s)) continue;
    const at = madridParts(new Date(madridToDate(date, c.rpeTime).getTime() + c.reminderHours * HOUR));
    if (at.date === m.date && at.time === m.time) return date;
  }
  return null;
}

module.exports = { cfg, cfgW, W_DEF, isWellnessDay, settleWellness, reminderDueW, reminderTargetsW, settle, reminderTargets, reminderDue, isTrainingDay, madridParts, madridToDate };
