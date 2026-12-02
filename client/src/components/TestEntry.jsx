// Registrar un test a UN jugador, en tres pasos: jugador → test → resultados.
// Se usa en «Tests físicos», en la ficha del jugador y en la pestaña Tests de una lesión (mismo registro único:
// lo que se guarda aquí aparece en los tests del jugador y, si está lesionado, en la evolución de su lesión).
import React, { useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { ErrorBox, Field, Modal, useApi, useToast } from './ui';
import { fmtNum, todayISO } from '../lib/format';
import { CMJ_D, CMJ_I, FAMILY, FAMILY_ORDER, inputFields, pairsOf, singlesOf, symColor, symmetry } from '../lib/tests';
import { isIFT } from '../lib/vo2';
import { AngleTool } from './InjuryTests';
import { MultiJumpAnalyzer } from './JumpProtocol';
import SquatLab, { LV_TEST, RM_TEST } from './SquatLab';

export const CMJ_UNI = 'cmj_uni'; // registro conjunto de «CMJ pierna derecha» + «CMJ pierna izquierda»
const ICON = { resistencia: '🫁', salto: '⤒', sprint: '⚡', fuerza: '🏋️', equilibrio: '⚖️', movilidad: '📐', antropometria: '📏', otro: '•' };
export const angleMode = k => (k.startsWith('rodilla') ? 'knee' : k.startsWith('ake') ? 'ake' : k.startsWith('wblt') ? 'tibia' : k.startsWith('cadera') ? 'hip' : null);
// Nombre corto de cada articulación en los botones de Movilidad
const JOINT = { rodilla: 'Rodilla · flexión', ake: 'Rodilla · extensión (AKE)', wblt: 'Tobillo WBLT', cadera_act: 'Cadera activa', cadera_pas: 'Cadera pasiva' };
const num = x => (x === '' || x == null ? null : Number(String(x).replace(',', '.')));

// Lista de tests para elegir (con el CMJ unilateral D+I como una sola opción)
export function entryTypes(types, only) {
  const d = types.find(t => t.name === CMJ_D), i = types.find(t => t.name === CMJ_I);
  const list = types.filter(t => ![CMJ_D, CMJ_I, 'Peso corporal'].includes(t.name));
  if (d && i) list.push({ id: CMJ_UNI, name: 'CMJ unilateral (derecha e izquierda)', family: 'salto', dType: d, iType: i, fields: [] });
  const pw = types.find(t => t.name === 'Peso corporal'); if (pw) list.push(pw);
  return only ? list.filter(t => only.includes(t.name) || (t.id === CMJ_UNI && only.includes(CMJ_UNI))) : list;
}

export default function TestEntry({ types, player, initialTypeId, only, sideNames, onClose, onSaved }) {
  const toast = useToast();
  const players = useApi(player ? null : '/players?category=senior');
  const list = useMemo(() => entryTypes(types, only), [types, only]);
  const [pid, setPid] = useState(player ? String(player.id) : '');
  const [typeId, setTypeId] = useState(initialTypeId && list.some(t => t.id === initialTypeId) ? initialTypeId : null);
  const [step, setStep] = useState(!pid ? 'player' : typeId == null ? 'test' : 'values');
  const [done, setDone] = useState([]); // [{ player, test }] guardados en esta ventana
  const [squat, setSquat] = useState(false);
  const type = list.find(t => t.id === typeId);
  const pname = player?.name || players.data?.find(p => String(p.id) === String(pid))?.full_name || '';
  const pick = t => { if (t.name === RM_TEST || t.name === LV_TEST) { setSquat(true); return; } setTypeId(t.id); setStep('values'); };
  const after = () => { setDone(o => [...o, { player: pname, test: type.name }]); onSaved?.(); setStep('done'); };
  const title = step === 'player' ? 'Registrar test · jugador' : step === 'test' ? `Registrar test · ${pname}` : step === 'done' ? 'Test guardado' : `${type?.name} · ${pname}`;

  return <Modal wide title={title} onClose={onClose} footer={step === 'done' ? <>
    {!player && <button className="btn" onClick={() => { setPid(''); setStep('player'); }}>Mismo test, otro jugador</button>}
    <button className="btn" onClick={() => { setTypeId(null); setStep('test'); }}>Otro test de {pname.split(' ')[0]}</button>
    <button className="btn primary" onClick={onClose}>Terminar</button></> : null}>
    <div className="te-steps">{[['player', 'Jugador'], ['test', 'Test'], ['values', 'Resultados']].map(([k, l], i) => <span key={k} className={'te-step' + (step === k ? ' on' : '') + (['player', 'test', 'values', 'done'].indexOf(step) > i ? ' ok' : '')}>{i + 1}. {l}</span>)}</div>

    {step === 'player' && <div className="te-players">{players.loading ? <p className="muted">Cargando…</p> : players.data?.map(p => <button key={p.id} type="button" className={'te-pl' + (done.some(d => d.player === p.full_name && d.test === type?.name) ? ' ok' : '')} onClick={() => { setPid(String(p.id)); setStep(typeId != null ? 'values' : 'test'); }}>
      <b>{p.full_name}</b>{p.position && <small>{p.position}</small>}</button>)}</div>}

    {step === 'test' && <TestGrid list={list} onPick={pick} />}

    {step === 'values' && type && <ValuesForm key={type.id + pid} type={type} pid={Number(pid)} sideNames={sideNames} onBack={initialTypeId && only?.length === 1 ? null : () => setStep('test')} onSaved={() => { toast('Test guardado'); after(); }} />}

    {step === 'done' && <div className="te-done"><span>✔</span><div><b>Guardado</b><div className="small muted">{done.slice(-1)[0]?.test} · {done.slice(-1)[0]?.player}</div>
      {done.length > 1 && <div className="small muted">En esta sesión: {done.length} tests.</div>}</div></div>}

    {squat && <SquatLab types={types} initialPid={pid} onClose={() => setSquat(false)} onSaved={onSaved} />}
  </Modal>;
}

// Tests agrupados por familia, como botones grandes
export function TestGrid({ list, onPick, value }) {
  const fams = FAMILY_ORDER.map(f => [f, list.filter(t => (FAMILY[t.family] ? t.family : 'otro') === f)]).filter(([, l]) => l.length);
  return <div className="te-grid">{fams.map(([f, l]) => <div key={f} className="te-fam"><span className="te-fam-h">{ICON[f]} {FAMILY[f]}</span>
    <div className="te-fam-b">{l.map(t => <button key={t.id} type="button" className={'te-t' + (value === t.id ? ' on' : '')} onClick={() => onPick(t)}>{t.name}</button>)}</div></div>)}</div>;
}

// Formulario de resultados de un test para un jugador: los pares derecha / izquierda en una fila, por grupos
function ValuesForm({ type, pid, sideNames, onBack, onSaved }) {
  const uni = type.id === CMJ_UNI;
  const fields = uni ? [] : inputFields(type);
  const pairs = pairsOf(fields), singles = singlesOf(fields);
  const mob = type.name === 'Movilidad';
  const [v, setV] = useState({});
  const [joint, setJoint] = useState(pairs[0]?.key);
  const [meta, setMeta] = useState({ date: todayISO(), device: '', conditions: '', notes: '' });
  const [angle, setAngle] = useState(null);
  const [video, setVideo] = useState(null); // { side: 'd'|'i'|null, file }
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null), sideRef = useRef(null);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const SN = { d: sideNames?.d || 'Derecha', i: sideNames?.i || 'Izquierda' };
  const filled = k => v[k] !== undefined && v[k] !== '';
  const isJump = type.family === 'salto';

  const save = async () => {
    setErr(null); setBusy(true);
    try {
      const base = { player_id: pid, date: meta.date, device: meta.device || (v.__video ? `Vídeo · tiempo de vuelo · ${v.__video} fps` : ''), conditions: meta.conditions, notes: meta.notes || null };
      let items;
      if (uni) {
        items = ['d', 'i'].filter(s => filled('altura_' + s)).map(s => { const t = s === 'd' ? type.dType : type.iType; return { ...base, test_type_id: t.id, protocol: t.protocol || '', values: { altura: v['altura_' + s], media: v['media_' + s] ?? null } }; });
        if (!items.length) throw new Error('Introduce el salto de al menos una pierna.');
      } else {
        const values = Object.fromEntries(type.fields.map(f => [f.key, filled(f.key) ? v[f.key] : null]));
        if (!fields.some(f => filled(f.key))) throw new Error('Introduce al menos un resultado.');
        items = [{ ...base, test_type_id: type.id, protocol: type.protocol || '', values }];
      }
      await api.post('/team/tests', { items });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const inp = (k, f, wide) => <span key={k}  className="te-in"><input type="number" inputMode="decimal" step={f ? Math.pow(10, -f.decimals) : 0.1} value={v[k] ?? ''} onChange={e => set(k, e.target.value)} style={wide ? { maxWidth: 140 } : undefined} aria-label={f?.label || k} />
    {f?.unit && <small>{f.unit}</small>}
    {mob && !wide && angleMode(k) && <button type="button" className="btn xs" title="Medir con foto o vídeo" onClick={() => setAngle({ key: k, mode: angleMode(k), title: `${f.label}` })}>📷</button>}</span>;
  const pairRow = p => { const s = symmetry(num(v[p.d.key]), num(v[p.i.key]), p.d); return <div key={p.key} className="te-pair">
    <span className="te-pl-l">{p.label}{p.unit ? <small> ({p.unit})</small> : null}</span>
    {inp(p.d.key, p.d)}{inp(p.i.key, p.i)}
    <span className="te-lsi" style={{ '--c': symColor(s) }}>{s != null ? `${fmtNum(s, 0)} %` : ''}</span></div>; };
  const comp = s => { const a = ['ant', 'pm', 'pl'].map(x => num(v[`${x}_${s}`])), L = num(v['long_' + s]); return a.every(x => x != null) && L ? (a[0] + a[1] + a[2]) / (3 * L) * 100 : null; };
  const jumpVideo = side => { sideRef.current = side; fileRef.current.click(); };

  return <div className="stack" style={{ gap: 12 }}>
    <input ref={fileRef} type="file" accept="video/*" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) setVideo({ side: sideRef.current, file: f }); }} />
    <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
      <Field label="Fecha"><input type="date" value={meta.date} onChange={e => setMeta({ ...meta, date: e.target.value })} /></Field>
      <span className="spacer" />{onBack && <button className="btn sm ghost" onClick={onBack}>← Cambiar de test</button>}
    </div>

    {mob && <><div className="te-chips">{pairs.map(p => <button key={p.key} type="button" className={'chip' + (joint === p.key ? ' on' : '') + (filled(p.d.key) || filled(p.i.key) ? ' done' : '')} onClick={() => setJoint(p.key)}>
      {filled(p.d.key) && filled(p.i.key) ? '✓ ' : ''}{JOINT[p.key] || p.label}</button>)}</div>
      {pairs.filter(p => p.key === joint).map(p => <div key={p.key} className="te-joint">
        <b>{p.label}</b>
        {p.d.better === 'lower' && p.unit === '°' && <span className="small muted">Déficit de extensión: 0° = rodilla completamente extendida; cuanto menor, mejor. El LSI se calcula sobre la extensión alcanzada (180° − déficit).</span>}
        <div className="te-sides">{['d', 'i'].map(s => <div key={s} className="te-side"><span className="small muted">{SN[s]}</span>
          {inp(p[s].key, p[s], true)}
          <button type="button" className="btn sm" onClick={() => setAngle({ key: p[s].key, mode: angleMode(p[s].key), title: `${p.label} · ${SN[s]}` })}>📷 Medir con foto o vídeo</button></div>)}</div>
        {(() => { const s = symmetry(num(v[p.d.key]), num(v[p.i.key]), p.d); return s != null && <span className="te-lsi big" style={{ '--c': symColor(s) }}>LSI {fmtNum(s, 0)} %</span>; })()}
      </div>)}
      <p className="small muted" style={{ margin: 0 }}>Elige la articulación arriba y anota derecha e izquierda. Puedes rellenar varias articulaciones antes de guardar (las marcadas con ✓ están completas).</p></>}

    {!mob && !uni && pairs.length > 0 && <div className="te-table">
      <div className="te-pair head"><span /><span>{SN.d}</span><span>{SN.i}</span><span>LSI</span></div>
      {pairs.map(pairRow)}
      {type.name === 'Y-Balance Test' && <div className="te-pair calc"><span className="te-pl-l">Puntuación compuesta</span>{['d', 'i'].map(s => <span key={s}><b>{comp(s) != null ? `${fmtNum(comp(s), 1)} %` : '—'}</b></span>)}<span /></div>}
    </div>}

    {!uni && singles.length > 0 && <div className="inline-fields">{singles.map(f => <Field key={f.key} label={`${f.label}${f.unit ? ` (${f.unit})` : ''}`}>{inp(f.key, { ...f, unit: '' }, true)}</Field>)}</div>}
    {type.name === 'Perímetros' && num(v.cintura) && num(v.cadera) ? <p className="small" style={{ margin: 0 }}>Índice cintura-cadera: <b>{fmtNum(num(v.cintura) / num(v.cadera), 2)}</b></p> : null}

    {isJump && !uni && <div className="te-vid"><button type="button" className="btn primary" onClick={() => jumpVideo(null)}>🎥 Medir con vídeo (3 saltos)</button><span className="small muted">Marcas el despegue y el aterrizaje de cada salto y se rellenan el mejor salto y la media.</span></div>}
    {uni && <div className="te-table">
      <div className="te-pair head"><span /><span>{SN.d}</span><span>{SN.i}</span><span>LSI</span></div>
      {[['altura', 'Mejor salto'], ['media', 'Media de 3 saltos']].map(([k, l]) => { const s = symmetry(num(v[k + '_d']), num(v[k + '_i'])); return <div key={k} className="te-pair"><span className="te-pl-l">{l} <small>(cm)</small></span>
        {['d', 'i'].map(sd => <span key={sd} className="te-in"><input type="number" inputMode="decimal" step="0.1" value={v[`${k}_${sd}`] ?? ''} onChange={e => set(`${k}_${sd}`, e.target.value)} aria-label={`${l} ${SN[sd]}`} /></span>)}
        <span className="te-lsi" style={{ '--c': symColor(s) }}>{s != null ? `${fmtNum(s, 0)} %` : ''}</span></div>; })}
      <div className="te-pair"><span className="te-pl-l small muted">Vídeo</span>{['d', 'i'].map(sd => <span key={sd}><button type="button" className="btn sm" onClick={() => jumpVideo(sd)}>🎥 Medir</button></span>)}<span /></div>
    </div>}
    {video && <MultiJumpAnalyzer key={video.file.name + video.side + video.file.size} file={video.file} n={3} label={uni ? `CMJ · ${SN[video.side]}` : type.name} onCancel={() => setVideo(null)}
      onDone={r => { const r1 = x => String(Math.round(x * 10) / 10), suf = video.side ? '_' + video.side : ''; setV(o => ({ ...o, ['altura' + suf]: r1(r.best), ['media' + suf]: r1(r.mean), __video: r.fps })); setVideo(null); }} />}

    {isIFT(type) && <p className="small muted" style={{ margin: 0 }}>Al guardar se calcula el VO₂máx estimado con el peso corporal más cercano a la fecha.</p>}
    <details className="te-more"><summary className="small">Más datos (dispositivo, condiciones, observaciones)</summary>
      <div className="inline-fields" style={{ marginTop: 8 }}>
        <Field label="Dispositivo / método"><input type="text" value={meta.device} onChange={e => setMeta({ ...meta, device: e.target.value })} placeholder="goniómetro, plataforma, fotocélulas…" /></Field>
        <Field label="Condiciones"><input type="text" value={meta.conditions} onChange={e => setMeta({ ...meta, conditions: e.target.value })} placeholder="superficie, hora, calentamiento…" /></Field></div>
      <Field label="Observaciones" style={{ marginTop: 8 }}><input type="text" value={meta.notes} onChange={e => setMeta({ ...meta, notes: e.target.value })} placeholder="dolor durante el test, compensaciones…" /></Field>
    </details>
    <ErrorBox error={err} />
    <button className="btn primary big" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar test'}</button>
    {angle && <AngleTool mode={angle.mode} title={angle.title} onClose={() => setAngle(null)} onDone={a => { set(angle.key, String(Math.round(a * 10) / 10)); setAngle(null); }} />}
  </div>;
}
