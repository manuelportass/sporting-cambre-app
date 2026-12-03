// Módulo TFM (solo preparador): un deportista para el Trabajo Fin de Máster.
// Sesiones (ejercicios, series, repeticiones, carga, RIR) · Wellness (puntuación combinada del formulario) ·
// Evaluación (tests con LSI respecto al lado lesionado) · Readiness (wellness y CMJ frente a sus medidas anteriores) · Ajustes.
import React, { useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import { Confirm, Empty, ErrorBox, Field, Loading, Modal, PageHead, Seg, useApi, useToast } from '../../components/ui';
import { fmtDate, fmtNum, todayISO, WEEKDAYS } from '../../lib/format';
import { symColor } from '../../lib/tests';
import { AngleTool } from '../../components/InjuryTests';
import { MultiJumpAnalyzer } from '../../components/JumpProtocol';
import { brzycki, lsiOf, num, sideKeys, sideName, ZONE, ZONE_TXT } from './tfmLib';

export default function Tfm() {
  const cfg = useApi('/tfm/config');
  const sum = useApi('/tfm/summary');
  const meta = useApi('/tfm/meta');
  const [tab, setTab] = useState(null);
  const [rev, setRev] = useState(0);
  const bump = () => { setRev(x => x + 1); sum.reload(); };
  if (cfg.loading || meta.loading) return <Loading />;
  if (cfg.error) return <ErrorBox error={cfg.error} retry={cfg.reload} />;
  const c = cfg.data, t = tab || (c.player_id ? 'sesiones' : 'ajustes'), s = sum.data, rd = s?.readiness;
  return <div>
    <PageHead title="TFM" sub={c.player_id ? `${c.player_name}${c.injury ? ` · ${c.injury}` : ''} · lado lesionado: ${c.injuredSide}` : 'Seguimiento de un deportista para el Trabajo Fin de Máster'} />
    {!c.player_id && <div className="alert info"><span>ⓘ</span><div>Elige primero el deportista en <b>Ajustes</b>. Tiene que ser un jugador con cuenta en la app: desde ese momento recibirá solo los avisos del TFM.</div></div>}
    {c.player_id && s && <div className="tfm-kpis">
      <div className="card kpi"><span className="v">{s.attendance.pct != null ? `${fmtNum(s.attendance.pct, 0)} %` : '—'}</span><span className="l">Asistencia</span><span className="s">{s.attendance.attended} de {s.attendance.total} sesiones{s.attendance.from ? ` desde el ${fmtDate(s.attendance.from)}` : ''}</span></div>
      <div className="card kpi"><span className="v" style={{ color: ZONE[rd?.global || 'gris'] }}>{rd ? ZONE_TXT[rd.global] : '—'}</span><span className="l">Readiness</span><span className="s">{rd ? `Último registro: ${fmtDate(rd.date)}` : 'Sin wellness ni CMJ todavía'}</span></div>
      <div className="card kpi"><span className="v">{s.tests}</span><span className="l">Tests registrados</span><span className="s">{s.sessions} sesiones en total</span></div>
    </div>}
    <div style={{ margin: '4px 0 14px' }}><Seg value={t} onChange={setTab} options={[{ value: 'sesiones', label: 'Sesiones' }, { value: 'wellness', label: 'Wellness' }, { value: 'evaluacion', label: 'Evaluación' }, { value: 'readiness', label: 'Readiness' }, { value: 'ajustes', label: 'Ajustes' }]} /></div>
    <div key={rev}>
      {t === 'sesiones' && <Sessions onChange={bump} />}
      {t === 'wellness' && <Wellness cfg={c} onChange={bump} />}
      {t === 'evaluacion' && <Evaluation cfg={c} meta={meta.data.tests} onChange={bump} />}
      {t === 'readiness' && <Readiness cfg={c} />}
      {t === 'ajustes' && <Settings c={c} onSaved={() => { cfg.reload(); bump(); }} />}
    </div>
  </div>;
}

// ---------------- Sesiones ----------------
function Sessions({ onChange }) {
  const l = useApi('/tfm/sessions');
  const [edit, setEdit] = useState(null), [del, setDel] = useState(null);
  const toast = useToast();
  if (l.loading) return <Loading />;
  return <div className="stack">
    <div className="row between"><span className="small muted">Cada sesión cuenta como programada; marca si asistió. El % de asistencia empieza a contar en la fecha de inicio (Ajustes).</span>
      <button className="btn primary" onClick={() => setEdit({})}>+ Nueva sesión</button></div>
    {!l.data.length ? <Empty title="Sin sesiones">Crea la primera sesión y añade sus ejercicios.</Empty> :
      l.data.map(s => <div key={s.id} className={'card tfm-ses' + (s.attended ? '' : ' miss')}>
        <div className="row between"><div><b style={{ textTransform: 'capitalize' }}>{fmtDate(s.date, { weekday: 'long', day: 'numeric', month: 'long' })}</b>{s.title && <span className="muted"> · {s.title}</span>}</div>
          <div className="row" style={{ gap: 6 }}><span className={'tag ' + (s.attended ? 'ok' : 'bad')}>{s.attended ? 'Asistió' : 'No asistió'}</span>
            <button className="btn sm" onClick={() => setEdit(s)}>Editar</button><button className="btn sm ghost" onClick={() => setDel(s)} aria-label="Eliminar sesión">🗑</button></div></div>
        {s.exercises.length > 0 && <div className="table-wrap"><table className="t tfm-ex"><thead><tr><th>Ejercicio</th><th className="n">Series</th><th className="n">Reps</th><th className="n">Carga</th><th className="n">RIR</th><th>Notas</th></tr></thead>
          <tbody>{s.exercises.map((e, i) => <tr key={i}><td><b>{e.name}</b></td><td className="n">{e.sets ?? '—'}</td><td className="n">{e.reps || '—'}</td><td className="n">{e.load != null ? `${fmtNum(e.load, 1)} kg` : '—'}</td><td className="n">{e.rir ?? '—'}</td><td className="small muted">{e.notes || ''}</td></tr>)}</tbody></table></div>}
        {s.notes && <p className="small muted" style={{ margin: 0 }}>{s.notes}</p>}
      </div>)}
    {edit && <SessionForm s={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); l.reload(); onChange(); toast('Sesión guardada'); }} />}
    {del && <Confirm title="Eliminar sesión" danger confirmText="Eliminar" message={`¿Eliminar la sesión del ${fmtDate(del.date)}?`} onConfirm={async () => { await api.del('/tfm/sessions/' + del.id); l.reload(); onChange(); }} onClose={() => setDel(null)} />}
  </div>;
}
const EMPTY_EX = { name: '', sets: '', reps: '', load: '', rir: '', notes: '' };
function SessionForm({ s, onClose, onSaved }) {
  const names = useApi('/tfm/exercise-names');
  const [v, setV] = useState({ date: s.date || todayISO(), title: s.title || '', attended: s.attended ?? true, notes: s.notes || '', exercises: s.exercises?.length ? s.exercises.map(e => ({ ...EMPTY_EX, ...e })) : [{ ...EMPTY_EX }] });
  const [err, setErr] = useState(null);
  const setEx = (i, o) => setV(x => ({ ...x, exercises: x.exercises.map((e, k) => (k === i ? { ...e, ...o } : e)) }));
  const save = async () => {
    try { const body = { ...v, exercises: v.exercises.filter(e => e.name.trim()) }; s.id ? await api.put('/tfm/sessions/' + s.id, body) : await api.post('/tfm/sessions', body); onSaved(); }
    catch (e) { setErr(e.message); }
  };
  return <Modal wide title={s.id ? 'Editar sesión' : 'Nueva sesión'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={save}>Guardar sesión</button></>}>
    <div className="stack">
      <div className="inline-fields">
        <Field label="Fecha" required><input type="date" value={v.date} onChange={e => setV({ ...v, date: e.target.value })} /></Field>
        <Field label="Título (opcional)"><input type="text" value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="p. ej. Fuerza tren inferior" /></Field>
        <div className="field"><span>Asistencia</span><Seg value={v.attended ? 'si' : 'no'} onChange={x => setV({ ...v, attended: x === 'si' })} options={[{ value: 'si', label: 'Asistió' }, { value: 'no', label: 'No asistió' }]} /></div>
      </div>
      <datalist id="tfm-ex-names">{(names.data || []).map(n => <option key={n} value={n} />)}</datalist>
      <div className="tfm-exf">
        <div className="tfm-exr head"><span>Ejercicio</span><span>Series</span><span>Reps</span><span>Carga (kg)</span><span>RIR</span><span>Notas</span><span /></div>
        {v.exercises.map((e, i) => <div key={i} className="tfm-exr">
          <input type="text" list="tfm-ex-names" value={e.name} onChange={x => setEx(i, { name: x.target.value })} placeholder="Sentadilla, curl femoral…" aria-label="Ejercicio" />
          <input type="number" inputMode="numeric" min="0" value={e.sets ?? ''} onChange={x => setEx(i, { sets: x.target.value })} aria-label="Series" />
          <input type="text" value={e.reps ?? ''} onChange={x => setEx(i, { reps: x.target.value })} placeholder="8 / 30 s" aria-label="Repeticiones" />
          <input type="number" inputMode="decimal" min="0" step="0.5" value={e.load ?? ''} onChange={x => setEx(i, { load: x.target.value })} aria-label="Carga" />
          <input type="number" inputMode="numeric" min="0" max="10" value={e.rir ?? ''} onChange={x => setEx(i, { rir: x.target.value })} placeholder="opc." aria-label="RIR" />
          <input type="text" value={e.notes ?? ''} onChange={x => setEx(i, { notes: x.target.value })} aria-label="Notas" />
          <button type="button" className="btn xs ghost" aria-label="Quitar ejercicio" onClick={() => setV(x => ({ ...x, exercises: x.exercises.filter((_, k) => k !== i) }))}>×</button>
        </div>)}
        <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setV(x => ({ ...x, exercises: [...x.exercises, { ...EMPTY_EX }] }))}>+ Añadir ejercicio</button>
      </div>
      <Field label="Observaciones de la sesión"><textarea value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      <ErrorBox error={err} />
    </div>
  </Modal>;
}

// ---------------- Wellness ----------------
function Wellness({ cfg, onChange }) {
  const l = useApi('/tfm/wellness');
  const toast = useToast();
  const [v, setV] = useState({ date: todayISO(), score: '', notes: '' });
  const [err, setErr] = useState(null), [del, setDel] = useState(null);
  const save = async () => { try { await api.put('/tfm/wellness/' + v.date, { score: v.score, notes: v.notes }); toast('Wellness guardado'); setV({ ...v, score: '', notes: '' }); setErr(null); l.reload(); onChange(); } catch (e) { setErr(e.message); } };
  return <div className="stack">
    <div className="card stack">
      <p className="small" style={{ margin: 0 }}>El jugador rellena el wellness en el <a href={cfg.wellnessUrl} target="_blank" rel="noreferrer">formulario de Google</a>. Copia aquí la <b>puntuación combinada</b> (0–100 %) que calcula la hoja de respuestas; se usa en el readiness.</p>
      <div className="inline-fields">
        <Field label="Fecha"><input type="date" value={v.date} onChange={e => setV({ ...v, date: e.target.value })} /></Field>
        <Field label="Puntuación (0–100 %)"><input type="number" inputMode="decimal" min="0" max="100" step="0.1" value={v.score} onChange={e => setV({ ...v, score: e.target.value })} style={{ maxWidth: 140 }} /></Field>
        <Field label="Observaciones (opcional)"><input type="text" value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
      </div>
      <ErrorBox error={err} />
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={v.score === ''} onClick={save}>Guardar wellness</button>
    </div>
    {l.loading ? <Loading /> : !l.data.length ? <Empty title="Sin registros de wellness" /> :
      <div className="card"><div className="table-wrap"><table className="t"><thead><tr><th>Fecha</th><th className="n">Wellness</th><th>Observaciones</th><th /></tr></thead>
        <tbody>{l.data.map(w => <tr key={w.date}><td style={{ textTransform: 'capitalize' }}>{fmtDate(w.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</td><td className="n"><b>{fmtNum(w.score, 1)} %</b></td><td className="small muted">{w.notes || ''}</td>
          <td className="n"><button className="btn xs" onClick={() => setV({ date: w.date, score: String(w.score), notes: w.notes || '' })}>Editar</button> <button className="btn xs ghost" onClick={() => setDel(w)} aria-label="Eliminar">🗑</button></td></tr>)}</tbody></table></div></div>}
    {del && <Confirm title="Eliminar wellness" danger confirmText="Eliminar" message={`¿Eliminar el wellness del ${fmtDate(del.date)}?`} onConfirm={async () => { await api.del('/tfm/wellness/' + del.date); l.reload(); onChange(); }} onClose={() => setDel(null)} />}
  </div>;
}

// ---------------- Evaluación ----------------
const KIND_ORDER = ['movilidad', 'perimetros', 'cmj', 'ybt', 'fuerza'];
function Evaluation({ cfg, meta, onChange }) {
  const l = useApi('/tfm/tests');
  const [form, setForm] = useState(null), [del, setDel] = useState(null);
  const toast = useToast();
  const by = useMemo(() => { const m = {}; for (const t of l.data || []) (m[t.kind] = m[t.kind] || []).push(t); return m; }, [l.data]);
  return <div className="stack">
    <div className="card"><div className="row between" style={{ gap: 8 }}><span className="small muted">LSI = lado lesionado ({cfg.injuredSide}) / lado sano × 100 · <span style={{ color: symColor(95) }}>●</span> ≥ 90 % <span style={{ color: symColor(85) }}>●</span> 80–89 % <span style={{ color: symColor(70) }}>●</span> &lt; 80 %. En la extensión de rodilla (déficit) se calcula sobre la extensión alcanzada (180° − déficit).</span></div>
      <div className="tfm-kinds">{KIND_ORDER.map(k => <button key={k} className="btn" onClick={() => setForm({ kind: k })}>+ {meta[k].name}</button>)}</div></div>
    {l.loading ? <Loading /> : !l.data.length ? <Empty title="Sin tests">Registra la primera evaluación con los botones de arriba.</Empty> :
      KIND_ORDER.filter(k => by[k]).map(k => <div key={k} className="card stack"><h3 style={{ margin: 0 }}>{meta[k].name}</h3>
        {by[k].map(t => <TestResult key={t.id} t={t} cfg={cfg} onEdit={() => setForm(t)} onDel={() => setDel(t)} />)}</div>)}
    {form && <TestForm init={form} cfg={cfg} meta={meta} onClose={() => setForm(null)} onSaved={() => { setForm(null); l.reload(); onChange(); toast('Test guardado'); }} />}
    {del && <Confirm title="Eliminar test" danger confirmText="Eliminar" message={`¿Eliminar el test de ${meta[del.kind].name.toLowerCase()} del ${fmtDate(del.date)}?`} onConfirm={async () => { await api.del('/tfm/tests/' + del.id); l.reload(); onChange(); }} onClose={() => setDel(null)} />}
  </div>;
}
const LsiCell = ({ v }) => (v == null ? <td className="n muted">—</td> : <td className="n"><b style={{ color: symColor(v) }}>{fmtNum(v, 1)} %</b></td>);
export function TestResult({ t, cfg, onEdit, onDel }) {
  const r = t.result, [L] = sideKeys(cfg.injuredSide);
  const f = (x, u, d = 1) => (x == null ? '—' : `${fmtNum(x, d)}${u ? ' ' + u : ''}`);
  return <div className="tfm-res">
    <div className="row between"><b>{fmtDate(t.date, { day: 'numeric', month: 'long', year: 'numeric' })}</b>
      {onEdit && <span className="row" style={{ gap: 6 }}><button className="btn xs" onClick={onEdit}>Editar</button><button className="btn xs ghost" onClick={onDel} aria-label="Eliminar">🗑</button></span>}</div>
    <div className="table-wrap"><table className="t tfm-rt"><thead><tr><th>Prueba</th><th className={'n' + (L === 'd' ? ' les' : '')}>Derecha{L === 'd' ? ' (les.)' : ''}</th><th className={'n' + (L === 'i' ? ' les' : '')}>Izquierda{L === 'i' ? ' (les.)' : ''}</th><th className="n">LSI</th></tr></thead>
      <tbody>
        {r.singles.filter(s => s.value != null).map(s => <tr key={s.key}><td>{s.label}{s.r != null ? <span className="small muted"> · {fmtNum(s.w, 1)} kg × {s.r}</span> : ''}{s.jump ? <span className="small muted"> · media de 3 saltos{s.best != null && !s.onlyBest ? ` (mejor ${fmtNum(s.best, 1)})` : ''}{s.onlyBest ? ' · solo se anotó el mejor salto' : ''}</span> : ''}</td><td className="n" colSpan="2"><b>{f(s.value, s.unit)}</b></td><td className="n muted">—</td></tr>)}
        {r.pairs.filter(p => p.d != null || p.i != null).map(p => <tr key={p.key}><td>{p.label}</td>
          {['d', 'i'].map(sd => <td key={sd} className={'n' + (L === sd ? ' les' : '')}>{f(p[sd], p.unit)}{p['r_' + sd] != null && <div className="small muted">{fmtNum(p['w_' + sd], 1)} kg × {p['r_' + sd]}</div>}{p.jump && p['best_' + sd] != null && p['best_' + sd] !== p[sd] && <div className="small muted">mejor {fmtNum(p['best_' + sd], 1)}</div>}</td>)}<LsiCell v={p.lsi} /></tr>)}
        {r.pairs.some(p => p.jump && (p.d != null || p.i != null)) && <tr className="calc"><td colSpan="4" className="small muted">CMJ: LSI con la media de los 3 saltos{r.pairs.some(p => p.onlyBest) ? ' (donde solo se anotó el mejor salto, con ese)' : ''}.</td></tr>}
        {r.computed.filter(x => x.value != null || x.d != null).map(x => x.d !== undefined ? <tr key={x.key} className="calc"><td>{x.label}</td><td className="n">{f(x.d, x.unit)}</td><td className="n">{f(x.i, x.unit)}</td><LsiCell v={x.lsi} /></tr>
          : <tr key={x.key} className="calc"><td>{x.label}</td><td className="n" colSpan="2"><b>{f(x.value, x.unit, x.key === 'icc' ? 2 : 1)}</b></td><td className="n muted">—</td></tr>)}
      </tbody></table></div>
    {t.notes && <p className="small muted" style={{ margin: 0 }}>{t.notes}</p>}
  </div>;
}
function TestForm({ init, cfg, meta, onClose, onSaved }) {
  const kind = init.kind, T = meta[kind], rm = !!T.rm;
  const [date, setDate] = useState(init.date || todayISO());
  const [v, setV] = useState(() => Object.fromEntries(Object.entries(init.values || {}).map(([k, x]) => [k, String(x)])));
  const [notes, setNotes] = useState(init.notes || '');
  const [err, setErr] = useState(null);
  const [angle, setAngle] = useState(null), [video, setVideo] = useState(null);
  const fileRef = useRef(null), slot = useRef(null);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const [L, S] = sideKeys(cfg.injuredSide);
  const inp = (k, extra = {}) => <input type="number" inputMode="decimal" min="0" step="0.1" value={v[k] ?? ''} onChange={e => set(k, e.target.value)} aria-label={k} {...extra} />;
  // CMJ: el dato principal es la media de los 3 saltos (si falta, el mejor salto)
  const valOf = (k, jump) => (rm ? brzycki(num(v[k + '_w']), num(v[k + '_r'])) : jump ? num(v[k + '_media']) ?? num(v[k]) : num(v[k]));
  const save = async () => {
    const values = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x != null));
    try { const body = { date, kind, values, notes }; init.id ? await api.put('/tfm/tests/' + init.id, body) : await api.post('/tfm/tests', body); onSaved(); } catch (e) { setErr(e.message); }
  };
  const jump = k => { slot.current = k; fileRef.current.click(); };
  const cell = (k, unit, p) => <div className="tfm-cell">
    {rm ? <><span className="tfm-wr">{inp(k + '_w', { placeholder: 'kg' })}<small>kg ×</small>{inp(k + '_r', { placeholder: 'reps', step: 1, style: { maxWidth: 64 } })}</span>
      <small className="tfm-rm">{valOf(k) != null ? `1RM ≈ ${fmtNum(valOf(k), 1)} kg` : '1RM: —'}{num(v[k + '_r']) > 10 ? ' · >10 reps: estimación menos precisa' : ''}</small></>
      : p?.jump ? <><span className="tfm-wr"><small className="tfm-main">media 3 saltos</small>{inp(k + '_media', { 'aria-label': 'Media de los 3 saltos' })}<small>{unit}</small>
          <button type="button" className="btn xs" title="Medir con vídeo (3 saltos)" onClick={() => jump(k)}>🎥</button></span>
        <span className="tfm-wr"><small>mejor salto</small>{inp(k, { placeholder: 'opc.', style: { maxWidth: 80 }, 'aria-label': 'Mejor salto' })}</span></>
      : <span className="tfm-wr">{inp(k)}<small>{unit}</small>
        {p?.angle && <button type="button" className="btn xs" title="Medir con foto o vídeo" onClick={() => setAngle({ k, mode: p.angle, title: p.label })}>📷</button>}</span>}
  </div>;
  return <Modal wide title={`${T.name} · ${init.id ? 'editar' : 'nuevo test'}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={save}>Guardar test</button></>}>
    <input ref={fileRef} type="file" accept="video/*" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) setVideo({ k: slot.current, file: f }); }} />
    <div className="stack">
      <Field label="Fecha"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      {T.singles.length > 0 && <div className="tfm-singles">{T.singles.map(s => <Field key={s.key} label={`${s.label}${rm ? '' : ` (${s.unit})`}`}>{cell(s.key, s.unit, s)}</Field>)}</div>}
      {kind === 'perimetros' && <p className="small" style={{ margin: 0 }}>{num(v.cintura) && num(v.cadera) ? <>Índice cintura-cadera: <b>{fmtNum(num(v.cintura) / num(v.cadera), 2)}</b> · </> : null}{num(v.talla) && num(v.peso) ? <>IMC: <b>{fmtNum(num(v.peso) / (num(v.talla) / 100) ** 2, 1)}</b></> : null}</p>}
      {T.pairs.length > 0 && <div className="tfm-pairs">
        <div className="tfm-pr head"><span /><span>{sideName('d', cfg.injuredSide)}</span><span>{sideName('i', cfg.injuredSide)}</span><span>LSI</span></div>
        {T.pairs.map(p => { const l = p.noLsi ? null : lsiOf(valOf(`${p.key}_${L}`, p.jump), valOf(`${p.key}_${S}`, p.jump), p.deficit); return <div key={p.key} className="tfm-pr">
          <span className="tfm-pl">{p.label}{rm ? <small> (peso × repeticiones)</small> : <small> ({p.unit})</small>}</span>
          {cell(`${p.key}_d`, p.unit, p)}{cell(`${p.key}_i`, p.unit, p)}
          <span className="tfm-lsi" style={{ color: symColor(l) }}>{l != null ? `${fmtNum(l, 1)} %` : ''}</span></div>; })}
      </div>}
      {T.note && <p className="small muted" style={{ margin: 0 }}>{T.note}</p>}
      {kind === 'cmj' && <p className="small muted" style={{ margin: 0 }}>El dato principal es la <b>media de los 3 saltos</b>: es el que se usa en el LSI y en el readiness. El mejor salto es opcional. Con 🎥 se rellenan los dos.</p>}
      <Field label="Observaciones"><input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="dolor, compensaciones, condiciones…" /></Field>
      <ErrorBox error={err} />
      {video && <MultiJumpAnalyzer key={video.k + video.file.name} file={video.file} n={3} label={video.k === 'bil' ? 'CMJ bilateral' : `CMJ ${video.k.endsWith('_d') ? 'pierna derecha' : 'pierna izquierda'}`} onCancel={() => setVideo(null)}
        onDone={r => { set(video.k, String(Math.round(r.best * 10) / 10)); set(video.k + '_media', String(Math.round(r.mean * 10) / 10)); setVideo(null); }} />}
    </div>
    {angle && <AngleTool mode={angle.mode} title={angle.title} onClose={() => setAngle(null)} onDone={a => { set(angle.k, String(Math.round(a * 10) / 10)); setAngle(null); }} />}
  </Modal>;
}

// ---------------- Readiness ----------------
function Readiness({ cfg }) {
  const l = useApi('/tfm/readiness');
  if (l.loading) return <Loading />;
  if (l.error) return <ErrorBox error={l.error} retry={l.reload} />;
  const R = l.data.config, rows = l.data.rows, last = rows[0];
  const pct = x => (x == null ? '—' : `${x > 0 ? '+' : ''}${fmtNum(x, 1)} %`);
  const Ind = ({ x, unit, label }) => <div className="rd-ind" style={{ '--c': ZONE[x.zone] }}><span className="rd-l">{label}</span>
    <b>{x.today != null ? `${fmtNum(x.today, 1)}${unit}` : '—'}</b><span className="small">{x.base != null ? `referencia ${fmtNum(x.base, 1)}${unit} (${x.n} medidas)` : `faltan medidas (${x.n} de ${R.min})`}</span>
    <span className="rd-pct">{pct(x.pct)}</span></div>;
  return <div className="stack">
    <div className="card small">El estado de cada sesión se calcula comparando el <b>wellness</b> y el <b>CMJ bilateral</b> (media de los 3 saltos) del día con la media de sus <b>{R.n} medidas anteriores</b> (hacen falta al menos {R.min}). Así no hace falta esperar 4 semanas, porque el deportista entrena pocas veces.
      <div className="rd-leg"><span><i style={{ background: ZONE.verde }} /> Listo: bajada menor del {-R.wellAmber} % (wellness) / {-R.cmjAmber} % (CMJ)</span><span><i style={{ background: ZONE.amarillo }} /> Precaución: bajada de {-R.wellAmber}–{-R.wellRed} % / {-R.cmjAmber}–{-R.cmjRed} %</span><span><i style={{ background: ZONE.rojo }} /> Alerta: bajada de {-R.wellRed} % o más / {-R.cmjRed} % o más</span></div>
      <span className="muted">El estado global es el peor de los dos. Umbrales orientativos, modificables en Ajustes.</span></div>
    {!rows.length ? <Empty title="Sin datos">Registra el wellness del día (pestaña Wellness) y el CMJ bilateral (Evaluación → CMJ).</Empty> : <>
      <div className="card rd-today" style={{ '--c': ZONE[last.global] }}>
        <div className="rd-g"><span>Última sesión · {fmtDate(last.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span><b>{ZONE_TXT[last.global]}</b></div>
        <Ind x={last.wellness} unit=" %" label="Wellness" /><Ind x={last.cmj} unit=" cm" label="CMJ bilateral" />
      </div>
      <div className="card"><div className="table-wrap"><table className="t"><thead><tr><th>Fecha</th><th className="n">Wellness</th><th className="n">vs referencia</th><th className="n">CMJ (cm)</th><th className="n">vs referencia</th><th>Estado</th></tr></thead>
        <tbody>{rows.map(x => <tr key={x.date}><td style={{ textTransform: 'capitalize' }}>{fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
          <td className="n">{x.wellness.today != null ? `${fmtNum(x.wellness.today, 1)} %` : '—'}</td><td className="n" style={{ color: ZONE[x.wellness.zone] }}><b>{pct(x.wellness.pct)}</b></td>
          <td className="n">{x.cmj.today != null ? fmtNum(x.cmj.today, 1) : '—'}</td><td className="n" style={{ color: ZONE[x.cmj.zone] }}><b>{pct(x.cmj.pct)}</b></td>
          <td><span className="rd-tag" style={{ '--c': ZONE[x.global] }}>{ZONE_TXT[x.global]}</span></td></tr>)}</tbody></table></div></div>
    </>}
  </div>;
}

// ---------------- Ajustes ----------------
function Settings({ c, onSaved }) {
  const players = useApi('/players?active=1');
  const toast = useToast();
  const [v, setV] = useState(c);
  const [err, setErr] = useState(null);
  const set = o => setV(x => ({ ...x, ...o })), setR = o => setV(x => ({ ...x, readiness: { ...x.readiness, ...o } }));
  const dayChips = (k) => <div className="chips">{[1, 2, 3, 4, 5, 6, 7].map(d => <button key={d} type="button" className={'chip' + (v[k].includes(d) ? ' on' : '')} onClick={() => set({ [k]: v[k].includes(d) ? v[k].filter(x => x !== d) : [...v[k], d].sort() })}>{WEEKDAYS[d].slice(0, 3)}</button>)}</div>;
  const save = async () => { try { await api.put('/tfm/config', v); toast('Ajustes guardados'); setErr(null); onSaved(); } catch (e) { setErr(e.message); } };
  const list = players.data || [];
  return <div className="stack" style={{ maxWidth: 860 }}>
    <div className="card stack"><h3 style={{ margin: 0 }}>Deportista</h3>
      <div className="inline-fields">
        <Field label="Jugador"><select value={v.player_id || ''} onChange={e => set({ player_id: e.target.value ? Number(e.target.value) : null })}><option value="">— Elige —</option>{list.map(p => <option key={p.id} value={p.id} disabled={!p.user_id}>{p.full_name}{p.category_name ? ` · ${p.category_name}` : ''}{p.user_id ? '' : ' (sin cuenta)'}</option>)}</select></Field>
        <Field label="Asistencia: contar desde"><input type="date" value={v.startDate || ''} onChange={e => set({ startDate: e.target.value || null })} /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Lado lesionado"><Seg value={v.injuredSide} onChange={x => set({ injuredSide: x })} options={[{ value: 'derecha', label: 'Derecha' }, { value: 'izquierda', label: 'Izquierda' }]} /></Field>
        <Field label="Lesión"><input type="text" value={v.injury} onChange={e => set({ injury: e.target.value })} placeholder="p. ej. Reconstrucción de LCA" /></Field>
        <Field label="Fecha de la cirugía (opcional)"><input type="date" value={v.surgeryDate || ''} onChange={e => set({ surgeryDate: e.target.value || null })} /></Field>
      </div>
      <p className="small muted" style={{ margin: 0 }}>El jugador tiene que tener cuenta en la app. Mientras esté en el TFM solo recibe los avisos del TFM y no se le aplican las multas del primer equipo.</p>
    </div>
    <div className="card stack"><h3 style={{ margin: 0 }}>Avisos al móvil (con el enlace del formulario)</h3>
      <div className="tfm-notif">
        <div className="stack" style={{ gap: 8 }}><label className="check"><input type="checkbox" checked={v.wellnessReminder} onChange={e => set({ wellnessReminder: e.target.checked })} /> <b>Wellness</b></label>
          <Field label="Hora"><input type="time" value={v.wellnessTime} onChange={e => set({ wellnessTime: e.target.value })} /></Field>{dayChips('wellnessDays')}
          <Field label="Enlace de Google Forms"><input type="url" value={v.wellnessUrl} onChange={e => set({ wellnessUrl: e.target.value })} /></Field></div>
        <div className="stack" style={{ gap: 8 }}><label className="check"><input type="checkbox" checked={v.rpeReminder} onChange={e => set({ rpeReminder: e.target.checked })} /> <b>RPE</b></label>
          <Field label="Hora"><input type="time" value={v.rpeTime} onChange={e => set({ rpeTime: e.target.value })} /></Field>{dayChips('rpeDays')}
          <Field label="Enlace de Google Forms"><input type="url" value={v.rpeUrl} onChange={e => set({ rpeUrl: e.target.value })} /></Field></div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Al tocar el aviso, el móvil abre el formulario. El jugador tiene que tener la app instalada y los avisos activados (como el resto de jugadores).</p>
    </div>
    <div className="card stack"><h3 style={{ margin: 0 }}>Readiness</h3>
      <div className="inline-fields">
        <Field label="Medidas de referencia" hint="media de las N anteriores"><input type="number" min="2" max="20" value={v.readiness.n} onChange={e => setR({ n: e.target.value })} /></Field>
        <Field label="Mínimo de medidas"><input type="number" min="1" max="20" value={v.readiness.min} onChange={e => setR({ min: e.target.value })} /></Field>
      </div>
      <div className="inline-fields">
        <Field label="Wellness · amarillo (%)"><input type="number" max="0" value={v.readiness.wellAmber} onChange={e => setR({ wellAmber: e.target.value })} /></Field>
        <Field label="Wellness · rojo (%)"><input type="number" max="0" value={v.readiness.wellRed} onChange={e => setR({ wellRed: e.target.value })} /></Field>
        <Field label="CMJ · amarillo (%)"><input type="number" max="0" value={v.readiness.cmjAmber} onChange={e => setR({ cmjAmber: e.target.value })} /></Field>
        <Field label="CMJ · rojo (%)"><input type="number" max="0" value={v.readiness.cmjRed} onChange={e => setR({ cmjRed: e.target.value })} /></Field>
      </div>
    </div>
    <ErrorBox error={err} />
    <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={save}>Guardar ajustes</button>
  </div>;
}
