import { useEffect, useMemo, useState } from 'react';
import { loadRealSeasonMemoryContexts, loadRealSeasonMemorySnapshot, loadRealTrainingSummary } from './realData.js';
import { buildRealSeasonMemory } from './realModel.js';
import { persistentVideoUrl } from './realMatchLinks.js';
import { seasonMemoryDownloadName } from './downloadName.js';
import { SeasonMemoryChapterCover, SeasonMemoryCover, SeasonMemoryHeader, SeasonMemoryTabs } from './SeasonMemoryNavigation.jsx';
import { loadSeasonMemoryPlayers } from './realRosterData.js';
import SeasonMemoryRoster from './SeasonMemoryRoster.jsx';
import SeasonMemoryPlayers from './SeasonMemoryPlayers.jsx';
import SeasonMemoryCompetitions from './SeasonMemoryCompetitions.jsx';
import SeasonMemoryStandingPanel from './SeasonMemoryStandingPanel.jsx';
import SeasonMemoryTraining from './SeasonMemoryTraining.jsx';
import SeasonMemoryGroupAnalysis from './SeasonMemoryGroupAnalysis.jsx';
import './seasonMemory.css';

const stateMessage = {
  loading: 'Comprobando equipo, temporada y fuentes disponibles…',
  empty: 'No hay registros acreditados todavía.',
  ambiguous: 'No hay equipos y temporadas autorizados para consultar.',
  select: 'Selecciona un CTS autorizado para preparar la memoria.',
  error: 'No se pudieron leer los datos necesarios. Comprueba permisos y vuelve a intentarlo.',
};

async function loadCrest(url) {
  if (!url?.startsWith('/branding/')) return null;
  const response = await fetch(`${import.meta.env.BASE_URL}${url.slice(1)}`);
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return `data:image/png;base64,${btoa(binary)}`;
}

async function loadRivalCrests(cards) {
  const addresses = [...new Set(cards.map((card) => card.opponentCrest).filter(Boolean))];
  const loaded = await Promise.allSettled(addresses.map(async (address) => {
    const local = address.startsWith('/branding/') && !address.includes('..');
    if (!local && !persistentVideoUrl(address)) return null;
    const response = await fetch(local ? `${import.meta.env.BASE_URL}${address.slice(1)}` : address, { signal: AbortSignal.timeout(5000) });
    if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('image/png')) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 500_000) return null;
    let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return [address, `data:image/png;base64,${btoa(binary)}`];
  }));
  return Object.fromEntries(loaded.filter((item) => item.status === 'fulfilled' && item.value).map((item) => item.value));
}

export default function SeasonMemoryPanel({ client, identity, sessionUserId }) {
  const [open, setOpen] = useState(false);
  const [contexts, setContexts] = useState([]);
  const [contextId, setContextId] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [competitionId, setCompetitionId] = useState('all');
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [readAt, setReadAt] = useState(null);
  const [training, setTraining] = useState(null);
  const [trainingError, setTrainingError] = useState('');
  const [rosterData, setRosterData] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [chapter, setChapter] = useState('cover');
  const context = contexts.find((row) => row.id === contextId);
  const role = identity?.membership?.role;
  const allowed = ['owner', 'admin', 'staff'].includes(role) && identity?.membership?.is_active === true;

  useEffect(() => {
    if (!open || !allowed) return undefined;
    let cancelled = false;
    setState('loading'); setError(''); setContexts([]); setContextId(''); setSnapshot(null); setTraining(null); setRosterData(null); setChapter('cover');
    loadRealSeasonMemoryContexts(client, identity.membership).then((rows) => {
      if (cancelled) return;
      setContexts(rows);
      const active = rows.filter((row) => row.active && row.status === 'open');
      const selected = active.length === 1 ? active[0] : rows.length === 1 ? rows[0] : null;
      setContextId(selected?.id || '');
      if (!rows.length) setState('ambiguous');
      else if (!selected) setState('select');
    }).catch((cause) => { if (!cancelled) { setError(cause.message); setState('error'); } });
    return () => { cancelled = true; };
  }, [open, allowed, client, identity?.membership?.club_id, identity?.membership?.role, identity?.membership?.is_active, sessionUserId]);

  useEffect(() => {
    if (!open || !context) return undefined;
    let cancelled = false;
    setSnapshot(null); setTraining(null); setTrainingError(''); setRosterData(null); setRosterError(''); setCompetitionId('all'); setChapter('cover'); setState('loading'); setError('');
    loadSeasonMemoryPlayers(client, context).then((playersData) => {
      if (cancelled) return;
      setRosterData(playersData); setRosterError('');
      return Promise.all([
        loadRealSeasonMemorySnapshot(client, context, { includeIndividual: true, individualOptions: { seasonRange: true, allowedPlayerIds: playersData.historical.map((player) => player.globalPlayerId) } }),
        loadRealTrainingSummary(client, context).catch((cause) => ({ status: 'error', message: cause.message })),
      ]);
    }).then((result) => {
      if (cancelled || !result) return;
      const [data, trainingData] = result;
      setSnapshot(data); setTraining(trainingData); setTrainingError(trainingData.status === 'error' ? trainingData.message : '');
      setReadAt(new Date()); setState('ready');
    }).catch((cause) => { if (!cancelled) { setRosterError(cause.message); setError(cause.message); setState('error'); } });
    return () => { cancelled = true; };
  }, [open, client, contextId]);

  const whole = useMemo(() => context && snapshot ? buildRealSeasonMemory({ context, ...snapshot, includeAllIndividualPlayers: true, now: readAt || new Date() }) : null, [context, snapshot, readAt]);
  const model = useMemo(() => whole && context && snapshot
    ? competitionId === 'all' ? whole : buildRealSeasonMemory({ context, ...snapshot, includeAllIndividualPlayers: true, competitionId, now: readAt || new Date() }) : null,
  [whole, context, snapshot, competitionId, readAt]);
  const canExport = (state === 'ready' || state === 'generationError') && model?.verified > 0 && model?.totals.played > 0;

  async function exportPdf() {
    if (!canExport || !context) return;
    setState('generating'); setError('');
    try {
      const membershipResponse = await client.rpc('current_membership');
      const currentMembership = membershipResponse?.data;
      if (membershipResponse?.error || !Array.isArray(currentMembership) || currentMembership.length !== 1
        || currentMembership[0].user_id !== sessionUserId || currentMembership[0].club_id !== context.clubId
        || currentMembership[0].is_active !== true || !['owner', 'admin', 'staff'].includes(currentMembership[0].role)) {
        throw new Error('El acceso del cuerpo técnico ya no está acreditado.');
      }
      const freshContexts = await loadRealSeasonMemoryContexts(client, currentMembership[0]);
      const freshContext = freshContexts.find((item) => item.id === context.id);
      if (!freshContext || ['clubId', 'teamId', 'teamName', 'seasonId', 'seasonLabel', 'startsOn', 'endsOn', 'displayName'].some((key) => freshContext[key] !== context[key])) throw new Error('El equipo o la temporada cambió desde la lectura previa.');
      const fresh = await loadRealSeasonMemorySnapshot(client, freshContext, { includeIndividual: true, includePerformance: true });
      const next = buildRealSeasonMemory({ context: freshContext, ...fresh, includeAllIndividualPlayers: false, competitionId, now: new Date() });
      if (!next.verified || !next.totals.played) throw new Error('No hay partidos disputados acreditados para el informe anterior.');
      const crestDataUrl = await loadCrest(freshContext.crest); const rivalCrests = await loadRivalCrests(next.matchCards);
      const { createRealSeasonMemoryPdf } = await import('./realPdf.js'); const pdf = createRealSeasonMemoryPdf({ model: next, crestDataUrl, rivalCrests });
      const blob = new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = seasonMemoryDownloadName(next); document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setSnapshot(fresh); setReadAt(next.generatedAt); setState('ready');
    } catch (cause) { setError(cause?.message || 'No se pudo generar el PDF.'); setState('generationError'); }
  }

  if (!allowed || !sessionUserId) return null;
  const unavailable = (label) => <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">{label}</div>;
  const metric = (label, value, available) => {
    const displayLabel = label === 'Jugadores históricos' ? 'Total de jugadores de la temporada' : label;
    const resolved = label === 'Jugadores activos' && rosterData ? rosterData.active.length : label === 'Jugadores históricos' && rosterData ? rosterData.historical.length : value;
    const resolvedAvailable = label === 'Jugadores activos' || label === 'Jugadores históricos' ? Boolean(rosterData) : available;
    return <div className="rounded-xl border border-white/[0.08] bg-white/[0.035] p-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">{displayLabel}</p><p className="mt-1 text-2xl font-black text-white">{resolvedAvailable ? resolved : '—'}</p>{!resolvedAvailable ? <p className="mt-1 text-[10px] text-slate-500">Pendiente de integración</p> : null}</div>;
  };
  const chapterContent = chapter === 'cover' ? <SeasonMemoryCover context={context} updatedAt={readAt} /> : chapter === 'summary' ? <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0b1220] p-5 text-white"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-caudal-electric">Resumen general</p><h3 className="mt-1 text-2xl font-black">La temporada en cifras</h3></div>{state !== 'ready' ? unavailable(stateMessage[state] || 'Selecciona un CTS para cargar los datos.') : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{metric('Jugadores activos', null, false)}{metric('Jugadores históricos', null, false)}{metric('Microciclos', training?.status === 'ready' ? training.microcycles : null, training?.status === 'ready')}{metric('Sesiones realizadas', training?.status === 'ready' ? training.realizedCount : null, training?.status === 'ready')}{metric('Tiempo de entrenamiento', training?.status === 'ready' ? `${training.minutes} min` : null, training?.status === 'ready')}{metric('Partidos disputados', model?.totals.played || 0, Boolean(model))}{metric('Competiciones', model?.competitions.length || 0, Boolean(model))}{metric('Victorias / Empates / Derrotas', model ? `${model.totals.wins} / ${model.totals.draws} / ${model.totals.losses}` : null, Boolean(model))}{metric('Goles a favor / en contra', model ? `${model.totals.goalsFor} / ${model.totals.goalsAgainst}` : null, Boolean(model))}</div>}{trainingError ? <p role="alert" className="text-xs text-amber-200">No se pudieron leer las sesiones: {trainingError}</p> : null}{model?.excluded?.unlinked ? <p className="text-xs text-amber-200">{model.excluded.unlinked} partido(s) siguen fuera porque no tienen vínculo CTS. No se han asignado automáticamente.</p> : null}</section> : <div className="space-y-3"><SeasonMemoryChapterCover number={chapter === 'competitions' ? '03' : chapter === 'sessions' ? '04' : '05'} title={chapter === 'competitions' ? 'COMPETICIONES' : chapter === 'sessions' ? 'SESIONES DE ENTRENAMIENTO' : 'ANÁLISIS GRUPAL'} description="Capítulo preparado para la memoria completa." />{chapter === 'sessions' && training?.status === 'ready' ? <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">{training.realizedCount} sesiones realizadas · {training.minutes} minutos contabilizados. Las fichas completas se integrarán reutilizando la exportación de Sesiones.</div> : null}{chapter === 'competitions' && model?.verified > 0 ? <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">{model.verified} partidos acreditados en {model.competitions.length} competición(es). El detalle completo se mantiene en el informe estadístico actual.</div> : null}{chapter === 'group' ? unavailable('Capítulo pendiente de integración. Se reutilizará el motor existente de Análisis Grupal.') : null}</div>;
  const renderedChapter = chapter === 'roster' ? <SeasonMemoryRoster players={rosterData?.active || []} error={rosterError} /> : chapter === 'players' ? <SeasonMemoryPlayers players={rosterData?.historical || []} trainingRows={rosterData?.trainingRows || []} individual={model?.individual} error={rosterError} /> : chapter === 'competitions' ? <SeasonMemoryCompetitions model={model} client={client} context={context} sessionUserId={sessionUserId} sessionMembershipId={identity?.membership?.id} /> : chapter === 'sessions' ? <SeasonMemoryTraining client={client} context={context} training={training} /> : chapter === 'group' ? <SeasonMemoryGroupAnalysis client={client} context={context} model={model} /> : chapterContent;

  return <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0b1220] p-4 text-white"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-black uppercase tracking-[0.12em]">Memoria de Temporada</h2><p className="mt-1 text-xs text-slate-400">Dossier navegable del CTS seleccionado</p></div><button type="button" onClick={() => setOpen((value) => !value)} className="rounded-xl border border-caudal-electric/40 bg-caudal-electric/10 px-4 py-2 text-xs font-bold text-caudal-electric hover:bg-caudal-electric/20">{open ? 'Cerrar Memoria' : 'Abrir Memoria'}</button></div>{open ? <div className="space-y-3"><div className="flex flex-wrap items-end gap-3"><label className="min-w-[220px] flex-1 text-xs text-slate-300">Equipo y temporada (CTS)<select className="mt-1 w-full rounded-lg border border-white/20 bg-[#111c2b] p-2 text-white" value={contextId} onChange={(event) => setContextId(event.target.value)}><option value="">Selecciona un CTS</option>{contexts.map((item) => <option key={item.id} value={item.id}>{item.displayName} · {item.seasonLabel}{item.status === 'closed' ? ' · Cerrada' : ''}</option>)}</select></label>{context && model ? <label className="min-w-[220px] flex-1 text-xs text-slate-300">Competición del informe anterior<select className="mt-1 w-full rounded-lg border border-white/20 bg-[#111c2b] p-2 text-white" value={competitionId} onChange={(event) => setCompetitionId(event.target.value)} disabled={!whole?.competitions.length}><option value="all">Todas las competiciones</option>{(whole?.competitions || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}</div>{state === 'loading' || state === 'error' || state === 'ambiguous' || state === 'select' ? <p role="status" className="text-xs text-slate-300">{state === 'error' ? error : stateMessage[state]}</p> : null}{context ? <><SeasonMemoryHeader context={context} updatedAt={readAt} onExport={exportPdf} exportDisabled={!canExport} exportLabel={state === 'generating' ? 'Generando…' : 'Exportar informe de partidos'} /><SeasonMemoryTabs active={chapter} onChange={setChapter} />{renderedChapter}</> : null}{state === 'ready' && !model ? unavailable('No hay datos verificables para el CTS seleccionado.') : null}{state === 'ready' && model?.verified === 0 && !training?.realizedCount ? <p className="text-xs text-slate-400">Este CTS todavía no tiene partidos ni entrenamientos realizados. La Memoria está disponible y se actualizará automáticamente cuando existan registros.</p> : null}{error && state === 'generationError' ? <p role="alert" className="text-xs text-red-200">Error de generación. {error}</p> : null}</div> : null}</section>;
}
