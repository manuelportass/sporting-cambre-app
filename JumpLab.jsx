// Test de salto con vídeo: 3 saltos por test (CMJ bilateral / derecha / izquierda), altura por tiempo de vuelo.
// El despegue y el aterrizaje se marcan a mano en el visor. El vídeo no se guarda: solo se guardan los resultados.
import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { fmtNum, todayISO } from '../lib/format';
import { ErrorBox, Field, Modal, useApi, useToast } from './ui';
import { GuidedRecorder, MultiJumpAnalyzer, REST_S, ThreeJumpButtons } from './JumpProtocol';

const N = 3;

export default function JumpLab({ types, initialTypeId, initialPid = '', onClose, onSaved }) {
  const toast = useToast();
  const players = useApi('/players?category=senior');
  const jumpTypes = types.filter(t => t.family === 'salto');
  const [typeId, setTypeId] = useState(initialTypeId && jumpTypes.some(t => t.id === initialTypeId) ? initialTypeId : jumpTypes[0]?.id);
  const [pid, setPid] = useState(String(initialPid || ''));
  const [date, setDate] = useState(todayISO());
  const [doneIds, setDoneIds] = useState([]); // jugadores ya guardados en esta sesión
  const [jumps, setJumps] = useState(Array(N).fill(null));
  const [active, setActive] = useState(null); // { slot, file }
  const [multi, setMulti] = useState(null); // null | 'guided' | File
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const rec = useRef(null), pick = useRef(null), slotRef = useRef(0);
  const type = jumpTypes.find(t => t.id === typeId);
  const done = jumps.filter(Boolean);
  const best = done.length ? Math.max(...done.map(j => j.h)) : null;
  const mean = done.length ? done.reduce((a, j) => a + j.h, 0) / done.length : null;
  const open = (slot, how) => { slotRef.current = slot; (how === 'rec' ? rec : pick).current.click(); };
  const onFile = e => { const f = e.target.files[0]; e.target.value = ''; if (f) setActive({ slot: slotRef.current, file: f }); };
  useEffect(() => { setJumps(Array(N).fill(null)); setActive(null); setMulti(null); }, [pid, typeId]);

  const save = async () => {
    setErr(null); setBusy(true);
    try {
      const r1 = x => Math.round(x * 10) / 10;
      const fps = [...new Set(done.map(j => j.fps))].join('/');
      await api.post('/team/tests', {
        test_type_id: type.id, player_id: Number(pid), date, protocol: type.protocol || '',
        device: `Vídeo · tiempo de vuelo · ${fps} fps`,
        values: { altura: r1(best), media: r1(mean) },
        notes: `Vídeo marcado en el visor (tiempo de vuelo, h = g·t²/8). Saltos: ${done.map((j, i) => `${i + 1}) ${fmtNum(j.h, 1)} cm · ${Math.round(j.T * 1000)} ms${j.edited ? ' (duración corregida)' : ''}`).join(' | ')}`,
      });
      toast(`Guardado: ${players.data?.find(p => String(p.id) === String(pid))?.full_name || 'jugador'}`); onSaved?.();
      // Siguiente jugador sin cerrar la ventana (para evaluar a todo el equipo seguido)
      const list = players.data || [], i = list.findIndex(p => String(p.id) === String(pid));
      setDoneIds(o => [...o, String(pid)]);
      if (i >= 0 && i + 1 < list.length) setPid(String(list[i + 1].id)); else onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return <Modal wide title="Test de salto con vídeo" onClose={onClose} footer={<>
    <button className="btn" onClick={onClose}>Cerrar</button>
    <button className="btn primary" disabled={busy || done.length < N || !pid} onClick={save}>{busy ? 'Guardando…' : 'Guardar y pasar al siguiente jugador'}</button></>}>
    <input ref={rec} type="file" accept="video/*" capture="environment" hidden onChange={onFile} />
    <input ref={pick} type="file" accept="video/*" hidden onChange={onFile} />
    <div className="stack" style={{ gap: 12 }}>
      <div className="inline-fields">
        <Field label="Jugador" required><select value={pid} onChange={e => setPid(e.target.value)}><option value="">Selecciona…</option>{players.data?.map(p => <option key={p.id} value={p.id}>{doneIds.includes(String(p.id)) ? '✓ ' : ''}{p.full_name}</option>)}</select></Field>
        <Field label="Test" required><select value={typeId || ''} onChange={e => setTypeId(Number(e.target.value))}>{jumpTypes.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Fecha"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      </div>
      <details className="jl-tips"><summary>Cómo grabar para que la medida sea precisa</summary><ul className="small">
        <li><b>Cámara lenta</b> (120 o 240 fps) siempre que el móvil lo permita: a 30 fps el error puede ser de ±3–4 cm por fotograma.</li>
        <li>Móvil <b>fijo</b> (trípode o apoyado), en <b>horizontal</b>, a la altura del suelo y a unos 1,5–2 m, de frente o de lado.</li>
        <li>Que se vean <b>los pies en todo momento</b>, con buena luz y fondo liso, sin nadie pasando por detrás.</li>
        <li>El jugador empieza <b>quieto 1–2 s</b>, manos en la cadera, salta y aterriza en el mismo sitio con las piernas estiradas.</li>
        <li>Protocolo recomendado: <b>un solo vídeo con los 3 saltos</b> y 5 s de descanso entre ellos (la grabación guiada marca los tiempos con pitidos).</li>
        <li>El vídeo no se guarda ni se sube: se revisa en este dispositivo y solo se guardan los resultados.</li>
      </ul></details>
      {!pid ? <p className="muted small" style={{ margin: 0 }}>Elige el jugador para empezar.</p> : <>
        <div className="card jl-proto"><div style={{ flex: 1 }}><b>Protocolo: {N} saltos en un solo vídeo</b><div className="small muted">{N} CMJ casi seguidos, con {REST_S} s de descanso entre uno y otro. En el visor marcas el despegue y el aterrizaje de cada salto y la app calcula el más alto y la media.</div></div>
          <ThreeJumpButtons disabled={!!multi || !!active} onGuided={() => setMulti('guided')} onFile={f => setMulti(f)} /></div>
        {multi === 'guided' && <GuidedRecorder n={N} onCancel={() => setMulti(null)} onVideo={f => setMulti(f)} />}
        {multi && multi !== 'guided' && <MultiJumpAnalyzer key={multi.name + multi.size} file={multi} n={N} label={type?.name}
          onCancel={() => setMulti(null)} onDone={r => { setJumps(Array.from({ length: N }, (_, k) => r.jumps[k] ? { h: r.jumps[k].h, T: r.jumps[k].T, fps: r.fps, edited: r.jumps[k].edited } : null)); setMulti(null); }} />}
        <div className="small muted">O bien, un vídeo por salto:</div>
        <div className="jl-slots">{jumps.map((j, i) => <div key={i} className={'jl-slot' + (active?.slot === i ? ' on' : '') + (j ? ' ok' : '')}>
          <span className="small muted">Salto {i + 1}</span>
          {j ? <b>{fmtNum(j.h, 1)} <small>cm</small></b> : <b className="muted">—</b>}
          {j && <span className="small muted">{Math.round(j.T * 1000)} ms · {j.fps} fps</span>}
          <div className="row" style={{ gap: 4, justifyContent: 'center' }}>
            <button className="btn sm primary" disabled={!!active || !!multi} onClick={() => open(i, 'rec')}>{j ? 'Repetir' : 'Grabar'}</button>
            <button className="btn sm" disabled={!!active || !!multi} onClick={() => open(i, 'pick')}>Adjuntar</button></div>
        </div>)}</div>
        {active && <MultiJumpAnalyzer key={active.file.name + active.slot + active.file.size} file={active.file} n={1} label={`Salto ${active.slot + 1}`}
          onCancel={() => setActive(null)} onDone={r => { const res = { h: r.jumps[0].h, T: r.jumps[0].T, fps: r.fps, edited: r.jumps[0].edited }; setJumps(js => js.map((x, k) => (k === active.slot ? res : x))); setActive(null); }} />}
        {done.length > 0 && <div className="jl-sum">
          <div><small>Salto más alto</small><b>{fmtNum(best, 1)} <small>cm</small></b></div>
          <div><small>Media de {done.length === N ? 'los tres saltos' : `${done.length} salto${done.length > 1 ? 's' : ''}`}</small><b>{fmtNum(mean, 1)} <small>cm</small></b></div>
          {done.length < N && <span className="small muted">Faltan {N - done.length} salto{N - done.length > 1 ? 's' : ''} para guardar el test.</span>}
        </div>}
      </>}
      <ErrorBox error={err} />
    </div>
  </Modal>;
}

