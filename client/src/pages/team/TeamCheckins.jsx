// Primer equipo · Wellness diario y RPE de cada sesión: resumen visual de las respuestas de los jugadores
import React, { useMemo, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, CartesianGrid, ComposedChart, Area, Line, Scatter, ReferenceLine } from 'recharts';
import { Avatar, Empty, ErrorBox, Loading, Modal, PageHead, Seg, useApi } from '../../components/ui';
import { AcuteChronicChart, AcwrChart } from '../../components/charts';
import { addDays, fmtDate, fmtNum, todayISO } from '../../lib/format';

const PCT = p => (p == null ? '#c9cac4' : p >= 75 ? 'var(--verde)' : p >= 50 ? 'var(--amarillo)' : p >= 25 ? 'var(--naranja)' : 'var(--rojo)');
const PCT_HEX = p => (p == null ? '#c9cac4' : p >= 75 ? '#2e9e4f' : p >= 50 ? '#e8b400' : p >= 25 ? '#ef7d32' : '#d6262f');
// RPE (CR-10): suave → verde, moderado → amarillo, duro → naranja, máximo → rojo
const RPE_HEX = v => (v == null ? '#c9cac4' : v <= 3 ? '#2e9e4f' : v <= 5 ? '#e8b400' : v <= 7 ? '#ef7d32' : '#d6262f');
const RPE_TXT = v => (v == null ? '' : v <= 2 ? 'Muy suave' : v <= 3 ? 'Suave' : v <= 5 ? 'Moderada' : v <= 7 ? 'Dura' : v <= 9 ? 'Muy dura' : 'Máxima');
const SHORT = { sueno: 'Sueño', fatiga: 'Fatiga', dolor: 'Dolor', estres: 'Estrés', animo: 'Ánimo', recuperacion: 'Recup.' };
const wd = d => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
// Relación wellness última semana / 4 semanas (zonas orientativas)
const WZ = { verde: '#2e9e4f', amarillo: '#c99a00', naranja: '#ef7d32', rojo: '#d6262f', gris: '#9a9b95' };

// ---------------- Wellness ----------------
export function TeamWellness() {
  const [date, setDate] = useState(todayISO());
  const from = addDays(date, -13);
  const w = useApi(`/team/wellness?from=${from}&to=${date}`);
  const players = useApi('/players?category=senior');
  const st = useApi('/settings');
  const roll = useApi(`/team/wellness-rolling?date=${date}`);
  const [chart, setChart] = useState(null); // jugador cuya gráfica individual se muestra
  const rollBy = new Map((roll.data || []).map(x => [x.player_id, x]));
  const items = st.data?.wellness.items || [];
  const day = (w.data || []).filter(x => x.date === date);
  const byPlayer = new Map(day.map(x => [x.player_id, x]));
  const rows = (players.data || []).filter(p => !p.joined_at || p.joined_at <= date).map(p => ({ p, e: byPlayer.get(p.id) })).sort((a, b) => (a.e ? 0 : 1) - (b.e ? 0 : 1) || (a.e?.summary.total ?? 0) - (b.e?.summary.total ?? 0));
  const answered = rows.filter(r => r.e), missing = rows.filter(r => !r.e);
  const avg = answered.length ? Math.round(answered.reduce((a, r) => a + (r.e.summary.total ?? 0), 0) / answered.length) : null;
  const itemAvg = items.map(it => { const v = answered.map(r => r.e.summary.items.find(i => i.key === it.key)?.pct).filter(x => x != null); return { ...it, pct: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null }; });
  const trend = useMemo(() => { const out = []; for (let k = 13; k >= 0; k--) { const d = addDays(date, -k); const l = (w.data || []).filter(x => x.date === d && x.summary.total != null); out.push({ date: d, avg: l.length ? Math.round(l.reduce((a, x) => a + x.summary.total, 0) / l.length) : null, n: l.length }); } return out; }, [w.data, date]);
  if ((w.loading && !w.data) || players.loading || st.loading) return <Loading />;
  return <div>
    <PageHead back="/primer-equipo" title="Wellness" sub="Respuestas diarias de los jugadores" />
    <DayNav date={date} setDate={setDate} />
    <ErrorBox error={w.error} />
    <div className="ck-top">
      <div className="card ck-big" style={{ borderTopColor: PCT(avg) }}><small>Media del equipo</small><b style={{ color: PCT(avg) }}>{avg ?? '—'}<span>%</span></b>
        <span className="small muted">{answered.length} de {rows.length} jugadores han respondido</span>
        {(() => { const l = (roll.data || []).filter(x => x.avg28 != null); const m = l.length ? Math.round(l.reduce((a, x) => a + x.avg28, 0) / l.length) : null; return m != null && <span className="small ck-mm-team">Media móvil de 4 semanas del equipo: <strong>{m} %</strong></span>; })()}
        <div className="ck-prog"><i style={{ width: (rows.length ? answered.length / rows.length * 100 : 0) + '%' }} /></div></div>
      <div className="card"><h3>Por ítem (media del equipo)</h3>
        <div className="ck-items">{itemAvg.map(it => <div key={it.key}><span className="small">{it.label}</span><div className="ck-bar"><i style={{ width: (it.pct ?? 0) + '%', background: PCT(it.pct) }} /></div><b className="small">{it.pct ?? '—'}{it.pct != null && ' %'}</b></div>)}</div></div>
      <div className="card"><h3>Últimos 14 días</h3>
        <ResponsiveContainer width="100%" height={150}><BarChart data={trend} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="#ecede8" vertical={false} /><XAxis dataKey="date" tickFormatter={d => fmtDate(d, { day: 'numeric' })} stroke="#9a9b95" fontSize={10} tickLine={false} interval={0} />
          <YAxis domain={[0, 100]} stroke="#9a9b95" fontSize={10} tickLine={false} />
          <Tooltip formatter={(v, n, p) => [v == null ? 'Sin respuestas' : `${v} % (${p.payload.n} jug.)`, 'Media']} labelFormatter={d => wd(d)} />
          <Bar dataKey="avg" radius={[4, 4, 0, 0]} isAnimationActive={false} onClick={x => x?.payload && setDate(x.payload.date)} style={{ cursor: 'pointer' }}>{trend.map((t, i) => <Cell key={i} fill={t.date === date ? '#111511' : PCT_HEX(t.avg)} />)}</Bar>
        </BarChart></ResponsiveContainer></div>
    </div>
    <div className="card" style={{ marginTop: 14 }}><div className="row between"><h3 style={{ margin: 0 }}>Jugadores</h3><span className="small muted">De peor a mejor estado · cada cuadro es un ítem</span></div>
      <p className="small muted" style={{ margin: '4px 0 0' }}><b>Hoy</b>: wellness del día. <b>4 sem.</b>: media móvil de los 28 días anteriores (su referencia habitual; no incluye hoy). <b>7 d / 28 d</b>: media de la última semana entre la de 4 semanas (como la carga aguda:crónica). 1,00 = igual que su media; por debajo de 1 = peor estado que lo habitual.
        <span className="wr-leg"><i style={{ background: WZ.verde }} /> ≥ 0,95 <i style={{ background: WZ.amarillo }} /> 0,90–0,94 <i style={{ background: WZ.naranja }} /> 0,80–0,89 <i style={{ background: WZ.rojo }} /> &lt; 0,80</span>
        <br /><b>Hoy vs 4 sem.</b>: puntos de diferencia entre hoy y su media de 4 semanas; el color depende de cuánto se aleja según su variabilidad habitual (desviación típica, DT, de esos 28 días).
        <span className="wr-leg"><i style={{ background: WZ.verde }} /> en su media o por encima <i style={{ background: WZ.amarillo }} /> 0,5–1 DT por debajo <i style={{ background: WZ.naranja }} /> 1–2 DT por debajo <i style={{ background: WZ.rojo }} /> más de 2 DT por debajo</span>
        <br />Toca un jugador para ver su gráfica.</p>
      {!answered.length ? <Empty title="Nadie ha respondido todavía este día" /> :
        <div className="ck-wlist">
          <div className="ck-whead"><span /><span>Hoy</span><span>4 sem.</span><span>Hoy vs 4 sem.</span><span>7 d / 28 d</span>{items.map(it => <span key={it.key} title={it.label}>{SHORT[it.key] || it.label.slice(0, 7)}</span>)}</div>
          {answered.map(({ p, e }) => <div key={p.id} className="ck-wrow">
            <button type="button" className="ck-who ck-who-btn" onClick={() => setChart(p)} title="Ver su gráfica de wellness"><Avatar name={p.full_name} fileId={p.photo_file_id} /><span>{p.full_name}</span><span className="ck-chart-ic" aria-hidden="true">📈</span></button>
            <b className="ck-tot" style={{ background: PCT(e.summary.total) }}>{e.summary.total ?? '—'}</b>
            {(() => { const r = rollBy.get(p.id); return <>
              <span className="ck-mm" title={r ? `Media de ${r.n28} días con respuesta en las últimas 4 semanas` : ''} style={{ color: PCT(r?.avg28) }}>{r?.avg28 != null ? `${Math.round(r.avg28)} %` : '—'}</span>
              <span className="ck-diff" style={{ '--c': WZ[r?.dayZone || 'gris'] }} title={r?.diff != null ? `Hoy ${r.today} % · media de 4 semanas ${Math.round(r.avg28)} %${r.z != null ? ` · ${fmtNum(r.z, 1)} DT` : ''}` : ''}>{r?.diff != null ? `${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${fmtNum(Math.abs(r.diff), 0)}` : '—'}{r?.z != null && <small>{fmtNum(r.z, 1)} DT</small>}</span>
              <span className="ck-ratio" title={r?.ratio != null ? `Última semana ${Math.round(r.avg7)} % (${r.n7} días) · 4 semanas ${Math.round(r.avg28)} % (${r.n28} días)` : 'Hacen falta al menos 8 respuestas en 4 semanas'} style={{ '--c': WZ[r?.zone || 'gris'] }}>{r?.ratio != null ? <>{r.ratio >= 1 ? '▲' : '▼'} {fmtNum(r.ratio, 2)}</> : '—'}</span></>; })()}
            {items.map(it => { const x = e.summary.items.find(i => i.key === it.key); return <span key={it.key} className="ck-cell" title={`${it.label}: ${x?.value ?? '—'}${x?.value != null ? ` (${it.anchors?.[x.value - (st.data.wellness.min || 1)] || ''})` : ''}`} style={{ background: PCT(x?.pct) }}>{x?.value ?? ''}</span>; })}
            {e.notes && <span className="ck-note">💬 {e.notes}</span>}
          </div>)}
        </div>}
      {missing.length > 0 && <div className="ck-miss"><span className="small"><b>Sin responder ({missing.length}):</b></span> {missing.map(({ p }) => <button key={p.id} type="button" className="tag ck-tag-btn" onClick={() => setChart(p)} title="Ver su gráfica">{p.full_name}</button>)}</div>}
    </div>
    {chart && <WellnessChart player={chart} to={date} onClose={() => setChart(null)} />}
  </div>;
}

// Gráfica individual del wellness: puntuación de cada día (puntos), media móvil de 28 días (línea)
// y zona óptima = media ± 1 desviación típica de sus últimos 28 días (banda verde)
function WellnessChart({ player, to, onClose }) {
  const [weeks, setWeeks] = useState(8);
  const h = useApi(`/team/wellness-history?player_id=${player.id}&to=${to}&weeks=${weeks}`);
  const data = (h.data?.series || []).map(x => ({ ...x, band: x.lo != null ? [x.lo, x.hi] : null }));
  const pts = data.filter(x => x.score != null), last = [...data].reverse().find(x => x.mean != null);
  const cnt = z => pts.filter(x => x.zone === z).length;
  const Dot = ({ cx, cy, payload }) => cx == null || cy == null ? null : <circle cx={cx} cy={cy} r={payload.date === to ? 7 : 5} fill={WZ[payload.zone || 'gris']} stroke={payload.date === to ? '#111511' : '#fff'} strokeWidth={payload.date === to ? 2.5 : 1.5} />;
  const Tip = ({ active, payload }) => { if (!active || !payload?.length) return null; const x = payload[0].payload; return <div className="wc-tip"><b style={{ textTransform: 'capitalize' }}>{wd(x.date)}</b>
    <div>Wellness: <b>{x.score != null ? `${x.score} %` : 'sin respuesta'}</b></div>
    {x.mean != null ? <><div>Media de los 28 días previos: {fmtNum(x.mean, 0)} %</div><div>Zona óptima: {fmtNum(x.lo, 0)}–{fmtNum(x.hi, 0)} %</div>{x.z != null && x.score != null && <div>{x.z >= 0 ? '+' : '−'}{fmtNum(Math.abs(x.z), 1)} DT respecto a su media</div>}</>
      : <div className="muted">Media aún no fiable ({x.n} respuestas en 28 días; mínimo {h.data.min})</div>}</div>; };
  return <Modal wide title={`Wellness · ${player.full_name}`} onClose={onClose}>
    <div className="stack" style={{ gap: 10 }}>
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="wc-kpi">{last ? <><span>Media móvil (28 días previos): <b>{fmtNum(last.mean, 0)} %</b></span><span>Zona óptima: <b>{fmtNum(last.lo, 0)}–{fmtNum(last.hi, 0)} %</b></span></> : <span className="muted">Sin datos suficientes para la media móvil</span>}</div>
        <Seg value={weeks} onChange={setWeeks} options={[{ value: 4, label: '4 sem.' }, { value: 8, label: '8 sem.' }, { value: 12, label: '12 sem.' }, { value: 24, label: '24 sem.' }]} />
      </div>
      {h.error ? <ErrorBox error={h.error} retry={h.reload} /> : !h.data ? <Loading /> : !pts.length ? <Empty title="Sin respuestas de wellness en este periodo" /> : <>
        <ResponsiveContainer width="100%" height={340}><ComposedChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#ecede8" vertical={false} />
          <XAxis dataKey="date" tickFormatter={d => fmtDate(d, { day: 'numeric', month: 'numeric' })} stroke="#9a9b95" fontSize={11} tickLine={false} minTickGap={18} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} stroke="#9a9b95" fontSize={11} tickLine={false} unit=" %" width={52} />
          <Tooltip content={<Tip />} />
          <Area dataKey="band" stroke="none" fill="#2e9e4f" fillOpacity={0.14} isAnimationActive={false} connectNulls={false} name="Zona óptima" />
          <Line dataKey="mean" stroke="#2e9e4f" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} name="Media 28 días" />
          <ReferenceLine x={to} stroke="#111511" strokeDasharray="3 3" />
          <Scatter dataKey="score" shape={<Dot />} isAnimationActive={false} name="Wellness del día" />
        </ComposedChart></ResponsiveContainer>
        <div className="wc-leg small">
          <span><i className="band" /> Zona óptima (media ± 1 DT de los 28 días anteriores)</span><span><i className="line" /> Media móvil (28 días previos)</span>
          <span><i style={{ background: WZ.verde }} /> En su media o por encima ({cnt('verde')})</span><span><i style={{ background: WZ.amarillo }} /> 0,5–1 DT por debajo ({cnt('amarillo')})</span>
          <span><i style={{ background: WZ.naranja }} /> 1–2 DT por debajo ({cnt('naranja')})</span><span><i style={{ background: WZ.rojo }} /> Más de 2 DT por debajo ({cnt('rojo')})</span>
          {cnt('gris') > 0 && <span><i style={{ background: WZ.gris }} /> Sin media fiable aún ({cnt('gris')})</span>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>Cada punto es el wellness de un día; el punto con borde negro es el día seleccionado. La zona óptima se calcula cada día con sus propias respuestas de los 28 días anteriores (hacen falta al menos {h.data.min}). Orientativo: ayuda a detectar días fuera de lo habitual para este jugador.</p>
      </>}
    </div>
  </Modal>;
}

// ---------------- RPE ----------------
export function TeamRpe() {
  const to = todayISO(), from = addDays(to, -55);
  const r = useApi(`/team/rpe-overview?from=${from}&to=${to}`);
  const [sel, setSel] = useState(null);
  if (r.loading && !r.data) return <Loading />;
  if (r.error) return <ErrorBox error={r.error} retry={r.reload} />;
  const days = r.data;
  const cur = days.find(d => d.date === sel) || days[0];
  const chart = [...days].reverse().map(d => ({ date: d.date, avg: d.avg_rpe, n: d.n }));
  return <div>
    <PageHead back="/primer-equipo" title="RPE" sub="Esfuerzo percibido de cada sesión (martes, jueves y viernes)" />
    <TeamLoad />
    {!days.length ? <Empty title="Sin sesiones de entrenamiento en las últimas semanas" /> : <>
      <div className="card"><h3>RPE medio por sesión · últimas 8 semanas</h3>
        <ResponsiveContainer width="100%" height={170}><BarChart data={chart} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="#ecede8" vertical={false} /><XAxis dataKey="date" tickFormatter={d => fmtDate(d, { day: 'numeric', month: 'numeric' })} stroke="#9a9b95" fontSize={10} tickLine={false} minTickGap={6} />
          <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} stroke="#9a9b95" fontSize={10} tickLine={false} />
          <Tooltip formatter={(v, n, p) => [v == null ? 'Sin respuestas' : `${fmtNum(v, 1)} (${p.payload.n} jug.)`, 'RPE medio']} labelFormatter={d => wd(d)} />
          <Bar dataKey="avg" radius={[4, 4, 0, 0]} isAnimationActive={false} onClick={x => x?.payload && setSel(x.payload.date)} style={{ cursor: 'pointer' }}>{chart.map((c, i) => <Cell key={i} fill={c.date === cur.date ? '#111511' : RPE_HEX(c.avg)} />)}</Bar>
        </BarChart></ResponsiveContainer>
        <p className="small muted" style={{ margin: 0 }}>Toca una barra o una sesión de la lista para ver las respuestas de cada jugador.</p></div>
      <div className="ck-rpe">
        <div className="ck-days">{days.map(d => <button key={d.date} className={d.date === cur.date ? 'on' : ''} onClick={() => setSel(d.date)}>
          <span className="ck-dw">{fmtDate(d.date, { weekday: 'short' })}</span><span className="ck-dd">{fmtDate(d.date, { day: 'numeric', month: 'short' })}</span>
          <b style={{ background: RPE_HEX(d.avg_rpe) }}>{d.avg_rpe == null ? '—' : fmtNum(d.avg_rpe, 1)}</b><small>{d.n}/{d.expected}</small></button>)}</div>
        <div className="card ck-ses">
          <div className="ck-ses-head">
            <div><span className="small muted">{cur.session_type}{cur.planned_minutes ? ` · ${cur.planned_minutes} min previstos` : ''}</span><h3 style={{ margin: '2px 0 0', textTransform: 'capitalize' }}>{wd(cur.date)}</h3></div>
            <div className="ck-avg" style={{ '--c': RPE_HEX(cur.avg_rpe) }}><b>{cur.avg_rpe == null ? '—' : fmtNum(cur.avg_rpe, 1)}</b><span>RPE medio<br />{RPE_TXT(cur.avg_rpe)}</span></div>
          </div>
          <div className="small muted">{cur.n} respuesta{cur.n === 1 ? '' : 's'} de {cur.expected} jugadores esperados{cur.fills ? ` · ${cur.fills} relleno${cur.fills > 1 ? 's' : ''} automático${cur.fills > 1 ? 's' : ''} (no cuentan en la media)` : ''}</div>
          <Dist entries={cur.entries.filter(e => !e.fill)} />
          {cur.entries.length > 0 && <div className="ck-plist">{cur.entries.map(e => <div key={e.player_id} className={'ck-prow' + (e.fill ? ' fill' : '')}>
            <span className="ck-who"><Avatar name={e.name} fileId={e.photo_file_id} /><span>{e.name}{e.fill && <small className="muted"> · relleno</small>}</span></span>
            <span className="ck-rbar"><i style={{ width: e.rpe * 10 + '%', background: RPE_HEX(e.rpe) }} /></span>
            <b className="ck-rv" style={{ color: RPE_HEX(e.rpe) }}>{fmtNum(e.rpe, 0)}</b>
            <span className="small muted ck-rd">{fmtNum(e.duration, 0)}′ · {fmtNum(e.load, 0)} UA</span>
            {e.notes && <span className="ck-note">💬 {e.notes}</span>}</div>)}</div>}
          {cur.missing.length > 0 && <div className="ck-miss"><span className="small"><b>Sin RPE ({cur.missing.length}):</b></span> {cur.missing.map(m => <span key={m.player_id} className={'tag' + (m.reason ? '' : ' warn')}>{m.name}{m.reason ? ` · ${m.reason}` : ''}</span>)}</div>}
        </div>
      </div>
    </>}
  </div>;
}

// Media del equipo: carga aguda, crónica y ACWR
const SEASON_START = '2026-07-27';
function TeamLoad() {
  const [range, setRange] = useState(56);
  const to = todayISO(), from = range === 'season' ? SEASON_START : addDays(to, -range + 1);
  const r = useApi(`/team/load-team?from=${from}&to=${to}`);
  const last = r.data ? [...r.data.series].reverse().find(x => x.acwr != null) : null;
  const ZN = { verde: 'Zona óptima', amarillo: 'Precaución', naranja: 'Riesgo', rojo: 'Fuera de rango', gris: 'Sin datos' };
  return <div className="card" style={{ marginBottom: 14 }}>
    <div className="row between" style={{ marginBottom: 6 }}><h3 style={{ margin: 0 }}>Carga del equipo · media de los jugadores</h3>
      <Seg value={range} onChange={setRange} options={[{ value: 28, label: '4 sem.' }, { value: 56, label: '8 sem.' }, { value: 112, label: '16 sem.' }, { value: 'season', label: 'Temporada' }]} /></div>
    {r.error ? <ErrorBox error={r.error} retry={r.reload} /> : !r.data ? <Loading /> : <>
      {last && <div className="ck-tl">
        <div><small>Aguda media</small><b>{fmtNum(last.acute)}</b><span>{r.data.unit}</span></div>
        <div><small>Crónica media</small><b>{fmtNum(last.chronic)}</b><span>{r.data.unit}</span></div>
        <div><small>ACWR medio</small><b style={{ color: { verde: '#2e9e4f', amarillo: '#c99a00', naranja: '#ef7d32', rojo: '#d6262f' }[last.acwrColor] }}>{fmtNum(last.acwr, 2)}</b><span>{ZN[last.acwrColor] || ''} · {last.n} jugadores · {fmtDate(last.date, { day: 'numeric', month: 'short' })}</span></div>
      </div>}
      <div className="grid g2">
        <div><h4 className="ck-h4">Aguda y crónica (media)</h4><AcuteChronicChart series={r.data.series} unit={r.data.unit} height={220} /></div>
        <div><h4 className="ck-h4">ACWR medio</h4><AcwrChart series={r.data.series} bands={r.data.bands} height={220} /></div>
      </div>
      <p className="small muted" style={{ margin: '6px 0 0' }}>Cada día, media de los jugadores del primer equipo con el valor calculable (los días con RPE pendiente no se rellenan). Orientativo: no predice lesiones.</p>
    </>}
  </div>;
}

// Distribución de respuestas en la escala 0–10
function Dist({ entries }) {
  if (!entries.length) return null;
  const c = Array.from({ length: 11 }, (_, v) => entries.filter(e => Math.round(e.rpe) === v).length), max = Math.max(...c);
  return <div className="ck-dist">{c.map((n, v) => <div key={v}><span className="ck-dn">{n || ''}</span><i style={{ height: max ? n / max * 46 + 2 : 2, background: n ? RPE_HEX(v) : '#ecede8' }} /><small>{v}</small></div>)}</div>;
}

function DayNav({ date, setDate }) {
  const t = todayISO();
  return <div className="row ck-nav"><button className="btn sm" onClick={() => setDate(addDays(date, -1))}>◀</button>
    <b style={{ textTransform: 'capitalize' }}>{date === t ? 'Hoy · ' : ''}{wd(date)}</b>
    <button className="btn sm" disabled={date >= t} onClick={() => setDate(addDays(date, 1))}>▶</button>
    <input type="date" value={date} max={t} onChange={e => e.target.value && setDate(e.target.value)} style={{ width: 'auto' }} />
    {date !== t && <button className="btn sm ghost" onClick={() => setDate(t)}>Hoy</button>}</div>;
}
