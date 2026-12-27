import { getNaturalPositionForSpecific, getPlayerPositionLabel, getPlayerPositionModel, getSpecificPositionLabel } from '../constants/playerPositions.js';
import { getRosterAgeYears } from '../utils/rosterPlayerProfile.js';

const unwrap = (response, label) => {
  if (response?.error || !Array.isArray(response?.data)) throw new Error(`No se pudieron leer ${label}.`);
  return response.data;
};

async function pages(factory, label) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const response = await factory().range(offset, offset + 499);
    const part = unwrap(response, label);
    rows.push(...part);
    if (part.length < 500) return rows;
    if (offset > 20000) throw new Error(`Demasiados registros en ${label}.`);
  }
}

const overlap = (stage, context) => (!stage.start_date || stage.start_date <= context.endsOn)
  && (!stage.end_date || stage.end_date >= context.startsOn);

// A CTS membership is the only authoritative evidence that a player belongs
// to the selected team and season. Historical team stages enrich the card but
// must never widen the dossier population.
export function selectAccreditedSeasonPlayers(rows, contextOrId, startsOn = null, endsOn = null) {
  const contextId = typeof contextOrId === 'object' ? contextOrId?.id : contextOrId;
  const seasonStart = typeof contextOrId === 'object' ? contextOrId?.startsOn : startsOn;
  const seasonEnd = typeof contextOrId === 'object' ? contextOrId?.endsOn : endsOn;
  return (rows || []).filter((row) => {
    if (!row?.player_id || row.club_team_season_id !== contextId || row.voided_at != null) return false;
    // Same rule as Plantilla: an active, non-departed membership is valid.
    if (row.has_departed !== true && !row.left_on) return true;
    // A departure is valid only when its arrival is dated and compatible with
    // the selected season. NULL/NULL legacy departures are not evidence.
    if (!row.joined_on || !seasonEnd || row.joined_on > seasonEnd) return false;
    if (row.left_on && (!seasonStart || row.left_on <= seasonStart || row.left_on <= row.joined_on)) return false;
    return true;
  });
}

function enrichProfile(profile, positions, membership = null, periods = []) {
  const own = positions.filter((row) => row.player_id === profile.id);
  const natural = own.filter((row) => row.position_type === 'natural').sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const specific = own.filter((row) => row.position_type === 'specific').sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const position = {
    primaryNaturalPosition: natural[0]?.position_key || '',
    secondaryNaturalPositions: natural.slice(1).map((row) => row.position_key),
    primarySpecificPosition: specific[0]?.position_key || '',
    secondarySpecificPositions: specific.slice(1).map((row) => row.position_key),
  };
  const model = getPlayerPositionModel(position);
  const naturalKey = model.primaryNaturalPosition || getNaturalPositionForSpecific(model.primarySpecificPosition);
  return {
    id: profile.id, globalPlayerId: profile.id, name: profile.name || 'Jugador sin nombre',
    shirtName: profile.shirt_name || '', photoUrl: profile.photo_url || '', image: profile.photo_url || '',
    dob: profile.dob || '', age: profile.age || '', foot: profile.foot || '',
    membershipType: membership?.membership_type || 'regular',
    number: membership?.number ?? periods[0]?.number ?? '',
    hasDeparted: Boolean(membership?.has_departed) || Boolean(periods.length && periods.every((period) => period.end_date)),
    periods: periods.map((period) => ({ start: period.start_date || null, end: period.end_date || null })),
    primaryNaturalPosition: naturalKey, secondaryNaturalPositions: model.secondaryNaturalPositions,
    primarySpecificPosition: model.primarySpecificPosition, secondarySpecificPositions: model.secondarySpecificPositions,
    positionLabel: getPlayerPositionLabel(model), specificPositionLabel: getSpecificPositionLabel(model.primarySpecificPosition),
    ageYears: getRosterAgeYears(profile),
  };
}

export async function loadSeasonMemoryPlayers(client, context) {
  if (!context?.id || !context.teamId) throw new Error('CTS no acreditado para la plantilla.');
  const [ctsRows, stages] = await Promise.all([
    pages(() => client.from('club_team_season_players').select('id,club_team_season_id,player_id,joined_on,left_on,has_departed,voided_at').eq('club_team_season_id', context.id).is('voided_at', null), 'pertenencias CTS'),
    pages(() => client.from('player_team_memberships').select('id,player_id,team_id,start_date,end_date').eq('team_id', context.teamId), 'etapas históricas').catch(() => []),
  ]);
  const scopedStages = stages.filter((stage) => overlap(stage, context));
  // The CTS membership is the inclusion authority. Team stages are only
  // supplementary data and must never add players to this season.
  const accreditedRows = selectAccreditedSeasonPlayers(ctsRows, context);
  const ids = [...new Set(accreditedRows.map((row) => row.player_id).filter(Boolean))];
  if (!ids.length) return { status: 'ready', active: [], historical: [], trainingRows: [] };
  const [profiles, positions, legacyRows] = await Promise.all([
    pages(() => client.from('players_database').select('id,name,shirt_name,photo_url,dob,age,foot').in('id', ids), 'identidades globales'),
    pages(() => client.from('player_positions').select('player_id,position_key,position_type,is_primary').in('player_id', ids), 'posiciones'),
    pages(() => client.from('jugadores').select('id,membership_id,global_player_id,number').in('global_player_id', ids), 'fichas históricas').catch(() => []),
  ]);
  const membershipTypesResponse = await client.rpc('get_cts_membership_types_v1', { p_cts_id: context.id });
  if (membershipTypesResponse.error && !['PGRST202', '42883'].includes(membershipTypesResponse.error.code)) throw membershipTypesResponse.error;
  const membershipTypeByPlayerId = new Map((membershipTypesResponse.data || []).map((row) => [row.player_id, row.membership_type]));
  const profileById = new Map(profiles.map((row) => [row.id, row]));
  const legacyByGlobal = new Map();
  legacyRows.forEach((row) => { if (!legacyByGlobal.has(row.global_player_id)) legacyByGlobal.set(row.global_player_id, row); });
  const currentIds = new Set(accreditedRows.filter((row) => row.has_departed !== true && !row.left_on).map((row) => row.player_id));
  const active = [...currentIds].filter((id) => profileById.has(id)).map((id) => enrichProfile(profileById.get(id), positions,
    { ...accreditedRows.find((row) => row.player_id === id), number: legacyByGlobal.get(id)?.number, membership_type: membershipTypeByPlayerId.get(id) || 'regular' },
    scopedStages.filter((row) => row.player_id === id)));
  const historical = ids.filter((id) => profileById.has(id)).map((id) => {
    const memberships = accreditedRows.filter((row) => row.player_id === id);
    const periods = memberships.map((row) => ({ start_date: row.joined_on, end_date: row.left_on, number: legacyByGlobal.get(id)?.number }));
    return enrichProfile(profileById.get(id), positions, { ...memberships[0], membership_type: membershipTypeByPlayerId.get(id) || 'regular' }, periods);
  });
  const sessionRows = await pages(() => client.from('planned_training_sessions').select('id,session_date,planning_state,mc_number').eq('club_team_season_id', context.id).gte('session_date', context.startsOn).lte('session_date', context.endsOn), 'sesiones de entrenamiento');
  const sessionIds = sessionRows.map((row) => row.id).filter(Boolean);
  const realizations = sessionIds.length ? await pages(() => client.from('planned_session_realizations').select('session_id').in('session_id', sessionIds), 'realizaciones') : [];
  const realizedIds = new Set(realizations.map((row) => row.session_id));
  const realizedSessions = new Map(sessionRows.filter((row) => realizedIds.has(row.id) && row.planning_state === 'confirmed').map((row) => [row.id, row]));
  const statusRows = realizedIds.size ? await pages(() => client.from('planned_session_realized_player_statuses').select('session_id,player_id,status').in('session_id', [...realizedIds]), 'estados realizados') : [];
  const trainingRows = statusRows.flatMap((row) => realizedSessions.has(row.session_id) ? [{ ...row, session_date: realizedSessions.get(row.session_id).session_date, mc_number: realizedSessions.get(row.session_id).mc_number }] : []);
  return { status: 'ready', active, historical, trainingRows };
}

export function summarizeSeasonMemoryTraining(rows, player) {
  const eligible = rows.filter((row) => row.player_id === player.globalPlayerId && (!player.periods.length || player.periods.some((period) => (!period.start || row.session_date >= period.start) && (!period.end || row.session_date <= period.end))));
  const counts = { available: 0, adapted: 0, absent: 0, injured: 0, first_team: 0 };
  const bySession = new Map(); eligible.forEach((row) => { if (Object.hasOwn(counts, row.status) && !bySession.has(row.session_id)) bySession.set(row.session_id, row.status); });
  bySession.forEach((status) => { counts[status] += 1; });
  const total = bySession.size; const participated = counts.available + counts.adapted;
  return { total, participated, participationPercentage: total ? participated / total * 100 : null, counts };
}

export const formatSeasonMemoryPercentage = (value) => value == null
  ? '—'
  : new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(value) + ' %';
