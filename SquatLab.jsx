// Sentadilla: 1RM estimado (Brzycki, 1993) + velocidad de la barra por vídeo al 20-40-60-80 % del 1RM → curva carga–velocidad
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ResponsiveContainer, ComposedChart, LineChart, Line, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceArea, ReferenceDot } from 'recharts';
import { api } from '../api';
import { BRZYCKI, PCTS, linfit, loadFor } from '../lib/bar';
import FrameStepper from './FrameStepper';
import { fmtDate, fmtNum, todayISO } from '../lib/format';
import { ErrorBox, Field, Modal, useApi, useToast } from './ui';

export const RM_TEST = 'Sentadilla · 1RM estimado';
export const LV_TEST = 'Sentadilla · perfil carga–velocidad';
const REPS = 5;

export default function SquatLab({ types, initialPid = '', onClose, onSaved }) {
  const toast = useToast();
  const players = useApi('/players?category=senior');
  const rmType = types.find(t => t.name === RM_TEST), lvType = types.find(t => t.name === LV_TEST);
  const [pid, setPid] = useState(String(initialPid || ''));
  const rms = useApi(pid && rmType ? `/team/tests?type_id=${rmType.id}&player_id=${pid}` : null);
  const [date, setDate] = useState(todayISO());
  const [rmIn, setRmIn] = useState({ peso: '', reps: '' });
  const [res, setRes] = useState({}); // pct → { mcv, vmax, rom, reps, fps }
  const [active, setActive] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const rec = useRef(null), pick = useRef(null), slotRef = useRef(null);
  useEffect(() => { setRes({}); setActive(null); setRmIn({ peso: '', reps: '' }); }, [pid]);
  const lastRm = rms.data?.[0];
  const rm = lastRm?.values.rm ?? null;
  const preview = rmIn.peso && rmIn.reps && Number(rmIn.reps) >= 1 && Number(rmIn.reps) <= 10 ? BRZYCKI(Number(rmIn.peso), Number(rmIn.reps)) : null;
  const saveRm = async () => {
    setErr(null);
    try { await api.post('/team/tests', { test_type_id: rmType.id, player_id: Number(pid), date, protocol: rmType.protocol, values: { peso: rmIn.peso, reps: rmIn.reps } }); toast('1RM guardado'); setRmIn({ peso: '', reps: '' }); setRes({}); rms.reload(); }
    catch (e) { setErr(e.message); }
  };
  const open = (pct, how) => { slotRef.current = pct; (how === 'rec' ? rec : pick).current.click(); };
  const onFile = e => { const f = e.target.files[0]; e.target.value = ''; if (f) setActive({ pct: slotRef.current, file: f }); };
  const pts = PCTS.filter(p => res[p]).map(p => ({ pct: p, load: loadFor(rm, p), v: res[p].mcv }));
  const fit = linfit(pts.map(p => p.load), pts.map(p => p.v));
  const ptsMax = PCTS.filter(p => res[p]).map(p => ({ pct: p, load: loadFor(rm, p), v: res[p].vmax }));
  const fitMax = linfit(ptsMax.map(p => p.load), ptsMax.map(p => p.v));
  const save = async () => {
    setErr(null); setBusy(true);
    try {
      const r2 = x => Math.round(x * 100) / 100;
      await api.post('/team/tests', {
        test_type_id: lvType.id, player_id: Number(pid), date, protocol: lvType.protocol,
        device: `Vídeo · marcado manual del disco · ${[...new Set(PCTS.map(p => res[p]?.fps).filter(Boolean))].join('/')} fps`,
        values: { v20: r2(res[20].mcv), v40: r2(res[40].mcv), v60: r2(res[60].mcv), v80: r2(res[80].mcv), p20: r2(res[20].vmax), p40: r2(res[40].vmax), p60: r2(res[60].vmax), p80: r2(res[80].vmax), rm },
        notes: `1RM ${fmtNum(rm, 1)} kg (${fmtDate(lastRm.date)}). ` + PCTS.map(p => `${p} % = ${fmtNum(loadFor(rm, p), 1)} kg: v. media ${fmtNum(res[p].mcv, 2)} m/s · v. máxima ${fmtNum(res[p].vmax, 2)} m/s (${res[p].n} rep. VMC: ${res[p].reps.map(x => fmtNum(x.mcv, 2)).join(' · ')}) · recorrido ${Math.round(res[p].rom * 100)} cm`).join(' | ')
          + (fit ? ` | Recta: v = ${fmtNum(fit.icpt, 3)} ${fit.slope < 0 ? '−' : '+'} ${fmtNum(Math.abs(fit.slope), 4)}·kg (R² ${fmtNum(fit.r2, 2)})` : ''),
      });
      toast('Perfil carga–velocidad guardado'); onSaved?.(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  if (!rmType || !lvType) return <Modal title="Sentadilla" onClose={onClose}><p>Faltan los tests de sentadilla en la configuración.</p></Modal>;
  return <Modal wide title="Sentadilla · 1RM y velocidad con vídeo" onClose={onClose} footer={<>
    <button className="btn" onClick={onClose}>Cerrar</button>
    <button className="btn primary" disabled={busy || !rm || PCTS.some(p => !res[p])} onClick={save}>{busy ? 'Guardando…' : 'Guardar perfil carga–velocidad'}</button></>}>
    <input ref={rec} type="file" accept="video/*" capture="environment" hidden onChange={onFile} />
    <input ref={pick} type="file" accept="video/*" hidden onChange={onFile} />
    <div className="stack" style={{ gap: 12 }}>
      <div className="inline-fields">
        <Field label="Jugador" required><select value={pid} onChange={e => setPid(e.target.value)}><option value="">Selecciona…</option>{players.data?.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
        <Field label="Fecha"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      </div>
      {pid && <>
        <div className="card sq-rm"><h3 style={{ margin: 0 }}>1 · 1RM estimado</h3>
          <div className="sq-rm-row">
            <div className="sq-rm-now">{rm ? <><b>{fmtNum(rm, 1)} <small>kg</small></b><span className="small muted">{fmtNum(lastRm.values.peso, 1)} kg × {lastRm.values.reps} rep · {fmtDate(lastRm.date)}</span></> : <span className="small muted">Sin 1RM registrado.</span>}</div>
            <div className="inline-fields" style={{ flex: 1 }}>
              <Field label="Peso levantado (kg)"><input type="number" min="0" step="0.5" value={rmIn.peso} onChange={e => setRmIn({ ...rmIn, peso: e.target.value })} /></Field>
              <Field label="Repeticiones (1–10)"><input type="number" min="1" max="10" step="1" value={rmIn.reps} onChange={e => setRmIn({ ...rmIn, reps: e.target.value })} /></Field>
              <div className="field"><span>1RM estimado</span><b className="sq-prev">{preview ? `${fmtNum(preview, 1)} kg` : '—'}</b></div>
            </div>
            <button className="btn primary" disabled={!preview} onClick={saveRm}>{rm ? 'Guardar nuevo 1RM' : 'Guardar 1RM'}</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Brzycki (1993): 1RM = peso / (1,0278 − 0,0278 × repeticiones).</p>
        </div>
        {rm && <div className="card stack" style={{ gap: 10 }}><h3 style={{ margin: 0 }}>2 · Velocidad de la barra con vídeo</h3>
          <details className="jl-tips"><summary>Cómo grabar</summary><ul className="small">
            <li>Móvil <b>fijo</b> (trípode), en horizontal, <b>de lado</b> y perpendicular a la barra, a la altura de la barra con el jugador de pie, a unos 2–3 m.</li>
            <li>Que se vea el <b>disco entero</b> durante toda la repetición; discos de 45 cm si es posible (si no, indica su diámetro).</li>
            <li>Cámara lenta (60–240 fps) si se puede. <b>{REPS} repeticiones consecutivas en el mismo vídeo</b> por carga, a la <b>máxima velocidad intencional</b> en la subida. En el visor marcas el diámetro del disco y, en cada repetición, el centro del disco abajo (inicio de la subida) y arriba (final).</li>
            <li>El vídeo no se guarda ni se sube: se revisa en este dispositivo.</li>
          </ul></details>
          <div className="sq-loads">{PCTS.map(p => <div key={p} className={'sq-load' + (res[p] ? ' ok' : '') + (active?.pct === p ? ' on' : '')}>
            <span className="sq-pct">{p} %</span><b>{fmtNum(loadFor(rm, p), 1)} <small>kg</small></b>
            <span className="small">{res[p] ? <>Media <span className="sq-v">{fmtNum(res[p].mcv, 2)}</span> · máx. <span className="sq-v">{fmtNum(res[p].vmax, 2)}</span> m/s · {res[p].n} rep.</> : <span className="muted">Sin grabar · {REPS} rep.</span>}</span>
            <div className="row" style={{ gap: 4, justifyContent: 'center' }}><button className="btn sm primary" disabled={!!active} onClick={() => open(p, 'rec')}>{res[p] ? 'Repetir' : 'Grabar'}</button><button className="btn sm" disabled={!!active} onClick={() => open(p, 'pick')}>Adjuntar</button></div>
          </div>)}</div>
          {active && <BarAnalyzer key={active.file.name + active.pct + active.file.size} file={active.file} title={`${active.pct} % · ${fmtNum(loadFor(rm, active.pct), 1)} kg`}
            onCancel={() => setActive(null)} onDone={r => { setRes(o => ({ ...o, [active.pct]: r })); setActive(null); }} />}
        </div>}
        {pts.length > 0 && <div className="grid g2" style={{ alignItems: 'start' }}>
          {[['Velocidad máxima', ptsMax, fitMax, 'Velocidad media concéntrica de la MEJOR repetición de cada carga (el pico instantáneo no se puede medir marcando a mano).'], ['Velocidad media', pts, fit, 'Media de la velocidad media concéntrica (VMC) de las 5 repeticiones de cada carga.']].map(([t, P, F, note]) => <div key={t} className="card"><h3 style={{ marginTop: 0 }}>3 · {t}</h3><LVChart pts={P} fit={F} rm={rm} height={220} label={t} />
            {F && <div className="sq-fit small"><span>v = <b>{fmtNum(F.icpt, 2)} {F.slope < 0 ? '−' : '+'} {fmtNum(Math.abs(F.slope), 4)} × kg</b></span><span>R² <b>{fmtNum(F.r2, 2)}</b></span><span>−{fmtNum(Math.abs(F.slope * 10), 3)} m/s cada 10 kg</span></div>}
            <p className="small muted" style={{ margin: '6px 0 0' }}>{note}</p></div>)}
          </div>}
        {pts.length > 0 && <div className="card"><h3 style={{ marginTop: 0 }}>Repeticiones por carga</h3><div className="table-wrap"><table className="t small"><thead><tr><th>Carga</th>{Array.from({ length: REPS }, (_, k) => <th key={k} className="n">Rep. {k + 1}<br /><span className="muted">VMC</span></th>)}<th className="n">Media</th><th className="n">Máxima</th></tr></thead>
          <tbody>{PCTS.filter(p => res[p]).map(p => <tr key={p}><td>{p} % · {fmtNum(loadFor(rm, p), 1)} kg</td>{Array.from({ length: REPS }, (_, k) => { const r = res[p].reps[k]; return <td key={k} className="n">{r ? fmtNum(r.mcv, 2) : '—'}</td>; })}<td className="n"><b>{fmtNum(res[p].mcv, 2)}</b></td><td className="n"><b>{fmtNum(res[p].vmax, 2)}</b></td></tr>)}</tbody></table></div>
          {PCTS.some(p => !res[p]) && <p className="small muted" style={{ margin: '6px 0 0' }}>Graba las cuatro cargas para guardar el perfil.</p>}</div>}
      </>}
      <ErrorBox error={err} />
    </div>
  </Modal>;
}

export function LVChart({ pts, fit, rm, height = 240, prev, label = 'VMC' }) {
  const xs = pts.map(p => p.load), x0 = 0, x1 = Math.ceil((rm || Math.max(...xs)) / 10) * 10;
  const line = fit ? [{ load: x0, fit: fit.icpt }, { load: x1, fit: Math.max(0, fit.icpt + fit.slope * x1) }] : [];
  return <ResponsiveContainer width="100%" height={height}>
    <ComposedChart margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
      <CartesianGrid stroke="#ecede8" />
      <XAxis type="number" dataKey="load" domain={[0, x1]} unit=" kg" stroke="#9a9b95" fontSize={11} tickLine={false} />
      <YAxis type="number" domain={[0, 'auto']} unit=" m/s" stroke="#9a9b95" fontSize={11} tickLine={false} width={64} />
      <Tooltip formatter={(v, n) => [fmtNum(v, 2) + ' m/s', n === 'fit' ? 'Recta' : n === 'prev' ? 'Anterior' : label]} labelFormatter={v => `${fmtNum(v, 1)} kg`} />
      {prev?.length > 0 && <Scatter data={prev} dataKey="prev" fill="#c9cac4" isAnimationActive={false} />}
      {fit && <Line data={line} dataKey="fit" stroke="#2a78d6" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />}
      <Scatter data={pts.map(p => ({ load: p.load, v: p.v }))} dataKey="v" fill="#e30613" isAnimationActive={false} />
    </ComposedChart>
  </ResponsiveContainer>;
}

// Un vídeo: escala (diámetro del disco) + punto a seguir → trayectoria → repeticiones
// Marcado manual: 1) diámetro del disco (dos toques: borde superior e inferior) para pasar de píxeles a metros;
// 2) en cada repetición, centro del disco abajo (inicio de la subida) y arriba (final). VMC = desplazamiento / tiempo.
function BarAnalyzer({ file, title, onDone, onCancel }) {
  const [diam, setDiam] = useState('45');
  const [cal, setCal] = useState([]); // [p1, p2] bordes del disco
  const [reps, setReps] = useState([]); // [{ a: { k, p }, b: { k, p } }]
  const [k, setK] = useState(0);
  const step = cal.length < 2 ? 'cal' : 'rep';
  const onTap = (p, cur) => {
    if (step === 'cal') { setCal(c => (c.length < 2 ? [...c, p] : c)); return; }
    const x = [...reps]; while (x.length <= k) x.push({});
    const r = { ...x[k] };
    if (!r.a || r.b) { r.a = { k: cur, p }; r.b = null; } else r.b = { k: cur, p };
    x[k] = r; setReps(x);
    if (r.a && r.b && k < REPS - 1) setTimeout(() => setK(k + 1), 250);
  };
  return <FrameStepper file={file} title={`Sentadilla ${title} · marcado manual`} onCancel={onCancel} zoomDefault={false} zoomCenter={{ x: 0.5, y: 0.5 }} onTap={onTap}
    tapHint={step === 'cal' ? `Paso 1: toca el borde SUPERIOR y luego el INFERIOR del disco (${cal.length}/2).` : `Repetición ${k + 1}: busca el punto más bajo y toca el CENTRO del disco; después avanza hasta el final de la subida y vuelve a tocar el centro.`}
    points={() => [
      ...cal.map((p, i) => ({ ...p, color: '#2a78d6', label: i ? '' : `⌀ ${diam} cm`, line: i ? cal[0] : null })),
      ...reps.flatMap((r, i) => [r.a && { ...r.a.p, color: i === k ? '#e30613' : '#999', label: i === k ? `R${i + 1} inicio` : '' }, r.b && { ...r.b.p, color: i === k ? '#2e9e4f' : '#999', label: i === k ? `R${i + 1} final` : '', line: r.a?.p }]).filter(Boolean),
    ]}>
    {api => {
      const W = api.vw, H = api.vh;
      const px = cal.length === 2 ? Math.hypot((cal[0].x - cal[1].x) * W, (cal[0].y - cal[1].y) * H) : null;
      const mPerPx = px && Number(diam) > 0 ? Number(diam) / 100 / px : null;
      const calc = r => {
        if (!r?.a || !r?.b || !mPerPx || r.b.k <= r.a.k) return null;
        const d = (r.a.p.y - r.b.p.y) * H * mPerPx, t = api.dt(r.b.k - r.a.k);
        return d > 0.05 && t > 0 ? { mcv: d / t, rom: d, t } : null;
      };
      const out = Array.from({ length: REPS }, (_, i) => calc(reps[i]));
      const ok = out.filter(Boolean);
      const mean = ok.length ? ok.reduce((a, r) => a + r.mcv, 0) / ok.length : null, max = ok.length ? Math.max(...ok.map(r => r.mcv)) : null;
      const r = reps[k] || {};
      return <div className="stack" style={{ gap: 10 }}>
        <div className="inline-fields">
          <Field label="Diámetro del disco (cm)"><input type="number" min="10" max="60" step="0.5" value={diam} onChange={e => setDiam(e.target.value)} style={{ maxWidth: 110 }} /></Field>
          <div className="field"><span>Calibración</span><span className="small">{px ? <>✔ {fmtNum(px, 0)} px = {diam} cm <button className="btn xs ghost" onClick={() => setCal([])}>Repetir</button></> : `Toca los dos bordes del disco (${cal.length}/2)`}</span></div>
        </div>
        {step === 'rep' && <>
          <div className="chips">{Array.from({ length: REPS }, (_, i) => <button key={i} type="button" className={'chip' + (k === i ? ' on' : '')} onClick={() => { setK(i); if (reps[i]?.a) api.setCur(reps[i].a.k); }}>Rep. {i + 1}{out[i] ? ` · ${fmtNum(out[i].mcv, 2)}` : ''}</button>)}</div>
          <div className="small">{!r.a ? <>Rep. {k + 1}: toca el <b>centro del disco en el punto más bajo</b>.</> : !r.b ? <>Rep. {k + 1}: inicio en el fotograma {r.a.k}. Avanza al <b>final de la subida</b> y toca el centro del disco.</> : out[k] ? <>Rep. {k + 1}: {fmtNum(out[k].rom * 100, 0)} cm en {fmtNum(out[k].t, 2)} s → <b>{fmtNum(out[k].mcv, 2)} m/s</b>. Toca otra vez para volver a marcarla.</> : <span className="muted">Rep. {k + 1}: revisa las marcas (el final debe estar más arriba y después del inicio). Toca otra vez para repetirla.</span>}</div>
        </>}
        <div className="jl-sum">
          <div><small>Velocidad media ({ok.length}/{REPS} rep.)</small><b>{mean != null ? fmtNum(mean, 2) : '—'} <small>m/s</small></b></div>
          <div><small>Mejor repetición</small><b>{max != null ? fmtNum(max, 2) : '—'} <small>m/s</small></b></div>
          <div><small>Precisión</small><span className="small muted">{fmtNum(api.realFps, 0)} fps · ±1 fotograma = ±{ok.length ? fmtNum(ok[0].mcv * (1 / api.realFps) / ok[0].t * 100, 0) : '—'} % de la velocidad</span></div>
        </div>
        <button className="btn primary" disabled={ok.length < 3} onClick={() => onDone({ mcv: mean, vmax: max, n: ok.length, rom: ok.reduce((a, r) => a + r.rom, 0) / ok.length, reps: out.map(r => r && { mcv: r.mcv }), fps: api.realFps })}>
          {ok.length < 3 ? `Marca al menos 3 repeticiones (${ok.length}/${REPS})` : `Usar: media ${fmtNum(mean, 2)} · mejor ${fmtNum(max, 2)} m/s`}</button>
      </div>;
    }}
  </FrameStepper>;
}
