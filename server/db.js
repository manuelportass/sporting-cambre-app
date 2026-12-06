'use strict';
// Base de datos común (SQLite). Un único registro por jugador con id estable;
// todos los módulos se relacionan por players.id, nunca por el nombre.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });

const db = new Database(process.env.DB_FILE || path.join(DATA_DIR, 'app.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,          -- infantil | cadete | juvenil | senior
  name TEXT NOT NULL,
  sort INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  name_key TEXT NOT NULL,             -- nombre normalizado (detección de duplicados)
  category_id INTEGER REFERENCES categories(id),
  position TEXT,
  dominant_leg TEXT,                  -- derecha | izquierda | ambas
  joined_at TEXT,
  photo_file_id INTEGER,
  notes TEXT,
  availability TEXT DEFAULT 'pendiente', -- disponible | limitado | no_disponible | pendiente
  custom TEXT DEFAULT '{}',
  active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_players_key ON players(name_key);

-- Datos personales separados de los de rendimiento (permisos)
CREATE TABLE IF NOT EXISTS player_private (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  birth_date TEXT,
  weight_kg REAL,
  height_cm REAL,
  anthropometry TEXT,
  sports_history TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username_key TEXT UNIQUE NOT NULL,  -- nombre completo normalizado
  display_name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','player','coach')), -- coach = entrenador (solo lectura del primer equipo)
  player_id INTEGER UNIQUE REFERENCES players(id) ON DELETE CASCADE,
  active INTEGER DEFAULT 1,
  must_change_pin INTEGER DEFAULT 0,
  last_login TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY,
  owner_type TEXT NOT NULL,           -- player_photo | injury | club
  owner_id INTEGER,
  original_name TEXT,
  mime TEXT,
  size INTEGER,
  stored_name TEXT NOT NULL,
  uploaded_by INTEGER,
  uploaded_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  user_id INTEGER,
  at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_audit_entity ON audit_log(entity, entity_id);

-- ===== MÓDULO 1: GIMNASIO =====
CREATE TABLE IF NOT EXISTS gym_slots (
  id INTEGER PRIMARY KEY,
  weekday INTEGER NOT NULL,           -- 2 = martes, 3 = miércoles (ISO: 1 lunes)
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  label TEXT,
  category_id INTEGER REFERENCES categories(id),
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS gym_assignments (     -- asignación habitual
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  slot_id INTEGER NOT NULL REFERENCES gym_slots(id) ON DELETE CASCADE,
  PRIMARY KEY (player_id, slot_id)
);
CREATE TABLE IF NOT EXISTS gym_sessions (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  slot_id INTEGER NOT NULL REFERENCES gym_slots(id) ON DELETE CASCADE,
  cancelled INTEGER DEFAULT 0,
  notes TEXT,
  UNIQUE (date, slot_id)
);
CREATE TABLE IF NOT EXISTS gym_attendance (
  id INTEGER PRIMARY KEY,
  session_id INTEGER NOT NULL REFERENCES gym_sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pendiente', -- presente | ausente | justificada | pendiente | movido
  origin TEXT NOT NULL DEFAULT 'habitual',  -- habitual | puntual | cambio_franja
  moved_slot_id INTEGER,                     -- destino (si movido) u origen (si cambio_franja)
  note TEXT,
  updated_by INTEGER,
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE (session_id, player_id)
);

-- ===== MÓDULO 2: LESIONES =====
CREATE TABLE IF NOT EXISTS rehab_phases (
  id INTEGER PRIMARY KEY,
  sort INTEGER NOT NULL,
  name TEXT NOT NULL,
  objectives TEXT,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS injuries (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  injury_date TEXT NOT NULL,
  zone TEXT,
  diagnosis TEXT,
  laterality TEXT,                    -- derecha | izquierda | bilateral
  injury_type TEXT,
  mechanism TEXT,
  diagnostics TEXT,                   -- pruebas y valoración del profesional sanitario
  previous_injuries TEXT,
  symptoms TEXT,
  restrictions TEXT,
  coach_notes TEXT,
  status TEXT NOT NULL DEFAULT 'activa', -- activa | readaptacion | reincorporacion | completada
  phase_id INTEGER REFERENCES rehab_phases(id),
  phase_objectives TEXT,
  pending_criteria TEXT,
  next_review TEXT,
  return_training_date TEXT,
  return_match_date TEXT,
  closed_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS injury_phase_history (
  id INTEGER PRIMARY KEY,
  injury_id INTEGER NOT NULL REFERENCES injuries(id) ON DELETE CASCADE,
  from_phase_id INTEGER,
  to_phase_id INTEGER,
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  user_id INTEGER,
  at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT UNIQUE NOT NULL,
  keys TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  last_ok TEXT,
  failures INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS injury_tests (     -- tests de evolución de lesionados (lado lesionado vs sano)
  id INTEGER PRIMARY KEY,
  injury_id INTEGER NOT NULL REFERENCES injuries(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- movilidad | ybt | fuerza | salto | perimetro
  data TEXT NOT NULL,                 -- valores y resultados calculados (JSON)
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS fines (            -- multas del primer equipo
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date TEXT NOT NULL,                 -- día del entrenamiento
  kind TEXT NOT NULL DEFAULT 'rpe',
  reason TEXT,
  amount REAL NOT NULL,
  deadline TEXT,                      -- límite (UTC) para registrar el RPE
  status TEXT NOT NULL DEFAULT 'pendiente', -- pendiente | pagada | anulada
  note TEXT,
  resolved_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE (player_id, date, kind)
);
CREATE TABLE IF NOT EXISTS push_log (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,                 -- wellness | rpe | eva | prueba | manual
  date TEXT NOT NULL,
  user_id INTEGER,
  sent INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS injury_pain (
  id INTEGER PRIMARY KEY,
  injury_id INTEGER NOT NULL REFERENCES injuries(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  eva INTEGER NOT NULL,               -- dolor percibido durante la sesión (EVA 0-10), lo registra el jugador
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(injury_id, date)
);
CREATE TABLE IF NOT EXISTS injury_entries (
  id INTEGER PRIMARY KEY,
  injury_id INTEGER NOT NULL REFERENCES injuries(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  phase_id INTEGER,
  exercises TEXT DEFAULT '[]',        -- [{name, sets, reps, load, other}]
  pain REAL,
  response TEXT,
  incidents TEXT,
  review_date TEXT,
  pending_criteria TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

-- ===== MÓDULO 3: PRIMER EQUIPO =====
CREATE TABLE IF NOT EXISTS team_sessions (       -- entrenamientos colectivos programados
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  session_type TEXT NOT NULL DEFAULT 'Entrenamiento',
  planned_minutes INTEGER,
  notes TEXT,
  track_missing INTEGER DEFAULT 1,     -- 0: sesión importada del histórico (no se reclaman RPE)
  UNIQUE (date, session_type)
);
CREATE TABLE IF NOT EXISTS team_attendance (
  session_id INTEGER NOT NULL REFERENCES team_sessions(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL,               -- presente | ausente | justificada | lesionado
  note TEXT,
  PRIMARY KEY (session_id, player_id)
);
CREATE TABLE IF NOT EXISTS load_entries (        -- RPE colectivo y entrenamientos adicionales
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('colectivo','adicional','partido')),
  session_type TEXT NOT NULL,
  description TEXT,
  duration_min REAL NOT NULL,
  rpe REAL NOT NULL,
  load_au REAL NOT NULL,              -- duración × RPE, calculada en el servidor
  notes TEXT NOT NULL,
  team_session_id INTEGER REFERENCES team_sessions(id) ON DELETE SET NULL,
  match_id INTEGER,
  status TEXT NOT NULL DEFAULT 'valido', -- valido | anulado
  superseded_by INTEGER,
  created_by INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_load_player_date ON load_entries(player_id, date);
CREATE TABLE IF NOT EXISTS wellness_entries (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  scores TEXT NOT NULL,               -- {clave: puntuación}
  notes TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'valido',
  superseded_by INTEGER,
  created_by INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_well_player_date ON wellness_entries(player_id, date);
CREATE TABLE IF NOT EXISTS correction_requests (
  id INTEGER PRIMARY KEY,
  entity TEXT NOT NULL,               -- load | wellness
  entity_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  proposed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente', -- pendiente | aprobada | rechazada
  resolved_by INTEGER,
  resolved_at TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  season TEXT NOT NULL,
  competition TEXT,
  matchday TEXT,
  date TEXT NOT NULL,
  opponent TEXT NOT NULL,
  home_away TEXT,                     -- local | visitante
  goals_for INTEGER,
  goals_against INTEGER,
  duration_min INTEGER DEFAULT 90,
  notes TEXT,
  source TEXT DEFAULT 'manual',
  source_ref TEXT,
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE (season, date, opponent)
);
CREATE TABLE IF NOT EXISTS match_stats (
  id INTEGER PRIMARY KEY,
  match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  called_up INTEGER DEFAULT 1,
  started INTEGER,
  minutes INTEGER,
  goals INTEGER DEFAULT 0,
  assists INTEGER,
  yellow INTEGER DEFAULT 0,
  red INTEGER DEFAULT 0,
  extra TEXT DEFAULT '{}',
  source TEXT DEFAULT 'manual',
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE (match_id, player_id)
);
CREATE TABLE IF NOT EXISTS player_aliases (      -- nombres en fuentes externas -> jugador
  alias_key TEXT PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS test_types (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  family TEXT,                        -- resistencia | salto | sprint | otro
  fields TEXT NOT NULL,               -- [{key,label,unit,decimals,better:'higher'|'lower'|null}]
  protocol TEXT,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS test_results (
  id INTEGER PRIMARY KEY,
  test_type_id INTEGER NOT NULL REFERENCES test_types(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  values_json TEXT NOT NULL,
  device TEXT,
  protocol TEXT,
  conditions TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`;

db.exec(SCHEMA);
// Migraciones de bases de datos creadas con versiones anteriores
const cols = t => db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
if (!cols('player_private').includes('age')) db.exec('ALTER TABLE player_private ADD COLUMN age INTEGER');
// Disponibilidad: solo disponible / limitado / lesionado
db.exec("UPDATE players SET availability='disponible' WHERE availability IS NULL OR availability='pendiente'; UPDATE players SET availability='lesionado' WHERE availability='no_disponible'");
// Sexo (necesario para el VO₂máx estimado del 30-15 IFT). El primer equipo es masculino: se rellena una sola vez y se puede corregir en la ficha.
if (!cols('players').includes('sex')) {
  db.exec('ALTER TABLE players ADD COLUMN sex TEXT');
  db.exec("UPDATE players SET sex='M' WHERE category_id IN (SELECT id FROM categories WHERE code='senior')");
}
// Rol «coach» (entrenador, solo lectura del primer equipo): las bases de datos anteriores solo admitían admin/player
if (!/'coach'/.test(db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get().sql)) {
  db.pragma('foreign_keys = OFF');
  db.exec(`BEGIN;
    CREATE TABLE users_new (
      id INTEGER PRIMARY KEY, username_key TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL, pin_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','player','coach')),
      player_id INTEGER UNIQUE REFERENCES players(id) ON DELETE CASCADE,
      active INTEGER DEFAULT 1, must_change_pin INTEGER DEFAULT 0, last_login TEXT, created_at TEXT DEFAULT (datetime('now')));
    INSERT INTO users_new(id,username_key,display_name,pin_hash,role,player_id,active,must_change_pin,last_login,created_at)
      SELECT id,username_key,display_name,pin_hash,role,player_id,active,must_change_pin,last_login,created_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_new RENAME TO users;
    COMMIT;`);
  db.pragma('foreign_keys = ON');
}
// Lesiones: catálogo predefinido (protocolo por fases), grado, contexto, anamnesis y criterios de progresión marcados
for (const [c, t] of [['catalog_key', 'TEXT'], ['grade', 'TEXT'], ['context', 'TEXT'], ['anamnesis', 'TEXT'], ['criteria', 'TEXT']])
  if (!cols('injuries').includes(c)) db.exec(`ALTER TABLE injuries ADD COLUMN ${c} ${t}`);
db.exec(`CREATE TABLE IF NOT EXISTS injury_custom_types (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, region TEXT, type TEXT, created_at TEXT DEFAULT (datetime('now')))`);
// Multas: tipo de incumplimiento (no_completado = sin RPE · fuera_plazo = RPE entregado tarde)
if (!cols('fines').includes('subtype')) {
  db.exec("ALTER TABLE fines ADD COLUMN subtype TEXT NOT NULL DEFAULT 'no_completado'");
  db.exec('ALTER TABLE fines ADD COLUMN rpe_at TEXT');
}
// Capitán del equipo: puede consultar las multas del equipo desde su app
if (!cols('fines').includes('paid_by')) db.exec('ALTER TABLE fines ADD COLUMN paid_by TEXT'); // quién la marcó como pagada (preparador o capitán)
if (!cols('players').includes('is_captain')) db.exec('ALTER TABLE players ADD COLUMN is_captain INTEGER NOT NULL DEFAULT 0');
// Apodo del jugador (saludo en su pantalla de inicio)
if (!cols('players').includes('nickname')) db.exec('ALTER TABLE players ADD COLUMN nickname TEXT');
if (!cols('team_sessions').includes('track_missing')) db.exec('ALTER TABLE team_sessions ADD COLUMN track_missing INTEGER DEFAULT 1');

// ---------- Configuración por defecto ----------
const DEFAULT_SETTINGS = {
  club: {
    name: 'Sporting Cambre',
    coachName: 'José Manuel Portas Vázquez',
    crestFileId: null,
    primary: '#ffffff',   // color principal del club: blanco
    accent: '#dc0b11',    // color secundario: rojo del escudo
  },
  collectiveDays: [2, 4, 5], // martes, jueves, viernes
  load: {
    method: 'rolling',          // rolling | ewma
    acuteDays: 7,
    chronicDays: 28,
    minChronicDays: 21,         // exposición mínima para considerar válida la carga crónica
    maxMissingChronic: 0,       // registros pendientes tolerados en la ventana crónica (solo modo «estricto»)
    // RPE que faltan: 'imputar' (cada sesión sin RPE se estima con la media de sus sesiones completadas),
    // 'conocidos' (solo los días con dato) o 'estricto' (cualquier pendiente anula el cálculo)
    missingMode: 'imputar',
    minCompletedAcute: 0.5,     // proporción mínima de sesiones con RPE en la última semana
    minCompletedChronic: 0.7,   // y en las últimas 4 semanas
    ewmaAcuteDays: 7,
    ewmaChronicDays: 28,
    matchRpe: 10,               // RPE fijo de los partidos: carga = minutos jugados × 10
  },
  // Bandas de ACWR: valores iniciales editables. No son predictivos de lesión.
  acwrBands: {
    green: [0.8, 1.3],
    yellow: [[0.7, 0.8], [1.3, 1.4]],
    orange: [[0.5, 0.7], [1.4, 1.5]],
    note: 'Valores iniciales editables tomados de la literatura habitualmente citada (zona 0,8–1,3; Gabbett, 2016). Orientativos: no predicen lesiones ni constituyen un diagnóstico individual.',
  },
  // Variación semanal de carga aguda respecto a la semana previa (%). Editable.
  weeklyChangeBands: { green: 10, yellow: 15, orange: 25 },
  rpeScale: [
    'Reposo', 'Muy, muy suave', 'Suave', 'Moderado', 'Algo duro', 'Duro', 'Duro +', 'Muy duro', 'Muy duro +', 'Casi máximo', 'Máximo',
  ],
  wellness: {
    min: 1,
    max: 5,
    items: [
      { key: 'sueno', label: 'Calidad del sueño', higherIsBetter: true, anchors: ['Muy mala', 'Mala', 'Normal', 'Buena', 'Excelente'] },
      { key: 'fatiga', label: 'Fatiga', higherIsBetter: true, anchors: ['Agotado', 'Muy cansado', 'Normal', 'Fresco', 'Muy fresco'] },
      { key: 'dolor', label: 'Dolor muscular', higherIsBetter: true, anchors: ['Dolor muy intenso', 'Dolor intenso', 'Molestias', 'Leve', 'Sin dolor'] },
      { key: 'estres', label: 'Estrés', higherIsBetter: true, anchors: ['Muy estresado', 'Estresado', 'Normal', 'Relajado', 'Muy relajado'] },
      { key: 'animo', label: 'Estado de ánimo', higherIsBetter: true, anchors: ['Muy bajo', 'Bajo', 'Normal', 'Bueno', 'Muy bueno'] },
      { key: 'recuperacion', label: 'Percepción de recuperación', higherIsBetter: true, anchors: ['Nada recuperado', 'Poco recuperado', 'Parcialmente', 'Bastante', 'Totalmente recuperado'] },
    ],
    // Umbrales sobre la puntuación normalizada 0–100 % (100 = estado más favorable)
    bands: { green: 75, yellow: 50, orange: 25 },
  },
  painScale: { min: 0, max: 10, label: 'EVA 0–10 (0 = sin dolor, 10 = máximo dolor imaginable)' },
  playerCustomFields: [],   // [{key,label,type}]
  // Qué puede ver cada jugador de sus propios datos
  playerView: { showLoad: true, showAcwr: true, showTests: true, showStats: true },
  // Recordatorios al móvil (notificaciones push). Hora de Madrid; solo a quien no lo ha registrado.
  notifications: { enabled: true, wellness: { enabled: true, time: '17:00' }, rpe: { enabled: true, time: '22:00' }, eva: { enabled: true, time: '22:00' } },
  // Multas por no registrar el RPE en las 24 h siguientes al aviso (desde la fecha de inicio)
  // amount = RPE no completado · amountLate = RPE entregado fuera de plazo
  // TFM: un deportista; avisos con enlace a Google Forms (no se rellenan en la app)
  tfm: { player_id: null, startDate: null, injuredSide: 'derecha', injury: '', surgeryDate: null,
    wellnessUrl: 'https://forms.gle/odXd1B19XcWjfWgW7', rpeUrl: 'https://forms.gle/Lt6PFTvBdUk16Z8V6',
    wellnessReminder: true, wellnessTime: '09:00', wellnessDays: [1, 2, 3, 4, 5, 6, 7],
    rpeReminder: true, rpeTime: '22:00', rpeDays: [1, 3, 4],
    readiness: { n: 5, min: 3, wellAmber: -10, wellRed: -20, cmjAmber: -5, cmjRed: -10 } },
  fines: { enabled: true, startDate: '2026-11-02', amount: 2, amountLate: 2, reminder: true, reminderHours: 23, fineHours: 24,
    // Wellness: martes, jueves y viernes, antes de las 14:00 (aviso a las 13:00). startDate se fija al instalar la mejora.
    wellness: { enabled: true, startDate: null, days: [2, 4, 5], deadline: '14:00', reminder: true, reminderTime: '13:00', amount: 2, amountLate: 2 } },
  sessionTypes: ['Entrenamiento', 'Recuperación', 'Activación'],
  extraTypes: ['Fuerza / gimnasio', 'Carrera continua', 'Intervalos', 'Fisioterapia / readaptación', 'Movilidad', 'Otro deporte', 'Otro'],
};

const getSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
const putSetting = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');

function settings() {
  const out = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    const row = getSetting.get(k);
    const def = DEFAULT_SETTINGS[k];
    const val = row ? JSON.parse(row.value) : def;
    // Los objetos guardados se completan con las claves nuevas por defecto
    out[k] = def && typeof def === 'object' && !Array.isArray(def) && val && typeof val === 'object' && !Array.isArray(val) ? { ...def, ...val } : val;
  }
  return out;
}
function setSetting(key, value) {
  if (!(key in DEFAULT_SETTINGS)) throw new Error('Clave de configuración desconocida: ' + key);
  putSetting.run(key, JSON.stringify(value));
}

function seed() {
  const cats = [['infantil', 'Infantil', 1], ['cadete', 'Cadete', 2], ['juvenil', 'Juvenil', 3], ['senior', 'Primer equipo sénior', 4]];
  const ins = db.prepare('INSERT OR IGNORE INTO categories(code,name,sort) VALUES (?,?,?)');
  cats.forEach(c => ins.run(...c));

  if (!db.prepare('SELECT 1 FROM rehab_phases LIMIT 1').get()) {
    const p = db.prepare('INSERT INTO rehab_phases(sort,name,objectives) VALUES (?,?,?)');
    [
      'Fase inicial y control de síntomas',
      'Recuperación de movilidad, fuerza básica y función',
      'Desarrollo de fuerza y control neuromuscular',
      'Introducción progresiva de carrera y tareas específicas',
      'Reincorporación al entrenamiento colectivo',
      'Retorno a la competición y seguimiento posterior',
    ].forEach((n, i) => p.run(i + 1, n, null));
  }

  if (!db.prepare('SELECT 1 FROM test_types LIMIT 1').get()) {
    const t = db.prepare('INSERT INTO test_types(name,family,fields,protocol) VALUES (?,?,?,?)');
    t.run('30-15 Intermittent Fitness Test', 'resistencia', JSON.stringify([
      { key: 'vift', label: 'VIFT', unit: 'km/h', decimals: 1, better: 'higher' },
      { key: 'etapa', label: 'Última etapa completada', unit: '', decimals: 0, better: 'higher' },
    ]), 'Protocolo 30-15 IFT (Buchheit). Indicar superficie y condiciones.');
    t.run('CMJ bilateral', 'salto', JSON.stringify([{ key: 'altura', label: 'Altura', unit: 'cm', decimals: 1, better: 'higher' }]), 'Contramovimiento con manos en cadera.');
    t.run('CMJ pierna derecha', 'salto', JSON.stringify([{ key: 'altura', label: 'Altura', unit: 'cm', decimals: 1, better: 'higher' }]), 'CMJ unipodal derecho, manos en cadera.');
    t.run('CMJ pierna izquierda', 'salto', JSON.stringify([{ key: 'altura', label: 'Altura', unit: 'cm', decimals: 1, better: 'higher' }]), 'CMJ unipodal izquierdo, manos en cadera.');
    t.run('Sprint 10 m', 'sprint', JSON.stringify([{ key: 'tiempo', label: 'Tiempo', unit: 's', decimals: 2, better: 'lower' }]), 'Salida parada; indicar distancia de salida y sistema (fotocélulas, vídeo…).');
    t.run('Sprint 30 m', 'sprint', JSON.stringify([{ key: 'tiempo', label: 'Tiempo', unit: 's', decimals: 2, better: 'lower' }]), 'Salida parada; indicar distancia de salida y sistema (fotocélulas, vídeo…).');
  }
}
seed();
// Sentadilla: 1RM estimado (Brzycki, 1993) y perfil carga–velocidad por vídeo (20-40-60-80 % del 1RM)
{
  const ins = db.prepare('INSERT OR IGNORE INTO test_types(name,family,fields,protocol) VALUES (?,?,?,?)');
  ins.run('Sentadilla · 1RM estimado', 'fuerza', JSON.stringify([
    { key: 'peso', label: 'Peso levantado', unit: 'kg', decimals: 1, better: null },
    { key: 'reps', label: 'Repeticiones', unit: '', decimals: 0, better: null },
    { key: 'rm', label: '1RM estimado', unit: 'kg', decimals: 1, better: 'higher' },
  ]), 'Sentadilla trasera. 1RM estimado con la fórmula de Brzycki (1993): 1RM = peso / (1,0278 − 0,0278 × repeticiones). Fiable hasta 10 repeticiones.');
  db.prepare("UPDATE test_types SET protocol=REPLACE(protocol, 'Velocidad media concéntrica medida por vídeo (seguimiento del extremo de la barra).', '5 repeticiones por carga en el mismo vídeo; se registra la media de la velocidad media concéntrica (seguimiento del extremo de la barra).') WHERE name='Sentadilla · perfil carga–velocidad'").run();
  ins.run('Sentadilla · perfil carga–velocidad', 'fuerza', JSON.stringify([
    { key: 'v20', label: 'VMC media 20 % 1RM', unit: 'm/s', decimals: 2, better: 'higher' },
    { key: 'v40', label: 'VMC media 40 % 1RM', unit: 'm/s', decimals: 2, better: 'higher' },
    { key: 'v60', label: 'VMC media 60 % 1RM', unit: 'm/s', decimals: 2, better: 'higher' },
    { key: 'v80', label: 'VMC media 80 % 1RM', unit: 'm/s', decimals: 2, better: 'higher' },
    { key: 'rm', label: '1RM de referencia', unit: 'kg', decimals: 1, better: null },
  ]), 'Sentadilla trasera a máxima velocidad intencional en la fase concéntrica. 5 repeticiones por carga en el mismo vídeo; se registra la media de la velocidad media concéntrica (seguimiento del extremo de la barra).');
}
// Perímetros (cm) con índice cintura-cadera calculado
db.prepare('INSERT OR IGNORE INTO test_types(name,family,fields,protocol) VALUES (?,?,?,?)').run('Perímetros', 'antropometria', JSON.stringify([
  { key: 'cintura', label: 'Cintura', unit: 'cm', decimals: 1, better: null },
  { key: 'cadera', label: 'Cadera', unit: 'cm', decimals: 1, better: null },
  { key: 'icc', label: 'Índice cintura-cadera', unit: '', decimals: 2, better: null },
  { key: 'muslo_d', label: 'Muslo derecho', unit: 'cm', decimals: 1, better: null },
  { key: 'muslo_i', label: 'Muslo izquierdo', unit: 'cm', decimals: 1, better: null },
  { key: 'gluteo', label: 'Glúteo', unit: 'cm', decimals: 1, better: null },
  { key: 'gemelo_d', label: 'Gemelo derecho', unit: 'cm', decimals: 1, better: null },
  { key: 'gemelo_i', label: 'Gemelo izquierdo', unit: 'cm', decimals: 1, better: null },
]), 'Cinta métrica inextensible, jugador de pie y relajado, sin comprimir la piel. Mismo evaluador y mismos puntos de referencia en cada medición. El índice cintura-cadera se calcula solo (cintura / cadera).');
// Perímetros: gemelo derecho e izquierdo (añadidos después)
{
  const t = db.prepare("SELECT id, fields FROM test_types WHERE name='Perímetros'").get();
  const f = t && JSON.parse(t.fields);
  if (f && !f.some(x => x.key === 'gemelo_d')) {
    f.push({ key: 'gemelo_d', label: 'Gemelo derecho', unit: 'cm', decimals: 1, better: null }, { key: 'gemelo_i', label: 'Gemelo izquierdo', unit: 'cm', decimals: 1, better: null });
    db.prepare('UPDATE test_types SET fields=? WHERE id=?').run(JSON.stringify(f), t.id);
  }
}
// Perfil carga–velocidad: además de la velocidad media (VMC media de las 5 repeticiones), la velocidad máxima
// (la velocidad pico más alta de las 5 repeticiones de cada carga)
{
  const t = db.prepare("SELECT id, fields FROM test_types WHERE name='Sentadilla · perfil carga–velocidad'").get();
  const f = t && JSON.parse(t.fields);
  if (f && !f.some(x => x.key === 'p20')) {
    const i = f.findIndex(x => x.key === 'rm');
    f.splice(i < 0 ? f.length : i, 0, ...[20, 40, 60, 80].map(p => ({ key: 'p' + p, label: `V. máxima ${p} % 1RM`, unit: 'm/s', decimals: 2, better: 'higher' })));
    db.prepare('UPDATE test_types SET fields=?, protocol=? WHERE id=?').run(JSON.stringify(f), 'Sentadilla trasera a máxima velocidad intencional en la fase concéntrica. 5 repeticiones consecutivas por carga (20, 40, 60 y 80 % del 1RM) en un vídeo por carga. Por cada carga: velocidad media = media de la velocidad media concéntrica de las 5 repeticiones; velocidad máxima = velocidad pico más alta de las 5 repeticiones (seguimiento del extremo de la barra).', t.id);
  }
}
// Extensión activa de rodilla (AKE): se guarda el déficit de extensión (cuanto menor, mejor)
const AKE_FIELDS = [
  { key: 'ake_d', label: 'Extensión activa de rodilla · AKE · déficit (D)', unit: '°', decimals: 1, better: 'lower' },
  { key: 'ake_i', label: 'Extensión activa de rodilla · AKE · déficit (I)', unit: '°', decimals: 1, better: 'lower' },
];
const AKE_PROTO = 'Extensión de rodilla (AKE): sentado con la cadera a 90°, el jugador extiende la rodilla al máximo de forma activa; foto de lado con puntos en trocánter mayor, epicóndilo lateral y maléolo lateral. Se registra el déficit de extensión: 0° = extensión completa.';
// Y-Balance y movilidad también para el primer equipo (derecha / izquierda)
{
  const ins = db.prepare('INSERT OR IGNORE INTO test_types(name,family,fields,protocol) VALUES (?,?,?,?)');
  ins.run('Y-Balance Test', 'equilibrio', JSON.stringify([
    { key: 'long_d', label: 'Longitud pierna (D)', unit: 'cm', decimals: 1, better: null },
    { key: 'long_i', label: 'Longitud pierna (I)', unit: 'cm', decimals: 1, better: null },
    { key: 'ant_d', label: 'Anterior (D)', unit: 'cm', decimals: 1, better: 'higher' },
    { key: 'ant_i', label: 'Anterior (I)', unit: 'cm', decimals: 1, better: 'higher' },
    { key: 'pm_d', label: 'Posteromedial (D)', unit: 'cm', decimals: 1, better: 'higher' },
    { key: 'pm_i', label: 'Posteromedial (I)', unit: 'cm', decimals: 1, better: 'higher' },
    { key: 'pl_d', label: 'Posterolateral (D)', unit: 'cm', decimals: 1, better: 'higher' },
    { key: 'pl_i', label: 'Posterolateral (I)', unit: 'cm', decimals: 1, better: 'higher' },
    { key: 'comp_d', label: 'Puntuación compuesta (D)', unit: '%', decimals: 1, better: 'higher' },
    { key: 'comp_i', label: 'Puntuación compuesta (I)', unit: '%', decimals: 1, better: 'higher' },
  ]), 'Alcance en cm (mejor de 3 intentos válidos por dirección), descalzo, manos en la cadera. Longitud de la pierna: de la espina ilíaca anterosuperior al maléolo interno. La puntuación compuesta se calcula sola: (anterior + posteromedial + posterolateral) / (3 × longitud) × 100.');
  ins.run('Movilidad', 'movilidad', JSON.stringify([
    { key: 'rodilla_d', label: 'Flexión de rodilla (D)', unit: '°', decimals: 1, better: 'higher' },
    { key: 'rodilla_i', label: 'Flexión de rodilla (I)', unit: '°', decimals: 1, better: 'higher' },
    ...AKE_FIELDS,
    { key: 'wblt_d', label: 'Flexión dorsal tobillo · WBLT (D)', unit: '°', decimals: 1, better: 'higher' },
    { key: 'wblt_i', label: 'Flexión dorsal tobillo · WBLT (I)', unit: '°', decimals: 1, better: 'higher' },
    { key: 'cadera_act_d', label: 'Flexión de cadera activa (D)', unit: '°', decimals: 1, better: 'higher' },
    { key: 'cadera_act_i', label: 'Flexión de cadera activa (I)', unit: '°', decimals: 1, better: 'higher' },
    { key: 'cadera_pas_d', label: 'Flexión de cadera pasiva (D)', unit: '°', decimals: 1, better: 'higher' },
    { key: 'cadera_pas_i', label: 'Flexión de cadera pasiva (I)', unit: '°', decimals: 1, better: 'higher' },
  ]), 'Ángulos en grados, medidos con goniómetro o sobre una foto de lado (la foto no se guarda). WBLT: inclinación de la tibia respecto a la vertical con el talón apoyado. ' + AKE_PROTO);
}
// Movilidad: extensión activa de rodilla (AKE) en sedestación → déficit de extensión (0° = rodilla completamente extendida)
{
  const t = db.prepare("SELECT id, fields, protocol FROM test_types WHERE name='Movilidad'").get();
  const f = t && JSON.parse(t.fields);
  if (f && !f.some(x => x.key === 'ake_d')) {
    const at = f.findIndex(x => x.key === 'rodilla_i') + 1 || f.length; // justo después de la flexión de rodilla
    db.prepare('UPDATE test_types SET fields=?, protocol=? WHERE id=?').run(JSON.stringify([...f.slice(0, at), ...AKE_FIELDS, ...f.slice(at)]), [t.protocol, AKE_PROTO].filter(Boolean).join(' '), t.id);
  }
}
// Tests de salto: mejor salto + media de 3 saltos (análisis por vídeo o registro manual)
for (const t of db.prepare("SELECT id, fields FROM test_types WHERE family='salto'").all()) {
  const f = JSON.parse(t.fields);
  if (f.some(x => x.key === 'altura') && !f.some(x => x.key === 'media')) {
    const nf = f.map(x => (x.key === 'altura' ? { ...x, label: 'Mejor salto' } : x)).concat([{ key: 'media', label: 'Media de 3 saltos', unit: 'cm', decimals: 1, better: 'higher' }]);
    db.prepare('UPDATE test_types SET fields=? WHERE id=?').run(JSON.stringify(nf), t.id);
  }
}
// Nombre del preparador con tilde (versiones anteriores lo guardaban sin ella)
{ const c = getSetting.get('club'); if (c && c.value.includes('"Jose Manuel Portas')) putSetting.run('club', c.value.replace('"Jose Manuel Portas', '"José Manuel Portas')); }
// El peso corporal se registra como un test (evolución a lo largo de la temporada)
{
  db.prepare("INSERT OR IGNORE INTO test_types(name,family,fields,protocol) VALUES ('Peso corporal','antropometria',?,?)")
    .run(JSON.stringify([{ key: 'peso', label: 'Peso', unit: 'kg', decimals: 1, better: null }]), 'En ayunas o a la misma hora del día, con ropa ligera y la misma báscula.');
  const tp = db.prepare("SELECT id FROM test_types WHERE name='Peso corporal'").get();
  const old = db.prepare('SELECT player_id, weight_kg FROM player_private WHERE weight_kg IS NOT NULL').all();
  for (const o of old) {
    db.prepare("INSERT INTO test_results(test_type_id,player_id,date,values_json,notes) VALUES (?,?,date('now'),?,'Peso de la ficha')").run(tp.id, o.player_id, JSON.stringify({ peso: o.weight_kg }));
    db.prepare('UPDATE player_private SET weight_kg=NULL WHERE player_id=?').run(o.player_id);
  }
}

// Perfil carga–velocidad: la velocidad se marca a mano en el vídeo → «máxima» = VMC de la mejor repetición
{
  const t = db.prepare("SELECT id, fields FROM test_types WHERE name='Sentadilla · perfil carga–velocidad'").get();
  const f = t && JSON.parse(t.fields);
  if (f && f.some(x => /^V\. máxima/.test(x.label))) db.prepare('UPDATE test_types SET fields=? WHERE id=?').run(JSON.stringify(f.map(x => (/^V\. máxima/.test(x.label) ? { ...x, label: x.label.replace('V. máxima', 'V. mejor rep.') } : x))), t.id);
}
// Una sola vez: los tests de lesionados con lado derecho/izquierdo pasan a los tests del jugador (registro único)
if (!getSetting.get('_m_injtests_team')) { require('./lib/injtests').migrateLegacy(db); putSetting.run('_m_injtests_team', '1'); }

// MÓDULO TFM: sesiones, wellness (puntuación combinada que introduce el preparador) y tests de un deportista
db.exec(`
  CREATE TABLE IF NOT EXISTS tfm_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, title TEXT, attended INTEGER NOT NULL DEFAULT 1,
    exercises TEXT NOT NULL DEFAULT '[]', notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_tfm_sessions_date ON tfm_sessions(date);
  CREATE TABLE IF NOT EXISTS tfm_wellness (
    date TEXT PRIMARY KEY, score REAL NOT NULL, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE IF NOT EXISTS tfm_tests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, kind TEXT NOT NULL, values_json TEXT NOT NULL, notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_tfm_tests ON tfm_tests(kind, date);
`);

// Una sola vez: las multas de wellness empiezan a contar desde el día siguiente a instalar la mejora (nunca hacia atrás)
if (!getSetting.get('_m_fines_wellness')) {
  const cur = getSetting.get('fines') ? JSON.parse(getSetting.get('fines').value) : { ...DEFAULT_SETTINGS.fines };
  if (!cur.wellness?.startDate) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
    const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    putSetting.run('fines', JSON.stringify({ ...cur, wellness: { ...DEFAULT_SETTINGS.fines.wellness, ...(cur.wellness || {}), startDate: tomorrow } }));
  }
  putSetting.run('_m_fines_wellness', '1');
}

// Una sola vez: el ACWR pasa a mostrarse a los jugadores en «Mi progreso» (se puede volver a ocultar en Cuentas)
if (!getSetting.get('_m_showacwr')) {
  const pv = getSetting.get('playerView');
  if (pv) { const v = JSON.parse(pv.value); v.showAcwr = true; putSetting.run('playerView', JSON.stringify(v)); }
  putSetting.run('_m_showacwr', '1');
}

function audit(entity, entityId, action, before, after, userId) {
  db.prepare('INSERT INTO audit_log(entity,entity_id,action,before_json,after_json,user_id) VALUES (?,?,?,?,?,?)')
    .run(entity, entityId ?? null, action, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, userId ?? null);
}

// Normaliza nombres: minúsculas, sin tildes, espacios simples.
function nameKey(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Copia de seguridad diaria (se conservan las 14 últimas)
async function backup() {
  const dir = path.join(DATA_DIR, 'backups');
  const name = `app-${new Date().toISOString().slice(0, 10)}.db`;
  const target = path.join(dir, name);
  await db.backup(target);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.db')).sort();
  while (files.length > 14) fs.unlinkSync(path.join(dir, files.shift()));
  return target;
}

module.exports = { db, settings, setSetting, DEFAULT_SETTINGS, audit, nameKey, backup, DATA_DIR };
