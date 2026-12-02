import React, { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { api } from '../../api';
import { Avatar, Confirm, Empty, ErrorBox, Field, Loading, Modal, PageHead, Seg, useApi, useToast } from '../../components/ui';
import { MultiLine } from '../../components/charts';
import { exportCSV, exportXLSX } from '../../lib/files';
import { fmtDate, fmtNum, todayISO } from '../../lib/format';
import JumpLab from '../../components/JumpLab';
import { useReadOnly } from '../../App';
import SquatLab, { LV_TEST, RM_TEST } from '../../components/SquatLab';
import { VO2_NOTE, isIFT, mergeVO2, vo2Detail, withVO2 } from '../../lib/vo2';
import { FAMILY, FAMILY_ORDER, cmjLsiType, defaultOption, delta, inputFields, mergeCmj, pairsOf, singlesOf, symColor, symmetry, viewOptions, weakSide } from '../../lib/tests';
import { Delta, DuoBar, LsiGauge, Spark } from '../../components/TestViz';
import { AngleTool } from '../../components/InjuryTests';
import TestEntry, { CMJ_UNI, angleMode } from '../../components/TestEntry';

export default function Tests() {
  const types = useApi('/team/test-types');
  const [typeId, setTypeId] = useState(null);
  const ro = useReadOnly();
  const [view, setView] = useState('resultados'); // resultados | comparar | historial | configurar
  const [entry, setEntry] = useState(false);
  const [team, setTeam] = useState(false);
  const [rev, setRev] = useState(0); // recarga las vistas tras guardar
  const all = useMemo(() => { if (!types.data) return null; const v = cmjLsiType(types.data); return v ? [...types.data, v] : types.data; }, [types.data]);
  useEffect(() => { if (all?.length && !all.find(t => t.id === typeId)) setTypeId((all.find(isIFT) || all[0]).id); }, [all, typeId]);
  const type = all?.find(t => t.id === typeId);
  const virt = type?.virtual;
  const bump = () => setRev(x => x + 1);
  return <div>
    <PageHead back="/primer-equipo" title="Tests físicos" actions={!ro && types.data && <>
      <button className="btn primary" onClick={() => setEntry(true)}>+ Registrar test</button>
      <button className="btn" onClick={() => setTeam(true)}>Registrar a todo el equipo</button>
      <button className={'btn ghost' + (view === 'configurar' ? ' on' : '')} title="Configurar los tests" aria-label="Configurar los tests" onClick={() => setView(view === 'configurar' ? 'resultados' : 'configurar')}>⚙</button></>} />
    {types.loading ? <Loading /> : view === 'configurar' ? <div className="stack">
      <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setView('resultados')}>← Volver a los resultados</button>
      <Configure types={types.data} reload={types.reload} /></div> : <>
      <div className="tbar">
        {all && <TestSelect types={all} value={typeId} onChange={setTypeId} />}
        <Seg value={view} onChange={setView} options={[{ value: 'resultados', label: 'Resultados' }, { value: 'comparar', label: 'Evolución' }, { value: 'historial', label: 'Tabla' }]} />
      </div>
      <div key={rev}>
        {view === 'resultados' && type && (virt ? <CmjResults key={type.id} type={type} /> : <Results key={type.id} type={type} />)}
        {virt && view !== 'resultados' && <div className="card"><p style={{ marginTop: 0 }}><b>«CMJ unilateral · LSI» combina dos tests</b></p><p className="small muted">Une «CMJ pierna derecha» y «CMJ pierna izquierda» del mismo día. Para ver {view === 'comparar' ? 'la evolución' : 'la tabla'}, elige una de las dos piernas:</p>
          <div className="row" style={{ gap: 8 }}><button className="btn" onClick={() => setTypeId(type.dId)}>CMJ pierna derecha</button><button className="btn" onClick={() => setTypeId(type.iId)}>CMJ pierna izquierda</button></div></div>}
        {view === 'historial' && type && !virt && <History type={type} />}
        {view === 'comparar' && type && !virt && <Compare type={type} />}
      </div>
    </>}
    {entry && <TestEntry types={types.data} initialTypeId={virt ? CMJ_UNI : undefined} onClose={() => setEntry(false)} onSaved={bump} />}
    {team && <TeamRegister types={types.data} initialTypeId={virt ? type.dId : typeId} onClose={() => { setTeam(false); bump(); }} />}
  </div>;
}

// Selector de test compacto, agrupado por familias
function TestSelect({ types, value, onChange }) {
  const fams = FAMILY_ORDER.map(f => [f, types.filter(t => (FAMILY[t.family] ? t.family : 'otro') === f)]).filter(([, l]) => l.length);
  return <label className="tsel"><span>Test</span><select value={value ?? ''} onChange={e => { const t = types.find(x => String(x.id) === e.target.value); if (t) onChange(t.id); }}>
    {fams.map(([f, l]) => <optgroup key={f} label={FAMILY[f]}>{l.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}</select></label>;
}

// Resultados: test → retest de cada jugador, de un vistazo
function Results({ type }) {
  const l = useApi('/team/tests?type_id=' + type.id);
  if (l.loading && !l.data) return <Loading />;
  if (l.error) return <ErrorBox error={l.error} retry={l.reload} />;
  return <ResultsView type={type} rows0={l.data || []} />;
}
function CmjResults({ type }) {
  const d = useApi('/team/tests?type_id=' + type.dId), i = useApi('/team/tests?type_id=' + type.iId);
  const rows = useMemo(() => (d.data && i.data ? mergeCmj(d.data, i.data) : null), [d.data, i.data]);
  if (!rows) return d.error || i.error ? <ErrorBox error={d.error || i.error} retry={() => { d.reload(); i.reload(); }} /> : <Loading />;
  return <>
    <p className="small muted" style={{ margin: '0 0 10px' }}>Une el CMJ de la pierna derecha y el de la izquierda hechos el mismo día. LSI = pierna menor / pierna mayor × 100.</p>
    <ResultsView type={type} rows0={rows} /></>;
}
function ResultsView({ type: baseType, rows0 }) {
  const type = withVO2(baseType);
  const l = { data: rows0 };
  const opts = useMemo(() => viewOptions(type.fields), [type]);
  const [optId, setOptId] = useState(() => defaultOption(type, opts));
  const [sort0, setSort] = useState(() => (opts.find(x => x.id === defaultOption(type, opts))?.pair ? 'lsi' : 'valor'));
  const o = opts.find(x => x.id === optId) || opts[0];
  const sort = o.pair || sort0 !== 'lsi' ? sort0 : 'valor';
  const data = useMemo(() => (l.data || []).map(mergeVO2), [l.data]);
  if (!data.length) return <Empty title="Todavía no hay resultados de este test">Pulsa «+ Registrar test» (un jugador) o «Registrar a todo el equipo».</Empty>;
  const byP = new Map();
  for (const r of data) { if (!byP.has(r.player_id)) byP.set(r.player_id, { id: r.player_id, name: r.player_name, photo: r.photo_file_id, list: [] }); byP.get(r.player_id).list.push(r); }
  const dec = (o.field || o.pair).decimals, unit = (o.field || o.pair).unit, better = (o.field || o.pair).better;
  let rows;
  if (o.field) {
    const k = o.field.key;
    rows = [...byP.values()].map(p => { const h = p.list.filter(r => r.values[k] != null); return h.length ? { ...p, cur: h[0].values[k], prev: h[1]?.values[k] ?? null, date: h[0].date, prevDate: h[1]?.date, n: h.length, spark: h.map(r => r.values[k]).reverse() } : null; }).filter(Boolean);
    rows.forEach(r => { r.dl = delta(r.cur, r.prev, better); });
  } else {
    const { d, i } = o.pair;
    rows = [...byP.values()].map(p => { const h = p.list.filter(r => r.values[d.key] != null || r.values[i.key] != null); if (!h.length) return null;
      const L = h[0], P = h[1]; return { ...p, d: L.values[d.key], i: L.values[i.key], pd: P?.values[d.key] ?? null, pi: P?.values[i.key] ?? null, date: L.date, prevDate: P?.date, n: h.length,
        sym: symmetry(L.values[d.key], L.values[i.key], d), psym: P ? symmetry(P.values[d.key], P.values[i.key], d) : null, spark: h.map(r => symmetry(r.values[d.key], r.values[i.key], d)).reverse() }; }).filter(Boolean);
    rows.forEach(r => { r.cur = r.d != null && r.i != null ? (r.d + r.i) / 2 : r.d ?? r.i; r.dd = delta(r.d, r.pd, better); r.di = delta(r.i, r.pi, better); r.dl = delta(r.sym, r.psym, 'higher'); });
  }
  const sorters = { lsi: (a, b) => (a.sym ?? 999) - (b.sym ?? 999), valor: (a, b) => (better === 'lower' ? a.cur - b.cur : b.cur - a.cur), mejora: (a, b) => (b.dl?.tone === 'up' ? 1 : 0) - (a.dl?.tone === 'up' ? 1 : 0) || ((b.dl?.pct ?? -1e9) * (better === 'lower' ? -1 : 1)) - ((a.dl?.pct ?? -1e9) * (better === 'lower' ? -1 : 1)), nombre: (a, b) => a.name.localeCompare(b.name) };
  rows.sort(sorters[sort]);
  const max = Math.max(...rows.flatMap(r => o.field ? [r.cur, r.prev] : [r.d, r.i, r.pd, r.pi]).filter(v => v != null), 0);
  const withPrev = rows.filter(r => r.dl);
  const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const lastDate = rows.reduce((m, r) => (r.date > m ? r.date : m), '');
  const teamCur = avg(rows.map(r => o.field ? r.cur : r.sym).filter(v => v != null)), teamPrev = avg(withPrev.map(r => o.field ? r.prev : r.psym).filter(v => v != null));
  const dist = o.pair ? [['≥ 90 %', rows.filter(r => r.sym >= 90).length, symColor(95)], ['80–89 %', rows.filter(r => r.sym >= 80 && r.sym < 90).length, symColor(85)], ['< 80 %', rows.filter(r => r.sym != null && r.sym < 80).length, symColor(70)]] : null;
  const up = withPrev.filter(r => r.dl.tone === 'up').length, down = withPrev.filter(r => r.dl.tone === 'down').length;
  return <div className="stack" style={{ gap: 12 }}>
    {opts.length > 1 && <div className="vopts">{opts.map(x => <button key={x.id} className={x.id === o.id ? 'on' : ''} onClick={() => setOptId(x.id)}>{x.label}{x.pair ? ' · D/I' : ''}</button>)}</div>}
    <div className="rs-kpis">
      <div><small>{o.field ? 'Media del equipo' : 'LSI medio del equipo (D/I)'}</small><b>{teamCur == null ? '—' : fmtNum(teamCur, o.field ? dec : 0)}<span>{o.field ? (unit ? ` ${unit}` : '') : ' %'}</span></b>
        {teamPrev != null && <Delta dl={delta(teamCur, teamPrev, o.field ? better : 'higher')} decimals={o.field ? dec : 0} unit={o.field ? unit : 'pts'} pct={!!o.field} />}
        {dist && <div className="lsi-dist">{dist.map(([l, n, c]) => <span key={l} style={{ background: c }} title={`${n} jugadores con LSI ${l}`}>{n} · {l}</span>)}</div>}</div>
      <div><small>Última evaluación</small><b className="rs-date">{fmtDate(lastDate, { day: 'numeric', month: 'short', year: 'numeric' })}</b><span className="small muted">{rows.length} jugador{rows.length === 1 ? '' : 'es'} evaluado{rows.length === 1 ? '' : 's'}</span></div>
      <div><small>Respecto a su test anterior</small><b className="rs-ud"><span className="up">▲ {up}</span> <span className="down">▼ {down}</span></b><span className="small muted">{withPrev.length ? `${withPrev.length} con retest` : 'Aún no hay retest'}</span></div>
    </div>
    <div className="card rs-card">
      <div className="row between" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>{o.label}{unit ? ` (${unit})` : ''} · {o.pair ? 'derecha / izquierda y LSI' : 'test → retest'}</h3>
        <Seg value={sort} onChange={setSort} options={[...(o.pair ? [{ value: 'lsi', label: 'Menor LSI' }] : []), { value: 'valor', label: 'Mejor valor' }, { value: 'mejora', label: 'Más mejora' }, { value: 'nombre', label: 'A–Z' }]} /></div>
      {o.field ? <div className="rs-list">{rows.map(r => <div key={r.id} className="rs-row">
        <span className="rs-who"><Avatar name={r.name} fileId={r.photo} /><span><b>{r.name}</b><small>{fmtDate(r.date, { day: 'numeric', month: 'short' })}{r.prevDate ? ` · antes ${fmtDate(r.prevDate, { day: 'numeric', month: 'short' })}` : ''}</small></span></span>
        <span className="rs-vals">{r.prev != null && <span className="rs-prev">{fmtNum(r.prev, dec)} →</span>}<b>{fmtNum(r.cur, dec)}</b></span>
        <DuoBar prev={r.prev} cur={r.cur} max={max} tone={r.dl?.tone} />
        <Delta dl={r.dl} decimals={dec} unit={unit} />
        <Spark values={r.spark} />
      </div>)}</div> :
      <div className="rs-list">{rows.map(r => <div key={r.id} className="rs-row pair">
        <span className="rs-who"><Avatar name={r.name} fileId={r.photo} /><span><b>{r.name}</b><small>{fmtDate(r.date, { day: 'numeric', month: 'short' })}{r.prevDate ? ` · antes ${fmtDate(r.prevDate, { day: 'numeric', month: 'short' })}` : ''}</small></span></span>
        <span className="rs-side"><small>Derecha</small><b>{fmtNum(r.d, dec)}</b><Delta dl={r.dd} decimals={dec} pct={false} /></span>
        <span className="rs-side"><small>Izquierda</small><b>{fmtNum(r.i, dec)}</b><Delta dl={r.di} decimals={dec} pct={false} /></span>
        <span className="rs-lr"><span className="lr-bar"><i style={{ width: (r.d != null && max ? r.d / max * 100 : 0) + '%' }} /></span><span className="lr-bar i"><i style={{ width: (r.i != null && max ? r.i / max * 100 : 0) + '%' }} /></span></span>
        <LsiGauge v={r.sym} prev={r.psym} weak={weakSide(r.d, r.i, o.pair?.d)} compact />
      </div>)}</div>}
      <p className="small muted" style={{ margin: '8px 0 0' }}>{o.field ? <>Gris: test anterior · color: último. <span className="dlt up">▲ mejora</span> <span className="dlt down">▼ empeora</span>{!better && ' (en este dato no hay «mejor» ni «peor»)'}.</> : <><span style={{ color: '#e30613' }}>■</span> derecha · <span style={{ color: '#2a78d6' }}>■</span> izquierda · LSI (índice de simetría) = lado menor / lado mayor × 100 · punto hueco: test anterior · <span style={{ color: '#2e9e4f' }}>●</span> ≥ 90 % · <span style={{ color: '#ef7d32' }}>●</span> 80–89 % · <span style={{ color: '#d6262f' }}>●</span> &lt; 80 %.</>}</p>
    </div>
  </div>;
}

// Registrar un test a todo el equipo de una vez: una fila por jugador. Si el test tiene muchos campos
// (derecha / izquierda), se rellenan por grupos (p. ej. una articulación cada vez) para no llenar la pantalla de casillas.
function TeamRegister({ types, initialTypeId, onClose }) {
  const real = types.filter(t => t.name !== 'Peso corporal');
  const [typeId, setTypeId] = useState(real.some(t => t.id === initialTypeId) ? initialTypeId : real[0]?.id);
  const type = real.find(t => t.id === typeId);
  return <Modal wide title="Registrar a todo el equipo" onClose={onClose}>
    <div className="stack" style={{ gap: 12 }}>
      <TestSelect types={real} value={typeId} onChange={setTypeId} />
      {type && <Register key={type.id} type={type} types={types} />}
    </div>
  </Modal>;
}
function Register({ type, types }) {
  const [jl, setJl] = useState(false);
  const [sq, setSq] = useState(false);
  const isSquat = type.name === RM_TEST || type.name === LV_TEST;
  const inFields = inputFields(type);
  const pairs = pairsOf(inFields), singles = singlesOf(inFields);
  const groups = pairs.length >= 2 ? [...pairs.map(p => ({ key: p.key, label: p.label, fields: [p.d, p.i] })), ...(singles.length ? [{ key: '__otros', label: 'Otros', fields: singles }] : [])] : null;
  const [grp, setGrp] = useState(groups?.[0].key);
  const cols = groups ? groups.find(g => g.key === grp)?.fields || [] : inFields;
  const [angle, setAngle] = useState(null); // { pid, key, mode, title } para medir un ángulo con foto (Movilidad)
  const toast = useToast();
  const players = useApi('/players?category=senior');
  const [meta, setMeta] = useState({ date: todayISO(), device: '', protocol: type.protocol || '', conditions: '' });
  const [vals, setVals] = useState({});
  const [err, setErr] = useState(null);
  const [saved, setSaved] = useState(null); // VO₂máx estimado de lo recién guardado (30-15 IFT)
  const filled = (pid, k) => vals[pid]?.[k] !== undefined && vals[pid]?.[k] !== '';
  const save = async () => {
    const items = Object.entries(vals).filter(([pid]) => type.fields.some(f => filled(pid, f.key)))
      .map(([pid, v]) => ({ test_type_id: type.id, player_id: Number(pid), ...meta, notes: v.__notes || null,
        values: Object.fromEntries(type.fields.map(f => [f.key, filled(pid, f.key) ? v[f.key] : null])) }));
    if (!items.length) return setErr('Introduce al menos un resultado.');
    try {
      const r = await api.post('/team/tests', { items }); toast(`${items.length} resultado(s) guardado(s)`); setVals({}); setErr(null);
      if (isIFT(type)) { const all = await api.get(`/team/tests?type_id=${type.id}&from=${meta.date}&to=${meta.date}`); setSaved(all.filter(x => r.ids.includes(x.id))); }
    }
    catch (e) { setErr(e.message); }
  };
  const nFilled = Object.keys(vals).filter(pid => type.fields.some(f => filled(pid, f.key))).length;
  return <div className="stack">
    {type.family === 'salto' && <div className="card jl-cta"><span className="jl-ico">🎥</span><div style={{ flex: 1 }}><b>Medir con vídeo</b><div className="small muted">Un jugador detrás de otro: marcas los 3 saltos de cada vídeo y pasas al siguiente.</div></div>
      <button className="btn primary" onClick={() => setJl(true)}>Test con vídeo</button></div>}
    {jl && <JumpLab types={types} initialTypeId={type.id} onClose={() => setJl(false)} />}
    {isSquat && <div className="card jl-cta"><span className="jl-ico">🏋️</span><div style={{ flex: 1 }}><b>Sentadilla: 1RM y velocidad con vídeo</b><div className="small muted">1RM estimado (Brzycki) y velocidad de la barra al 20, 40, 60 y 80 % del 1RM marcando el disco en el vídeo.</div></div>
      <button className="btn primary" onClick={() => setSq(true)}>Abrir</button></div>}
    {sq && <SquatLab types={types} onClose={() => setSq(false)} />}
    {angle && <AngleTool mode={angle.mode} title={angle.title} onClose={() => setAngle(null)} onDone={a => { setVals(o => ({ ...o, [angle.pid]: { ...o[angle.pid], [angle.key]: String(Math.round(a * 10) / 10) } })); setAngle(null); }} />}
    <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}><Field label="Fecha" required><input type="date" value={meta.date} onChange={e => setMeta({ ...meta, date: e.target.value })} /></Field>
      <details className="te-more"><summary className="small">Dispositivo, condiciones y protocolo</summary><div className="inline-fields" style={{ marginTop: 10 }}>
        <Field label="Dispositivo / método"><input type="text" value={meta.device} onChange={e => setMeta({ ...meta, device: e.target.value })} placeholder="p. ej. plataforma de contacto, fotocélulas" /></Field>
        <Field label="Condiciones de evaluación"><input type="text" value={meta.conditions} onChange={e => setMeta({ ...meta, conditions: e.target.value })} placeholder="superficie, hora, clima, calentamiento…" /></Field>
      </div><Field label="Protocolo" style={{ marginTop: 12 }}><textarea value={meta.protocol} onChange={e => setMeta({ ...meta, protocol: e.target.value })} /></Field></details></div>
    {groups && <div className="te-chips"><span className="small muted">Rellenar:</span>{groups.map(g => { const n = Object.keys(vals).filter(pid => g.fields.some(f => filled(pid, f.key))).length; return <button key={g.key} type="button" className={'chip' + (grp === g.key ? ' on' : '') + (n ? ' done' : '')} onClick={() => setGrp(g.key)}>{g.label}{n ? ` · ${n}` : ''}</button>; })}</div>}
    {players.loading ? <Loading /> : !players.data?.length ? <Empty title="No hay jugadores en el primer equipo" /> :
      <div className="table-wrap"><table className="t tr-grid"><thead><tr><th>Jugador</th>{cols.map(f => <th key={f.key}>{groups && grp !== '__otros' ? (f.key.endsWith('_d') ? 'Derecha' : 'Izquierda') : f.label}{f.unit ? ` (${f.unit})` : ''}</th>)}{!groups && <th>Observaciones</th>}</tr></thead>
        <tbody>{players.data.map(p => <tr key={p.id}><td><b>{p.full_name}</b>{groups && type.fields.some(f => filled(p.id, f.key)) && <span className="tr-ok" title="Tiene datos">●</span>}</td>{cols.map(f => <td key={f.key}><span className="cin"><input type="number" inputMode="decimal" step={Math.pow(10, -f.decimals)} value={vals[p.id]?.[f.key] ?? ''} onChange={e => setVals(o => ({ ...o, [p.id]: { ...o[p.id], [f.key]: e.target.value } }))} style={{ maxWidth: 96 }} aria-label={`${f.label} · ${p.full_name}`} />
          {type.name === 'Movilidad' && angleMode(f.key) && <button className="btn xs" title="Medir con foto o vídeo" onClick={() => setAngle({ pid: p.id, key: f.key, mode: angleMode(f.key), title: `${f.label} · ${p.full_name}` })}>📷</button>}</span></td>)}
          {!groups && <td><input type="text" value={vals[p.id]?.__notes ?? ''} onChange={e => setVals(o => ({ ...o, [p.id]: { ...o[p.id], __notes: e.target.value } }))} /></td>}</tr>)}</tbody></table></div>}
    {type.name === 'Y-Balance Test' && <p className="small muted" style={{ margin: 0 }}>La puntuación compuesta se calcula sola al guardar: (anterior + posteromedial + posterolateral) / (3 × longitud de la pierna) × 100.</p>}
    {type.name === 'Perímetros' && <p className="small muted" style={{ margin: 0 }}>El índice cintura-cadera se calcula solo al guardar. Deja en blanco lo que no midas.</p>}
    {type.name === RM_TEST && <p className="small muted" style={{ margin: 0 }}>1RM = peso / (1,0278 − 0,0278 × repeticiones) (Brzycki, 1993), entre 1 y 10 repeticiones.</p>}
    {isIFT(type) && <div className="alert info small"><span>ⓘ</span><div>Al guardar, la app calcula automáticamente el <b>VO₂máx estimado</b> de cada jugador. {VO2_NOTE} El peso usado es el registro de «Peso corporal» más cercano a la fecha del test.</div></div>}
    <ErrorBox error={err} />
    <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={save}>Guardar resultados{nFilled ? ` (${nFilled} jugador${nFilled > 1 ? 'es' : ''})` : ''}</button>
    {saved?.length > 0 && <VO2Saved rows={saved} onClose={() => setSaved(null)} />}
  </div>;
}

function VO2Saved({ rows, onClose }) {
  return <div className="card vo2-card"><div className="row between"><h3 style={{ margin: 0 }}>VO₂máx estimado · {fmtDate(rows[0].date)}</h3><button className="btn sm ghost" onClick={onClose}>Cerrar</button></div>
    <table className="t small"><thead><tr><th>Jugador</th><th className="n">VIFT (km/h)</th><th className="n">VO₂máx estimado (ml/kg/min)</th><th>Datos usados</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}><td><b>{r.player_name}</b></td><td className="n">{fmtNum(r.values.vift, 1)}</td>
        <td className="n">{r.vo2?.value != null ? <b>{fmtNum(r.vo2.value, 1)}</b> : <span className="muted">—</span>}</td>
        <td className={r.vo2?.value == null ? 'small warn-t' : 'small muted'}>{vo2Detail(r.vo2)}{r.vo2?.value == null && ' · complétalo en la ficha del jugador y se calculará solo'}</td></tr>)}</tbody></table>
    <p className="small muted" style={{ margin: 0 }}>{VO2_NOTE}</p></div>;
}

function History({ type: baseType }) {
  const ro = useReadOnly();
  const type = withVO2(baseType);
  const toast = useToast();
  const l = useApi('/team/tests?type_id=' + type.id);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const cols = [{ key: 'date', label: 'Fecha' }, { key: 'player_name', label: 'Jugador' }, ...type.fields.map(f => ({ key: f.key, label: `${f.label}${f.unit ? ' (' + f.unit + ')' : ''}`, align: 'right' })), { key: 'device', label: 'Dispositivo' }, { key: 'protocol', label: 'Protocolo' }, { key: 'conditions', label: 'Condiciones' }, { key: 'notes', label: 'Observaciones' }];
  const rows = (l.data || []).map(mergeVO2).map(r => ({ ...r, ...r.values, vo2info: r.vo2 }));
  return <div className="stack">
    {isIFT(type) && <p className="small muted" style={{ margin: 0 }}>{VO2_NOTE}</p>}
    <div className="row"><span className="spacer" /><button className="btn" onClick={() => exportCSV(rows, cols, `tests-${type.name}.csv`)}>CSV</button><button className="btn" onClick={() => exportXLSX([{ name: type.name.slice(0, 30), columns: cols, rows }], `tests-${type.name}.xlsx`)}>Excel</button></div>
    {l.loading ? <Loading /> : !rows.length ? <Empty title="Sin resultados registrados para este test" /> :
      <div className="table-wrap"><table className="t"><thead><tr>{cols.map(c => <th key={c.key} className={c.align ? 'n' : ''}>{c.label}</th>)}<th /></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id}><td>{fmtDate(r.date)}</td><td><b>{r.player_name}</b></td>{type.fields.map(f => <td key={f.key} className="n" title={f.virtual ? vo2Detail(r.vo2info) : undefined}>{f.virtual && r[f.key] == null ? <span className="muted" title={vo2Detail(r.vo2info)}>falta dato</span> : fmtNum(r[f.key], f.decimals)}</td>)}
          <td className="small">{r.device || '—'}</td><td className="small" style={{ maxWidth: 200 }}>{r.protocol || '—'}</td><td className="small">{r.conditions || '—'}</td><td className="small">{r.notes || ''}</td>
          <td>{!ro && <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}><button className="btn sm ghost" onClick={() => setEdit(r)}>Editar</button><button className="btn sm ghost" onClick={() => setDel(r)}>×</button></div>}</td></tr>)}</tbody></table></div>}
    {edit && <EditResult r={edit} type={baseType} onClose={() => setEdit(null)} onSaved={() => { l.reload(); toast('Resultado actualizado'); }} />}
    {del && <Confirm title="Eliminar resultado" danger confirmText="Eliminar" message={`¿Eliminar el resultado de ${del.player_name} del ${fmtDate(del.date)}?`} onConfirm={async () => { await api.del('/team/tests/' + del.id); l.reload(); }} onClose={() => setDel(null)} />}
  </div>;
}
function EditResult({ r, type, onClose, onSaved }) {
  const [v, setV] = useState({ date: r.date, device: r.device || '', protocol: r.protocol || '', conditions: r.conditions || '', notes: r.notes || '', values: { ...r.values } });
  const [err, setErr] = useState(null);
  return <Modal title={`Editar · ${r.player_name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={async () => {
    try { await api.put('/team/tests/' + r.id, { ...v, player_id: r.player_id }); onSaved(); onClose(); } catch (e) { setErr(e.message); }
  }}>Guardar</button></>}>
    <div className="inline-fields"><Field label="Fecha"><input type="date" value={v.date} onChange={e => setV({ ...v, date: e.target.value })} /></Field>
      {type.fields.map(f => <Field key={f.key} label={`${f.label} ${f.unit ? '(' + f.unit + ')' : ''}`}><input type="number" value={v.values[f.key] ?? ''} onChange={e => setV({ ...v, values: { ...v.values, [f.key]: e.target.value } })} /></Field>)}
      <Field label="Dispositivo"><input type="text" value={v.device} onChange={e => setV({ ...v, device: e.target.value })} /></Field>
      <Field label="Condiciones"><input type="text" value={v.conditions} onChange={e => setV({ ...v, conditions: e.target.value })} /></Field></div>
    <Field label="Protocolo" style={{ marginTop: 12 }}><textarea value={v.protocol} onChange={e => setV({ ...v, protocol: e.target.value })} /></Field>
    <Field label="Observaciones"><textarea value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></Field>
    <ErrorBox error={err} />
  </Modal>;
}

function Compare({ type: baseType }) {
  const type = withVO2(baseType);
  const l = useApi('/team/tests?type_id=' + type.id);
  const [field, setField] = useState(type.fields[0].key);
  const [player, setPlayer] = useState('');
  const [proto, setProto] = useState('');
  useEffect(() => setField(isIFT(baseType) ? 'vo2' : baseType.fields[0].key), [baseType.id]); // eslint-disable-line
  const f = type.fields.find(x => x.key === field) || type.fields[0];
  const data = useMemo(() => (l.data || []).map(mergeVO2), [l.data]);
  const protocols = [...new Set(data.map(r => (r.protocol || '').trim()).filter(Boolean))];
  const playersL = [...new Map(data.map(r => [r.player_id, r.player_name])).entries()];
  const latest = useMemo(() => {
    const m = new Map();
    for (const r of data) if ((!proto || (r.protocol || '').trim() === proto) && r.values[f.key] != null && !m.has(r.player_id)) m.set(r.player_id, { name: r.player_name, value: r.values[f.key], date: r.date, device: r.device });
    return [...m.values()].sort((a, b) => (f.better === 'lower' ? a.value - b.value : b.value - a.value));
  }, [data, proto, f]);
  const evo = data.filter(r => String(r.player_id) === player && r.values[f.key] != null).reverse().map(r => ({ date: r.date, v: r.values[f.key] }));
  const devices = new Set(latest.map(x => x.device || '—'));
  if (l.loading) return <Loading />;
  if (!data.length) return <Empty title="Sin resultados para comparar" />;
  return <div className="stack" style={{ gap: 14 }}>
    {f.virtual && <div className="alert info small"><span>ⓘ</span><div>{VO2_NOTE}</div></div>}
    <div className="row"><Field label="Variable"><select value={field} onChange={e => setField(e.target.value)}>{type.fields.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select></Field>
      <Field label="Protocolo (para comparar entre jugadores)"><select value={proto} onChange={e => setProto(e.target.value)}><option value="">Todos</option>{protocols.map(p => <option key={p} value={p}>{p.slice(0, 60)}</option>)}</select></Field></div>
    <div className="grid g2">
      <div className="card"><h3>Último resultado por jugador · {f.label} ({f.unit})</h3>
        {(protocols.length > 1 && !proto) || devices.size > 1 ? <div className="alert warn small" style={{ marginBottom: 8 }}><span>⚠</span><div>Hay mediciones con distintos protocolos o dispositivos. Compara entre jugadores solo cuando el protocolo sea comparable (filtra arriba).</div></div> : null}
        <ResponsiveContainer width="100%" height={Math.max(180, latest.length * 26 + 30)}><BarChart data={latest} layout="vertical" margin={{ top: 4, right: 40, left: 10, bottom: 0 }}>
          <CartesianGrid stroke="#ecede8" horizontal={false} /><XAxis type="number" stroke="#9a9b95" fontSize={11} tickLine={false} /><YAxis type="category" dataKey="name" width={130} stroke="#9a9b95" fontSize={11} tickLine={false} />
          <Tooltip formatter={v => [fmtNum(v, f.decimals) + ' ' + f.unit, f.label]} labelFormatter={(n, p) => `${n} · ${p?.[0] ? fmtDate(p[0].payload.date) : ''}`} />
          <Bar isAnimationActive={false} dataKey="value" fill="#2a78d6" radius={[0, 4, 4, 0]} maxBarSize={18} label={{ position: 'right', fontSize: 11, formatter: v => fmtNum(v, f.decimals) }} /></BarChart></ResponsiveContainer>
        <p className="small muted" style={{ margin: 0 }}>Ordenado {f.better === 'lower' ? 'de menor a mayor (menor es mejor)' : f.better === 'higher' ? 'de mayor a menor' : 'por valor'}. Sin clasificaciones ni valores de referencia.</p></div>
      <div className="card"><h3>Evolución individual</h3>
        <Field label="Jugador"><select value={player} onChange={e => setPlayer(e.target.value)}><option value="">Selecciona…</option>{playersL.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Field>
        {player && (evo.length >= 2 ? <MultiLine data={evo} lines={[{ key: 'v', label: `${f.label} (${f.unit})` }]} decimals={f.decimals} /> : <p className="muted small">Se necesitan al menos dos mediciones.</p>)}
        {player && <table className="t small"><tbody>{evo.slice().reverse().map((r, i, a) => <tr key={i}><td>{fmtDate(r.date)}</td><td className="n"><b>{fmtNum(r.v, f.decimals)} {f.unit}</b></td><td className="n muted">{a[i + 1] && r.v !== null && a[i + 1].v !== null ? `${r.v - a[i + 1].v > 0 ? '+' : ''}${fmtNum(r.v - a[i + 1].v, f.decimals)}` : ''}</td></tr>)}</tbody></table>}
      </div>
    </div>
  </div>;
}

function Configure({ types, reload }) {
  const [edit, setEdit] = useState(null);
  return <div className="stack">
    <div className="row"><p className="muted small" style={{ margin: 0 }}>Añade nuevas pruebas o edita los campos y unidades sin cambiar la estructura de la app.</p><span className="spacer" /><button className="btn primary" onClick={() => setEdit({ name: '', family: 'otro', protocol: '', fields: [{ key: 'valor', label: 'Resultado', unit: '', decimals: 2, better: null }] })}>+ Nuevo test</button></div>
    <div className="grid g3">{types.map(t => <div key={t.id} className="card"><div className="row between"><h3 style={{ margin: 0 }}>{t.name}</h3><button className="btn sm" onClick={() => setEdit(t)}>Editar</button></div>
      <div className="small muted">{t.family}</div><ul className="small" style={{ paddingLeft: 18 }}>{t.fields.map(f => <li key={f.key}>{f.label} {f.unit && `(${f.unit})`} · {f.decimals} decimales{f.better ? ` · ${f.better === 'higher' ? 'mayor es mejor' : 'menor es mejor'}` : ''}</li>)}</ul></div>)}</div>
    {edit && <TypeForm t={edit} onClose={() => setEdit(null)} onSaved={reload} />}
  </div>;
}
function TypeForm({ t, onClose, onSaved }) {
  const toast = useToast();
  const [v, setV] = useState(JSON.parse(JSON.stringify(t)));
  const [err, setErr] = useState(null);
  const [del, setDel] = useState(false);
  const setF = (i, k, val) => setV(o => ({ ...o, fields: o.fields.map((f, j) => (j === i ? { ...f, [k]: val } : f)) }));
  return <Modal wide title={t.id ? 'Editar test' : 'Nuevo test'} onClose={onClose} footer={<>
    {t.id && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setDel(true)}>Archivar test</button>}
    <button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={async () => {
      try { if (t.id) await api.put('/team/test-types/' + t.id, v); else await api.post('/team/test-types', v); toast('Test guardado'); onSaved(); onClose(); } catch (e) { setErr(e.message); }
    }}>Guardar</button></>}>
    <div className="inline-fields"><Field label="Nombre" required><input type="text" value={v.name} onChange={e => setV({ ...v, name: e.target.value })} /></Field>
      <Field label="Familia"><select value={v.family} onChange={e => setV({ ...v, family: e.target.value })}>{['resistencia', 'salto', 'sprint', 'fuerza', 'equilibrio', 'movilidad', 'antropometria', 'otro'].map(x => <option key={x}>{x}</option>)}</select></Field></div>
    <Field label="Protocolo por defecto" style={{ marginTop: 12 }}><textarea value={v.protocol || ''} onChange={e => setV({ ...v, protocol: e.target.value })} /></Field>
    <h3 style={{ margin: '14px 0 8px' }}>Campos</h3>
    <div className="table-wrap"><table className="t"><thead><tr><th>Clave</th><th>Nombre</th><th>Unidad</th><th>Decimales</th><th>Interpretación</th><th /></tr></thead>
      <tbody>{v.fields.map((f, i) => <tr key={i}><td><input type="text" value={f.key} onChange={e => setF(i, 'key', e.target.value)} disabled={!!t.id && t.fields.some(x => x.key === f.key) && i < t.fields.length} /></td>
        <td><input type="text" value={f.label} onChange={e => setF(i, 'label', e.target.value)} /></td><td><input type="text" value={f.unit} onChange={e => setF(i, 'unit', e.target.value)} style={{ width: 80 }} /></td>
        <td><input type="number" min="0" max="4" value={f.decimals} onChange={e => setF(i, 'decimals', e.target.value)} style={{ width: 70 }} /></td>
        <td><select value={f.better || ''} onChange={e => setF(i, 'better', e.target.value || null)}><option value="">Neutra</option><option value="higher">Mayor es mejor</option><option value="lower">Menor es mejor</option></select></td>
        <td><button className="btn sm ghost" onClick={() => setV(o => ({ ...o, fields: o.fields.filter((_, j) => j !== i) }))}>×</button></td></tr>)}</tbody></table></div>
    <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setV(o => ({ ...o, fields: [...o.fields, { key: 'campo' + (o.fields.length + 1), label: '', unit: '', decimals: 2, better: null }] }))}>+ Campo</button>
    <p className="small muted">La clave identifica el campo en el historial: no la cambies si ya hay resultados guardados.</p>
    <ErrorBox error={err} />
    {del && <Confirm title="Archivar test" confirmText="Archivar" message="El test dejará de aparecer para nuevos registros. Los resultados históricos se conservan." onConfirm={async () => { await api.del('/team/test-types/' + t.id); onSaved(); onClose(); }} onClose={() => setDel(false)} />}
  </Modal>;
}
