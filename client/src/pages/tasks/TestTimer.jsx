// Cronómetro de tests (CMJ e IMTP): cuenta atrás, 3 repeticiones con descanso, pitidos y colores por fase.
// Adaptado del artefacto «Cronómetro tests LCA». La lógica es la misma: solo marca los tiempos, no guarda datos.
import React, { useEffect, useRef, useState } from 'react';
import { PageHead } from '../../components/ui';

export const TESTS = {
  cmj: { name: 'Salto', signal: '¡Salta!', unit: 'Salto', timed: false, prep: 5, go: 2, rest: 10, reps: 3 },
  imtp: { name: 'IMTP', signal: '¡Fuerza!', unit: 'Esfuerzo', timed: true, prep: 5, go: 5, rest: 10, reps: 3 },
};

export default function TestTimer() {
  const root = useRef(null);
  const ctl = useRef(null); // { setTest, start, reset }
  const [full, setFull] = useState(false);
  useEffect(() => {
    const el = root.current, $ = s => el.querySelector(s);
    let cur = 'cmj', steps = [], idx = 0, running = false, paused = false, stepStart = 0, pausedAt = 0, raf = 0, ac = null, tone = null;
    const C = 2 * Math.PI * 92, prog = $('.tt-prog'); prog.style.strokeDasharray = C;
    const T = () => TESTS[cur];
    const beep = (f, d, v) => { if (!ac) return; try { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(v || 0.25, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + d); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + d + 0.02); } catch { /* sin sonido */ } };
    const toneStop = () => { if (!tone || !ac) return; try { const { o, g } = tone; g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + 0.03); o.stop(ac.currentTime + 0.05); } catch { /* */ } tone = null; };
    const toneStart = () => { toneStop(); if (!ac) return; try { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 988; g.gain.setValueAtTime(0.25, ac.currentTime); o.connect(g); g.connect(ac.destination); o.start(); tone = { o, g }; } catch { tone = null; } };
    const flash = () => { const f = $('.tt-flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); };
    const build = () => { const t = T(); steps = [{ k: 'prep', d: t.prep, rep: 1 }]; for (let i = 1; i <= t.reps; i++) { steps.push({ k: 'go', d: t.go, rep: i }); if (i < t.reps) steps.push({ k: 'rest', d: t.rest, rep: i + 1 }); } steps.push({ k: 'done', d: 0, rep: t.reps }); };
    const label = s => (s.k === 'prep' ? 'Cuenta atrás' : s.k === 'go' ? T().unit + ' ' + s.rep : 'Descanso');
    const show = (remain, frac) => {
      const s = steps[idx], t = T(), n = $('.tt-num');
      $('.tt-clock').dataset.phase = s.k;
      if (s.k === 'go' && !t.timed) { n.textContent = t.signal; n.className = 'tt-num word'; }
      else if (s.k === 'done') { n.textContent = 'Fin'; n.className = 'tt-num word'; }
      else { n.textContent = Math.ceil(remain); n.className = 'tt-num'; }
      $('.tt-phase').textContent = s.k === 'prep' ? 'Prepárate' : s.k === 'go' ? (t.timed ? t.signal : 'Ahora') : s.k === 'rest' ? 'Descanso' : 'Serie completa';
      $('.tt-sub').textContent = s.k === 'prep' ? (running ? 'Primer ' + t.unit.toLowerCase() : 'Pulsa Empezar') : s.k === 'rest' ? 'Siguiente: ' + t.unit.toLowerCase() + ' ' + s.rep + ' de ' + t.reps : s.k === 'go' ? t.unit + ' ' + s.rep + ' de ' + t.reps : `${t.reps} de ${t.reps} completados`;
      prog.style.strokeDashoffset = C * (1 - frac);
    };
    const renderSteps = () => {
      const done = steps[idx] && steps[idx].k === 'done';
      $('.tt-steps').innerHTML = steps.filter(s => s.k !== 'done').map((s, i) => `<li class="${running && i === idx ? 'now' : (i < idx || done) ? 'ok' : ''}">${label(s)} · ${s.d} s</li>`).join('');
    };
    const updateBtn = () => {
      const m = $('.tt-main');
      m.classList.toggle('pause', running && !paused);
      m.textContent = !running ? (steps[idx] && steps[idx].k === 'done' ? 'Repetir' : 'Empezar') : paused ? 'Seguir' : 'Pausa';
    };
    const enter = (i, now) => {
      idx = i; stepStart = now;
      const s = steps[i];
      toneStop();
      if (s.k === 'go') { if (T().timed) toneStart(); else beep(1046, 0.4, 0.35); flash(); }
      if (s.k === 'done') { running = false; cancelAnimationFrame(raf); show(0, 1); renderSteps(); updateBtn(); return; }
      renderSteps();
    };
    const tick = now => {
      if (!running || paused) return;
      const s = steps[idx], t = (now - stepStart) / 1000, remain = Math.max(0, s.d - t);
      show(remain, Math.min(1, s.d ? t / s.d : 1));
      if (t >= s.d) enter(idx + 1, now);
      if (running) raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } }
      try { ac?.resume?.(); } catch { /* */ }
      const now = performance.now();
      if (!running) { build(); running = true; paused = false; enter(0, now); raf = requestAnimationFrame(tick); }
      else if (paused) { paused = false; stepStart += now - pausedAt; if (steps[idx].k === 'go' && T().timed) toneStart(); raf = requestAnimationFrame(tick); }
      else { paused = true; pausedAt = now; cancelAnimationFrame(raf); toneStop(); }
      updateBtn(); renderSteps();
    };
    const reset = () => { running = false; paused = false; cancelAnimationFrame(raf); toneStop(); build(); idx = 0; show(steps[0].d, 0); renderSteps(); updateBtn(); };
    const renderTabs = () => { for (const b of el.querySelectorAll('.tt-tabs button')) b.setAttribute('aria-pressed', String(b.dataset.t === cur)); };
    ctl.current = { setTest: t => { cur = t; renderTabs(); reset(); }, start, reset };
    // Barra espaciadora: empezar / pausa / seguir (si no se está escribiendo ni pulsando un botón)
    const key = e => { if (e.code === 'Space' && !/BUTTON|INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { e.preventDefault(); start(); } };
    document.addEventListener('keydown', key);
    renderTabs(); reset();
    return () => { document.removeEventListener('keydown', key); cancelAnimationFrame(raf); toneStop(); try { ac?.close(); } catch { /* */ } };
  }, []);
  // Pantalla completa (útil en la tablet, en el campo o en el gimnasio)
  useEffect(() => { const f = () => setFull(document.fullscreenElement === root.current); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else root.current.requestFullscreen?.().catch(() => {}); };

  return <div>
    <PageHead back="/tareas" title="Cronómetro de tests" sub="Salto (CMJ) e IMTP: cuenta atrás, 3 repeticiones y descansos, con pitidos" />
    <div ref={root} className={'tt' + (full ? ' full' : '')}>
      <section className="tt-clock" data-phase="prep" aria-live="polite">
        <svg viewBox="0 0 200 200" aria-hidden="true"><circle className="tt-track" cx="100" cy="100" r="92" /><circle className="tt-prog" cx="100" cy="100" r="92" /></svg>
        <div className="tt-readout"><div className="tt-phase">Prepárate</div><div className="tt-num">5</div><div className="tt-sub">Pulsa Empezar</div></div>
      </section>
      <div className="tt-side">
        <div className="tt-row tt-tabs" role="group" aria-label="Test">
          {Object.entries(TESTS).map(([k, t]) => <button key={k} data-t={k} type="button" onClick={() => ctl.current?.setTest(k)}>{t.name}</button>)}
        </div>
        <div className="tt-row">
          <button type="button" className="tt-main" onClick={() => ctl.current?.start()}>Empezar</button>
          <button type="button" onClick={() => ctl.current?.reset()}>Reiniciar</button>
        </div>
        <ol className="tt-steps" />
        <button type="button" className="tt-full" onClick={toggleFull}>{full ? 'Salir de pantalla completa' : '⛶ Pantalla completa'}</button>
        <p className="small muted tt-help" style={{ margin: 0 }}>Salto: señal «¡Salta!» con un pitido corto. IMTP: «¡Fuerza!» con un tono continuo durante los 5 s del esfuerzo. Con teclado, la barra espaciadora empieza, pausa y sigue.</p>
      </div>
      <div className="tt-flash" />
    </div>
  </div>;
}
