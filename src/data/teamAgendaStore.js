import { checkPlannedMicrocycleV4, checkPlannedSessionRealizationReady, SESSION_RETIREMENT_BACKEND_VERIFIED } from './plannedSessionsStore.js';
import { normalizeAgendaDraft } from '../utils/teamAgenda.js';

const unwrap = response => {
  if (response.error) throw response.error;
  return response.data;
};

async function readPages(query) {
  const rows = [];
  for (let from = 0; ; from += 500) {
    const page = unwrap(await query().range(from, from + 499)) || [];
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

// Lectura deportiva sin reconciliar ni renumerar sesiones.
export async function loadAgendaSessions(client, contextId) {
  const [mc, realized] = await Promise.all([
    checkPlannedMicrocycleV4(client), checkPlannedSessionRealizationReady(client),
  ]);
  const rows = await readPages(() => {
    let query = client.from('planned_training_sessions')
      .select(`id,club_team_season_id,session_date,starts_at,location,planning_state,session_number,morphology_pattern,objectives${mc ? ',mc_number' : ''}${SESSION_RETIREMENT_BACKEND_VERIFIED ? ',cancelled_at,retired_at' : ''}`)
      .eq('club_team_season_id', contextId);
    if (SESSION_RETIREMENT_BACKEND_VERIFIED) query = query.is('retired_at', null);
    return query.order('id');
  });
  const realizations = new Map();
  if (realized) {
    for (let offset = 0; offset < rows.length; offset += 200) {
      const ids = rows.slice(offset, offset + 200).map(row => row.id);
      const data = unwrap(await client.from('planned_session_realizations').select('session_id,realized_at').in('session_id', ids));
      for (const row of data || []) realizations.set(row.session_id, row.realized_at);
    }
  }
  return { sessions: rows.map(row => ({ ...row, realized_at: realizations.get(row.id) })), realizationVerified: realized };
}

export async function loadAgendaExtras(client, contextId) {
  return readPages(() => client.from('team_calendar_events').select('*')
    .eq('club_team_season_id', contextId).order('id'));
}

export async function checkAgendaWrite(client, context) {
  if (context?.status !== 'open') return false;
  return unwrap(await client.rpc('can_write_club_team_season', {
    target_club_team_season_id: context.id,
  })) === true;
}

export async function saveAgendaEvent(client, context, draft) {
  const payload = normalizeAgendaDraft(draft, context);
  return unwrap(await client.rpc('save_team_calendar_event_v1', {
    p_cts_id: context.id, p_id: draft.id || draft.creationId, p_expected_revision: draft.revision || 0,
    p_event: payload,
  }));
}

export async function deleteAgendaEvent(client, context, event) {
  return unwrap(await client.rpc('delete_team_calendar_event_v1', {
    p_cts_id: context.id, p_id: event.id, p_expected_revision: event.revision,
  }));
}
