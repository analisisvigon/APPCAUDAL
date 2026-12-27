import { resolveSeasonMemoryContexts } from './realModel.js';
import { loadRealIndividualSnapshot } from './realIndividualData.js';
import { loadRealPerformanceSnapshot } from './realPerformanceData.js';
import { SESSION_RETIREMENT_BACKEND_VERIFIED } from '../data/plannedSessionsStore.js';
import { aggregateGroupTraining } from '../utils/groupTrainingAnalysis.js';
import { buildMicrocycleMethodology } from '../utils/microcycleMethodology.js';
import { aggregateTrainingObjectives } from '../utils/groupTrainingObjectives.js';
import { loadSessionObjectives } from '../data/trainingObjectiveAssignments.js';
import { loadSeasonMemoryPlayers } from './realRosterData.js';
import { loadGroupTrainingChildren } from '../data/groupTrainingStore.js';
import { loadActivityClassificationCorrections } from '../data/activityClassificationCorrections.js';

const unwrap = (response, label) => {
  if (response?.error) throw new Error(`No se pudieron leer ${label}.`);
  if (!Array.isArray(response?.data)) throw new Error(`Respuesta inválida al leer ${label}.`);
  return response.data;
};

async function readAll(queryFactory, label) {
  const rows = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const page = unwrap(await queryFactory().range(from, from + pageSize - 1), label);
    rows.push(...page);
    if (page.length < pageSize) return rows;
    if (from > 20000) throw new Error(`Demasiados registros en ${label}; revisar paginación.`);
  }
}

export async function loadRealSeasonMemoryContexts(client, membership) {
  if (!membership?.club_id || !['owner', 'admin', 'staff'].includes(membership.role)
    || membership.is_active !== true) throw new Error('Acceso no autorizado.');
  const clubId = membership.club_id;
  const [links, seasons, teams, ownTeams] = await Promise.all([
    readAll(() => client.from('club_team_seasons').select('id,club_id,team_id,season_id')
      .eq('club_id', clubId), 'vínculos de temporada'),
    readAll(() => client.from('club_seasons')
      .select('id,club_id,label,starts_on,ends_on,is_active,status')
      .eq('club_id', clubId), 'temporadas'),
    readAll(() => client.from('club_teams').select('id,club_id,code')
      .eq('club_id', clubId), 'equipos canónicos'),
    readAll(() => client.from('equipos_rivales').select('id,name,crest,team_kind')
      .eq('team_kind', 'own'), 'equipo propio'),
  ]);
  return resolveSeasonMemoryContexts({ membership, links, seasons, teams, ownTeams });
}

const MATCH_COLUMNS = 'id,club_team_season_id,date,time,type,round,opponent,opponent_crest,is_home,home_team,away_team,status,home_score,away_score,goals_for,goals_against,competition_id,competition_key,captain_player_id,possession,shots,shots_on_target,corners,yellow_cards,red_cards,stats_system,post_video_link,post_notes,post_reality,post_fulfilled,post_not_fulfilled,post_why,post_next_adjustment,post_repeat,post_improve,post_train_week';

export async function loadRealSeasonMemorySnapshot(client, context, {
  includeIndividual = false,
  includePerformance = false,
  individualOptions = {},
} = {}) {
  if (!context?.id || !context?.clubId) throw new Error('CTS no acreditado.');
  const [matches, catalog] = await Promise.all([
    readAll(() => client.from('partidos').select(MATCH_COLUMNS)
      .eq('club_team_season_id', context.id).order('date', { ascending: true })
      .order('id', { ascending: true }), 'partidos'),
    readAll(() => client.from('competitions')
      .select('id,club_id,key,name,competition_type,season')
      .or(`club_id.eq.${context.clubId},club_id.is.null`), 'competiciones'),
  ]);
  const videoSelectionResponse = matches.length
    ? await client.from('season_memory_match_videos').select('id,club_team_season_id,partido_id,reference_url,title,source_kind,source_id,event_minute,video_seconds,included,sort_order').eq('club_team_season_id', context.id).order('sort_order', { ascending: true })
    : { data: [], error: null };
  let individual;
  let individualError = null;
  let individualErrorDetail = null;
  const loadErrors = [];
  let performance = null;
  let performanceError = null;
  if (includeIndividual) {
    try {
      let scopedOptions = individualOptions;
      if (scopedOptions.seasonRange !== true || !Array.isArray(scopedOptions.allowedPlayerIds)) {
        try {
          const roster = await loadSeasonMemoryPlayers(client, context);
          scopedOptions = { ...scopedOptions, seasonRange: true, allowedPlayerIds: roster.historical.map((player) => player.globalPlayerId) };
        } catch (cause) {
          loadErrors.push({ source: "plantilla CTS", message: cause.message, recovered: false });
          scopedOptions = { ...scopedOptions, seasonRange: true, allowedPlayerIds: [] };
        }
      }
      individual = await loadRealIndividualSnapshot(client, context, matches, scopedOptions);
      if (individual.sourceErrors?.length) {
        individualError = 'Lectura parcial de datos individuales.';
        individualErrorDetail = individual.sourceErrors.map(error => error.source + ': ' + error.message + (error.recovered ? ' (lectura compatible recuperada)' : '')).join(' | ');
      }
    } catch (cause) {
      individualErrorDetail = cause?.message || String(cause);
      loadErrors.push({ source: "estadisticas individuales", message: individualErrorDetail, recovered: false });
      individualError = 'No se pudieron verificar los datos individuales.';
      performanceError = 'No se pudo acreditar el equipo de las respuestas de Rendimiento.';
    }
    if (individual && includePerformance) {
      try {
        performance = await loadRealPerformanceSnapshot(client, context, individual.players);
      } catch {
        performanceError = 'No se pudieron verificar los datos de Rendimiento.';
      }
    }
  }
  const sourceErrors = [...loadErrors, ...(individual?.sourceErrors || []), ...(videoSelectionResponse.error ? [{ source: 'season_memory_match_videos', message: videoSelectionResponse.error.message, recovered: false }] : [])];
  if (sourceErrors.length) console.warn('[Memoria] Lectura parcial', sourceErrors);
  const matchIds = new Set(matches.map((row) => row.id));
  // Unlinked matches cannot be attributed safely to the selected CTS. Do not
  // query or expose a global count that could leak another club's metadata.
  return { matches, catalog, videoSelections: videoSelectionResponse.error ? [] : (videoSelectionResponse.data || []).filter((row) => matchIds.has(row.partido_id)), unlinkedCount: 0, individual, individualError, individualErrorDetail, sourceErrors,
    performance, performanceError };
}

/**
 * Small, read-only summary used by the Season Memory shell. It deliberately
 * depends only on realized sessions and their slots; task classification and
 * individual training dossiers remain owned by the existing engines.
 */
export async function loadRealTrainingSummary(client, context, { includeObjectives = false } = {}) {
  const notebook = await loadRealTrainingNotebook(client, context);
  let objectives, methodology;
  if (includeObjectives && notebook.analysis) {
    const activities = notebook.analysis.activities;
    try {
      const assignments = await loadSessionObjectives(client, activities.map(item => item.id));
      objectives = aggregateTrainingObjectives(activities, assignments);
      methodology = buildMicrocycleMethodology(notebook.analysis, assignments);
    } catch (error) {
      if (!['PGRST205', '42P01'].includes(error?.code)) throw error;
    }
  }
  return { status: notebook.status, realizedCount: notebook.realizedCount, minutes: notebook.minutes,
    microcycles: notebook.microcycles.length, sessions: notebook.sessions, groups: notebook.groups, analysis: notebook.analysis, objectives, methodology: methodology || (notebook.analysis ? buildMicrocycleMethodology(notebook.analysis) : null) };
}

/**
 * Read-only training notebook. Realization rows are the source of truth;
 * planning_state is only an additional integrity check. Slot durations are
 * counted once per slot, so simultaneous activities do not duplicate minutes.
 */
export async function loadRealTrainingNotebook(client, context) {
  if (!context?.id) throw new Error('CTS no acreditado.');
  const sessionColumns = `id,club_team_season_id,session_date,starts_at,planning_state,session_number,mc_number${SESSION_RETIREMENT_BACKEND_VERIFIED ? ',cancelled_at,retired_at' : ''}`;
  const sessions = await readAll(() => client.from('planned_training_sessions')
    .select(sessionColumns)
    .eq('club_team_season_id', context.id)
    .gte('session_date', context.startsOn)
    .lte('session_date', context.endsOn)
    .order('session_date', { ascending: true }).order('starts_at', { ascending: true })
    .order('session_number', { ascending: true }).order('id', { ascending: true }), 'sesiones de entrenamiento');
  const ids = sessions.map((row) => row.id).filter(Boolean);
  if (!ids.length) return { status: 'ready', realizedCount: 0, minutes: 0, microcycles: [], sessions: [], groups: [] };
  const realizations = await readAll(() => client.from('planned_session_realizations')
    .select('session_id,realized_at').in('session_id', ids), 'realizaciones de entrenamiento');
  const realizedIds = [...new Set(realizations.map((row) => row.session_id).filter(Boolean))];
  const [slots, items] = await Promise.all([
    readAll(() => client.from('planned_session_slots').select('id,session_id,duration_minutes,phase').in('session_id', realizedIds), 'franjas de entrenamiento'),
    readAll(() => client.from('planned_session_items').select('id,session_id,slot_id,kind,activity_minutes,task_snapshot,free_title,statistical_classification').in('session_id', realizedIds), 'ejercicios de entrenamiento'),
  ]);
  const corrected = await loadActivityClassificationCorrections(client, items, loadGroupTrainingChildren);
  return buildTrainingNotebook({ sessions, realizations, slots, items: corrected.items, ctsId: context.id });
}

export function buildTrainingNotebook({ sessions = [], realizations = [], slots = [], items = [], ctsId = null }) {
  const realizedById = new Map(realizations.filter((row) => row.session_id).map((row) => [row.session_id, row]));
  const realized = sessions.filter((row) => realizedById.has(row.id)
    && row.planning_state === 'confirmed' && !row.cancelled_at && !row.retired_at)
    .map((row) => ({ ...row, realization: realizedById.get(row.id) }));
  if (!realized.length) return { status: 'ready', realizedCount: 0, minutes: 0, microcycles: [], sessions: [], groups: [], analysis: null };
  const minutesBySession = new Map();
  for (const slot of slots) {
    const value = Number(slot.duration_minutes);
    if (Number.isFinite(value) && value > 0) minutesBySession.set(slot.session_id, (minutesBySession.get(slot.session_id) || 0) + value);
  }
  const itemsBySession = new Map();
  for (const item of items) itemsBySession.set(item.session_id, (itemsBySession.get(item.session_id) || 0) + 1);
  const rows = realized.map((row) => ({ ...row, minutes: minutesBySession.get(row.id) || 0, taskCount: itemsBySession.get(row.id) || 0 }));
  const groupsByKey = new Map();
  for (const row of rows) {
    const key = row.mc_number == null ? 'unassigned' : `mc:${row.mc_number}`;
    if (!groupsByKey.has(key)) groupsByKey.set(key, { key, mcNumber: row.mc_number ?? null, sessions: [], minutes: 0, from: row.session_date, to: row.session_date });
    const group = groupsByKey.get(key);
    group.sessions.push(row); group.minutes += row.minutes;
    if (row.session_date < group.from) group.from = row.session_date;
    if (row.session_date > group.to) group.to = row.session_date;
  }
  const groups = [...groupsByKey.values()].sort((a, b) => {
    if (a.key === 'unassigned') return 1;
    if (b.key === 'unassigned') return -1;
    return a.sessions[0].session_date.localeCompare(b.sessions[0].session_date) || Number(a.mcNumber) - Number(b.mcNumber);
  });
  const analysisCtsId = ctsId || sessions.find((row) => row.club_team_season_id)?.club_team_season_id;
  const analysis = analysisCtsId ? aggregateGroupTraining({ sessions: realized, realizations, slots, items }, analysisCtsId) : null;
  return { status: 'ready', realizedCount: rows.length, minutes: rows.reduce((total, row) => total + row.minutes, 0),
    microcycles: groups.filter((group) => group.mcNumber != null).map((group) => group.mcNumber), sessions: rows, groups, analysis };
}
