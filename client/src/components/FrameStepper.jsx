// Visor de vídeo fotograma a fotograma (común a saltos y sentadilla). Todo el marcado es manual:
// imagen grande con zoom, miniaturas de todo el vídeo, barra y botones de ±1 / ±10 fotogramas.
// Los fps y el número de fotogramas se leen del propio archivo (MP4/MOV) para abrirlo al instante.
import React, { useEffect, useRef, useState } from 'react';
import { canReadPixels, fixDuration, measureFps, primeVideo, seekFrame } from '../lib/jump';
import { videoInfo } from '../lib/videoinfo';
import { usePlayableVideo } from '../lib/convert';
import { fmtNum } from '../lib/format';
import VideoConvert from './VideoConvert';
import { Field } from './ui';

const NTHUMB = 24;

export default function FrameStepper({ file, title, onCancel, zoomDefault = true, zoomCenter = { x: 0.5, y: 0.8 }, onTap, points, tapHint, children }) {
  const src = usePlayableVideo(file);
  const video = useRef(null), cv = useRef(null), crop = useRef(null);
  const [info, setInfo] = useState(null); // { fps, frames }
  const [err, setErr] = useState(null);
  const [cur, setCur] = useState(0);
  const [zoom, setZoom] = useState(zoomDefault);
  const [center, setCenter] = useState(zoomCenter);
  const [realFps, setRealFps] = useState('');
  const [thumbs, setThumbs] = useState([]);
  const [box, setBox] = useState(null); // tamaño de la imagen dibujada (para los puntos)
  const busy = useRef(false), want = useRef(0), drawn = useRef(null), jobs = useRef([]);

  // 1) Metadatos: fps y fotogramas del archivo (o medidos si el formato no lo permite)
  const onMeta = async () => {
    const v = video.current;
    if (!src.checkMeta(v)) return;
    try { await fixDuration(v); } catch { /* */ }
    let inf = src.converted ? null : await videoInfo(file);
    if (!inf) { const f = await measureFps(v); inf = { fps: f || 30, frames: Math.floor(v.duration * (f || 30)), measured: true }; }
    inf.frames = Math.max(1, Math.min(inf.frames || Infinity, Math.floor(v.duration * inf.fps + 0.5)));
    setInfo(inf); setCur(0);
  };
  // 2) Cola de dibujo: primero el fotograma grande; las miniaturas cuando no hay nada más que hacer
  const pump = async () => {
    if (busy.current || !info) return; busy.current = true;
    try {
      for (;;) {
        const key = `${want.current}|${zoom}|${center.x.toFixed(3)},${center.y.toFixed(3)}`;
        if (drawn.current !== key && cv.current && video.current) {
          await seekFrame(video.current, want.current, info.fps);
          crop.current = paint(video.current, cv.current, zoom, center);
          setBox({ w: cv.current.width, h: cv.current.height, ...crop.current });
          drawn.current = key; continue;
        }
        const job = jobs.current.shift(); if (!job) break;
        await job();
      }
    } catch { /* el vídeo se ha cerrado */ } finally { busy.current = false; }
  };
  useEffect(() => { want.current = cur; pump(); }, [cur, zoom, center, info]); // eslint-disable-line
  // 3) Comprobación de imagen (iPhone HDR → conversión) y miniaturas de todo el vídeo
  useEffect(() => {
    if (!info) return;
    let off = false;
    (async () => {
      const v = video.current;
      if (!src.converted && !(await canReadPixels(v).catch(() => true))) { src.needPixels(); return; }
      const out = [];
      jobs.current = Array.from({ length: Math.min(NTHUMB, info.frames) }, (_, i) => async () => {
        if (off) return;
        const k = Math.round((i + 0.5) / Math.min(NTHUMB, info.frames) * (info.frames - 1));
        await seekFrame(v, k, info.fps);
        const c = document.createElement('canvas'); c.width = 112; c.height = Math.round(112 * v.videoHeight / v.videoWidth);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        out.push({ k, url: c.toDataURL('image/jpeg', 0.55) });
        if (out.length % 6 === 0 || out.length === Math.min(NTHUMB, info.frames)) setThumbs([...out]);
      });
      drawn.current = null; pump();
    })();
    return () => { off = true; jobs.current = []; };
  }, [info]); // eslint-disable-line

  const n = info?.frames || 1, fps = info?.fps || 30;
  const go = d => setCur(c => Math.max(0, Math.min(n - 1, c + d)));
  useEffect(() => {
    const kb = e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowRight') { go(e.shiftKey ? 10 : 1); e.preventDefault(); } if (e.key === 'ArrowLeft') { go(e.shiftKey ? -10 : -1); e.preventDefault(); } };
    window.addEventListener('keydown', kb); return () => window.removeEventListener('keydown', kb);
  }); // eslint-disable-line
  // Toque en la imagen: marca un punto (si el test lo usa) o centra el zoom
  const tap = e => {
    primeVideo(video.current);
    const c = crop.current, v = video.current; if (!c || !v) return;
    const r = e.currentTarget.getBoundingClientRect();
    const p = { x: (c.sx + (e.clientX - r.left) / r.width * c.sw) / v.videoWidth, y: (c.sy + (e.clientY - r.top) / r.height * c.sh) / v.videoHeight };
    if (onTap) onTap(p, cur); else { setCenter(p); setZoom(true); }
  };
  const scale = Number(realFps) > 0 ? fps / Number(realFps) : 1; // vídeo a cámara lenta reproducido ralentizado
  const api = { cur, setCur, go, fps, realFps: Number(realFps) > 0 ? Number(realFps) : fps, scale, frames: n, ready: !!info, vw: video.current?.videoWidth || 1, vh: video.current?.videoHeight || 1, dt: k => k / fps * scale,
    grab: () => { const v = video.current, c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); return new Promise(r => c.toBlob(b => r(URL.createObjectURL(b)), 'image/jpeg', 0.92)); } };
  const pts = (points ? points(cur) : []) || [];
  const toBox = p => (box ? { x: (p.x * video.current.videoWidth - box.sx) / box.sw * box.w, y: (p.y * video.current.videoHeight - box.sy) / box.sh * box.h } : null);

  return <div className="card fs" onPointerDown={() => primeVideo(video.current)}>
    <div className="row between"><h3 style={{ margin: 0 }}>{title}</h3>{onCancel && <button className="btn sm ghost" onClick={onCancel}>Cancelar</button>}</div>
    <VideoConvert src={src} />
    <video ref={video} className="fs-video" src={src.url} muted playsInline preload="auto" onLoadedMetadata={onMeta} onError={src.fail} />
    {src.state === 'ok' && !info && <p className="small muted" style={{ margin: 0 }}>Abriendo el vídeo… Si se queda así en el iPhone, toca aquí una vez.</p>}
    {info && src.state === 'ok' && <>
      <div className={'fs-img' + (onTap ? ' tap' : '')} onClick={tap} style={box ? { width: `min(100%, calc(64vh * ${(box.w / box.h).toFixed(4)}))` } : undefined}>
        <canvas ref={cv} />
        {box && pts.length > 0 && <svg viewBox={`0 0 ${box.w} ${box.h}`} preserveAspectRatio="none">
          {pts.map((p, i) => { const q = toBox(p); return q && <g key={i}>
            {p.line && toBox(p.line) && <line x1={q.x} y1={q.y} x2={toBox(p.line).x} y2={toBox(p.line).y} stroke={p.color || '#e30613'} strokeWidth={box.w / 260} />}
            <circle cx={q.x} cy={q.y} r={box.w / 90} fill="none" stroke={p.color || '#e30613'} strokeWidth={box.w / 300} />
            <circle cx={q.x} cy={q.y} r={box.w / 400} fill={p.color || '#e30613'} />
            {p.label && <text x={q.x + box.w / 70} y={q.y - box.w / 80} fill="#fff" stroke="#111" strokeWidth={box.w / 700} paintOrder="stroke" fontSize={box.w / 38} fontWeight="700">{p.label}</text>}
          </g>; })}</svg>}
        <span className="fv-badge">fotograma {cur} / {n - 1}</span>
      </div>
      {thumbs.length > 0 ? <div className="fv-strip">{[...thumbs].sort((a, b) => a.k - b.k).map(x => <button key={x.k} type="button" className={Math.abs(x.k - cur) <= n / NTHUMB / 2 ? 'on' : ''} onClick={() => setCur(x.k)}><img src={x.url} alt="" /><small>{fmtNum(x.k / fps, 1)} s</small></button>)}</div>
        : <span className="small muted">Preparando las miniaturas…</span>}
      <input className="fv-range" type="range" min="0" max={n - 1} step="1" value={cur} onChange={e => setCur(Number(e.target.value))} aria-label="Posición en el vídeo" />
      <div className="fv-ctl">
        <button className="btn" onClick={() => go(-10)}>« 10</button><button className="btn" onClick={() => go(-1)}>‹ 1</button>
        <span className="fv-t">{fmtNum(cur / fps, 2)} s</span>
        <button className="btn" onClick={() => go(1)}>1 ›</button><button className="btn" onClick={() => go(10)}>10 »</button>
        <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={zoom} onChange={e => setZoom(e.target.checked)} /> Zoom</label>
      </div>
      <p className="small muted" style={{ margin: 0 }}>{tapHint || 'Toca la imagen para centrar el zoom en ese punto.'} En el ordenador también puedes usar las flechas ← → (con Mayús, de 10 en 10).</p>
      {children?.(api)}
      <details className="fs-fps"><summary className="small">Vídeo: {fmtNum(fps, 2)} fps{info.measured ? ' (medido)' : ''}{Number(realFps) > 0 ? ` · cámara lenta a ${realFps} fps` : ''} · ¿grabado a cámara lenta y se ve ralentizado?</summary>
        <Field label="fps reales de grabación" hint="p. ej. 120 o 240. Déjalo vacío si el vídeo se reproduce a velocidad normal."><input type="number" min="1" max="1000" placeholder="p. ej. 120" value={realFps} onChange={e => setRealFps(e.target.value)} style={{ maxWidth: 140 }} /></Field>
      </details>
    </>}
    {err && <div className="alert warn small"><span>⚠</span><div>{err}</div></div>}
  </div>;
}

// Dibuja el fotograma actual (con zoom alrededor de «center»); devuelve el recorte usado
function paint(v, canvas, zoom, center) {
  const vw = v.videoWidth, vh = v.videoHeight;
  const aspect = window.innerWidth < 600 ? 1 : 16 / 9;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (zoom) {
    sw = Math.min(vw, vw / 2.2); sh = Math.min(vh, sw / aspect); sw = Math.min(vw, sh * aspect);
    sx = Math.max(0, Math.min(vw - sw, center.x * vw - sw / 2)); sy = Math.max(0, Math.min(vh - sh, center.y * vh - sh / 2));
  }
  canvas.width = Math.min(1280, Math.round(zoom ? sw * 2 : sw)); canvas.height = Math.round(canvas.width * sh / sw);
  const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.drawImage(v, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return { sx, sy, sw, sh };
}
