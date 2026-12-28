import { useEffect, useMemo, useRef, useState } from 'react';
import { loadRealSeasonMemoryContexts, loadRealSeasonMemorySnapshot, loadRealTrainingSummary } from './realData.js';
import { buildRealSeasonMemory } from './realModel.js';
import { persistentVideoUrl } from './realMatchLinks.js';
import { seasonMemoryDownloadName } from './downloadName.js';
import { SeasonMemoryChapterCover, SeasonMemoryCover, SeasonMemoryHeader, SeasonMemorySummaryDashboard as SeasonMemorySummaryDocument, SeasonMemoryTabs } from './SeasonMemoryNavigation.jsx';
import { loadSeasonMemoryPlayers } from './realRosterData.js';
import SeasonMemoryRoster from './SeasonMemoryRoster.jsx';
import SeasonMemoryPlayers from './SeasonMemoryPlayers.jsx';
import SeasonMemoryCompetitions from './SeasonMemoryCompetitions.jsx';
import SeasonMemoryTraining from './SeasonMemoryTraining.jsx';
import SeasonMemoryGroupAnalysis from './SeasonMemoryGroupAnalysis.jsx';
import { formatTrainingDuration } from './seasonMemoryTrainingUtils.js';
import { addSeasonMemoryPageNumbers, composeSeasonMemoryPdf, composeSeasonMemoryPdfSelected, resolveSeasonMemoryPlayerImages } from './seasonMemoryComposer.js';
import { fillSeasonMemoryTrainingPages, seasonMemoryTrainingCards } from './seasonMemoryTrainingPdf.jsx';
import { loadSeasonMemoryTrainingPrintData } from './seasonMemoryTrainingPrintData.js';
import './seasonMemory.css';

const stateMessage = { loading: 'Comprobando equipo, temporada y fuentes disponibles…', empty: 'No hay registros acreditados todavía.', ambiguous: 'No hay equipos y temporadas autorizados para consultar.', select: 'Selecciona un CTS autorizado para preparar la memoria.', error: 'No se pudieron leer los datos necesarios. Comprueba permisos y vuelve a intentarlo.' };
const chapterMeta = { roster: ['01', 'Plantilla', 'Composición e identidad del equipo.'], players: ['02', 'Jugadores', 'Seguimiento y participación individual.'], competitions: ['03', 'Competiciones', 'Resultados, clasificaciones y partidos.'], sessions: ['04', 'Sesiones de entrenamiento', 'Cuaderno histórico y microciclos.'], group: ['05', 'Análisis grupal', 'Balance metodológico y competitivo.'] };

async function loadCrest(url) { if (!url?.startsWith('/branding/')) return null; const response = await fetch(`${import.meta.env.BASE_URL}${url.slice(1)}`); if (!response.ok) return null; const bytes = new Uint8Array(await response.arrayBuffer()); let binary = ''; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return `data:image/png;base64,${btoa(binary)}`; }
async function loadRivalCrests(cards) { const addresses = [...new Set(cards.map((card) => card.opponentCrest).filter(Boolean))]; const loaded = await Promise.allSettled(addresses.map(async (address) => { const local = address.startsWith('/branding/') && !address.includes('..'); if (!local && !persistentVideoUrl(address)) return null; const response = await fetch(local ? `${import.meta.env.BASE_URL}${address.slice(1)}` : address, { signal: AbortSignal.timeout(5000) }); if (!response.ok || !response.headers.get('content-type')?.toLowerCase().includes('image/png')) return null; const bytes = new Uint8Array(await response.arrayBuffer()); if (bytes.length > 500000) return null; let binary = ''; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return [address, `data:image/png;base64,${btoa(binary)}`]; })); return Object.fromEntries(loaded.filter((item) => item.status === 'fulfilled' && item.value).map((item) => item.value)); }

export default function SeasonMemoryPanel({ client, identity, sessionUserId, leagueLogoUrl = '' }) {
  const [open, setOpen] = useState(false); const [contexts, setContexts] = useState([]); const [contextId, setContextId] = useState(''); const [snapshot, setSnapshot] = useState(null); const [competitionId, setCompetitionId] = useState('all'); const [state, setState] = useState('idle'); const [error, setError] = useState(''); const [readAt, setReadAt] = useState(null); const [training, setTraining] = useState(null); const [trainingError, setTrainingError] = useState(''); const [rosterData, setRosterData] = useState(null); const [rosterError, setRosterError] = useState(''); const [chapter, setChapter] = useState('cover');
  const exportRunRef = useRef(null); const mountedRef = useRef(true);
  const exportTimingRef = useRef(0);
  const [exportProgress, setExportProgress] = useState(null);
  const context = contexts.find((row) => row.id === contextId); const role = identity?.membership?.role; const allowed = ['owner', 'admin', 'staff'].includes(role) && identity?.membership?.is_active === true;
  const contextFingerprint = (value) => ['id', 'clubId', 'teamId', 'teamName', 'seasonId', 'seasonLabel', 'startsOn', 'endsOn', 'displayName'].map((key) => `${key}:${value?.[key] ?? ''}`).join('|');
  const reportExportProgress = (progress) => { setExportProgress(progress); if (import.meta.env.DEV && progress) { if (progress.phase === 'preparing') exportTimingRef.current = performance.now(); const elapsed = exportTimingRef.current ? Math.round(performance.now() - exportTimingRef.current) : 0; console.debug('[season-memory] export', progress.phase, progress.current ?? 'indeterminate', progress.total ?? 'indeterminate', `${elapsed}ms`); } if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('season-memory-export-progress', { detail: progress })); };
  const beginExport = () => { exportRunRef.current?.controller.abort(); const run = { controller: new AbortController(), fingerprint: contextFingerprint(context), contextId: context?.id }; exportRunRef.current = run; reportExportProgress({ phase: 'preparing', label: 'Preparando datos', current: 0, total: null }); return run; };
  const cancelExport = () => {
    if (!exportRunRef.current) return;
    exportRunRef.current.controller.abort();
    exportRunRef.current = null;
    reportExportProgress(null);
    setState('ready');
  };
  const assertRunActive = (run) => { if (!mountedRef.current || exportRunRef.current !== run || run.controller.signal.aborted) throw new Error('La exportación se canceló porque cambió el contexto o la pantalla.'); };
  const revalidateExport = async (run, expectedContext) => { assertRunActive(run); const response = await client.rpc('current_membership'); const membership = response?.data; if (response?.error || !Array.isArray(membership) || membership.length !== 1 || membership[0].user_id !== sessionUserId || membership[0].is_active !== true || !['owner', 'admin', 'staff'].includes(membership[0].role)) throw new Error('El acceso del cuerpo técnico ya no está acreditado.'); const freshContexts = await loadRealSeasonMemoryContexts(client, membership[0]); const freshContext = freshContexts.find((item) => item.id === expectedContext.id); if (!freshContext || contextFingerprint(freshContext) !== contextFingerprint(expectedContext)) throw new Error('El equipo o la temporada cambió durante la exportación.'); assertRunActive(run); return freshContext; };
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; exportRunRef.current?.controller.abort(); exportRunRef.current = null; };
  }, []);
  useEffect(() => {
    if (!open || exportRunRef.current?.contextId !== contextId) {
      exportRunRef.current?.controller.abort();
      exportRunRef.current = null;
      setExportProgress(null);
    }
  }, [open, contextId, sessionUserId]);
  useEffect(() => { if (!open || !allowed) return undefined; let cancelled = false; setState('loading'); setError(''); setContexts([]); setContextId(''); setSnapshot(null); setTraining(null); setRosterData(null); setChapter('cover'); loadRealSeasonMemoryContexts(client, identity.membership).then((rows) => { if (cancelled) return; setContexts(rows); const active = rows.filter((row) => row.active && row.status === 'open'); const selected = active.length === 1 ? active[0] : rows.length === 1 ? rows[0] : null; setContextId(selected?.id || ''); if (!rows.length) setState('ambiguous'); else if (!selected) setState('select'); }).catch((cause) => { if (!cancelled) { setError(cause.message); setState('error'); } }); return () => { cancelled = true; }; }, [open, allowed, client, identity?.membership?.club_id, identity?.membership?.role, identity?.membership?.is_active, sessionUserId]);
  useEffect(() => { if (!open || !context) return undefined; let cancelled = false; setSnapshot(null); setTraining(null); setTrainingError(''); setRosterData(null); setRosterError(''); setCompetitionId('all'); setChapter('cover'); setState('loading'); setError(''); loadSeasonMemoryPlayers(client, context).then((playersData) => { if (cancelled) return; setRosterData(playersData); setRosterError(''); return Promise.all([loadRealSeasonMemorySnapshot(client, context, { includeIndividual: true, individualOptions: { seasonRange: true, allowedPlayerIds: playersData.historical.map((player) => player.globalPlayerId) } }), loadRealTrainingSummary(client, context).catch((cause) => ({ status: 'error', message: cause.message }))]); }).then((result) => { if (cancelled || !result) return; const [data, trainingData] = result; setSnapshot(data); setTraining(trainingData); setTrainingError(trainingData.status === 'error' ? trainingData.message : ''); setReadAt(new Date()); setState('ready'); }).catch((cause) => { if (!cancelled) { setRosterError(cause.message); setError(cause.message); setState('error'); } }); return () => { cancelled = true; }; }, [open, client, contextId]);
  useEffect(() => { const handler = () => cancelExport(); window.addEventListener('season-memory-export-cancel', handler); return () => window.removeEventListener('season-memory-export-cancel', handler); }, []);
  const whole = useMemo(() => context && snapshot ? buildRealSeasonMemory({ context, ...snapshot, includeAllIndividualPlayers: true, now: readAt || new Date() }) : null, [context, snapshot, readAt]);
  useEffect(() => {
    if (!whole || !snapshot) return;
    console.info('[Memoria] Acreditaci?n', { cts: context.id, receivedMatches: snapshot.matches.length,
      players: snapshot.individual?.players?.length || 0, excluded: whole.excluded,
      matches: whole.matchDiagnostics, sourceErrors: snapshot.sourceErrors || [] });
  }, [whole, snapshot, context]);
  const model = useMemo(() => whole && context && snapshot ? (competitionId === 'all' ? whole : buildRealSeasonMemory({ context, ...snapshot, includeAllIndividualPlayers: true, competitionId, now: readAt || new Date() })) : null, [whole, context, snapshot, competitionId, readAt]);
  const canRetryExport = open && Boolean(context) && (state === 'ready' || state === 'generationError');
  const canExport = canRetryExport && model?.verified > 0 && model?.totals.played > 0;
  async function exportPdf() { if (!canExport || !context) return; setState('generating'); setError(''); try { const membershipResponse = await client.rpc('current_membership'); const currentMembership = membershipResponse?.data; if (membershipResponse?.error || !Array.isArray(currentMembership) || currentMembership.length !== 1 || currentMembership[0].user_id !== sessionUserId || currentMembership[0].club_id !== context.clubId || currentMembership[0].is_active !== true || !['owner', 'admin', 'staff'].includes(currentMembership[0].role)) throw new Error('El acceso del cuerpo técnico ya no está acreditado.'); const freshContexts = await loadRealSeasonMemoryContexts(client, currentMembership[0]); const freshContext = freshContexts.find((item) => item.id === context.id); if (!freshContext || ['clubId', 'teamId', 'teamName', 'seasonId', 'seasonLabel', 'startsOn', 'endsOn', 'displayName'].some((key) => freshContext[key] !== context[key])) throw new Error('El equipo o la temporada cambió desde la lectura previa.'); const fresh = await loadRealSeasonMemorySnapshot(client, freshContext, { includeIndividual: true, includePerformance: true }); const next = buildRealSeasonMemory({ context: freshContext, ...fresh, includeAllIndividualPlayers: false, competitionId, now: new Date() }); if (!next.verified || !next.totals.played) throw new Error('No hay partidos disputados acreditados para el informe anterior.'); const crestDataUrl = await loadCrest(freshContext.crest); const rivalCrests = await loadRivalCrests(next.matchCards); const playerImages = await resolveSeasonMemoryPlayerImages((fresh.individual?.players || []).map((player) => ({ globalPlayerId: player.global_player_id, photoUrl: player.photo_url }))); const { createRealSeasonMemoryPdf } = await import('./realPdf.js'); const pdf = createRealSeasonMemoryPdf({ model: next, crestDataUrl, rivalCrests, playerImages }); const blob = new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = seasonMemoryDownloadName(next); document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000); setSnapshot(fresh); setReadAt(next.generatedAt); setState('ready'); } catch (cause) { setError(cause?.message || 'No se pudo generar el PDF.'); setState('generationError'); } }
  async function exportFullPdf() {
    if (!canRetryExport || exportRunRef.current) return;
    const run = beginExport();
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
      if (!freshContext) throw new Error('El CTS seleccionado ya no está disponible.');
      const freshRoster = await loadSeasonMemoryPlayers(client, freshContext);
      reportExportProgress({ phase: 'resources', label: 'Cargando recursos', current: 0, total: null });
      const [freshSnapshot, freshTraining] = await Promise.all([
        loadRealSeasonMemorySnapshot(client, freshContext, { includeIndividual: true,
          individualOptions: { seasonRange: true, allowedPlayerIds: freshRoster.historical.map((player) => player.globalPlayerId) } }),
        loadRealTrainingSummary(client, freshContext, { includeObjectives: true }),
      ]);
      const freshModel = buildRealSeasonMemory({ context: freshContext, ...freshSnapshot, includeAllIndividualPlayers: true, now: new Date() });
      const crestDataUrl = await loadCrest(freshContext.crest);
      const rivalCrests = await loadRivalCrests(freshModel.matchCards);
      const playerImages = await resolveSeasonMemoryPlayerImages(freshRoster.historical);
      // Reuse the exact read-only session print payload. It is loaded one by
      // one to keep image/SVG memory bounded for complete seasons.
      const printedSessions = await loadSeasonMemoryTrainingPrintData(client, freshTraining.sessions || [], freshContext.id,
        (current, total) => reportExportProgress({ phase: 'sessions', label: `Preparando sesión ${current + 1} de ${total}`, current, total }));
      const pdf = composeSeasonMemoryPdf({
        context: freshContext,
        rosterData: freshRoster,
        training: freshTraining,
        model: freshModel,
        crestDataUrl,
        rivalCrests,
        playerImages,
        trainingCards: seasonMemoryTrainingCards(printedSessions),
      });
      reportExportProgress({ phase: 'composition', label: 'Componiendo documento', current: null, total: null });
      await fillSeasonMemoryTrainingPages({
        pdf,
        sessions: printedSessions,
        context: freshContext,
        pageMap: pdf.seasonMemoryTrainingPageMap,
        leagueLogoUrl,
        signal: run.controller.signal,
        beforeDownload: () => revalidateExport(run, freshContext),
        onProgress: reportExportProgress,
      });
      addSeasonMemoryPageNumbers(pdf);
      reportExportProgress({ phase: 'finalizing', label: 'Finalizando descarga', current: 1, total: 1 });
      const blob = new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob); const link = document.createElement('a');
      link.href = url; link.download = `Memoria_${String(freshContext.displayName || freshContext.teamName).replace(/[^\wÀ-ÿ]+/g, '_')}_${freshContext.seasonLabel.replace('/', '-')}.pdf`;
      document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setSnapshot(freshSnapshot); setTraining(freshTraining); setRosterData(freshRoster); setReadAt(new Date()); setState('ready');
      reportExportProgress(null);
    } catch (cause) {
      if (exportRunRef.current !== run) return;
      reportExportProgress(null); setError(cause?.message || 'No se pudo generar la Memoria completa.'); setState(run.controller.signal.aborted ? 'ready' : 'generationError');
    } finally { if (exportRunRef.current === run) exportRunRef.current = null; }
  }
  async function exportCustomPdf(options = {}) {
    const selectedChapters = options.selectedChapters || [];
    const { includeCover = true, includeIndex = true } = options;
    if (!canRetryExport || exportRunRef.current || !selectedChapters.length) return;
    const run = beginExport();
    setState('generating'); setError('');
    try {
      const membershipResponse = await client.rpc('current_membership'); const currentMembership = membershipResponse?.data;
      if (membershipResponse?.error || !Array.isArray(currentMembership) || currentMembership.length !== 1 || currentMembership[0].user_id !== sessionUserId || currentMembership[0].club_id !== context.clubId || currentMembership[0].is_active !== true || !['owner', 'admin', 'staff'].includes(currentMembership[0].role)) throw new Error('El acceso del cuerpo técnico ya no está acreditado.');
      const freshContexts = await loadRealSeasonMemoryContexts(client, currentMembership[0]); const freshContext = freshContexts.find((item) => item.id === context.id); if (!freshContext) throw new Error('El CTS seleccionado ya no está disponible.');
      const needsRoster = selectedChapters.some((key) => ['roster', 'players', 'summary', 'competitions', 'group'].includes(key));
      const needsTraining = selectedChapters.some((key) => ['sessions', 'group', 'summary'].includes(key));
      const freshRoster = needsRoster ? await loadSeasonMemoryPlayers(client, freshContext) : { active: [], historical: [], trainingRows: [] };
      reportExportProgress({ phase: 'resources', label: 'Cargando recursos', current: 0, total: null });
      const needsMatchCards = selectedChapters.some(key => ['competitions', 'summary', 'group'].includes(key));
      const [freshSnapshot, freshTraining] = await Promise.all([
        loadRealSeasonMemorySnapshot(client, freshContext, { includeIndividual: selectedChapters.includes('players') || needsMatchCards,
          individualOptions: { seasonRange: true, allowedPlayerIds: freshRoster.historical.map((player) => player.globalPlayerId) } }),
        needsTraining ? loadRealTrainingSummary(client, freshContext, { includeObjectives: selectedChapters.includes('group') }) : Promise.resolve(null),
      ]);
      const freshModel = buildRealSeasonMemory({ context: freshContext, ...freshSnapshot, includeAllIndividualPlayers: selectedChapters.includes('players'), now: new Date() });
      const crestDataUrl = includeCover || selectedChapters.includes('roster') ? await loadCrest(freshContext.crest) : null;
      const playerImages = needsRoster && selectedChapters.some((key) => ['roster', 'players', 'competitions'].includes(key)) ? await resolveSeasonMemoryPlayerImages(freshRoster.historical) : {};
      const rivalCrests = selectedChapters.includes('competitions') ? await loadRivalCrests(freshModel.matchCards) : {};
      const printedSessions = selectedChapters.includes('sessions')
        ? await loadSeasonMemoryTrainingPrintData(client, freshTraining?.sessions || [], freshContext.id) : null;
      const pdf = composeSeasonMemoryPdfSelected({ context: freshContext, rosterData: freshRoster, training: freshTraining, model: freshModel, crestDataUrl, rivalCrests, playerImages, trainingCards: printedSessions ? seasonMemoryTrainingCards(printedSessions) : null, selectedChapters, includeCover, includeIndex });
      reportExportProgress({ phase: 'composition', label: 'Componiendo documento', current: null, total: null });
      if (printedSessions) { await fillSeasonMemoryTrainingPages({ pdf, sessions: printedSessions, context: freshContext, pageMap: pdf.seasonMemoryTrainingPageMap, leagueLogoUrl, signal: run.controller.signal, beforeDownload: () => revalidateExport(run, freshContext), onProgress: reportExportProgress }); } else { await revalidateExport(run, freshContext); }
      addSeasonMemoryPageNumbers(pdf);
      reportExportProgress({ phase: 'finalizing', label: 'Finalizando descarga', current: 1, total: 1 });
      const blob = new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url;
      const labels = selectedChapters.map((key) => ({ summary: 'Resumen', roster: 'Plantilla', players: 'Jugadores', competitions: 'Competiciones', sessions: 'Sesiones', group: 'Analisis_Grupal' }[key])).filter(Boolean);
      link.download = `Memoria_${String(freshContext.displayName || freshContext.teamName).replace(/[^\wÀ-ÿ]+/g, '_')}_${freshContext.seasonLabel.replace('/', '-')}${labels.length === 6 ? '' : `_${labels.length === 1 ? labels[0] : 'Seleccion'}`}.pdf`;
      document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setState('ready'); reportExportProgress(null);
    } catch (cause) {
      if (exportRunRef.current !== run) return;
      reportExportProgress(null); setError(cause?.message || 'No se pudo generar la exportación personalizada.'); setState(run.controller.signal.aborted ? 'ready' : 'generationError');
    } finally { if (exportRunRef.current === run) exportRunRef.current = null; }
  }
  if (!allowed || !sessionUserId) return null;
  const unavailable = (label) => <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">{label}</div>;
  const metric = (label, value, available) => { const displayLabel = label === 'Jugadores históricos' ? 'Total de jugadores de la temporada' : label; const resolved = label === 'Jugadores activos' && rosterData ? rosterData.active.length : label === 'Jugadores históricos' && rosterData ? rosterData.historical.length : value; const ready = label === 'Jugadores activos' || label === 'Jugadores históricos' ? Boolean(rosterData) : available; return <div className="rounded-xl border border-white/[0.08] bg-white/[0.035] p-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">{displayLabel}</p><p className="mt-1 text-2xl font-black text-white">{ready ? resolved : '—'}</p>{!ready ? <p className="mt-1 text-[10px] text-slate-500">Pendiente de integración</p> : null}</div>; };
  const chapterCover = (key) => { const [number, title, description] = chapterMeta[key]; return <SeasonMemoryChapterCover key={`${context?.id || 'none'}-${key}`} context={context} number={number} title={title} description={description} />; };
  const summaryOriginal = <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0b1220] p-5 text-white"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-caudal-electric">Resumen general</p><h3 className="mt-1 text-2xl font-black">La temporada en cifras</h3></div>{state !== 'ready' ? unavailable(stateMessage[state] || 'Selecciona un CTS para cargar los datos.') : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{metric('Jugadores activos', null, false)}{metric('Jugadores históricos', null, false)}{metric('Microciclos', training?.status === 'ready' ? training.microcycles : null, training?.status === 'ready')}{metric('Sesiones realizadas', training?.status === 'ready' ? training.realizedCount : null, training?.status === 'ready')}{metric('Tiempo de entrenamiento', training?.status === 'ready' ? formatTrainingDuration(training.minutes) : null, training?.status === 'ready')}{metric('Partidos disputados', whole?.totals.played || 0, Boolean(whole))}{metric('Competiciones', whole?.competitions.length || 0, Boolean(whole))}{metric('Victorias / Empates / Derrotas', whole ? `${whole.totals.wins} / ${whole.totals.draws} / ${whole.totals.losses}` : null, Boolean(whole))}{metric('Goles a favor / en contra', whole ? `${whole.totals.goalsFor} / ${whole.totals.goalsAgainst}` : null, Boolean(whole))}</div>}{trainingError ? <p role="alert" className="text-xs text-amber-200">No se pudieron leer las sesiones: {trainingError}</p> : null}{model?.excluded?.unlinked ? <details className="text-xs text-amber-200"><summary className="cursor-pointer">Calidad del registro</summary><p className="mt-2">{model.excluded.unlinked} partido(s) siguen fuera porque no tienen vínculo CTS. No se han asignado automáticamente.</p></details> : null}</section>;
  let renderedChapter;
  if (chapter === 'cover') renderedChapter = <SeasonMemoryCover context={context} />;
  else if (chapter === 'summary') renderedChapter = <div className="space-y-3"><div className="flex justify-end"><details className="season-memory-document-action"><summary className="cursor-pointer rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-200">Ver resumen documental</summary><SeasonMemorySummaryDocument context={context} rosterData={rosterData} training={training?.status === 'ready' ? training : null} model={whole} /></details></div>{summaryOriginal}</div>;
  else if (chapter === 'roster') renderedChapter = <div className="space-y-3">{chapterCover('roster')}<SeasonMemoryRoster players={rosterData?.active || []} error={rosterError} /></div>;
  else if (chapter === 'players') renderedChapter = <div className="space-y-3">{chapterCover('players')}<SeasonMemoryPlayers players={rosterData?.historical || []} trainingRows={rosterData?.trainingRows || []} individual={whole?.individual} error={rosterError} /></div>;
  else if (chapter === 'competitions') renderedChapter = <div className="space-y-3">{chapterCover('competitions')}<SeasonMemoryCompetitions model={whole} client={client} context={context} sessionUserId={sessionUserId} sessionMembershipId={identity?.membership?.id} /></div>;
  else if (chapter === 'sessions') renderedChapter = <div className="space-y-3">{chapterCover('sessions')}<SeasonMemoryTraining client={client} context={context} training={training} leagueLogoUrl={leagueLogoUrl} /></div>;
  else renderedChapter = <div className="space-y-3">{chapterCover('group')}<SeasonMemoryGroupAnalysis client={client} context={context} model={whole} /></div>;
  return <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0b1220] p-4 text-white"><div>{exportProgress ? <div role="status" aria-live="polite" className="rounded-xl border border-caudal-electric/30 bg-caudal-electric/10 p-3 text-xs text-slate-200"><div className="flex items-center justify-between gap-3"><span>{exportProgress.label}</span><button type="button" onClick={cancelExport} className="rounded-lg border border-white/20 px-3 py-1 font-bold">Cancelar</button></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-caudal-electric" style={{ width: Number.isFinite(exportProgress.current) && Number.isFinite(exportProgress.total) && exportProgress.total > 0 ? `${Math.round(exportProgress.current / exportProgress.total * 100)}%` : '35%' }} /></div></div> : null}</div><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-black uppercase tracking-[0.12em]">Memoria de Temporada</h2><p className="mt-1 text-xs text-slate-400">Dossier navegable del CTS seleccionado</p></div><button type="button" onClick={() => setOpen((value) => !value)} className="rounded-xl border border-caudal-electric/40 bg-caudal-electric/10 px-4 py-2 text-xs font-bold text-caudal-electric hover:bg-caudal-electric/20">{open ? 'Cerrar Memoria' : 'Abrir Memoria'}</button></div>{open ? <div className="space-y-3"><div className="flex flex-wrap items-end gap-3"><label className="min-w-[220px] flex-1 text-xs text-slate-300">Equipo y temporada (CTS)<select className="mt-1 w-full rounded-lg border border-white/20 bg-[#111c2b] p-2 text-white" value={contextId} onChange={(event) => setContextId(event.target.value)}><option value="">Selecciona un CTS</option>{contexts.map((item) => <option key={item.id} value={item.id}>{item.displayName} · {item.seasonLabel}{item.status === 'closed' ? ' · Cerrada' : ''}</option>)}</select></label>{context && model ? <label className="min-w-[220px] flex-1 text-xs text-slate-300">Competición del informe anterior<select className="mt-1 w-full rounded-lg border border-white/20 bg-[#111c2b] p-2 text-white" value={competitionId} onChange={(event) => setCompetitionId(event.target.value)} disabled={!whole?.competitions.length}><option value="all">Todas las competiciones</option>{(whole?.competitions || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}</div>{state === 'loading' || state === 'error' || state === 'ambiguous' || state === 'select' ? <p role="status" className="text-xs text-slate-300">{state === 'error' ? error : stateMessage[state]}</p> : null}{context ? <><SeasonMemoryHeader context={context} updatedAt={readAt} onExport={exportPdf} exportDisabled={!canExport} exportLabel={state === 'generating' ? 'Generando…' : 'Exportar informe de partidos'} onExportFull={exportFullPdf} fullExportDisabled={!canRetryExport} onExportCustom={exportCustomPdf} customExportDisabled={!canRetryExport} fullExportLabel={state === 'generating' ? 'Generando…' : 'Exportar memoria completa'} /><SeasonMemoryTabs active={chapter} onChange={setChapter} />{renderedChapter}</> : null}{snapshot?.sourceErrors?.length ? <p role="alert" className="text-xs text-amber-200">{snapshot.sourceErrors.map(error => `${error.source}: ${error.message}`).join(" | ")}</p> : null}{snapshot?.individualError && !snapshot?.sourceErrors?.length ? <p role="alert" className="text-xs text-amber-200">{snapshot.individualError} {snapshot.individualErrorDetail}</p> : null}{state === 'ready' && !model ? unavailable('No hay datos verificables para el CTS seleccionado.') : null}{state === 'ready' && model?.verified === 0 && !training?.realizedCount ? <p className="text-xs text-slate-400">Este CTS todavía no tiene partidos ni entrenamientos realizados. La Memoria está disponible y se actualizará automáticamente cuando existan registros.</p> : null}{error && state === 'generationError' ? <p role="alert" className="text-xs text-red-200">Error de generación. {error}</p> : null}</div> : null}</section>;
}
