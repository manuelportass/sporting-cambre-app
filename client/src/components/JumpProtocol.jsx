// Protocolo de salto: 3 CMJ casi consecutivos (≈ 5 s de descanso) en UN solo vídeo.
// El preparador marca en el visor el despegue y el aterrizaje de cada salto (o escribe la duración del vuelo)
// y la app calcula la altura (h = g·t²/8), el salto más alto y la media. No hay análisis automático.
import React, { useEffect, useRef, useState } from 'react';
import { frameErrorCm, heightCm } from '../lib/jump';
import FrameStepper from './FrameStepper';
import { fmtNum } from '../lib/format';

const COLORS = ['#e30613', '#2a78d6', '#2e9e4f', '#ef7d32'];
export const REST_S = 5;

// ---------- Grabación guiada dentro de la app (pitidos y cuenta atrás) ----------
function beep(ctx, f = 880, d = 0.15) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
  g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d); o.start(); o.stop(ctx.currentTime + d + 0.02);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function GuidedRecorder({ n = 3, rest = REST_S, onVideo, onCancel }) {
  const vid = useRef(null), stream = useRef(null), recr = useRef(null), chunks = useRef([]), stop = useRef(false);
  const [state, setState] = useState('init'); // init | ready | rec | error
  const [msg, setMsg] = useState('');
  const [big, setBig] = useState('');
  const [fps, setFps] = useState(null);
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', frameRate: { ideal: 120 }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (off) { s.getTracks().forEach(t => t.stop()); return; }
        stream.current = s; vid.current.srcObject = s; await vid.current.play().catch(() => {});
        setFps(Math.round(s.getVideoTracks()[0].getSettings().frameRate || 30)); setState('ready');
      } catch { setState('error'); }
    })();
    return () => { off = true; stop.current = true; stream.current?.getTracks().forEach(t => t.stop()); };
  }, []);
  const start = async () => {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
    const r = new MediaRecorder(stream.current, mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : undefined);
    chunks.current = []; r.ondataavailable = e => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      if (stop.current) return;
      const type = r.mimeType || 'video/webm';
      onVideo(new File(chunks.current, `cmj-3-saltos.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type }));
    };
    recr.current = r; r.start(); setState('rec');
    setMsg('Quieto, manos en la cadera'); setBig('');
    await sleep(1500);
    for (let k = 1; k <= n; k++) {
      for (let c = 3; c >= 1; c--) { if (stop.current) return; setBig(String(c)); beep(ctx, 660, 0.1); await sleep(k === 1 ? 1000 : Math.max(600, (rest * 1000 - 1600) / 3)); }
      if (stop.current) return;
      setBig('¡Salta!'); setMsg(`Salto ${k} de ${n}`); beep(ctx, 1200, 0.35);
      await sleep(1600);
      if (k < n) { setBig(''); setMsg(`Descanso · salto ${k + 1} en ${rest} s`); }
    }
    setBig(''); setMsg('Quieto…'); await sleep(1800);
    if (!stop.current) { beep(ctx, 440, 0.3); r.stop(); setMsg('Grabación terminada'); }
  };
  return <div className="card jl-an gr">
    <div className="row between"><h3 style={{ margin: 0 }}>Grabación guiada · {n} saltos</h3><button className="btn sm ghost" onClick={() => { stop.current = true; recr.current?.state === 'recording' && recr.current.stop(); onCancel(); }}>Cancelar</button></div>
    <div className="gr-v"><video ref={vid} muted playsInline />{big && <span className="gr-big">{big}</span>}{state === 'rec' && <span className="gr-rec">● REC</span>}</div>
    {state === 'init' && <p className="small">Abriendo la cámara…</p>}
    {state === 'error' && <div className="alert warn small"><span>⚠</span><div>No se ha podido abrir la cámara desde la app. Usa «Grabar con la cámara del móvil» o adjunta el vídeo.</div></div>}
    {state === 'ready' && <><p className="small" style={{ margin: 0 }}>Coloca el móvil fijo, en horizontal, a la altura del suelo y con los pies del jugador siempre a la vista. Al pulsar «Empezar» sonará una cuenta atrás y un pitido largo para cada salto; entre salto y salto hay {rest} s de descanso. La grabación se detiene sola.</p>
      <p className="small muted" style={{ margin: 0 }}>Cámara a {fps} fps{fps < 60 ? ' · precisión limitada; si necesitas más precisión, graba a cámara lenta con la cámara del móvil' : ''}.</p>
      <div className="row"><button className="btn primary" onClick={start}>▶ Empezar protocolo</button></div></>}
    {state === 'rec' && <p className="small" style={{ margin: 0 }}><b>{msg}</b></p>}
  </div>;
}

// ---------- Marcado manual de los saltos de un vídeo ----------
// El preparador marca, para cada salto, el primer fotograma en el aire (despegue) y el primero en el suelo (aterrizaje).
export function MultiJumpAnalyzer({ file, n = 3, label, onDone, onCancel }) {
  const [js, setJs] = useState([]); // [{ a: fotograma despegue, b: fotograma aterrizaje, ms: duración escrita a mano }]
  const [k, setK] = useState(0); // salto que se está marcando
  return <FrameStepper file={file} title={`${label || 'Salto'} · marcar ${n === 1 ? 'el salto' : `los ${n} saltos`}`} onCancel={onCancel} zoomCenter={{ x: 0.5, y: 0.75 }}
    tapHint="Busca el salto con las miniaturas o la barra y avanza fotograma a fotograma. Toca la imagen para centrar el zoom en los pies.">
    {api => {
      const T = j => (j?.ms > 0 ? j.ms / 1000 : j?.a != null && j?.b != null && j.b > j.a ? api.dt(j.b - j.a) : null);
      const res = Array.from({ length: n }, (_, i) => { const t = T(js[i]); return { T: t, h: t ? heightCm(t) : null, edited: js[i]?.ms > 0 }; });
      const ok = res.filter(r => r.h);
      const best = ok.length ? Math.max(...ok.map(r => r.h)) : null, mean = ok.length ? ok.reduce((x, r) => x + r.h, 0) / ok.length : null;
      const j = js[k] || {};
      const set = (i, patch) => setJs(o => { const x = [...o]; while (x.length <= i) x.push({ a: null, b: null, ms: null }); x[i] = { ...x[i], ...patch }; return x; });
      const markA = () => { set(k, { a: api.cur, ms: null }); };
      const markB = () => { set(k, { b: api.cur, ms: null }); if (j.a != null && k < n - 1) setTimeout(() => setK(k + 1), 300); };
      return <div className="stack" style={{ gap: 10 }}>
        {n > 1 && <div className="chips">{Array.from({ length: n }, (_, i) => <button key={i} type="button" className={'chip' + (k === i ? ' on' : '')} onClick={() => { setK(i); if (js[i]?.a != null) api.setCur(js[i].a); }}>
          Salto {i + 1}{res[i].h ? ` · ${fmtNum(res[i].h, 1)} cm` : ''}</button>)}</div>}
        <div className="fv-mark">
          <button className={'btn' + (j.a == null ? ' primary' : '')} onClick={markA}>Marcar despegue aquí<small>{j.a != null ? `marcado: fotograma ${j.a}` : 'primer fotograma en el aire'}</small></button>
          <button className={'btn' + (j.a != null && j.b == null ? ' primary' : '')} onClick={markB}>Marcar aterrizaje aquí<small>{j.b != null ? `marcado: fotograma ${j.b}` : 'primer fotograma tocando el suelo'}</small></button>
        </div>
        <div className="row" style={{ gap: 6, justifyContent: 'center' }}>
          {j.a != null && <button className="btn sm ghost" onClick={() => api.setCur(j.a)}>Ir al despegue</button>}
          {j.b != null && <button className="btn sm ghost" onClick={() => api.setCur(j.b)}>Ir al aterrizaje</button>}
        </div>
        <div className="mj-tab">{Array.from({ length: n }, (_, i) => { const r = res[i], x = js[i] || {}; return <div key={i} className={'mj-row' + (k === i ? ' on' : '')} style={{ '--c': COLORS[i % 4] }} onClick={() => setK(i)}>
          <b>Salto {i + 1}</b>
          <span className="small muted">{x.a != null ? `f. ${x.a}` : '—'} → {x.b != null ? `f. ${x.b}` : '—'}</span>
          <label className="mj-ms"><input type="number" min="50" max="1200" placeholder="ms" value={r.T ? Math.round(r.T * 1000) : ''} onClick={e => e.stopPropagation()} onChange={e => set(i, { ms: e.target.value === '' ? null : Number(e.target.value) })} /> ms</label>
          <span className="mj-h">{r.h ? fmtNum(r.h, 1) : '—'} <small>cm</small></span>
          {(x.a != null || x.b != null || x.ms) && <button className="btn xs ghost" aria-label={`Borrar salto ${i + 1}`} onClick={e => { e.stopPropagation(); setJs(o => o.map((y, q) => (q === i ? { a: null, b: null, ms: null } : y))); }}>×</button>}
        </div>; })}</div>
        <div className="jl-sum">
          <div><small>CMJ más alto</small><b>{best != null ? fmtNum(best, 1) : '—'} <small>cm</small></b></div>
          {n > 1 && <div><small>Media de {ok.length === n ? `los ${n} saltos` : `${ok.length} salto${ok.length === 1 ? '' : 's'}`}</small><b>{mean != null ? fmtNum(mean, 1) : '—'} <small>cm</small></b></div>}
          <div><small>Precisión</small><b>±{ok.length ? fmtNum(frameErrorCm(ok[0].T, api.realFps), 1) : '—'} <small>cm/fotograma</small></b><span className="small muted">{fmtNum(api.realFps, 0)} fps</span></div>
        </div>
        {api.realFps < 100 && <div className="alert warn small"><span>⚠</span><div>Vídeo a {fmtNum(api.realFps, 0)} fps: cada fotograma supone unos ±3–4 cm. Graba a cámara lenta (120–240 fps) para más precisión.</div></div>}
        <button className="btn primary" disabled={ok.length < n} onClick={() => onDone({ jumps: res.filter(r => r.h).map(r => ({ h: r.h, T: r.T, edited: r.edited })), best, mean, fps: api.realFps })}>
          {ok.length < n ? `Faltan ${n - ok.length} salto${n - ok.length > 1 ? 's' : ''} por marcar` : n === 1 ? `Usar ${fmtNum(best, 1)} cm` : `Usar: mejor ${fmtNum(best, 1)} cm · media ${fmtNum(mean, 1)} cm`}</button>
      </div>;
    }}
  </FrameStepper>;
}

// Botones para elegir cómo obtener el vídeo de los 3 saltos
export function ThreeJumpButtons({ disabled, onFile, onGuided }) {
  const rec = useRef(null), pick = useRef(null);
  const f = e => { const x = e.target.files[0]; e.target.value = ''; if (x) onFile(x); };
  return <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
    <input ref={rec} type="file" accept="video/*" capture="environment" hidden onChange={f} />
    <input ref={pick} type="file" accept="video/*" hidden onChange={f} />
    <button className="btn sm primary" disabled={disabled} onClick={onGuided}>🔊 Grabación guiada</button>
    <button className="btn sm" disabled={disabled} onClick={() => rec.current.click()}>🎥 Cámara del móvil</button>
    <button className="btn sm" disabled={disabled} onClick={() => pick.current.click()}>Adjuntar vídeo</button>
  </div>;
}
