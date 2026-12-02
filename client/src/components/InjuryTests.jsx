// Tests de evolución de lesionados: movilidad, Y-Balance, salto y perímetros (vinculados a los tests del jugador) y fuerza.
// Siempre lado lesionado frente a lado sano, con LSI (lesionado / sano × 100) en colores.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { MultiLine } from './charts';
import { GuidedRecorder, MultiJumpAnalyzer, ThreeJumpButtons } from './JumpProtocol';
import { Confirm, Empty, ErrorBox, Field, Modal, Seg, useApi, useToast } from './ui';
import TestEntry, { CMJ_UNI } from './TestEntry';
import { fmtDate, fmtNum, todayISO } from '../lib/format';
import { LsiGauge, SideBars } from './TestViz';
import FrameStepper from './FrameStepper';

const MOB = [
  ['rodilla_flexion', 'Flexión de rodilla', 'knee'],
  ['tobillo_wblt', 'Flexión dorsal de tobillo (WBLT)', 'tibia'],
  ['cadera_flexion_activa', 'Flexión de cadera activa', 'hip'],
  ['cadera_flexion_pasiva', 'Flexión de cadera pasiva', 'hip'],
  ['rodilla_extension_ake', 'Extensión activa de rodilla (AKE) · déficit', 'ake'],
];
const MOB_LABEL = Object.fromEntries(MOB.map(([k, l]) => [k, l]));
// LSI: ≥ 90 % verde · 80–89 % naranja · < 80 % rojo
export const lsiColor = v => (v == null ? '#9a9b95' : v >= 90 ? 'var(--verde)' : v >= 80 ? 'var(--naranja)' : 'var(--rojo)');
export const Lsi = ({ v, label = 'LSI' }) => <span className="lsi" style={{ '--c': lsiColor(v) }}>{label} {v == null ? '—' : `${fmtNum(v, 1)} %`}</span>;
const brz = (p, r) => (p > 0 && r >= 1 && r <= 10 ? p / (1.0278 - 0.0278 * r) : null);
const other = s => (s === 'derecha' ? 'izquierda' : s === 'izquierda' ? 'derecha' : null);

// Tests que se guardan en los tests del jugador (registro único) → nombre del test del primer equipo
const TEAM_OF = { movilidad: 'Movilidad', ybt: 'Y-Balance Test', perimetro: 'Perímetros', salto: CMJ_UNI };
const MOB_KEY = { rodilla_flexion: 'rodilla', rodilla_extension_ake: 'ake', tobillo_wblt: 'wblt', cadera_flexion_activa: 'cadera_act', cadera_flexion_pasiva: 'cadera_pas' };

export default function InjuryTestsTab({ injury, reload }) {
  const toast = useToast();
  const types = useApi('/team/test-types');
  const [add, setAdd] = useState(null); // fuerza (propio de la lesión)
  const [entry, setEntry] = useState(null); // test del jugador: Movilidad | Y-Balance Test | Perímetros | cmj_uni
  const [del, setDel] = useState(null);
  const [lat, setLat] = useState('');
  const sideL = injury.laterality === 'derecha' || injury.laterality === 'izquierda' ? injury.laterality : null;
  const names = { les: sideL ? `Lesionado (${sideL})` : 'Lesionado', sano: sideL ? `Sano (${other(sideL)})` : 'Sano' };
  const namesDI = { les: 'Derecha', sano: 'Izquierda' };
  // En el formulario de registro, cada columna dice qué pierna es la lesionada
  const sideNames = sideL ? { d: sideL === 'derecha' ? 'Derecha · lesionada' : 'Derecha · sana', i: sideL === 'izquierda' ? 'Izquierda · lesionada' : 'Izquierda · sana' } : null;
  const groups = useMemo(() => {
    const m = new Map();
    for (const t of injury.tests) {
      const key = (t.kind === 'movilidad' ? 'm:' + t.data.test : t.kind === 'ybt' ? 'ybt' : t.kind === 'salto' ? 'cmj' : t.kind === 'perimetro' ? 'perim' : `f:${t.data.mode}:${t.data.exercise.toLowerCase()}`) + (t.sides === 'di' ? ':di' : '');
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(t);
    }
    return [...m.entries()];
  }, [injury.tests]);
  const setLaterality = async () => { await api.put('/injuries/' + injury.id, { laterality: lat }); toast('Lateralidad guardada'); reload(); };
  // Borrar un test vinculado: se quita solo la parte que corresponde de los tests del jugador
  const remove = async t => {
    if (t.source !== 'team') { await api.del('/injuries/tests/' + t.id); return reload(); }
    if (t.team_ids) { for (const id of t.team_ids) await api.del('/team/tests/' + id); return reload(); }
    const rows = await api.get(`/team/tests?player_id=${injury.player_id}&from=${t.date}&to=${t.date}`);
    const r = rows.find(x => x.id === t.team_id); if (!r) return reload();
    const drop = t.kind === 'movilidad' ? [t.part + '_d', t.part + '_i'] : t.kind === 'perimetro' ? ['muslo_d', 'muslo_i', 'gemelo_d', 'gemelo_i'] : Object.keys(r.values);
    const values = Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, drop.includes(k) ? null : v]));
    const keep = r.fields.filter(f => !['icc', 'comp_d', 'comp_i', 'rm'].includes(f.key)).some(f => values[f.key] != null);
    if (keep) await api.put('/team/tests/' + r.id, { date: r.date, player_id: r.player_id, values, device: r.device, protocol: r.protocol, conditions: r.conditions, notes: r.notes });
    else await api.del('/team/tests/' + r.id);
    reload();
  };
  const open = k => setEntry(k);
  return <div className="stack" style={{ gap: 14 }}>
    <div className="card it-head"><div style={{ flex: 1 }}><b>Tests de progresión</b><div className="small muted">Lado lesionado frente al sano. LSI = lesionado / sano × 100: <span style={{ color: 'var(--verde)' }}>●</span> ≥ 90 % · <span style={{ color: 'var(--naranja)' }}>●</span> 80–89 % · <span style={{ color: 'var(--rojo)' }}>●</span> &lt; 80 %.
      Movilidad, Y-Balance, salto y perímetros se guardan en los <b>tests del jugador</b> (un solo registro): los que se hacen al equipo mientras está lesionado aparecen aquí solos, y los que registras aquí aparecen en su ficha.</div></div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={!types.data} onClick={() => open('Movilidad')}>+ Movilidad</button>
        <button className="btn" disabled={!types.data} onClick={() => open('Y-Balance Test')}>+ Y-Balance</button>
        <button className="btn" disabled={!types.data} onClick={() => open(CMJ_UNI)}>+ Salto CMJ</button>
        <button className="btn" disabled={!types.data} onClick={() => open('Perímetros')}>+ Perímetros</button>
        <button className="btn" onClick={() => setAdd('fuerza')}>+ Fuerza</button></div></div>
    {!sideL && <div className="alert info small"><span>ⓘ</span><div>{injury.laterality === 'bilateral' ? 'Lesión bilateral: los tests se muestran como derecha frente a izquierda.' : 'La lesión no tiene lado indicado: los tests se muestran como derecha frente a izquierda.'} Indica la pierna lesionada para ver «lesionado / sano»:
      <span className="row" style={{ gap: 6, marginTop: 6 }}><select value={lat} onChange={e => setLat(e.target.value)}><option value="">Elige…</option><option value="derecha">Derecha</option><option value="izquierda">Izquierda</option></select>
        <button className="btn sm primary" disabled={!lat} onClick={setLaterality}>Guardar</button></span></div></div>}
    {!groups.length ? <Empty title="Sin tests en el periodo de la lesión">Haz la primera evaluación y repítela cada mes para ver la progresión. También aparecen aquí los tests que se hagan al equipo mientras el jugador esté lesionado.</Empty> :
      <><LsiSummary groups={groups} />
      <div className="grid g2" style={{ alignItems: 'start' }}>{groups.map(([k, list]) => { const nm = list[0].sides === 'di' ? namesDI : names; return list[0].kind === 'perimetro' ? <PerimGroup key={k} list={list} names={nm} onDel={setDel} /> : <Group key={k} list={list} names={nm} onDel={setDel} />; })}</div></>}
    {add && <AddTest kind={add} injury={injury} names={names} onClose={() => setAdd(null)} onSaved={() => { reload(); toast('Test guardado'); }} />}
    {entry && types.data && <TestEntry types={types.data} player={{ id: injury.player_id, name: injury.player?.full_name || [injury.first_name, injury.last_name].filter(Boolean).join(' ') }}
      initialTypeId={entry === CMJ_UNI ? CMJ_UNI : types.data.find(t => t.name === entry)?.id} only={[entry]} sideNames={sideNames} onClose={() => { setEntry(null); reload(); }} />}
    {del && <Confirm title="Eliminar test" danger confirmText="Eliminar" message={del.source === 'team' ? `¿Eliminar este test del ${fmtDate(del.date)}? También se borra de los tests del jugador.` : `¿Eliminar el test del ${fmtDate(del.date)}?`} onConfirm={() => remove(del)} onClose={() => setDel(null)} />}
  </div>;
}

function Group({ list, names, onDel }) {
  const t0 = list[0], k = t0.kind, d = t0.data;
  const title = k === 'movilidad' ? MOB_LABEL[d.test] : k === 'ybt' ? 'Y-Balance Test' : k === 'salto' ? 'CMJ unilateral (altura)' : `${d.exercise} · ${d.mode === '1rm' ? '1RM estimado (Brzycki)' : `isométrico (${d.unit})`}`;
  const unit = k === 'movilidad' ? '°' : k === 'ybt' ? '%' : k === 'salto' ? 'cm' : d.unit;
  const v = (t, side) => (t.kind === 'movilidad' || t.kind === 'salto' ? t.data[side] : t.kind === 'ybt' ? t.data['comp_' + side] : t.data.mode === '1rm' ? t.data[side].rm : t.data[side]);
  const L = t => (t.kind === 'ybt' ? t.data.lsi.comp : t.data.lsi);
  const evo = [...list].reverse().map(t => ({ date: t.date, lsi: L(t) }));
  return <div className="card it-card">
    <div className="row between"><h3 style={{ margin: 0 }}>{title}{list.some(t => t.source === 'team') && <span className="it-src" title="Guardado en los tests del jugador">tests del jugador</span>}</h3><span className="small muted">{list.length} evaluación{list.length > 1 ? 'es' : ''}</span></div>
    <div className="it-vis">
      <SideBars a={v(t0, 'les')} b={v(t0, 'sano')} la={names.les} lb={names.sano} unit={unit} ca="#e30613" cb="#8d8f88" />
      <LsiGauge v={L(t0)} prev={list[1] ? L(list[1]) : null} />
      <small className="muted">{k === 'ybt' ? 'LSI de la puntuación compuesta · ' : ''}{fmtDate(t0.date)}{list[1] ? ` · antes ${fmtNum(L(list[1]), 1)} %` : ''}</small>
    </div>
    {k === 'ybt' && <table className="t small"><thead><tr><th>Alcance (cm)</th><th className="n">{names.les}</th><th className="n">{names.sano}</th><th className="n">LSI</th></tr></thead><tbody>
      {[['ant', 'Anterior'], ['pm', 'Posteromedial'], ['pl', 'Posterolateral']].map(([x, l]) => <tr key={x}><td>{l}</td><td className="n">{fmtNum(d.les[x], 1)}</td><td className="n">{fmtNum(d.sano[x], 1)}</td><td className="n"><Lsi v={d.lsi[x]} label="" /></td></tr>)}
      <tr><td><b>Compuesta (%)</b></td><td className="n"><b>{fmtNum(d.comp_les, 1)}</b></td><td className="n"><b>{fmtNum(d.comp_sano, 1)}</b></td><td className="n"><Lsi v={d.lsi.comp} label="" /></td></tr>
    </tbody></table>}
    {k === 'ybt' && <p className="small muted" style={{ margin: 0 }}>Longitud de pierna: {fmtNum(d.leg_les, 1)} / {fmtNum(d.leg_sano, 1)} cm · diferencia en el alcance anterior: {fmtNum(d.diff_ant, 1)} cm.</p>}
    {k === 'salto' && d.les_media != null && <p className="small" style={{ margin: 0 }}>Media de los 3 saltos: <b>{fmtNum(d.les_media, 1)}</b> / <b>{fmtNum(d.sano_media, 1)}</b> cm · <Lsi v={d.lsi_media} label="LSI media" /></p>}
    {k === 'fuerza' && d.mode === '1rm' && <p className="small muted" style={{ margin: 0 }}>{fmtNum(d.les.peso, 1)} kg × {d.les.reps} rep (lesionado) · {fmtNum(d.sano.peso, 1)} kg × {d.sano.reps} rep (sano).</p>}
    {evo.length >= 2 && <MultiLine data={evo} lines={[{ key: 'lsi', label: 'LSI (%)' }]} decimals={1} height={130} yDomain={[Math.min(60, ...evo.map(e => e.lsi ?? 100)), 110]} />}
    <table className="t small"><thead><tr><th>Fecha</th><th className="n">{names.les}</th><th className="n">{names.sano}</th><th className="n">LSI</th><th /></tr></thead>
      <tbody>{list.map(t => <tr key={t.id}><td>{fmtDate(t.date)}</td><td className="n">{fmtNum(v(t, 'les'), 1)} {unit}</td><td className="n">{fmtNum(v(t, 'sano'), 1)} {unit}</td><td className="n"><Lsi v={L(t)} label="" /></td>
        <td><button className="btn sm ghost" onClick={() => onDel(t)} aria-label="Eliminar">×</button></td></tr>)}</tbody></table>
    {list.some(t => t.notes) && <p className="small muted" style={{ margin: 0 }}>{list.filter(t => t.notes).map(t => `${fmtDate(t.date)}: ${t.notes}`).join(' · ')}</p>}
  </div>;
}

// LSI actual de cada test (último registro), de un vistazo
export const SEGS = [['muslo', 'Muslo'], ['gemelo', 'Gemelo']];
function LsiSummary({ groups }) {
  const items = [];
  for (const [k, list] of groups) {
    const t = list[0], p = list[1];
    if (t.kind === 'perimetro') { for (const [s, l] of SEGS) { const h = list.filter(x => x.data[s]); if (h.length) items.push({ k: k + s, label: `Perímetro ${l.toLowerCase()}`, v: h[0].data[s].lsi, prev: h[1]?.data[s].lsi ?? null }); } continue; }
    const L = x => (x.kind === 'ybt' ? x.data.lsi.comp : x.data.lsi);
    const label = t.kind === 'movilidad' ? MOB_LABEL[t.data.test] : t.kind === 'ybt' ? 'Y-Balance (compuesto)' : t.kind === 'salto' ? 'CMJ unilateral' : t.data.exercise;
    items.push({ k, label, v: L(t), prev: p ? L(p) : null });
  }
  if (items.length < 2) return null;
  items.sort((a, b) => (a.v ?? 999) - (b.v ?? 999));
  return <div className="card"><h3 style={{ marginTop: 0 }}>LSI actual · lado lesionado frente a sano</h3>
    <div className="lsi-sum">{items.map(x => <div key={x.k}><span className="small">{x.label}</span><LsiGauge v={x.v} prev={x.prev} compact /></div>)}</div>
    <p className="small muted" style={{ margin: '8px 0 0' }}>Ordenado de menor a mayor LSI · punto hueco: evaluación anterior.</p></div>;
}

function PerimGroup({ list, names, onDel }) {
  const t0 = list[0];
  const evo = [...list].reverse().map(t => ({ date: t.date, muslo: t.data.muslo?.lsi ?? null, gemelo: t.data.gemelo?.lsi ?? null }));
  const lines = SEGS.filter(([s]) => list.some(t => t.data[s])).map(([s, l]) => ({ key: s, label: `LSI ${l.toLowerCase()} (%)` }));
  const all = evo.flatMap(e => [e.muslo, e.gemelo]).filter(x => x != null);
  return <div className="card it-card">
    <div className="row between"><h3 style={{ margin: 0 }}>Perímetros (cm){list.some(t => t.source === 'team') && <span className="it-src" title="Guardado en los tests del jugador">tests del jugador</span>}</h3><span className="small muted">{list.length} evaluación{list.length > 1 ? 'es' : ''}</span></div>
    {SEGS.map(([s, l]) => { const h = list.filter(t => t.data[s]); if (!h.length) return null; const x = h[0].data[s];
      return <div key={s} className="it-vis"><div className="row between"><b className="small">{l}{x.alt != null ? ` · a ${fmtNum(x.alt, 0)} cm` : ''}</b><span className="small muted">{fmtDate(h[0].date)} · diferencia {x.diff > 0 ? '+' : x.diff < 0 ? '−' : ''}{fmtNum(Math.abs(x.diff), 1)} cm</span></div>
        <SideBars a={x.les} b={x.sano} la={names.les} lb={names.sano} unit="cm" ca="#e30613" cb="#8d8f88" />
        <LsiGauge v={x.lsi} prev={h[1]?.data[s].lsi ?? null} /></div>; })}
    {evo.length >= 2 && <MultiLine data={evo} lines={lines} decimals={1} height={140} yDomain={[Math.min(80, ...all), Math.max(105, ...all)]} />}
    <table className="t small"><thead><tr><th>Fecha</th><th className="n">Muslo les. / sano</th><th className="n">LSI</th><th className="n">Gemelo les. / sano</th><th className="n">LSI</th><th /></tr></thead>
      <tbody>{list.map(t => <tr key={t.id}><td>{fmtDate(t.date)}</td>
        {SEGS.map(([s]) => <React.Fragment key={s}><td className="n">{t.data[s] ? `${fmtNum(t.data[s].les, 1)} / ${fmtNum(t.data[s].sano, 1)}` : '—'}</td><td className="n">{t.data[s] ? <Lsi v={t.data[s].lsi} label="" /> : ''}</td></React.Fragment>)}
        <td><button className="btn sm ghost" onClick={() => onDel(t)} aria-label="Eliminar">×</button></td></tr>)}</tbody></table>
    {list.some(t => t.notes) && <p className="small muted" style={{ margin: 0 }}>{list.filter(t => t.notes).map(t => `${fmtDate(t.date)}: ${t.notes}`).join(' · ')}</p>}
  </div>;
}

function AddTest({ kind, injury, names, onClose, onSaved }) {
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [vid, setVid] = useState(null); // { side, file } para medir el CMJ con vídeo
  const [mj, setMj] = useState(null); // { side, file | 'guided' } protocolo de 3 saltos
  const pickV = useRef(null), recV = useRef(null), vidSide = useRef('les');
  const [d, setD] = useState(kind === 'perimetro' ? { muslo: { les: '', sano: '', alt: '15' }, gemelo: { les: '', sano: '', alt: '' } } : kind === 'salto' ? { les: '', sano: '', method: 'manual' } : kind === 'movilidad' ? { test: 'rodilla_flexion', les: '', sano: '' } : kind === 'ybt' ? { leg_les: '', leg_sano: '', les: { ant: '', pm: '', pl: '' }, sano: { ant: '', pm: '', pl: '' } } : { mode: '1rm', exercise: '', unit: 'kg', les: { peso: '', reps: '' }, sano: { peso: '', reps: '' } });
  const [photo, setPhoto] = useState(null); // 'les' | 'sano'
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const num = x => (x === '' || x == null ? null : Number(String(x).replace(',', '.')));
  const lsi = (a, b) => (num(a) != null && num(b) ? num(a) / num(b) * 100 : null);
  const save = async () => {
    setErr(null); setBusy(true);
    const data = kind === 'fuerza' && d.mode === 'iso' ? { ...d, les: d.isoL, sano: d.isoS } : d;
    try { await api.post(`/injuries/${injury.id}/tests`, { kind, date, notes, data }); onSaved(); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const title = { movilidad: 'Test de movilidad', ybt: 'Y-Balance Test', fuerza: 'Test de fuerza', salto: 'Salto CMJ unilateral', perimetro: 'Perímetros de muslo y gemelo' }[kind];
  const comp = (s, L) => { const a = ['ant', 'pm', 'pl'].map(x => num(s[x])); return a.every(x => x != null) && num(L) ? (a[0] + a[1] + a[2]) / (3 * num(L)) * 100 : null; };
  return <Modal wide title={title} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar test'}</button></>}>
    <div className="stack" style={{ gap: 12 }}>
      <div className="inline-fields"><Field label="Fecha"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field></div>

      {kind === 'movilidad' && <>
        <Field label="Test"><select value={d.test} onChange={e => setD({ ...d, test: e.target.value })}>{MOB.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <div className="it-sides">{['les', 'sano'].map(sd => <div key={sd} className="it-side"><b>{names[sd]}</b>
          <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}><Field label="Ángulo (°)"><input type="number" min="0" max="180" step="0.5" value={d[sd]} onChange={e => setD({ ...d, [sd]: e.target.value })} style={{ maxWidth: 110 }} /></Field>
            <button className="btn sm primary" onClick={() => setPhoto(sd)}>📷 Medir con foto</button></div></div>)}</div>
        <div className="it-res"><Lsi v={lsi(d.les, d.sano)} /></div>
        {photo && <AngleTool mode={MOB.find(m => m[0] === d.test)[2]} title={`${MOB_LABEL[d.test]} · ${names[photo]}`} onClose={() => setPhoto(null)} onDone={a => { setD(o => ({ ...o, [photo]: String(Math.round(a * 10) / 10) })); setPhoto(null); }} />}
      </>}

      {kind === 'ybt' && <>
        <p className="small muted" style={{ margin: 0 }}>Alcances en cm (mejor de 3 intentos válidos en cada dirección). Longitud de la pierna: de la espina ilíaca anterosuperior al maléolo interno.</p>
        <div className="it-sides">{['les', 'sano'].map(sd => <div key={sd} className="it-side"><b>{names[sd]}</b>
          <div className="inline-fields">
            <Field label="Longitud de la pierna (cm)"><input type="number" step="0.5" value={d['leg_' + sd]} onChange={e => setD({ ...d, ['leg_' + sd]: e.target.value })} /></Field>
            {[['ant', 'Anterior'], ['pm', 'Posteromedial'], ['pl', 'Posterolateral']].map(([x, l]) => <Field key={x} label={`${l} (cm)`}><input type="number" step="0.5" value={d[sd][x]} onChange={e => setD({ ...d, [sd]: { ...d[sd], [x]: e.target.value } })} /></Field>)}
          </div>
          <div className="small">Puntuación compuesta: <b>{comp(d[sd], d['leg_' + sd]) != null ? fmtNum(comp(d[sd], d['leg_' + sd]), 1) + ' %' : '—'}</b></div></div>)}</div>
        <div className="it-res">{[['ant', 'Anterior'], ['pm', 'Posteromedial'], ['pl', 'Posterolateral']].map(([x, l]) => <Lsi key={x} v={lsi(d.les[x], d.sano[x])} label={`LSI ${l.toLowerCase()}`} />)}
          <Lsi v={lsi(comp(d.les, d.leg_les), comp(d.sano, d.leg_sano))} label="LSI compuesto" /></div>
        <p className="small muted" style={{ margin: 0 }}>Puntuación compuesta (%) = (anterior + posteromedial + posterolateral) / (3 × longitud de la pierna) × 100.</p>
      </>}

      {kind === 'fuerza' && <>
        <div className="row" style={{ gap: 12, alignItems: 'flex-end' }}>
          <Seg value={d.mode} onChange={m => setD({ ...d, mode: m })} options={[{ value: '1rm', label: '1RM (Brzycki)' }, { value: 'iso', label: 'Isométrico' }]} />
          <Field label="Ejercicio" style={{ flex: 1 }}><input type="text" list="it-ex" value={d.exercise} onChange={e => setD({ ...d, exercise: e.target.value })} placeholder={d.mode === '1rm' ? 'p. ej. sentadilla búlgara, extensión de rodilla…' : 'p. ej. isquiosurales 90°, aductores…'} /></Field>
          <datalist id="it-ex">{(d.mode === '1rm' ? ['Sentadilla búlgara', 'Prensa unilateral', 'Extensión de rodilla', 'Curl femoral', 'Hip thrust unilateral', 'Elevación de talones'] : ['Isquiosurales', 'Cuádriceps', 'Aductores', 'Abductores', 'Flexores de cadera', 'Sóleo / gemelo']).map(x => <option key={x} value={x} />)}</datalist>
          {d.mode === 'iso' && <Field label="Unidad"><select value={d.unit} onChange={e => setD({ ...d, unit: e.target.value })}><option value="kg">kg</option><option value="N">N</option></select></Field>}
        </div>
        <div className="it-sides">{['les', 'sano'].map(sd => <div key={sd} className="it-side"><b>{names[sd]}</b>
          {d.mode === '1rm' ? <><div className="inline-fields">
            <Field label="Peso (kg)"><input type="number" step="0.5" value={d[sd].peso} onChange={e => setD({ ...d, [sd]: { ...d[sd], peso: e.target.value } })} /></Field>
            <Field label="Repeticiones (1–10)"><input type="number" min="1" max="10" value={d[sd].reps} onChange={e => setD({ ...d, [sd]: { ...d[sd], reps: e.target.value } })} /></Field></div>
            <div className="small">1RM estimado: <b>{brz(num(d[sd].peso), num(d[sd].reps)) ? fmtNum(brz(num(d[sd].peso), num(d[sd].reps)), 1) + ' kg' : '—'}</b></div></>
            : <Field label={`Fuerza máxima (${d.unit})`}><input type="number" step="0.1" value={d[sd === 'les' ? 'isoL' : 'isoS'] ?? ''} onChange={e => setD({ ...d, [sd === 'les' ? 'isoL' : 'isoS']: e.target.value })} /></Field>}
        </div>)}</div>
        <div className="it-res"><Lsi v={d.mode === '1rm' ? lsi(brz(num(d.les.peso), num(d.les.reps)), brz(num(d.sano.peso), num(d.sano.reps))) : lsi(d.isoL, d.isoS)} /></div>
        {d.mode === '1rm' && <p className="small muted" style={{ margin: 0 }}>Brzycki (1993): 1RM = peso / (1,0278 − 0,0278 × repeticiones).</p>}
      </>}

      {kind === 'salto' && <>
        <input ref={recV} type="file" accept="video/*" capture="environment" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) setVid({ side: vidSide.current, file: f }); }} />
        <input ref={pickV} type="file" accept="video/*" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) setVid({ side: vidSide.current, file: f }); }} />
        <p className="small muted" style={{ margin: 0 }}>Protocolo: 3 CMJ a una pierna casi seguidos (5 s de descanso) en un solo vídeo por pierna. En el visor marcas el despegue y el aterrizaje de cada salto y la app calcula el salto más alto y la media. También puedes escribir la altura a mano.</p>
        <div className="it-sides">{['les', 'sano'].map(sd => <div key={sd} className="it-side"><b>{names[sd]}</b>
          <ThreeJumpButtons disabled={!!vid || !!mj} onGuided={() => setMj({ side: sd, file: 'guided' })} onFile={f => setMj({ side: sd, file: f })} />
          <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}><Field label="Más alto (cm)"><input type="number" min="0" max="100" step="0.1" value={d[sd]} onChange={e => setD({ ...d, [sd]: e.target.value })} style={{ maxWidth: 110 }} /></Field>
            <Field label="Media (cm)"><input type="number" min="0" max="100" step="0.1" value={d[sd + '_media'] ?? ''} onChange={e => setD({ ...d, [sd + '_media']: e.target.value })} style={{ maxWidth: 110 }} /></Field></div>
          {d['saltos_' + sd] && <span className="small muted">{d['saltos_' + sd].map((j, k) => `${k + 1}) ${fmtNum(j.h, 1)} cm · ${j.ms} ms`).join(' · ')}</span>}
          <span className="small"><button className="btn xs ghost" disabled={!!vid || !!mj} onClick={() => { vidSide.current = sd; pickV.current.click(); }}>Analizar un único salto</button></span></div>)}</div>
        {mj?.file === 'guided' && <GuidedRecorder onCancel={() => setMj(null)} onVideo={f => setMj(o => ({ ...o, file: f }))} />}
        {mj && mj.file !== 'guided' && <MultiJumpAnalyzer key={mj.file.name + mj.side + mj.file.size} file={mj.file} label={`CMJ · ${names[mj.side]}`} onCancel={() => setMj(null)}
          onDone={r => { const r1 = x => String(Math.round(x * 10) / 10); setD(o => ({ ...o, [mj.side]: r1(r.best), [mj.side + '_media']: r1(r.mean), ['saltos_' + mj.side]: r.jumps.map(j => ({ h: Math.round(j.h * 10) / 10, ms: Math.round(j.T * 1000) })), method: 'video' })); setMj(null); }} />}
        {vid && <MultiJumpAnalyzer key={vid.file.name + vid.side + vid.file.size} file={vid.file} n={1} label={`CMJ · ${names[vid.side]}`} onCancel={() => setVid(null)}
          onDone={r => { setD(o => ({ ...o, [vid.side]: String(Math.round(r.jumps[0].h * 10) / 10), method: 'video' })); setVid(null); }} />}
        <div className="it-res"><Lsi v={lsi(d.les, d.sano)} /></div>
      </>}

      {kind === 'perimetro' && <>
        <p className="small muted" style={{ margin: 0 }}>Perímetro en cm con cinta métrica, en el mismo punto de las dos piernas. Muslo: a los centímetros indicados por encima del borde superior de la rótula. Gemelo: en la zona de máximo perímetro. Puedes rellenar solo uno de los dos.</p>
        {SEGS.map(([s, l]) => <div key={s} className="it-side"><b>{l}</b>
          <div className="inline-fields">
            <Field label={`${names.les} (cm)`}><input type="number" step="0.1" min="10" max="120" value={d[s].les} onChange={e => setD({ ...d, [s]: { ...d[s], les: e.target.value } })} /></Field>
            <Field label={`${names.sano} (cm)`}><input type="number" step="0.1" min="10" max="120" value={d[s].sano} onChange={e => setD({ ...d, [s]: { ...d[s], sano: e.target.value } })} /></Field>
            <Field label={s === 'muslo' ? 'Altura sobre la rótula (cm)' : 'Distancia de referencia (cm, opcional)'}><input type="number" step="1" min="0" max="40" value={d[s].alt} onChange={e => setD({ ...d, [s]: { ...d[s], alt: e.target.value } })} /></Field>
          </div>
          {num(d[s].les) != null && num(d[s].sano) ? <div className="it-vis"><SideBars a={num(d[s].les)} b={num(d[s].sano)} la={names.les} lb={names.sano} unit="cm" ca="#e30613" cb="#8d8f88" /><LsiGauge v={lsi(d[s].les, d[s].sano)} /></div> : null}
        </div>)}
      </>}

      <Field label="Observaciones"><input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="dolor durante el test, compensaciones, condiciones…" /></Field>
      <ErrorBox error={err} />
    </div>
  </Modal>;
}

// Medición de un ángulo sobre una foto (la foto no se guarda: solo el ángulo)
//  knee: cadera (trocánter) → rodilla → tobillo (maléolo); flexión = 180° − ángulo interno
//  hip:  hombro/tronco → cadera (trocánter) → rodilla; flexión = 180° − ángulo interno
//  tibia: tobillo (maléolo) → rodilla (tuberosidad tibial); ángulo de la tibia con la vertical (WBLT)
const GUIDE = {
  knee: ['Trocánter mayor (cadera)', 'Epicóndilo lateral (rodilla)', 'Maléolo lateral (tobillo)'],
  hip: ['Línea media del tronco (hombro/axila)', 'Trocánter mayor (cadera)', 'Epicóndilo lateral (rodilla)'],
  tibia: ['Maléolo (tobillo)', 'Tuberosidad tibial (rodilla)'],
  // Extensión activa de rodilla (AKE), sentado con la cadera a 90°: mismos puntos que la flexión; resultado = déficit de extensión
  ake: ['Trocánter mayor (cadera)', 'Epicóndilo lateral (rodilla)', 'Maléolo lateral (tobillo)'],
};
// Foto grande del móvil → copia reducida (máx. 1600 px) para que se abra y se mueva al instante
async function lightImage(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    return URL.createObjectURL(b || file);
  } catch { return URL.createObjectURL(file); }
}
const LOUPE = 150, LZ = 3;
export function AngleTool({ mode, title, onClose, onDone }) {
  const [src, setSrc] = useState(null);
  const [vfile, setVfile] = useState(null); // vídeo del que sacar un fotograma
  const [nat, setNat] = useState(null);
  const [pts, setPts] = useState([]);
  const [loupe, setLoupe] = useState(null); // punto que se está moviendo (lupa)
  const box = useRef(null), cam = useRef(null), gal = useRef(null), vid = useRef(null), img = useRef(null), drag = useRef(null), lcv = useRef(null);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const need = GUIDE[mode].length;
  const onFile = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; setPts([]); setNat(null); setSrc(await lightImage(f)); };
  const onLoad = e => setNat({ w: e.target.naturalWidth, h: e.target.naturalHeight });
  const toImg = e => { const r = box.current.getBoundingClientRect(); return { x: Math.max(0, Math.min(nat.w, (e.clientX - r.left) / r.width * nat.w)), y: Math.max(0, Math.min(nat.h, (e.clientY - r.top) / r.height * nat.h)), k: nat.w / r.width }; };
  // Tocar: si hay un punto cerca se mueve; si no, se añade el siguiente. Mientras el dedo está apoyado, la lupa muestra la zona ampliada.
  const down = e => {
    if (!nat) return;
    const p = toImg(e);
    let i = pts.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < 30 * p.k);
    if (i < 0) { if (pts.length >= need) return; i = pts.length; setPts(o => [...o, { x: p.x, y: p.y }]); }
    e.preventDefault(); box.current.setPointerCapture?.(e.pointerId); drag.current = i; setLoupe({ x: p.x, y: p.y, i });
  };
  const move = e => { if (drag.current == null) return; const p = toImg(e); setPts(o => o.map((q, k) => (k === drag.current ? { x: p.x, y: p.y } : q))); setLoupe({ x: p.x, y: p.y, i: drag.current }); };
  const up = () => { drag.current = null; setLoupe(null); };
  const nudge = (dx, dy) => setPts(o => o.map((q, k) => (k === o.length - 1 ? { x: q.x + dx, y: q.y + dy } : q)));
  useEffect(() => {
    if (!loupe || !lcv.current || !img.current) return;
    const c = lcv.current, g = c.getContext('2d'), s = LOUPE / LZ * (nat.w / box.current.getBoundingClientRect().width);
    c.width = LOUPE * 2; c.height = LOUPE * 2;
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img.current, loupe.x - s / 2, loupe.y - s / 2, s, s, 0, 0, c.width, c.height);
    g.strokeStyle = '#e30613'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(LOUPE, LOUPE - 26); g.lineTo(LOUPE, LOUPE - 6); g.moveTo(LOUPE, LOUPE + 6); g.lineTo(LOUPE, LOUPE + 26);
    g.moveTo(LOUPE - 26, LOUPE); g.lineTo(LOUPE - 6, LOUPE); g.moveTo(LOUPE + 6, LOUPE); g.lineTo(LOUPE + 26, LOUPE); g.stroke();
  }, [loupe, nat]);
  const angle = useMemo(() => {
    if (pts.length < need) return null;
    if (mode === 'tibia') { const [a, k] = pts; const dx = k.x - a.x, dy = a.y - k.y; return Math.abs(Math.atan2(dx, dy) * 180 / Math.PI); }
    const [a, b, c] = pts; const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
    const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
    return 180 - Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
  }, [pts, mode, need]);
  const sw = nat ? Math.max(2, nat.w / 300) : 2;
  const nm = GUIDE[mode];
  const st = nat ? nat.w / 400 : 1; // paso de los botones de ajuste fino
  return <Modal wide title={`Medir el ángulo · ${title}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={angle == null} onClick={() => onDone(angle)}>Usar {angle != null ? `${fmtNum(angle, 1)}°` : 'el ángulo'}</button></>}>
    <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
    <input ref={gal} type="file" accept="image/*" hidden onChange={onFile} />
    <input ref={vid} type="file" accept="video/*" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) setVfile(f); }} />
    <div className="stack" style={{ gap: 10 }}>
      {vfile ? <FrameStepper file={vfile} title="Elige el fotograma de máxima amplitud" onCancel={() => setVfile(null)} zoomDefault={false}>
        {api => <button className="btn primary" onClick={async () => { const u = await api.grab(); setVfile(null); setPts([]); setNat(null); setSrc(u); }}>Usar este fotograma</button>}
      </FrameStepper>
      : !src ? <div className="pc-opts">
        <button className="pc-opt" onClick={() => cam.current.click()}><span className="pc-ico">📷</span><b>Hacer foto</b><span className="small muted">Cámara del móvil o tablet</span></button>
        <button className="pc-opt" onClick={() => gal.current.click()}><span className="pc-ico">🖼️</span><b>Elegir foto</b><span className="small muted">De la galería</span></button>
        <button className="pc-opt" onClick={() => vid.current.click()}><span className="pc-ico">🎞️</span><b>Desde un vídeo</b><span className="small muted">Eliges el fotograma exacto</span></button>
      </div> : <>
        <p className="small" style={{ margin: 0 }}>{nm.map((g, i) => <span key={i} className={'it-step' + (pts.length > i ? ' ok' : pts.length === i ? ' cur' : '')}>{i + 1}. {g}</span>)}</p>
        <div ref={box} className="it-photo" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: 'none' }}>
          <img ref={img} src={src} alt="" onLoad={onLoad} draggable={false} />
          {nat && <svg viewBox={`0 0 ${nat.w} ${nat.h}`} preserveAspectRatio="none">
            {mode === 'tibia' && pts[0] && <line x1={pts[0].x} y1={pts[0].y} x2={pts[0].x} y2={0} stroke="#fff" strokeWidth={sw} strokeDasharray={`${sw * 4} ${sw * 3}`} />}
            {pts.length > 1 && <polyline points={pts.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#e30613" strokeWidth={sw * 1.5} />}
            {pts.map((p, i) => <g key={i}><circle cx={p.x} cy={p.y} r={sw * 9} fill="#e30613" opacity=".18" /><circle cx={p.x} cy={p.y} r={sw * 3} fill="#e30613" stroke="#fff" strokeWidth={sw} />
              <text x={p.x + sw * 7} y={p.y - sw * 6} fill="#fff" stroke="#111" strokeWidth={sw * 0.8} paintOrder="stroke" fontSize={sw * 9} fontWeight="700">{i + 1}</text></g>)}
          </svg>}
          {loupe && <canvas ref={lcv} className={'it-loupe' + (loupe.x < (nat?.w || 0) / 2 ? ' r' : '')} style={{ width: LOUPE, height: LOUPE }} />}
          {angle != null && <span className="it-ang">{mode === 'ake' ? `Déficit ${fmtNum(angle, 1)}°` : `${fmtNum(angle, 1)}°`}</span>}
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {pts.length > 0 && <span className="it-nudge"><span className="small muted">Ajuste fino del punto {pts.length}:</span>
            <button className="btn xs" aria-label="Mover a la izquierda" onClick={() => nudge(-st, 0)}>←</button><button className="btn xs" aria-label="Mover arriba" onClick={() => nudge(0, -st)}>↑</button>
            <button className="btn xs" aria-label="Mover abajo" onClick={() => nudge(0, st)}>↓</button><button className="btn xs" aria-label="Mover a la derecha" onClick={() => nudge(st, 0)}>→</button></span>}
          <button className="btn sm" disabled={!pts.length} onClick={() => setPts(o => o.slice(0, -1))}>Deshacer punto</button>
          <button className="btn sm" disabled={!pts.length} onClick={() => setPts([])}>Borrar puntos</button>
          <button className="btn sm ghost" onClick={() => { setSrc(null); setPts([]); setNat(null); }}>Otra foto</button></div>
        <p className="small muted" style={{ margin: 0 }}>Toca los puntos en orden; mantén el dedo apoyado y deslízalo para afinar con la lupa. Para mover un punto ya colocado, arrástralo. {mode === 'tibia' ? 'Foto de lado, con el móvil totalmente vertical (nivelado): se mide la inclinación de la tibia respecto a la vertical.' : mode === 'ake' ? 'Foto de lado, perpendicular a la pierna: jugador sentado con la cadera a 90° y la rodilla extendida al máximo de forma activa. Resultado = déficit de extensión (0° = rodilla completamente extendida).' : 'Foto de lado y perpendicular a la articulación, con todo el segmento visible.'} La foto no se guarda: solo el ángulo.</p>
      </>}
    </div>
  </Modal>;
}
