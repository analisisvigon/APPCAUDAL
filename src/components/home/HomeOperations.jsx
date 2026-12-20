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
  calendar: 'M4 6h16v15H4z M4 10h16 M8 3v6 M16 3v6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 7v5l3 2',
  squad: 'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6 M3 20v-2a6 6 0 0 1 12 0v2 M16 5a3 3 0 0 1 0 6 M17 14a5 5 0 0 1 4 5v1',
  load: 'M2 12h5l3-7 4 14 3-7h5',
  analysis: 'M4 4v16h16 M8 16v-4 M12 16V9 M16 16V6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
};

const Icon = ({ name, className = 'h-4 w-4' }) => <svg className={`${className} shrink-0`} viewBox="0 0 24 24"
  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={iconPaths[name]} /></svg>;

export function homeTeamCategory(club, team, fallback = '') {
  const escape = club.trim().split(/\s+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const category = team?.trim().replace(new RegExp(`^${escape}(?=$|[\\s·–—-])[\\s·–—-]*`, 'iu'), '').trim();
  return category || fallback;
}

export function HomeQuickLinks({ players, played, onNavigate, destinations }) {
  const links = [
    ['Plantilla', 'Plantilla', 'squad', players != null ? `${players} jugadores` : 'Jugadores'],
    ['Calendario', 'Calendario', 'calendar', 'Agenda del equipo'],
    ['Sesiones', 'Sesiones', 'session', 'Plan de entrenamiento'],
    ['Competición', 'Partidos', 'match', 'Partidos'],
    ['Rendimiento', 'Rendimiento', 'load', 'Wellness y carga'],
    ['Análisis Grupal', 'Análisis Grupal', 'analysis', played > 0 ? `${played} partidos analizados` : 'Indicadores del equipo'],
  ];
  return <section aria-label="Accesos rápidos" className="home-quick-links grid gap-2">{links.map(([title, tab, icon, copy]) => {
    const disabled = Boolean(destinations && !destinations.includes(tab));
    return <button key={tab} type="button" disabled={disabled} onClick={() => onNavigate(tab)}
      className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left hover:bg-white/10 disabled:opacity-50">
      <Icon name={icon} className="h-5 w-5 text-caudal-electric" /><strong className="mt-1 block text-sm text-white">{title}</strong>
      <span className="block text-xs text-slate-400">{disabled ? 'Sin acceso en este espacio' : copy}</span>
    </button>;
  })}</section>;
}

function Metric({ label, value, featured = false }) {
  return <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.035] px-2.5 py-2">
    <dt className="text-xs leading-tight text-slate-400">{label}</dt>
    <dd className={`mt-1 break-words font-black leading-tight text-white ${featured ? 'text-3xl' : typeof value === 'number' ? 'text-xl' : 'text-sm'}`}>{value ?? '—'}</dd>
  </div>;
}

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

export function homeMatchCountdown(date, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '';
  const days = Math.round((Date.parse(date) - Date.parse(getLocalSessionDateKey(now))) / 86400000);
  return days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : days > 1 ? `En ${days} días` : '';
}

export function HomeNextMatchCard({ match, ownName, ownCrest, opponentCrest, competition, Logo, onOpen, actionLabel = 'Abrir PRE' }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const clean = value => String(value ?? '').trim();
  const own = { name: ownName, crest: ownCrest };
  const opponent = { name: match.opponent, crest: opponentCrest || match.opponentCrest };
  const local = match.isHome === true ? own : match.isHome === false ? opponent : { name: match.homeTeam };
  const visitor = match.isHome === true ? opponent : match.isHome === false ? own : { name: match.awayTeam };
  const countdown = homeMatchCountdown(match.date, now);
  const round = clean(match.round);
  const details = [clean(competition), round && (/^\d+$/.test(round) ? `Jornada ${round}` : round), clean(match.stadium),
    match.isHome == null ? '' : match.isHome ? 'Nuestro equipo · Local' : 'Nuestro equipo · Visitante'].filter(value => value && value !== '-');
  const renderTeam = (team, side) => <div className="flex min-w-0 flex-col items-center gap-2 text-center">
    <Logo src={team.crest} teamName={team.name || side} size="match-preview" />
    <h3 className="max-w-full break-words text-base font-black leading-tight text-white [overflow-wrap:anywhere] sm:text-xl">{team.name || side}</h3>
  </div>;
  return <section aria-label="Próximo partido" className="flex min-w-0 flex-col justify-between gap-3 rounded-[1.35rem] border border-caudal-electric/25 bg-[#091428] p-4 sm:p-5">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xs font-black uppercase tracking-wider text-caudal-electric">Próximo partido</h2>
      {countdown && <span className="rounded-full border border-caudal-electric/30 bg-caudal-electric/10 px-2.5 py-1 text-xs font-bold text-caudal-electric">{countdown}</span>}
    </header>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] items-center gap-2 sm:gap-4">
      {renderTeam(local, 'Local')}
      <div className="flex min-w-0 flex-col items-center gap-1 text-center">
        <strong className="text-xl font-black tracking-tight text-slate-400 sm:text-3xl">VS</strong>
        {match.date && <time dateTime={match.date} className="text-xs font-bold text-slate-200 sm:text-sm">{readableDate(match.date)}</time>}
        {match.time && <span className="text-base font-black text-white sm:text-xl">{match.time.slice(0, 5)}</span>}
      </div>
      {renderTeam(visitor, 'Visitante')}
    </div>
    <footer className="flex flex-wrap items-end justify-end gap-3 border-t border-white/10 pt-3">
      {details.length > 0 && <div className="mr-auto flex min-w-0 flex-1 basis-40 flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-slate-300 [overflow-wrap:anywhere]">{details.map((detail, index) => <span key={index}>{detail}</span>)}</div>}
      <button type="button" className={primary} onClick={onOpen}>{actionLabel}</button>
    </footer>
  </section>;
}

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
  onSession, onSessions, onMatch, onTasks, onCalendar, onMicrocycles, onMicrocycle, onCreateSession, onCreateMatch, directMatch = true }) {
  const data = current?.data;
  const next = data?.next;
  const canCreate = seasonStatus === 'open';
  const actions = [
    ['Crear sesión', canCreate && onCreateSession], ['Calendario', onCalendar], ['Microciclos', onMicrocycles], ['Programar partido', canCreate && onCreateMatch],
  ];
  const events = [...(data?.events || []), ...homeMatchActivity(matches)].sort((a, b) =>
    Date.parse(b.timestamp) - Date.parse(a.timestamp) || a.id.localeCompare(b.id)).slice(0, 5);
  return <>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {matchCard || (next ? <section className={`${card} border-caudal-electric/25`}>
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-caudal-electric"><Icon name="session" />Próximo entrenamiento</p>
        <h3 className="mt-1 text-2xl font-black text-white">{next.session_number ? `Sesión ${next.session_number}` : 'Entrenamiento'}</h3>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
          <span className="inline-flex items-center gap-1.5"><Icon name="calendar" />{readableDate(next.session_date)}</span>
          {next.starts_at && <span className="inline-flex items-center gap-1.5"><Icon name="clock" />{next.starts_at.slice(0, 5)}</span>}
          {next.minutes != null && <span>{next.minutes} min previstos</span>}
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
          <Metric label="Microciclo" value={next.mc_number} />
          <Metric label="Tareas planificadas" value={next.tasks} />
          <Metric label="Disponibles registrados" value={next.available ?? 'Pendiente de registrar'} />
        </dl>
        {onSession && <button className={`${primary} mt-3 inline-flex items-center gap-2`} type="button" onClick={() => onSession(next.id)}>Preparar entrenamiento <Icon name="arrow" /></button>}
      </section> : <section className={card}>
        <h3 className="text-lg font-black text-white">{seasonStatus === 'closed' ? 'Resumen de temporada' : 'Planificación del equipo'}</h3>
        <div className="mt-2 flex flex-wrap gap-2">{actions.filter(([, fn]) => fn).map(([label, fn]) =>
          <button key={label} type="button" className={button} onClick={fn}>{label}</button>)}</div>
      </section>)}
      {leagueCard || <section className={card}>
        <h3 className="text-base font-black text-white">Seguimiento de entrenamientos</h3>
        {current?.error && <p role="status" className="mt-2 text-sm text-amber-200">No se pudieron actualizar los datos de entrenamiento.</p>}
        {loading && <p role="status" className="mt-2 text-sm text-slate-400">Cargando entrenamientos…</p>}
        {data && (data.realizedCount > 0 || data.microcycle != null || next) ? <dl className="mt-3 grid grid-cols-2 gap-2">
          <Metric label="Realizadas esta temporada" value={data.realizedCount} featured />
          <Metric label="Microciclo actual" value={data.microcycle} />
          <Metric label="Realizadas en el MC" value={data.cycle?.count} />
          <Metric label="Minutos del MC" value={data.cycle?.minutes} />
        </dl> : data && <p className="mt-2 text-sm text-slate-400">Todavía no hay entrenamientos realizados ni próximos.</p>}
        {onMicrocycle && data?.microcycleDate ? <button className={`${button} mt-3`} type="button"
          onClick={() => onMicrocycle(data.microcycleDate)}>Ver semana del MC {data.microcycle}</button>
          : onSessions && <button className={`${button} mt-3`} type="button" onClick={onSessions}>Ver sesiones</button>}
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
        const color = event.type === 'Sesión realizada' ? 'text-emerald-300 bg-emerald-300/10'
          : event.kind === 'session' ? 'text-sky-300 bg-sky-300/10'
            : event.kind === 'task' ? 'text-amber-300 bg-amber-300/10' : 'text-slate-300 bg-white/5';
        const direct = action && ((event.kind === 'session' && event.entityId) || (event.kind === 'match' && directMatch));
        const copy = <><span className={`rounded-lg p-1.5 ${color}`}><Icon name={event.kind} /></span>
          <span className="min-w-0 flex-1 text-left"><strong className="block break-words text-sm leading-tight text-white">{event.label || event.type}</strong><span className="block text-xs text-slate-400">{event.type}</span></span>
          <time className="shrink-0 text-right text-xs text-slate-400" dateTime={event.timestamp}>{readableDate(getLocalSessionDateKey(date))}</time>
          <span className="w-4 shrink-0 text-slate-400">{direct && <Icon name="arrow" />}</span></>;
        return <li key={event.id}>{action ? <button className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-white/5" type="button" onClick={action}>{copy}</button>
          : <div className="flex items-center gap-2 px-1 py-1.5">{copy}</div>}</li>;
      })}</ul> : <p className="mt-2 text-sm text-slate-400">{current?.error ? 'Actividad de entrenamiento no disponible.' : loading ? 'Cargando actividad…' : 'Sin actividad en los últimos siete días.'}</p>}
      {data?.tasksUnavailable && <p className="mt-2 text-xs text-slate-400">Actividad de Biblioteca no disponible.</p>}
    </section>
  </>;
}
