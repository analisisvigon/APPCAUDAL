import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildMicrocycleMethodology, methodologyMatrix, METHODOLOGY_VIEWS, METHODOLOGY_METRICS } from '../utils/microcycleMethodology.js';
import { trainingObjectiveFamilyColor } from '../utils/trainingObjectivePresentation.js';
import { calendarLocalDateKey, calendarWeekDays } from '../utils/teamCalendar.js';
import RealizedActivityObjectives from './training/RealizedActivityObjectives.jsx';

const panel = 'min-w-0 rounded-2xl border border-white/10 bg-[#0b1424] p-3';
const button = 'rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10';
const formatNumber = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const fmt = (value, metric) => value == null ? '—' : `${formatNumber.format(value)}${metric === 'percentage' ? ' %' : ''}`;
const dateLabel = date => date ? date.split('-').reverse().join('/') : '—';
const viewName = key => METHODOLOGY_VIEWS.find(([id]) => id === key)?.[1];
const objectiveView = key => key === 'objectives' || key === 'families';
const colors = {
  build_up: '#38bdf8', creation: '#818cf8', finishing: '#f472b6', high_block: '#f59e0b', mid_block: '#fbbf24',
  low_block: '#d97706', offensive_transition: '#22c55e', defensive_transition: '#84cc16', offensive_set_piece: '#a78bfa',
  defensive_set_piece: '#c084fc', offensive: '#38bdf8', defensive: '#f59e0b', transition: '#22c55e', set_piece: '#a78bfa',
};
const rowColor = (row, view) => objectiveView(view) ? trainingObjectiveFamilyColor(null, row.key, row.label)
  : row.color || colors[row.key] || colors[row.key.split(':').at(-1)] || '#38bdf8';
const intensity = (color, opacity) => `rgba(${[1,3,5].map(i => parseInt(color.slice(i,i+2),16)).join(',')},${opacity})`;
const tabs = [['summary','Resumen general'],['cycle','Por microciclo'],['comparison','Comparativa']];

// Only use a current-week confirmed assignment when the CTS is open and the
// week identifies a unique MC. The schedule never contributes to statistics.
export function currentMethodologyCycle(schedule = [], seasonStatus, today = calendarLocalDateKey()) {
  if (seasonStatus !== 'open') return null;
  const week = new Set(calendarWeekDays(today));
  const keys = new Set(schedule.filter(row => week.has(row.date) && row.mc != null).map(row => String(row.mc)));
  return keys.size === 1 ? [...keys][0] : null;
}
export function predominantContent(rows) {
  const maximum = Math.max(0, ...rows.map(row => row.count));
  return maximum ? rows.filter(row => row.count === maximum).map(row => row.label).join(' · ') : 'Sin datos';
}
function Choices({ options, value, onChange, label, tablist = false, panelId }) {
  return <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-slate-950/60 p-1" role={tablist ? 'tablist' : 'group'} aria-label={label}>
    {options.map(([key,title]) => <button key={key} type="button" role={tablist ? 'tab' : undefined}
      aria-selected={tablist ? value === key : undefined} aria-controls={tablist ? panelId : undefined}
      aria-pressed={tablist ? undefined : value === key} onClick={() => onChange(key)}
      className={`rounded-lg px-3 py-2 text-xs font-bold ${value === key ? 'bg-caudal-electric text-slate-950' : 'text-slate-300 hover:bg-white/10'}`}>{title}</button>)}
  </div>;
}
function MetricCards({ sessions, minutes, activities, cycles }) {
  const metrics = [['Sesiones realizadas',sessions],['Volumen registrado',`${fmt(minutes)} min`],['Actividades',activities],['Microciclos realizados',cycles]];
  return <section aria-label="Indicadores principales de entrenamientos" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {metrics.map(([label,value]) => <div key={label} className={panel}>
      <p className="text-[11px] font-semibold text-slate-400">{label}</p>
      <p className="text-xl font-black text-white sm:text-2xl">{value}</p>
      {label === 'Volumen registrado' && <p className="text-xs text-slate-400">Media por sesión {fmt(sessions ? minutes / sessions : null)} min</p>}
    </div>)}
  </section>;
}
function ChartCard({ view, data, metric, onSelect }) {
  const [expanded,setExpanded] = useState(false);
  const rows = [...data.rows].sort((a,b) => (b[metric] ?? -1) - (a[metric] ?? -1) || a.label.localeCompare(b.label,'es'));
  const maximum = Math.max(1,...rows.map(row => row[metric] || 0));
  const visible = view === 'objectives' && !expanded ? rows.slice(0,10) : rows;
  return <section className={`${panel} ${view === 'objectives' ? 'lg:col-span-2' : ''}`} aria-label={`Distribución: ${viewName(view)}`}>
    <header className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
      <h3 className="text-sm font-bold text-white">{viewName(view)}</h3>
      <span className="text-[11px] text-slate-400">% sobre {data.denominator} actividades</span>
    </header>
    {!rows.length ? <p className="py-3 text-xs text-slate-400">Sin contenidos registrados.</p> : <div className={view === 'objectives' ? 'grid gap-x-6 gap-y-2 lg:grid-cols-2' : 'space-y-2'}>
      {visible.map(row => <div key={row.key} className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <button type="button" className="min-w-0 break-words text-left text-xs font-semibold text-slate-200 hover:underline" onClick={() => onSelect(view,row)}>{row.label}</button>
          <span className="flex flex-wrap items-baseline gap-x-2 text-[11px] tabular-nums text-slate-400">
            {[['count', `${row.count} act.`], ['minutes', `${fmt(row.minutes)}${row.minutes != null && row.unknownMinutes ? '*' : ''} min`], ['percentage', fmt(row.percentage,'percentage')], ...(objectiveView(view)||metric==='sessions'?[['sessions', `${row.sessions} ses.`]]:[])].map(([key,label]) => <span key={key} className={metric===key?'font-bold text-white':''}>{label}</span>)}
            {row.unknownMinutes>0&&<span title="Actividades sin duración acreditada">· {row.unknownMinutes} sin min</span>}
          </span>
        </div>
        <div className="mt-1 h-2 rounded-full bg-white/10" aria-hidden="true"><div className="h-full rounded-full" style={{width:`${(row[metric] || 0)/maximum*100}%`,backgroundColor:rowColor(row,view)}} /></div>
      </div>)}
    </div>}
    {view === 'objectives' && rows.length > 10 && <button type="button" className={`${button} mt-3`} onClick={() => setExpanded(!expanded)}>{expanded ? 'Mostrar los 10 primeros' : `Ver los ${rows.length} objetivos`}</button>}
  </section>;
}
function DistributionGrid({ views, metric, onSelect }) {
  return <div className="grid items-start gap-3 lg:grid-cols-2">{METHODOLOGY_VIEWS.map(([key]) => <ChartCard key={key} view={key} data={views[key]} metric={metric} onSelect={onSelect} />)}</div>;
}
function CycleBadge({ cycle, current, partial }) {
  return <span className="flex flex-wrap justify-center gap-1 text-[10px] font-semibold">
    {cycle.key === current && <span className="rounded bg-amber-400/15 px-1.5 py-0.5 text-amber-200">En curso</span>}
    {partial && <span className="rounded bg-slate-700 px-1.5 py-0.5 text-slate-200">Filtro parcial</span>}
  </span>;
}
function CyclePicker({ profiles, selected, onSelect, current, partialKeys }) {
  const viewport = useRef(null);
  useEffect(() => {
    const node=viewport.current, active=node?.querySelector('[aria-pressed="true"]');
    if (!active) return;
    const rect=node.getBoundingClientRect(), selectedRect=active.getBoundingClientRect();
    if (selectedRect.right>rect.right || selectedRect.left<rect.left) node.scrollLeft += selectedRect.left-rect.left;
  },[selected]);
  return <section ref={viewport} aria-label="Seleccionar microciclo" className="min-w-0 overflow-x-auto pb-2">
    <div className="flex gap-2 w-max max-w-none">
      {profiles.map(cycle => <button type="button" key={cycle.key} aria-pressed={selected === cycle.key}
        onClick={() => onSelect(cycle.key)} className={`w-40 shrink-0 rounded-xl border px-3 py-2.5 text-left ${selected === cycle.key ? 'border-caudal-electric bg-caudal-electric/10' : 'border-white/10 bg-[#0b1424] hover:border-white/30'}`}>
        <div className="flex flex-wrap items-start justify-between gap-1"><strong className="text-sm text-white">{cycle.label}</strong><CycleBadge cycle={cycle} current={current} partial={partialKeys.has(cycle.key)} /></div>
        <p className="mt-1 text-[10px] text-slate-400">{dateLabel(cycle.from)} – {dateLabel(cycle.to)}</p>
        <p className="mt-1 text-xs font-semibold text-slate-200">{fmt(cycle.minutes)} min · {cycle.sessions} ses.</p>
      </button>)}
    </div>
  </section>;
}
function VolumeChart({ profiles, current, partialKeys }) {
  const max = Math.max(1,...profiles.map(row => row.minutes));
  return <section className={panel} aria-label="Evolución por microciclos">
    <h3 className="text-sm font-bold text-white">Evolución del volumen por microciclos</h3>
    <p className="text-[11px] text-slate-400">Minutos registrados por franja</p>
    {!profiles.length ? <p className="mt-3 text-xs text-slate-400">Sin sesiones realizadas en el periodo.</p> : <div className="mt-3 overflow-x-auto">
      <div className="flex h-24 min-w-full gap-2" style={{width:`${Math.max(100,profiles.length*62)}px`}}>
        {profiles.map(row => <div key={row.key} className="flex min-w-[54px] flex-1 flex-col items-center justify-end gap-1" title={`${row.label}: ${fmt(row.minutes)} min · ${row.sessions} sesiones`}>
          <span className="text-[10px] font-bold tabular-nums text-slate-300">{fmt(row.minutes)}</span>
          <div className="w-7 rounded-t bg-caudal-electric/75" style={{height:`${row.minutes/max*48}px`,backgroundColor:row.key === current ? '#fbbf24' : undefined}} />
          <span className="text-[10px] text-slate-400 whitespace-nowrap">{row.label}{row.key === current || partialKeys.has(row.key) ? ' *' : ''}</span>
        </div>)}
      </div>
    </div>}
    {profiles.some(row => row.key === current || partialKeys.has(row.key)) && <p className="text-[10px] text-amber-200">* Microciclo en curso o periodo filtrado parcialmente.</p>}
  </section>;
}
function ProfileSummary({ profile }) {
  return <section className={`${panel} grid gap-2 sm:grid-cols-2 xl:grid-cols-4`} aria-label="Contenidos predominantes">
    {METHODOLOGY_VIEWS.filter(([key]) => key !== 'families').map(([key,title]) => <div key={key} className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-slate-400">{title}</p>
      <p className="text-xs font-bold break-words text-slate-200">{predominantContent(profile.views[key].rows)}</p>
    </div>)}
    <p className="sm:col-span-2 xl:col-span-4 text-[10px] text-slate-400">Predominio por frecuencia de actividades. Los contenidos empatados se muestran juntos.</p>
  </section>;
}
function QualityCoverage({ views, total, status, quality, loading, error }) {
  const metrics = [['Tipologías',views.types.validCount],['Fases',views.phases.validCount],['Momentos',views.moments.validCount],['Objetivos',status?.classified]];
  return <section className={panel} aria-label="Calidad del registro">
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1"><h3 className="text-sm font-bold text-white">Calidad del registro</h3>
      {status && <span className="text-[11px] text-slate-400">Objetivos: {status.classified} clasificados · {status.pending} pendientes · {status.omitted} omitidos</span>}
      {!status && <span className="text-[11px] text-slate-400">{loading ? 'Cargando objetivos…' : 'Objetivos no disponibles'}</span>}
    </div>
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-4">
      {metrics.map(([label,value]) => <div key={label}><div className="flex justify-between gap-1 text-xs"><span className="text-slate-400">{label}</span><strong className="text-white tabular-nums">{value == null ? '—' : `${value} de ${total}`}</strong></div>
        <div className="mt-1 h-1.5 rounded bg-white/10"><div className="h-full rounded bg-emerald-400/80" style={{width:`${total && value != null ? value/total*100 : 0}%`}} /></div></div>)}
    </div>
    {error && <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>}
    <details className="mt-2 text-[11px] text-slate-400"><summary className="cursor-pointer font-semibold">Cómo se calculan los datos e incidencias</summary>
      <p className="mt-1">Tipologías y objetivos usan el total de actividades realizadas; fases y momentos usan las actividades con clasificación válida. Los objetivos múltiples pueden sumar más del 100 %. Los minutos asociados pueden coincidir entre actividades simultáneas u objetivos; el volumen real cuenta cada franja una sola vez. * indica minutos parciales.</p>
      <p className="mt-2 font-semibold">Detalle del periodo filtrado</p>
      <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {[
          ['Pendientes de revisión manual', quality.pendingReview],
          ['Revisadas manualmente', quality.reviewedFree],
          ['Sin tipología válida', quality.missingType],
          ['Tipología vacía', quality.noType],
          ['Tipología no normalizada', quality.unnormalizedType],
          ['Sin fase', quality.missingPhase],
          ['Sin momento', quality.missingMoment],
          ['Sin minutos propios válidos', quality.withoutOwn],
          ['Minutos derivados de la franja', quality.derived],
          ['Minutos indeterminados', quality.indeterminate],
          ['Duraciones incoherentes', quality.invalidDuration],
          ['Franjas inválidas', quality.invalidSlots],
          ['Minutos asociados sin tipología válida', quality.unclassifiedMinutes],
          ['Actividades sin tipología ni minutos determinados', quality.unclassifiedUnknownMinutes],
        ].map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="font-semibold tabular-nums text-slate-200">{value}</dd></div>)}
      </dl>
    </details>
  </section>;
}
function TrendChart({ matrix, view, metric, selected, onToggle, onCell, current, partialKeys }) {
  const [query,setQuery] = useState('');
  const chartRef=useRef(null);
  const [availableWidth,setAvailableWidth]=useState(0);
  useEffect(()=>{
    const node=chartRef.current;
    if(!node) return;
    const measure=()=>setAvailableWidth(node.clientWidth);
    measure();
    const observer=new ResizeObserver(measure); observer.observe(node);
    return ()=>observer.disconnect();
  },[matrix.columns.length,selected.length]);
  const series = matrix.rows.filter(row => selected.includes(row.key));
  const max = Math.max(1,...series.flatMap(row => row.values.map(value => value || 0)));
  const width = Math.max(620,availableWidth,matrix.columns.length*70+76), height = 190, left=45, right=18, top=18, bottom=32;
  const x = index => left + index * (width-left-right)/Math.max(1,matrix.columns.length-1);
  const y = value => height-bottom-value/max*(height-top-bottom);
  return <section className={panel} aria-label="Evolución temporal de contenidos">
    <h3 className="text-sm font-bold text-white">Evolución temporal</h3>
    <p className="text-[11px] text-slate-400">Selecciona los contenidos que quieras comparar. Los huecos indican ausencia de datos.</p>
    {matrix.rows.length > 8 && <input className="mt-2 w-full max-w-xs rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-xs" placeholder="Buscar contenido" aria-label="Buscar contenido temporal" value={query} onChange={event => setQuery(event.target.value)} />}
    <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto" aria-label="Contenidos de evolución">{matrix.rows.filter(row=>row.label.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es'))).map(row => <button key={row.key} type="button" aria-pressed={selected.includes(row.key)} className={`rounded-lg border px-2 py-1 text-xs ${selected.includes(row.key) ? 'border-white/30 bg-white/10 text-white' : 'border-white/10 text-slate-400'}`} onClick={() => onToggle(row.key)}><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{backgroundColor:rowColor(row,view)}} />{row.label}</button>)}</div>
    {!series.length || !matrix.columns.length ? <p className="mt-3 text-xs text-slate-400">Selecciona al menos un contenido con datos.</p> : <div ref={chartRef} className="mt-2 overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} style={{minWidth:width,width:'100%',height:height}} role="img" aria-label={`Evolución temporal en ${metric}`}>
        {[0,1,2,3,4].map(tick => <g key={tick}><line x1={left} x2={width-right} y1={y(max*tick/4)} y2={y(max*tick/4)} stroke="#334155" strokeDasharray="3 4"/><text x={left-6} y={y(max*tick/4)+3} fontSize="10" textAnchor="end" fill="#94a3b8">{fmt(max*tick/4)}</text></g>)}
        {matrix.columns.map((column,index) => <text key={column.key} x={x(index)} y={height-12} textAnchor="middle" fontSize="10" fill="#cbd5e1">{column.label}{column.key===current||partialKeys.has(column.key)?' *':''}</text>)}
        {series.map((row,rowIndex) => <g key={row.key}>
          {row.values.map((value,index) => index > 0 && value != null && row.values[index-1] != null ? <line key={`line${index}`} x1={x(index-1)} x2={x(index)} y1={y(row.values[index-1])} y2={y(value)} stroke={rowColor(row,view)} strokeWidth="2.5" strokeDasharray={rowIndex%3===1?'6 3':rowIndex%3===2?'2 3':undefined}/> : null)}
          {row.values.map((value,index) => value != null && <circle key={index} cx={x(index)} cy={y(value)} r="4" fill={rowColor(row,view)} stroke="#0b1424" strokeWidth="1" className="cursor-pointer" onClick={() => onCell(row,matrix.columns[index])}><title>{row.label} · {matrix.columns[index].label}: {fmt(value,metric)}</title></circle>)}
        </g>)}
      </svg>
      {matrix.columns.some(column=>column.key===current||partialKeys.has(column.key))&&<p className="mb-1 text-[10px] text-amber-200">* En curso o filtro parcial.</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">{series.map(row=><span key={row.key}><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{backgroundColor:rowColor(row,view)}}/>{row.label}</span>)}</div>
    </div>}
  </section>;
}
function Heatmap({ matrix, view, metric, current, partialKeys, onCell }) {
  const maximum = Math.max(1,...matrix.rows.flatMap(row=>row.values.map(value=>value || 0)));
  return <section className={panel} aria-label="Mapa de intensidad">
    <h3 className="text-sm font-bold text-white">Mapa de intensidad · {viewName(view)}</h3>
    <p className="mt-1 text-[11px] text-slate-400">0: sin ocurrencias · —: sin datos válidos · *: duración parcial · Media sobre valores conocidos.</p>
    {!matrix.rows.length ? <p className="mt-3 text-xs text-slate-400">Sin datos válidos para esta comparación.</p> : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-max text-xs tabular-nums">
      <thead><tr className="text-slate-400"><th className="sticky left-0 z-10 bg-[#0b1424] p-2 text-left">Contenido</th>{matrix.columns.map(c=><th className="min-w-16 p-2" key={c.key}>{c.label}<CycleBadge cycle={c} current={current} partial={partialKeys.has(c.key)}/></th>)}<th className="p-2">Total</th><th className="p-2">Media</th></tr></thead>
      <tbody>{matrix.rows.map(row=><tr key={row.key} className="border-t border-white/10"><th className="sticky left-0 z-10 max-w-48 bg-[#0b1424] p-2 text-left whitespace-normal"><span className="mr-1 inline-block h-2 w-2 rounded" style={{backgroundColor:rowColor(row,view)}}/>{row.label}</th>
        {row.values.map((value,index)=>{const column=matrix.columns[index];const affected=column.views[view].rows.find(item=>item.key===row.key);return <td key={column.key} className="p-1 text-center"><button type="button" className="min-w-14 rounded px-2 py-2 font-semibold" style={{backgroundColor:value==null?'#1e293b':intensity(rowColor(row,view),.08+.5*value/maximum)}} onClick={()=>onCell(row,column)}>{fmt(value,metric)}{metric==='minutes'&&value!=null&&affected?.unknownMinutes>0?'*':''}</button></td>;})}
        <td className="p-2 text-center font-bold">{fmt(row.total,metric)}{metric==='minutes'&&row.total!=null&&row.unknownMinutes>0?'*':''}</td><td className="p-2 text-center">{fmt(row.average,metric)}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}

export default function MicrocycleMethodology({stats,allStats=stats,filters={},schedule=[],seasonStatus,client,ctsId,assignments,catalog,canClassify,permissionError,correctionsSupported,onClassified}) {
  const model = useMemo(()=>buildMicrocycleMethodology(stats,assignments.rows),[stats,assignments.rows]);
  const [tab,setTab]=useState('summary');
  const [selected,setSelected]=useState('');
  const [metric,setMetric]=useState('count');
  const [matrixView,setMatrixView]=useState('types');
  const [matrixMetric,setMatrixMetric]=useState('minutes');
  const [trendSelection,setTrendSelection]=useState({});
  const [correction,setCorrection]=useState(null);
  const [correctionMode,setCorrectionMode]=useState('classification');
  const correctionRef=useRef(null), returnFocus=useRef(null);
  const panelId=useId();
  const profile=model.profiles.find(row=>row.key===selected)||model.profiles.filter(row=>row.key!=='none').at(-1)||model.profiles.at(-1);
  const cycle=tab==='cycle'?profile:null;
  const views=cycle?.views||model.totals;
  const current=currentMethodologyCycle(schedule,seasonStatus);
  const partialKeys=new Set(model.profiles.filter(row=>(allStats.microcycles.find(item=>item.key===row.key)?.sessions??row.sessions)>row.sessions).map(row=>row.key));
  const totalStatus=assignments.rows?model.profiles.reduce((sum,row)=>({classified:sum.classified+(row.status?.classified||0),pending:sum.pending+(row.status?.pending||0),omitted:sum.omitted+(row.status?.omitted||0)}),{classified:0,pending:0,omitted:0}):null;
  const matrix=useMemo(()=>methodologyMatrix(model,matrixView,matrixMetric),[model,matrixView,matrixMetric]);
  const trendKeys=(trendSelection[matrixView]??matrix.rows.slice(0,2).map(row=>row.key)).filter(key=>matrix.rows.some(row=>row.key===key));
  const scopedActivities=tab==='cycle'?(profile?stats.activities.filter(a=>String(a.mc??'none')===profile.key):[]):stats.activities;
  const openCorrection=(title,activities,mode='classification',selectedContent=false)=>{
    returnFocus.current=document.activeElement;
    setCorrection({title,ids:new Set(activities.map(a=>a.id)),selectedContent}); setCorrectionMode(mode);
  };
  const closeCorrection=()=>{setCorrection(null);returnFocus.current?.focus();};
  useEffect(()=>{if(correction)correctionRef.current?.scrollIntoView({behavior:'smooth',block:'nearest'});},[correction]);
  const selectedRow=(view,row)=>openCorrection(row.label,row.activities,objectiveView(view)?'objectives':'classification',true);
  const selectedCell=(row,column)=>openCorrection(`${row.label} · ${column.label}`,column.views[matrixView].rows.find(item=>item.key===row.key)?.activities||[],objectiveView(matrixView)?'objectives':'classification',true);
  const scopeLabel=filters.from||filters.to?`${filters.from?dateLabel(filters.from):'Inicio'} – ${filters.to?dateLabel(filters.to):'Fin'}`:'Temporada completa';
  return <section className="space-y-3" aria-label="Análisis metodológico">
    <div className="flex flex-wrap items-center justify-between gap-2"><Choices options={tabs} value={tab} onChange={setTab} label="Vistas metodológicas" tablist panelId={panelId}/>
      <button type="button" className="rounded-xl bg-caudal-electric px-4 py-2.5 text-xs font-black text-slate-950" onClick={()=>openCorrection(cycle?.label||scopeLabel,scopedActivities)}>Ver y corregir actividades</button>
    </div>
    <p className="text-xs text-slate-400">{scopeLabel}{cycle?` · ${cycle.label} · ${dateLabel(cycle.from)} – ${dateLabel(cycle.to)}`:''} · Solo sesiones realizadas</p>
    <div id={panelId} role="tabpanel" aria-label={tabs.find(([key])=>key===tab)[1]} className="space-y-3">
      {tab==='cycle' && <CyclePicker profiles={model.profiles} selected={profile?.key} onSelect={setSelected} current={current} partialKeys={partialKeys}/>}
      {tab==='cycle'&&!profile?<p className={panel}>No hay microciclos con sesiones realizadas en el periodo.</p>:null}
      <MetricCards sessions={cycle?.sessions??stats.sessionCount} minutes={cycle?.minutes??stats.minutes} activities={cycle?.count??stats.activityCount} cycles={cycle?Number(cycle.key!=='none'):model.profiles.filter(row=>row.key!=='none').length}/>
      <QualityCoverage views={views} total={cycle?.count??stats.activityCount} status={cycle?.status??totalStatus} quality={stats.quality} loading={assignments.loading} error={assignments.error}/>
      {tab==='comparison'?<>
          <div className="flex flex-wrap justify-between gap-2"><Choices options={METHODOLOGY_VIEWS.map(([key,label])=>[key,key==='families'?'Familias':key==='objectives'?'Objetivos':label])} value={matrixView} onChange={setMatrixView} label="Contenido de comparación"/><Choices options={METHODOLOGY_METRICS} value={matrixMetric} onChange={setMatrixMetric} label="Métrica de comparación"/></div>
          <TrendChart key={matrixView} matrix={matrix} view={matrixView} metric={matrixMetric} selected={trendKeys} onToggle={key=>setTrendSelection(previous=>({...previous,[matrixView]:trendKeys.includes(key)?trendKeys.filter(id=>id!==key):[...trendKeys,key]}))} onCell={selectedCell} current={current} partialKeys={partialKeys}/>
          <Heatmap matrix={matrix} view={matrixView} metric={matrixMetric} current={current} partialKeys={partialKeys} onCell={selectedCell}/>
        </>:<>
          {cycle&&<ProfileSummary profile={cycle}/>}
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Distribución de contenidos</h2><Choices options={[...METHODOLOGY_METRICS,['sessions','Sesiones']]} value={metric} onChange={setMetric} label="Métrica de distribución"/></div>
          <DistributionGrid views={views} metric={metric} onSelect={selectedRow}/>
          {tab==='summary'&&<VolumeChart profiles={model.profiles} current={current} partialKeys={partialKeys}/>}
        </>}
    </div>
    {correction&&<section ref={correctionRef} className={`${panel} space-y-3`} aria-label="Consulta y corrección de actividades">
      <div className="flex flex-wrap justify-between gap-2"><div><h3 className="text-sm font-bold text-white">Actividades · {correction.title}</h3><p className="text-xs text-slate-400">Consulta del contenido seleccionado</p></div><button type="button" className={button} onClick={closeCorrection}>Cerrar detalle</button></div>
      {permissionError&&<p role="alert" className="text-xs text-red-200">{permissionError}</p>}
      <Choices options={ [['classification','Tipología, fase y momento'],['objectives','Objetivos']] } value={correctionMode} onChange={setCorrectionMode} label="Clasificación a revisar"/>
      <RealizedActivityObjectives key={`${ctsId}:${correctionMode}:${correction.title}`} client={client} ctsId={ctsId} activities={stats.activities.filter(a=>correction.ids.has(a.id))}
        canClassify={canClassify} onClassified={onClassified} correctionsSupported={correctionsSupported} objectivesOnly={correctionMode==='objectives'} assignments={assignments} catalog={catalog}
        initialStatus={correction.selectedContent?'':'pending'}/>
      {!canClassify&&<p className="text-xs text-slate-400">Consulta de solo lectura para la clasificación estadística.</p>}
    </section>}
  </section>;
}
