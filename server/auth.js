'use strict';
// Autenticación: nombre completo + PIN. Sesiones en servidor con cookie httpOnly.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, nameKey } = require('./db');

const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
const COOKIE = 'scpf_sid';
const SECURE_COOKIE = process.env.COOKIE_SECURE === '1';

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// Código de configuración inicial: se imprime en la consola del servidor
// mientras no exista ningún administrador (evita que un tercero cree la cuenta).
let setupCode = null;
function ensureSetupCode() {
  const hasAdmin = db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get();
  if (hasAdmin) { setupCode = null; return null; }
  if (!setupCode) setupCode = process.env.SETUP_CODE || crypto.randomInt(100000, 999999).toString();
  return setupCode;
}
function needsSetup() { return !db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get(); }

function validPin(pin) { return typeof pin === 'string' && /^[0-9A-Za-z]{4,32}$/.test(pin); }
function hashPin(pin) { return bcrypt.hashSync(pin, 10); }
function generatePin() { return crypto.randomInt(0, 1000000).toString().padStart(6, '0'); }

// Limitador de intentos de acceso (en memoria)
const attempts = new Map();
function tooMany(key) {
  const now = Date.now();
  const a = (attempts.get(key) || []).filter(t => now - t < 15 * 60 * 1000);
  attempts.set(key, a);
  return a.length >= 8;
}
function fail(key) { (attempts.get(key) || attempts.set(key, []).get(key)).push(Date.now()); }

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)').run(sha(token), userId, expires);
  db.prepare("UPDATE users SET last_login=datetime('now') WHERE id=?").run(userId);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: SECURE_COOKIE, maxAge: SESSION_DAYS * 864e5, path: '/' });
}

function login(req, res) {
  const { name, pin } = req.body || {};
  const key = nameKey(name);
  const ipKey = (req.ip || '') + '|' + key;
  if (tooMany(ipKey)) return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
  const u = db.prepare('SELECT * FROM users WHERE username_key=? AND active=1').get(key);
  if (!u || !pin || !bcrypt.compareSync(String(pin), u.pin_hash)) {
    fail(ipKey);
    return res.status(401).json({ error: 'Nombre o PIN incorrectos.' });
  }
  attempts.delete(ipKey);
  createSession(res, u.id);
  res.json({ ok: true, user: publicUser(u) });
}

function logout(req, res) {
  const t = req.cookies?.[COOKIE];
  if (t) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(t));
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
}

function publicUser(u) {
  return { id: u.id, name: u.display_name, role: u.role, playerId: u.player_id, mustChangePin: !!u.must_change_pin };
}

// Middleware: carga el usuario de la sesión
function loadUser(req, _res, next) {
  const t = req.cookies?.[COOKIE];
  if (t) {
    const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=? AND s.expires_at > ? AND u.active=1`).get(sha(t), new Date().toISOString());
    if (row) req.user = row;
  }
  next();
}
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión no iniciada.' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión no iniciada.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Acceso restringido al preparador físico.' });
  next();
}
// Preparador o entrenador (el entrenador solo puede consultar)
function requireStaff(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión no iniciada.' });
  if (req.user.role !== 'admin' && req.user.role !== 'coach') return res.status(403).json({ error: 'Acceso restringido.' });
  next();
}
// Primer equipo: el preparador puede todo; el entrenador, solo consultar (GET)
function requireTeamRead(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión no iniciada.' });
  if (req.user.role === 'admin') return next();
  if (req.user.role === 'coach' && req.method === 'GET') return next();
  if (req.user.role === 'coach') return res.status(403).json({ error: 'La cuenta de entrenador es de solo lectura.' });
  return res.status(403).json({ error: 'Acceso restringido al preparador físico.' });
}
function requirePlayer(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sesión no iniciada.' });
  if (req.user.role !== 'player' || !req.user.player_id) return res.status(403).json({ error: 'Solo para jugadores.' });
  next();
}

// Recuperar el acceso del preparador si olvida su PIN (no hay recuperación por correo).
// En Render: variable de entorno RESET_ADMIN_PIN = PIN provisional (mín. 6 letras o números) → al arrancar,
// la cuenta del preparador (primera cuenta de administrador) recibe ese PIN, se cierran sus sesiones y al entrar
// la app le obliga a elegir uno nuevo. Cada valor se aplica una sola vez; después hay que borrar la variable.
function resetAdminFromEnv() {
  const pin = process.env.RESET_ADMIN_PIN;
  if (!pin) return;
  const mark = sha('reset-admin:' + pin);
  if (db.prepare("SELECT value FROM settings WHERE key='_admin_pin_reset'").get()?.value === mark) {
    console.log('RESET_ADMIN_PIN ya se aplicó: bórrala en Render (Environment).'); return;
  }
  if (!validPin(pin) || pin.length < 6) { console.error('RESET_ADMIN_PIN no válido: usa al menos 6 letras o números, sin espacios ni símbolos.'); return; }
  const u = db.prepare("SELECT id, display_name FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
  if (!u) return;
  db.transaction(() => {
    db.prepare('UPDATE users SET pin_hash=?, must_change_pin=1, active=1 WHERE id=?').run(hashPin(pin), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    db.prepare("INSERT INTO settings(key,value) VALUES('_admin_pin_reset',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(mark);
    db.prepare("INSERT INTO audit_log(entity, entity_id, action, user_id) VALUES ('user', ?, 'reset_pin_env', ?)").run(u.id, u.id);
  })();
  console.log(`PIN provisional aplicado a la cuenta del preparador. Usuario: «${u.display_name}». Borra RESET_ADMIN_PIN en Render.`);
}

function purgeSessions() { db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString()); }

module.exports = {
  login, logout, loadUser, requireAuth, requireAdmin, requireStaff, requireTeamRead, requirePlayer, createSession, publicUser,
  hashPin, validPin, generatePin, ensureSetupCode, needsSetup, purgeSessions, resetAdminFromEnv, COOKIE,
  getSetupCode: () => setupCode,
};
