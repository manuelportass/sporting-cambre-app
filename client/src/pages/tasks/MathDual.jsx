// Tarea cognitivo-motora: cálculo mental (sumas y restas) mientras el jugador hace un ejercicio.
// Sale un número de partida y, cada X segundos, una operación («+3», «−5»…). El jugador lleva la cuenta de cabeza
// y, al terminar, dice el resultado. La app muestra el resultado correcto y la secuencia completa.
import React, { useEffect, useRef, useState } from 'react';
import { Field, PageHead } from '../../components/ui';

const PREP = 3; // cuenta atrás antes de empezar (s)
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
// Secuencia: número de partida + operaciones. Con restas, el total nunca baja de 0 (si saldría negativo, se suma).
export function makeSequence({ duration, every, max, subtract }) {
  const n = Math.max(1, Math.floor(duration / every));
  const start = rnd(5, Math.max(10, max * 2));
  const ops = []; let total = start;
  for (let i = 0; i < n; i++) {
    const v = rnd(1, max);
    const sign = subtract && Math.random() < 0.5 && total - v >= 0 ? -1 : 1;
    total += sign * v; ops.push({ v, sign, total });
  }
  return { start, ops, result: total };
}
const opTxt = o => `${o.sign > 0 ? '+' : '−'}${o.v}`;
const say = (txt, on) => { if (!on || !window.speechSynthesis) return; try { const u = new SpeechSynthesisUtterance(txt); u.lang = 'es-ES'; u.rate = 1.05; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch { /* sin voz */ } };
const spoken = o => `${o.sign > 0 ? 'más' : 'menos'} ${o.v}`;

export default function MathDual() {
  const [cfg, setCfg] = useState({ duration: 30, every: 3, max: 9, subtract: true, voice: true });
  const [run, setRun] = useState(null); // { seq, phase: 'prep'|'go'|'done', i, left }
  const [answer, setAnswer] = useState('');
  const [shown, setShown] = useState(false); // el resultado se oculta hasta comprobar (para no dárselo al jugador)
  const timer = useRef(0), ac = useRef(null);
  const beep = (f = 880, d = 0.12) => { const a = ac.current; if (!a) return; try { const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.2, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + d); o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + d + 0.02); } catch { /* */ } };
  const stop = () => { clearInterval(timer.current); window.speechSynthesis?.cancel(); };
  useEffect(() => () => { stop(); try { ac.current?.close(); } catch { /* */ } }, []);

  const start = () => {
    if (!ac.current) { try { ac.current = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac.current = null; } }
    ac.current?.resume?.();
    const seq = makeSequence(cfg), t0 = performance.now(), total = PREP + seq.ops.length * cfg.every;
    let shown = -2; // -2: cuenta atrás · -1: número de partida · 0..n-1: operaciones
    setAnswer(''); setShown(false); stop();
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= total) { stop(); beep(660, 0.5); say('Tiempo. ¿Cuál es el resultado?', cfg.voice); setRun(r => ({ ...r, phase: 'done' })); return; }
      if (t < PREP) { const s = Math.ceil(PREP - t); setRun({ seq, phase: 'prep', i: -1, left: s, t }); return; }
      // Tras la cuenta atrás: número de partida junto a la 1.ª operación; después, una operación cada «every» segundos
      const i = Math.floor((t - PREP) / cfg.every);
      if (i !== shown) {
        shown = i;
        const o = seq.ops[i]; beep(i === 0 ? 1046 : 880); say(i === 0 ? `Empieza en ${seq.start}. ${spoken(o)}` : spoken(o), cfg.voice);
      }
      setRun({ seq, phase: 'go', i, left: Math.ceil(total - t), t });
    };
    step(); timer.current = setInterval(step, 100);
  };
  const reset = () => { stop(); setRun(null); setAnswer(''); setShown(false); };
  const set = o => setCfg(c => ({ ...c, ...o }));
  const nOps = Math.max(1, Math.floor(cfg.duration / cfg.every));
  const r = run, cur = r?.phase === 'go' ? r.seq.ops[r.i] : null;
  const ok = r?.phase === 'done' && shown && answer !== '' ? Number(answer) === r.seq.result : null;

  return <div>
    <PageHead back="/tareas" title="Cálculo mental + ejercicio" sub="Tarea cognitivo-motora: sumar y restar de cabeza mientras se hace el ejercicio" />
    {!r ? <div className="card stack md-cfg">
      <p style={{ margin: 0 }}>El jugador hace el ejercicio (sentadilla, press banca, plancha…) y, a la vez, lleva la cuenta: primero sale un <b>número de partida</b> y después, cada pocos segundos, una <b>operación</b> («+3», «−5»). Al terminar dice el resultado y la app muestra si es correcto.</p>
      <div className="inline-fields">
        <Field label="Duración"><select value={cfg.duration} onChange={e => set({ duration: Number(e.target.value) })}>{[20, 30, 45, 60, 90, 120].map(x => <option key={x} value={x}>{x} s</option>)}</select></Field>
        <Field label="Una operación cada"><select value={cfg.every} onChange={e => set({ every: Number(e.target.value) })}>{[2, 3, 4, 5, 6].map(x => <option key={x} value={x}>{x} s</option>)}</select></Field>
        <Field label="Números"><select value={cfg.max} onChange={e => set({ max: Number(e.target.value) })}><option value={5}>del 1 al 5 (fácil)</option><option value={9}>del 1 al 9</option><option value={20}>del 1 al 20 (difícil)</option></select></Field>
      </div>
      <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>
        <label className="check"><input type="checkbox" checked={cfg.subtract} onChange={e => set({ subtract: e.target.checked })} /> Sumas y restas (si no, solo sumas)</label>
        <label className="check"><input type="checkbox" checked={cfg.voice} onChange={e => set({ voice: e.target.checked })} /> Leer las operaciones en voz alta</label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>{nOps} operaciones en {cfg.duration} s. Con la voz activada, el jugador no necesita mirar la pantalla (sube el volumen de la tablet).</p>
      <button className="btn primary big md-start" onClick={start}>Empezar</button>
    </div> : <div className={'md-stage' + (r.phase === 'go' ? ' go' : r.phase === 'done' ? ' done' : '')}>
      {r.phase === 'prep' && <><div className="md-lab">Prepárate · empieza el ejercicio</div><div className="md-big">{r.left}</div><div className="md-sub">{nOps} operaciones · una cada {cfg.every} s</div></>}
      {r.phase === 'go' && cur && <>
        {r.i === 0 && <div className="md-lab">Empieza en <b className="md-start-n">{r.seq.start}</b></div>}
        {r.i > 0 && <div className="md-lab">Operación {r.i + 1} de {r.seq.ops.length}</div>}
        <div className="md-big" key={r.i}>{opTxt(cur)}</div>
        <div className="md-sub">Quedan {r.left} s</div>
        <div className="md-bar"><i style={{ width: `${Math.min(100, (r.t - PREP) / (r.seq.ops.length * cfg.every) * 100)}%` }} /></div>
      </>}
      {r.phase === 'done' && <div className="md-res">
        <div className="md-lab">¡Tiempo! ¿Cuál es el resultado?</div>
        <div className="md-reveal">
          <Field label="Respuesta del jugador"><input type="number" inputMode="numeric" value={answer} onChange={e => { setAnswer(e.target.value); setShown(false); }} onKeyDown={e => e.key === 'Enter' && setShown(true)} autoFocus style={{ maxWidth: 140, fontSize: 22 }} /></Field>
          {!shown ? <button className="btn primary big" onClick={() => setShown(true)}>{answer !== '' ? 'Comprobar' : 'Ver resultado'}</button>
            : <div className="md-ok"><span>Resultado correcto</span><b>{r.seq.result}</b></div>}
          {ok != null && <div className={'md-verdict ' + (ok ? 'ok' : 'ko')}>{ok ? '✔ Correcto' : `✘ Incorrecto · se ha desviado ${Math.abs(Number(answer) - r.seq.result)}`}</div>}
        </div>
        {shown && <div className="md-seq"><span className="md-chip st">{r.seq.start}</span>{r.seq.ops.map((o, k) => <span key={k} className="md-chip"><b>{opTxt(o)}</b><small>= {o.total}</small></span>)}</div>}
      </div>}
      <div className="row md-btns">
        {r.phase === 'done' ? <button className="btn primary big" onClick={start}>Repetir con otros números</button> : null}
        <button className="btn big" onClick={reset}>{r.phase === 'done' ? 'Cambiar ajustes' : 'Parar'}</button>
      </div>
    </div>}
  </div>;
}
