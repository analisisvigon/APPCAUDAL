import { useEffect, useMemo, useRef, useState } from 'react';
import { loadPlannedContexts } from '../../data/plannedSessionsStore.js';
import { checkAgendaWrite, deleteAgendaEvent, loadAgendaExtras, loadAgendaSessions, saveAgendaEvent } from '../../data/teamAgendaStore.js';
import { chooseCalendarContext, scopeCalendarMatches } from '../../utils/teamCalendarContext.js';
import { calendarDateKey, calendarLocalDateKey, calendarMonthDays, calendarWeekDays, shiftCalendarWeek } from '../../utils/teamCalendar.js';
import { AGENDA_FILTERS, AGENDA_TYPES, EXTRA_TYPES, agendaDays, agendaEventsOn, agendaMicrocycles, agendaSummary,
  agendaTime, buildAgendaEvents, overlapsAgenda } from '../../utils/teamAgenda.js';
import { printTeamAgenda } from '../../utils/teamAgendaPrint.js';
import { agendaDatedWeeks, agendaStatusText, agendaWeekRows, microcycleSegments } from '../../utils/teamAgendaPresentation.js';
import { isRevisionConflictError } from '../../utils/revisionConflict.js';
import './teamAgenda.css';

const todayKey = () => calendarLocalDateKey();
const dateLabel = (date, options = { day: 'numeric', month: 'long' }) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-ES', options);
const fullDate = date => dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const monthDays = anchor => {
  const [year, month] = anchor.split('-').map(Number);
  const days = calendarMonthDays(year, month - 1);
  return [...days, ...Array((7 - days.length % 7) % 7).fill(null)];
};
const newDraft = date => ({ creationId: crypto.randomUUID(), type: 'rest', title: '', start_date: date, end_date: '', start_time: '', end_time: '', all_day: false, location: '', notes: '' });
const eventKey = event => `${event.source}:${event.id}`;

function AgendaCard({ event, day, onOpen, compact }) {
  const meta = AGENDA_TYPES[event.type];
  const [failedCrest, setFailedCrest] = useState('');
  const isMatch = event.source === 'match';
  const status = agendaStatusText(event, meta);
  return <button className={`ta-event ${compact ? 'ta-compact' : ''} ${isMatch ? 'ta-match' : ''}`} style={{ '--event-color': meta.color }} onClick={() => onOpen(event)}
    title={`${event.title} · ${agendaTime(event, day)} · ${meta.label}`}>
    <span className="ta-event-icon" aria-label={meta.label} role="img">{event.crest && failedCrest !== event.crest ? <img src={event.crest} alt="" onError={() => setFailedCrest(event.crest)} /> : meta.icon}</span>
    <span className="ta-event-content">
      <strong>{event.title}</strong>
      <span className="ta-event-time"><b>{agendaTime(event, day)}</b>{status && <span> · {status}</span>}{event.microcycle && <span className="ta-md">{event.microcycle}</span>}{isMatch && event.score && <span className="ta-score">{event.score}</span>}</span>
      {isMatch && <small>{event.label || meta.label}{event.round ? ` · ${event.round}` : ''}{event.venue != null && <span className="ta-venue" aria-label={event.venue ? 'Local' : 'Visitante'} title={event.venue ? 'Local' : 'Visitante'}>{event.venue ? '⌂ L' : '↗ V'}</span>}{['postponed', 'cancelled', 'suspended', 'pending_result'].includes(event.status) ? ` · ${event.statusText}` : ''}</small>}
      {!compact && event.location && <small>⌖ {event.location}</small>}
    </span>
  </button>;
}

function WeekMicrocycleBands({ days, microcycles, onOpen, showDates = false }) {
  const segments = microcycleSegments(days, microcycles);
  if (!segments.length) return null;
  return <div className={`ta-mc-strip ${showDates ? 'ta-mc-strip-dated' : ''}`}>
    <div className="ta-mc-strip-dates">{days.map((day, i) => <span key={day || i}>{day ? dateLabel(day, { day: 'numeric', month: 'short' }) : ''}</span>)}</div>
    <div className="ta-mc-tracks">{segments.map(({ mc, first, last, lane, tone, date }) =>
      <button key={mc.number} className={`ta-mc ta-mc-band ta-mc-tone-${tone}`} style={{ gridColumn: `${first + 1} / ${last + 2}`, gridRow: lane + 1 }}
        title={`MC ${mc.number} · ${fullDate(mc.start)} – ${fullDate(mc.end)}`}
        onClick={() => onOpen(date)}><b>MC {mc.number}</b><span>{dateLabel(mc.start, { day: 'numeric', month: 'short' })}–{dateLabel(mc.end, { day: 'numeric', month: 'short' })}</span></button>)}</div>
  </div>;
}

function MicrocycleBands({ date, microcycles, onOpen }) {
  return microcycles.filter(mc => mc.start <= date && mc.end >= date).map(mc =>
    <button key={mc.number} className={`ta-mc ${date === mc.start ? 'ta-mc-start' : ''} ${date === mc.end ? 'ta-mc-end' : ''}`}
      title={`MC ${mc.number} · ${fullDate(mc.start)} – ${fullDate(mc.end)} (fechas de sesiones asignadas)`}
      onClick={() => onOpen(mc.dates.includes(date) ? date : mc.dates[0])}>
      MC {mc.number}<span> · {dateLabel(mc.start, { day: 'numeric', month: 'short' })}–{dateLabel(mc.end, { day: 'numeric', month: 'short' })}</span>
    </button>);
}

function Modal({ title, children, onClose, busy }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="ta-dialog" aria-labelledby="ta-dialog-title" onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <div className="ta-dialog-body"><header><h2 id="ta-dialog-title">{title}</h2><button className="ta-button" aria-label="Cerrar" onClick={onClose} disabled={busy}>✕</button></header>{children}</div>
  </dialog>;
}

export function AgendaWorkspace({ context, contexts, onContextChange, events = [], microcycles = [], canWrite, extrasReady,
  loading, errors = [], onRefresh, onSave, onDelete, onOpenSession, onOpenMatch, onOpenMicrocycle, onCreateSession,
  onCreateMatch, crest, initialDate, initialView = 'month', matchDetailLabel }) {
  const [anchor, setAnchor] = useState(() => initialDate || (context && todayKey() < context.starts_on ? context.starts_on :
    context && todayKey() > context.ends_on ? context.ends_on : todayKey()));
  const [view, setView] = useState(initialView);
  const [range, setRange] = useState(null);
  const [filters, setFilters] = useState(() => Object.fromEntries(AGENDA_FILTERS.map(([key]) => [key, true])));
  const [legendOpen, setLegendOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [draft, setDraft] = useState(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const today = todayKey();
  const month = monthDays(anchor);
  const validRange = !range || (calendarDateKey(range.start) && calendarDateKey(range.end) &&
    range.start <= range.end && (!context || (range.start >= context.starts_on && range.end <= context.ends_on)));
  const days = view === 'week' ? calendarWeekDays(anchor) : view === 'agenda' && range
    ? validRange ? agendaDays(range.start, range.end) : [] : month;
  const realDays = days.filter(Boolean);
  const start = realDays[0], end = realDays.at(-1);
  const period = view === 'month' ? dateLabel(anchor, { month: 'long', year: 'numeric' }) :
    start ? `${dateLabel(start)} – ${dateLabel(end, { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Intervalo pendiente';
  const filtered = events.filter(event => filters[AGENDA_TYPES[event.type].group]);
  const summary = agendaSummary(events, microcycles, start, end);
  const visibleEvents = filtered.filter(event => overlapsAgenda(event, start, end));
  const openMc = date => onOpenMicrocycle?.({ date, contextId: context.id });
  const close = () => { if (!saving.current) { setDialog(null); setDraft(null); setFailure(''); } };
  const openEvent = event => { setDialog({ mode: 'detail', event }); setFailure(''); };
  const create = date => {
    if (!canWrite) return;
    const target = date < context.starts_on ? context.starts_on : date > context.ends_on ? context.ends_on : date;
    setDraft(newDraft(target)); setDialog({ mode: 'edit' }); setFailure('');
  };
  const edit = (event, duplicate = false) => {
    setDraft({ ...event, id: duplicate ? null : event.id, creationId: duplicate ? crypto.randomUUID() : null, revision: duplicate ? 0 : event.revision,
      start_time: event.time, end_time: event.endTime });
    setDialog({ mode: 'edit' }); setFailure('');
  };
  const submit = async e => {
    e.preventDefault();
    if (!canWrite || !extrasReady || saving.current) return;
    saving.current = true; setBusy(true); setFailure('');
    try { await onSave(draft); setDialog(null); setDraft(null); }
    catch (error) { setFailure(isRevisionConflictError(error) ? 'El evento ha cambiado. Cierra y actualiza antes de volver a editar.' : error.message || 'No se pudo guardar.'); }
    finally { saving.current = false; setBusy(false); }
  };
  const remove = async event => {
    if (!canWrite || !extrasReady || saving.current || !window.confirm(`¿Eliminar «${event.title}»?`)) return;
    saving.current = true; setBusy(true); setFailure('');
    try { await onDelete(event); setDialog(null); }
    catch (error) { setFailure(isRevisionConflictError(error) ? 'El evento ha cambiado. Actualiza el calendario.' : error.message || 'No se pudo eliminar.'); }
    finally { saving.current = false; setBusy(false); }
  };
  const move = step => {
    if (view === 'week') setAnchor(shiftCalendarWeek(anchor, step));
    else if (view === 'agenda' && range && realDays.length) {
      const shift = date => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + step * realDays.length); return calendarLocalDateKey(d); };
      const next = { start: shift(start), end: shift(end) };
      if (!context || (next.start >= context.starts_on && next.end <= context.ends_on)) setRange(next);
    } else {
      const [y, m] = anchor.split('-').map(Number);
      setAnchor(calendarLocalDateKey(new Date(y, m - 1 + step, 1)));
    }
  };
  const selectView = next => { setView(next); if (next === 'agenda') setRange(null); };
  const renderDay = (date, compact) => {
    if (!date) return <div key={`empty-${compact}`} className="ta-day ta-empty" />;
    const rows = agendaEventsOn(visibleEvents, date);
    const dayLabel = dateLabel(date, { weekday: 'short', day: 'numeric' });
    const available = canWrite && date >= context?.starts_on && date <= context?.ends_on;
    return <article className={`ta-day ${date === today ? 'ta-today' : ''}`} key={date}
      onClick={e => { if (available && e.target === e.currentTarget) create(date); }}>
      <div className="ta-day-head"><button className="ta-date" onClick={() => setDialog({ mode: 'day', date })} aria-label={`Ver ${fullDate(date)}`} aria-current={date === today ? 'date' : undefined}>
        {compact ? Number(date.slice(-2)) : dayLabel}{date === today && <span className="ta-today-label">Hoy</span>}</button>
        {available && <button className="ta-add-day" aria-label={`Crear evento el ${fullDate(date)}`} onClick={() => create(date)}>+</button>}</div>
      {!compact && rows.some(event => event.all_day) && <div className="ta-no-events">Todo el día</div>}
      {rows.filter(event => event.all_day).map(event => <AgendaCard key={eventKey(event)} event={event} day={date} compact={compact} onOpen={openEvent} />)}
      {!compact && rows.some(event => !event.all_day) && <div className="ta-no-events">Horario</div>}
      {rows.filter(event => !event.all_day).map(event => <AgendaCard key={eventKey(event)} event={event} day={date} compact={compact} onOpen={openEvent} />)}
      {compact && rows.length > 0 && <button className="ta-mobile-count" onClick={() => setDialog({ mode: 'day', date })}>{rows.length} {rows.length === 1 ? 'evento' : 'eventos'}<span>{rows.map(event => <i key={eventKey(event)} title={AGENDA_TYPES[event.type].label} style={{ color: AGENDA_TYPES[event.type].color }}>{AGENDA_TYPES[event.type].icon}</i>)}</span></button>}
      {!compact && !rows.length && <span className="ta-no-events">Sin eventos</span>}
    </article>;
  };
  const setField = (field, value) => setDraft(current => ({ ...current, [field]: value }));
  const print = () => {
    try { printTeamAgenda({ view, days, events: visibleEvents, microcycles, context, crest, period }); }
    catch (error) { setFailure(error.message); }
  };
  return <main className="team-agenda">
    <div className="ta-top"><h1>Calendario</h1>
      <div className="ta-actions"><button className="ta-button" onClick={onRefresh} disabled={loading}>↻ Actualizar</button>
        <button className="ta-button" onClick={print} disabled={!context || loading || !start}>Imprimir / PDF</button>
        <button className="ta-primary" disabled={!canWrite} onClick={() => create(anchor)}>＋ Nuevo evento</button></div></div>
    <div className="ta-context">
      <label>Equipo y temporada<select value={context?.id || ''} onChange={e => { close(); onContextChange(e.target.value); }} disabled={loading || busy}>
        <option value="">Selecciona un equipo y temporada</option>{contexts.map(c => <option key={c.id} value={c.id}>{c.team_name} · {c.label}</option>)}</select></label>
      {context && <span className="ta-permission">{context.status !== 'open' ? 'Temporada cerrada · solo lectura' : canWrite ? 'Temporada abierta' : 'Solo lectura'}</span>}
    </div>
    <section className="ta-summary" aria-label="Resumen del periodo">{summary.map(([label, count]) => <div key={label}><span>{label}</span><strong>{count}</strong></div>)}</section>
    <section className="ta-panel">
      <div className="ta-toolbar"><div className="ta-navigate"><button className="ta-button" aria-label="Periodo anterior" onClick={() => move(-1)}>‹</button>
        <button className="ta-button" aria-label="Periodo siguiente" onClick={() => move(1)}>›</button>
        <button className="ta-button" onClick={() => { setAnchor(today); setRange(null); }}>Hoy</button><h2>{period}</h2></div>
        <div className="ta-tabs" aria-label="Vista del calendario">{[['month', 'Mensual'], ['week', 'Semanal'], ['agenda', 'Agenda']].map(([key, label]) =>
          <button key={key} aria-pressed={key === view} onClick={() => selectView(key)}>{label}</button>)}</div></div>
      {view === 'agenda' && <div className="ta-range"><label>Desde <input type="date" value={range?.start || start || ''} min={context?.starts_on} max={context?.ends_on} onChange={e => setRange({ start: e.target.value, end: range?.end || end })}/></label>
        <label>Hasta <input type="date" value={range?.end || end || ''} min={range?.start || start} max={context?.ends_on} onChange={e => setRange({ start: range?.start || start, end: e.target.value })}/></label></div>}
      <div className="ta-filters">{AGENDA_FILTERS.map(([key, label]) => <button key={key} className="ta-filter" aria-pressed={filters[key]} onClick={() => setFilters({ ...filters, [key]: !filters[key] })}>{filters[key] ? '✓ ' : ''}{label}</button>)}
        <button className="ta-legend-toggle" aria-expanded={legendOpen} aria-controls="ta-calendar-legend" onClick={() => setLegendOpen(!legendOpen)}>Leyenda {legendOpen ? '▴' : '▾'}</button></div>
      {legendOpen && <div id="ta-calendar-legend" className="ta-legend">{Object.values(AGENDA_TYPES).map(meta => <span key={meta.label} style={{ '--event-color': meta.color }}><i>{meta.icon}</i>{meta.label}</span>)}</div>}
      {view === 'agenda' && !validRange && <p role="alert" className="ta-error">Selecciona un intervalo válido dentro de la temporada.</p>}
      {errors.map(error => <p role="alert" key={error} className="ta-error">{error}</p>)}
      {!dialog && failure && <p role="alert" className="ta-error">{failure}</p>}
      {loading ? <p className="ta-message">Cargando calendario…</p> : !context ? <p className="ta-message">Selecciona un equipo y temporada para consultar su agenda.</p> :
        view === 'month' ? <div className="ta-month"><div className="ta-weekdays">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map(day => <span key={day}>{day}</span>)}</div><div className="ta-month-grid">{agendaWeekRows(days).map((week, index) => <div className="ta-month-row" key={index}><WeekMicrocycleBands days={week} microcycles={microcycles} onOpen={openMc}/><div className="ta-week-cells">{week.map((date, i) => date ? renderDay(date, true) : <div key={i} className="ta-day ta-empty"/>)}</div></div>)}</div></div> :
          view === 'week' ? <div className="ta-week-shell"><WeekMicrocycleBands days={days} microcycles={microcycles} onOpen={openMc}/><div className="ta-week">{days.map(date => renderDay(date, false))}</div></div> :
          <div className="ta-agenda-list">{!visibleEvents.length && <p className="ta-message">Sin eventos registrados en este intervalo.</p>}
            {agendaDatedWeeks(realDays).map((week, index) => <div key={index}><WeekMicrocycleBands days={week} microcycles={microcycles} onOpen={openMc} showDates/>
            {week.filter(date => date && agendaEventsOn(visibleEvents, date).length).map(date => <section key={date} className="ta-agenda-date">
              <div><button className="ta-date" onClick={() => setDialog({ mode: 'day', date })}>{fullDate(date)}</button></div>
              <div>{agendaEventsOn(visibleEvents, date).map(event => <AgendaCard key={eventKey(event)} event={event} day={date} onOpen={openEvent}/>)}</div></section>)}</div>)}</div>}
    </section>
    {dialog && <Modal title={dialog.mode === 'day' ? fullDate(dialog.date) : dialog.mode === 'detail' ? dialog.event.title : draft.id ? 'Editar evento' : 'Nuevo evento'} onClose={close} busy={busy}>
      {dialog.mode === 'day' && <><div className="ta-day-detail"><MicrocycleBands date={dialog.date} microcycles={microcycles} onOpen={openMc}/>{agendaEventsOn(filtered, dialog.date).map(event => <AgendaCard key={eventKey(event)} event={event} day={dialog.date} onOpen={openEvent}/>)}</div>
        {canWrite && dialog.date >= context.starts_on && dialog.date <= context.ends_on && <button className="ta-primary" onClick={() => create(dialog.date)}>＋ Nuevo evento</button>}</>}
      {dialog.mode === 'detail' && (() => {
        const event = dialog.event;
        const meta = AGENDA_TYPES[event.type];
        return <><div className="ta-detail"><p style={{ color: meta.color }}>{meta.icon} {meta.label}{event.microcycle ? ` · ${event.microcycle}` : ''}</p>
          <p>{fullDate(event.date)}{event.endDate && event.endDate !== event.date ? ` – ${fullDate(event.endDate)}` : ''}</p>
          <p>{event.all_day ? 'Todo el día' : `${event.time || 'Inicio pendiente'}${event.endTime ? ` – ${event.endTime}` : ''}`}</p>
          {event.location && <p>⌖ {event.location}</p>}
          {event.source === 'match' && <p>{event.label} {event.round} · {event.venue == null ? '' : event.venue ? 'Local' : 'Visitante'} · {event.score || event.statusText}</p>}
          {event.notes && <p className="ta-notes">{event.notes}</p>}
          {event.objective && <p>{event.objective}</p>}
        {event.created_at && <small>Creado {new Date(event.created_at).toLocaleString('es-ES')} · Modificado {new Date(event.updated_at).toLocaleString('es-ES')}</small>}
        </div><div className="ta-actions">
          {event.source === 'training' && <button className="ta-primary" onClick={() => onOpenSession({ id: event.id, contextId: event.contextId })}>Abrir sesión</button>}
          {event.source === 'match' && <button className="ta-primary" onClick={() => onOpenMatch(event.match)}>{matchDetailLabel || (event.status === 'played' ? 'Abrir POST' : 'Abrir PRE')}</button>}
          {event.source === 'extra' && canWrite && extrasReady && <><button className="ta-primary" onClick={() => edit(event)}>Editar</button><button className="ta-button" onClick={() => edit(event, true)}>Duplicar</button><button className="ta-danger" disabled={busy} onClick={() => remove(event)}>Eliminar</button></>}
        </div></>;
      })()}
      {dialog.mode === 'edit' && <form onSubmit={submit} className="ta-form">
        {!draft.id && <div className="ta-canonical"><button type="button" className="ta-button" onClick={() => onCreateSession?.({ create: true, contextId: context.id, date: draft.start_date })}>＋ Entrenamiento</button>
          <button type="button" className="ta-button" onClick={() => onCreateMatch?.({ contextId: context.id, date: draft.start_date })}>＋ Partido</button></div>}
        <div className="ta-types" aria-label="Tipo de evento">{Object.entries(EXTRA_TYPES).map(([key, meta]) => <button key={key} type="button" aria-pressed={draft.type === key} style={{ '--event-color': meta.color }} onClick={() => setField('type', key)}><i>{meta.icon}</i>{meta.label}</button>)}</div>
        <label>Título<input value={draft.title || ''} maxLength={200} placeholder={EXTRA_TYPES[draft.type].label} onChange={e => setField('title', e.target.value)}/></label>
        <div className="ta-form-row"><label>Inicio<input type="date" required min={context.starts_on} max={context.ends_on} value={draft.start_date} onChange={e => setField('start_date', e.target.value)}/></label>
          <label>Fin (opcional)<input type="date" min={draft.start_date} max={context.ends_on} value={draft.end_date || ''} onChange={e => setField('end_date', e.target.value)}/></label></div>
        <label className="ta-check"><input type="checkbox" checked={draft.all_day} onChange={e => setField('all_day', e.target.checked)}/>Todo el día</label>
        {!draft.all_day && <div className="ta-form-row"><label>Hora de inicio<input type="time" value={draft.start_time || ''} onChange={e => setField('start_time', e.target.value)}/></label><label>Hora de fin<input type="time" value={draft.end_time || ''} onChange={e => setField('end_time', e.target.value)}/></label></div>}
        <label>Ubicación<input maxLength={300} value={draft.location || ''} onChange={e => setField('location', e.target.value)}/></label>
        <label>Observaciones<textarea rows={3} maxLength={4000} value={draft.notes || ''} onChange={e => setField('notes', e.target.value)}/></label>
        {!extrasReady && <p className="ta-error">El almacenamiento de eventos adicionales aún no está disponible.</p>}
        <div className="ta-actions"><button type="button" className="ta-button" onClick={close} disabled={busy}>Cancelar</button><button className="ta-primary" disabled={busy || !canWrite || !extrasReady}>{busy ? 'Guardando…' : 'Guardar evento'}</button></div>
      </form>}
      {failure && <p role="alert" className="ta-error">{failure}</p>}
    </Modal>}
  </main>;
}

export default function TeamAgendaSection({ client, clubId, membership, preferredContextId, matches, teams, competitions,
  onRefreshMatches, onContextChange, crest, fixedContextId, readOnly = false, ...actions }) {
  const [contexts, setContexts] = useState([]);
  const [contextId, setContextId] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [contextError, setContextError] = useState('');
  const [contextsLoading, setContextsLoading] = useState(true);
  const [contextVersion, setContextVersion] = useState(0);
  const [version, setVersion] = useState(0);
  const scope = useRef('');
  scope.current = contextId;
  const refreshMatches = useRef(onRefreshMatches);
  refreshMatches.current = onRefreshMatches;
  const context = contexts.find(c => c.id === contextId);
  useEffect(() => {
    let active = true;
    setContextsLoading(true); setContexts([]); setContextId(''); setContextError('');
    loadPlannedContexts(client, clubId).then(all => {
      const rows = fixedContextId ? all.filter(row => row.id === fixedContextId) : all;
      if (active) { setContexts(rows); setContextId(chooseCalendarContext(rows, preferredContextId)); }
    }).catch(() => { if (active) setContextError('No se pudieron consultar los equipos autorizados.'); })
      .finally(() => { if (active) setContextsLoading(false); });
    return () => { active = false; };
  }, [client, clubId, preferredContextId, fixedContextId, membership?.id, contextVersion]);
  useEffect(() => { onContextChange?.(contextId); }, [contextId, onContextChange]);
  useEffect(() => {
    if (!context) return;
    let active = true;
    setSnapshot(null);
    const load = async () => {
      const allowed = await client.rpc('can_read_club_team_season', { target_club_team_season_id: context.id });
      if (allowed.error || allowed.data !== true) throw new Error('El acceso al equipo y temporada no está autorizado.');
      const [sessions, extras, permission, matchesResult] = await Promise.allSettled([
        loadAgendaSessions(client, context.id), loadAgendaExtras(client, context.id),
        checkAgendaWrite(client, context), refreshMatches.current?.({ shouldApply: () => active }),
      ]);
      if (!active) return;
      const errors = [];
      if (sessions.status === 'rejected') errors.push('No se pudieron cargar las sesiones.');
      if (extras.status === 'rejected') errors.push('Eventos adicionales no disponibles. Comprueba la instalación o los permisos.');
      if (permission.status === 'rejected') errors.push('No se pudieron verificar los permisos de escritura.');
      if (matchesResult.status === 'rejected') errors.push('No se pudieron actualizar los partidos.');
      setSnapshot({ id: context.id, sessions: sessions.value?.sessions || [], realizationVerified: sessions.value?.realizationVerified,
        extras: extras.value || [], extrasReady: extras.status === 'fulfilled', canWrite: permission.value === true,
        matchReady: matchesResult.status === 'fulfilled', errors });
    };
    load().catch(error => { if (active) setSnapshot({ id: context.id, sessions: [], extras: [], errors: [error.message] }); });
    return () => { active = false; };
  }, [client, context, version, membership?.is_active]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') setVersion(v => v + 1); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  const current = snapshot?.id === contextId ? snapshot : null;
  const events = useMemo(() => current ? buildAgendaEvents(current.sessions,
    current.matchReady ? scopeCalendarMatches(matches, contextId) : [], teams, competitions,
    current.extras, current.realizationVerified) : [], [current, matches, teams, competitions, contextId]);
  const microcycles = useMemo(() => agendaMicrocycles(current?.sessions || [], contextId), [current, contextId]);
  const mutate = async (operation, value) => {
    if (readOnly || membership?.is_active !== true || !context || !current?.canWrite || !current.extrasReady) throw new Error('Escritura no disponible.');
    try { await operation(client, context, value); }
    catch (error) { if (error.code === '42501') setVersion(v => v + 1); throw error; }
    if (scope.current === context.id) setVersion(v => v + 1);
  };
  return <AgendaWorkspace key={contextId} context={context} contexts={contexts} onContextChange={setContextId}
    events={events} microcycles={microcycles} crest={teams?.find(t => t.id === context?.team_id)?.crest || crest}
    canWrite={!readOnly && membership?.is_active === true && current?.canWrite === true && context?.status === 'open'}
    extrasReady={current?.extrasReady} loading={contextsLoading || Boolean(context && !current)}
    errors={[contextError, ...(current?.errors || [])].filter(Boolean)} onRefresh={() => {
      if (!context) setContextVersion(v => v + 1);
      else setVersion(v => v + 1);
    }}
    onSave={draft => mutate(saveAgendaEvent, draft)} onDelete={event => mutate(deleteAgendaEvent, event)} {...actions}/>;
}
