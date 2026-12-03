// Pantalla del deportista del TFM (dentro de la app del jugador): botones a los formularios de Google y «Mi progreso».
import React, { useMemo, useState } from 'react';
import { Empty, ErrorBox, Loading, useApi } from '../../components/ui';
import { fmtDate, fmtNum, todayISO, WEEKDAYS } from '../../lib/format';
import { TestResult } from './Tfm';

const KIND_ORDER = ['movilidad', 'perimetros', 'cmj', 'ybt', 'fuerza'];
const join = l => l.join(', ').replace(/, ([^,]*)$/, ' y $1');

// Portada: igual que la del resto de jugadores, pero wellness y RPE se rellenan en Google Forms
export function TfmHome({ t, Icon, IC }) {
  const rpeDays = join((t.rpeDays || []).map(d => WEEKDAYS[d].toLowerCase()));
  const tiles = [
    { k: 'w', label: 'Wellness', ic: IC.well, st: 'Cada día', url: t.wellnessUrl },
    { k: 'r', label: 'RPE', ic: IC.rpe, st: rpeDays ? `Días de sesión · ${rpeDays}` : 'Al terminar', url: t.rpeUrl },
  ];
  return <>
    <div className={'today-line' + (t.todaySession ? ' on' : '')}><span className="tl-dot">{t.todaySession ? '●' : '○'}</span>{t.todaySession ? <>Hoy tienes <b>sesión</b>{t.todaySession !== 'Sesión' ? `: ${t.todaySession}` : ''}</> : <>Hoy no tienes sesión programada</>}</div>
    <div className="qtiles n2">{tiles.map(x => <a key={x.k} className="qtile" href={x.url} target="_blank" rel="noreferrer">
      <span className="qi"><Icon d={x.ic} /></span><b>{x.label}</b><small>{x.st}</small><small className="tfm-ext">Abre el formulario ↗</small></a>)}</div>
  </>;
}

export function TfmProgress({ Ring }) {
  const d = useApi('/tfm/me/progress');
  const [sel, setSel] = useState({});
  const by = useMemo(() => { const m = {}; for (const t of d.data?.tests || []) (m[t.kind] = m[t.kind] || []).push(t); return m; }, [d.data]);
  if (d.loading) return <Loading />;
  if (d.error) return <ErrorBox error={d.error} retry={d.reload} />;
  const a = d.data.attendance, meta = d.data.meta, cfg = { injuredSide: d.data.injuredSide };
  const weeks = d.data.surgeryDate ? Math.floor((new Date(todayISO()) - new Date(d.data.surgeryDate)) / (7 * 864e5)) : null;
  return <div className="stack">
    <div className="card pl-card" style={{ alignItems: 'center', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h3 style={{ margin: 0, alignSelf: 'flex-start' }}>Asistencia</h3>
      <Ring value={a.attended} total={a.total} label="sesiones" sub={a.pct != null ? `${fmtNum(a.pct, 0)} % de asistencia` : 'Aún no hay sesiones'} />
      {a.from && <span className="small muted">Desde el {fmtDate(a.from, { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
      {weeks != null && weeks >= 0 && <span className="small">Semana {weeks} desde la cirugía · pierna lesionada: {d.data.injuredSide}</span>}
    </div>
    <div className="card pl-card"><h3 style={{ margin: '0 0 4px' }}>Mis tests</h3>
      <p className="small muted" style={{ margin: 0 }}>LSI = pierna lesionada ({d.data.injuredSide}) / pierna sana × 100. Verde ≥ 90 %, naranja 80–89 %, rojo &lt; 80 %.</p></div>
    {!d.data.tests.length ? <Empty title="Todavía no tienes tests registrados" /> :
      KIND_ORDER.filter(k => by[k]).map(k => { const list = by[k], cur = list.find(x => x.id === sel[k]) || list[0]; return <div key={k} className="card pl-card stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>{meta[k].name}</h3>
        {list.length > 1 && <div className="chips">{list.map(x => <button key={x.id} type="button" className={'chip' + (x.id === cur.id ? ' on' : '')} onClick={() => setSel(o => ({ ...o, [k]: x.id }))}>{fmtDate(x.date, { day: 'numeric', month: 'short' })}</button>)}</div>}
        <TestResult t={cur} cfg={cfg} />
      </div>; })}
  </div>;
}
