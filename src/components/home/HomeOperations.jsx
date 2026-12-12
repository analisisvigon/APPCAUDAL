import { useEffect, useRef, useState } from 'react';
import { loadHomeOperations } from '../../data/homeOperationsStore.js';
import { createAuthenticatedDataLoadCoordinator } from '../../utils/authenticatedDataLoad.js';
import { getLocalSessionDateKey } from '../../utils/playerSessionAvailability.js';
import { getMatchStatus } from '../../utils/matchStatus.js';

const card = 'min-w-0 rounded-[1.35rem] border border-white/10 bg-[#0b1424] p-4 sm:p-5';
const button = 'rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-sm font-bold text-white hover:bg-white/10';
const primary = 'rounded-xl bg-caudal-electric px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-white';
const iconPaths = {
  session: 'M3 5h18v14H3z M12 5v14 M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  match: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 9l3 2-1 4h-4l-1-4z',
  task: 'M6 3h8l4 4v14H6z M9 12h6 M9 16h6 M14 3v4h4',
};

export function homeMatchActivity(matches, now = new Date()) {
  const since = now.getTime() - 7 * 86400000;
  return matches.flatMap((match) => {
    const status = getMatchStatus(match, now);
    const timestamp = status === 'played' ? `${match.date}T${match.time || '00:00'}` : match.createdAt;
    const date = new Date(timestamp).getTime();
    if (!['played', 'scheduled'].includes(status) || !(date >= since && date <= now.getTime())) return [];
    return [{ id: `match-${match.id}`, kind: 'match', type: status === 'played' ? 'Partido disputado' : 'Partido programado',
      label: match.opponent, timestamp, match }];
  });
}

const readableDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
const sessionLabel = (session) => `${readableDate(session.session_date)}${session.starts_at ? ` · ${session.starts_at.slice(0, 5)}` : ''}`;

export default function HomeOperations({ client, context, userId, ...view }) {
  const [snapshot, setSnapshot] = useState(null);
  const coordinator = useRef(createAuthenticatedDataLoadCoordinator());
  const scope = context?.id && userId ? `${userId}:${context.id}:${context.seasonStatus}` : '';
  const { id, clubId, teamId, seasonStatus } = context || {};
  useEffect(() => {
    const loader = coordinator.current;
    if (!scope) return undefined;
    const fetchData = async ({ isCurrent }) => {
      if (!isCurrent()) return;
      try {
        const data = await loadHomeOperations(client, { id, clubId, teamId, seasonStatus });
        if (isCurrent()) setSnapshot({ scope, data });
      } catch {
        if (isCurrent()) setSnapshot((previous) => ({ scope, data: previous?.scope === scope ? previous.data : null, error: true }));
      }
    };
    loader.start(scope, fetchData);
    const refresh = () => loader.refresh(scope, fetchData, 30000);
    window.addEventListener('focus', refresh);
    return () => { window.removeEventListener('focus', refresh); loader.invalidate(); };
  }, [scope, id, clubId, teamId, seasonStatus, client]);

  return <HomeOperationsView {...view} current={snapshot?.scope === scope ? snapshot : null}
    loading={Boolean(scope && snapshot?.scope !== scope)} seasonStatus={seasonStatus} />;
}

export function HomeOperationsView({ current, loading, seasonStatus, matches, matchCard, leagueCard, quickLinks,
  onSession, onSessions, onMatch, onTasks, onCalendar, onMicrocycles, onCreateSession, onCreateMatch }) {
  const data = current?.data;
  const next = data?.next;
  const canCreate = seasonStatus === 'open';
  const actions = [
    ['Crear sesión', canCreate && onCreateSession], ['Calendario', onCalendar], ['Microciclos', onMicrocycles], ['Programar partido', canCreate && onCreateMatch],
  ];
  const events = [...(data?.events || []), ...homeMatchActivity(matches)].sort((a, b) =>
    Date.parse(b.timestamp) - Date.parse(a.timestamp) || a.id.localeCompare(b.id)).slice(0, 5);
  return <>
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {matchCard || (next ? <section className={`${card} border-caudal-electric/25`}>
        <p className="text-xs font-bold uppercase tracking-wider text-caudal-electric">Próximo entrenamiento</p>
        <h3 className="mt-1 text-2xl font-black text-white">{next.session_number ? `Sesión ${next.session_number}` : 'Entrenamiento'}</h3>
        <p className="mt-1 text-sm font-semibold text-slate-200">{sessionLabel(next)}{next.mc_number != null ? ` · MC ${next.mc_number}` : ''}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
          {next.minutes != null && <span>{next.minutes} min previstos</span>}
          {next.tasks != null && <span>Tareas planificadas · {next.tasks}</span>}
          {next.available != null && <span>Disponibles registrados · {next.available}</span>}
        </div>
        {onSession && <button className={`${primary} mt-4`} type="button" onClick={() => onSession(next.id)}>Preparar entrenamiento</button>}
      </section> : <section className={card}>
        <h3 className="text-lg font-black text-white">{seasonStatus === 'closed' ? 'Resumen de temporada' : 'Planificación del equipo'}</h3>
        <div className="mt-2 flex flex-wrap gap-2">{actions.filter(([, fn]) => fn).map(([label, fn]) =>
          <button key={label} type="button" className={button} onClick={fn}>{label}</button>)}</div>
      </section>)}
      {leagueCard || <section className={card}>
        <h3 className="text-base font-black text-white">Seguimiento de entrenamientos</h3>
        {current?.error && <p role="status" className="mt-2 text-sm text-amber-200">No se pudieron actualizar los datos de entrenamiento.</p>}
        {loading && <p role="status" className="mt-2 text-sm text-slate-400">Cargando entrenamientos…</p>}
        {data && (data.realizedCount > 0 || data.cycle?.count > 0 || next) ? <dl className="mt-2 space-y-1.5 text-sm text-slate-300">
          {data.realizedCount != null && <div><dt className="inline">Sesiones realizadas</dt> · <dd className="inline font-bold text-white">{data.realizedCount}</dd></div>}
          {data.cycle && <div><dt className="inline">MC {data.microcycle}</dt> · <dd className="inline">{data.cycle.count} realizadas{data.cycle.minutes != null ? ` · ${data.cycle.minutes} min de sesiones realizadas` : ''}</dd></div>}
          {next && <div><dt className="inline">Próxima sesión</dt> · <dd className="inline">{sessionLabel(next)}</dd></div>}
        </dl> : data && <p className="mt-2 text-sm text-slate-400">Todavía no hay entrenamientos realizados ni próximos.</p>}
        {onSessions && <button className={`${button} mt-3`} type="button" onClick={onSessions}>Ver sesiones</button>}
      </section>}
    </div>
    {leagueCard && current?.error && <p role="status" className="text-sm text-amber-200">No se pudieron actualizar los datos de entrenamiento.</p>}
    {quickLinks}
    <section className={card}>
      <h3 className="text-base font-black text-white">Actividad reciente</h3>
      {events.length ? <ul className="mt-2 divide-y divide-white/10">{events.map((event) => {
        const action = event.kind === 'session' ? onSession && (() => onSession(event.entityId))
          : event.kind === 'match' ? onMatch && (() => onMatch(event.match)) : onTasks;
        const date = new Date(event.timestamp);
        const copy = <><svg className="h-5 w-5 shrink-0 text-caudal-electric" viewBox="0 0 24 24" stroke="currentColor" fill="none" aria-hidden="true"><path d={iconPaths[event.kind]} /></svg>
          <span className="min-w-0 flex-1 text-left"><strong className="block text-sm text-white">{event.type}</strong><span className="break-words text-sm text-slate-300">{event.label}</span></span>
          <time className="shrink-0 text-xs text-slate-400" dateTime={event.timestamp}>{readableDate(getLocalSessionDateKey(date))}</time></>;
        return <li key={event.id}>{action ? <button className="flex w-full items-center gap-3 rounded-lg px-1 py-2 hover:bg-white/5" type="button" onClick={action}>{copy}</button>
          : <div className="flex items-center gap-3 px-1 py-2">{copy}</div>}</li>;
      })}</ul> : <p className="mt-2 text-sm text-slate-400">{current?.error ? 'Actividad de entrenamiento no disponible.' : loading ? 'Cargando actividad…' : 'Sin actividad en los últimos siete días.'}</p>}
      {data?.tasksUnavailable && <p className="mt-2 text-xs text-slate-400">Actividad de Biblioteca no disponible.</p>}
    </section>
  </>;
}
