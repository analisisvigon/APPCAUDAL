import { getLocalSessionDateKey } from '../utils/playerSessionAvailability.js';
import { SESSION_RETIREMENT_BACKEND_VERIFIED, loadPlannedSessionPlayers } from './plannedSessionsStore.js';

const columns = 'id,session_date,starts_at,session_number,mc_number,created_at';
const sessionRelation = 'planned_training_sessions';
const realizationRelation = 'planned_session_realizations';
const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data || [];
};

export async function loadHomeOperations(client, context, now = new Date()) {
  const { id, clubId, teamId, seasonStatus } = context;
  const today = getLocalSessionDateKey(now);
  const open = seasonStatus === 'open';
  const since = new Date(now.getTime() - 7 * 86400000).toISOString();
  const sessions = (select) => {
    let query = client.from(sessionRelation).select(select).eq('club_team_season_id', id);
    if (SESSION_RETIREMENT_BACKEND_VERIFIED) query = query.is('retired_at', null).is('cancelled_at', null);
    return query;
  };
  const realized = (select, options) => {
    let query = client.from(realizationRelation).select(select, options)
      .eq(`${sessionRelation}.club_team_season_id`, id).eq(`${sessionRelation}.planning_state`, 'confirmed');
    if (SESSION_RETIREMENT_BACKEND_VERIFIED) query = query.is(`${sessionRelation}.retired_at`, null)
      .is(`${sessionRelation}.cancelled_at`, null);
    return query;
  };
  const realizedSession = `${sessionRelation}!inner(${columns})`;
  const [nextRows, plannedRows, completedRows, countReceipt, anchor, tasks] = await Promise.all([
    open ? sessions(`${columns},${realizationRelation}()`).is(realizationRelation, null)
      .or(`session_date.gt.${today},and(session_date.eq.${today},or(starts_at.is.null,starts_at.gte.${now.toTimeString().slice(0, 8)}))`)
      .order('session_date').order('starts_at', { nullsFirst: false }).order('id').limit(1).then(unwrap) : [],
    sessions(`${columns},${realizationRelation}()`).is(realizationRelation, null).gte('created_at', since)
      .order('created_at', { ascending: false }).order('id').limit(5).then(unwrap),
    realized(`realized_at,${realizedSession}`).gte('realized_at', since)
      .order('realized_at', { ascending: false }).limit(5).then(unwrap),
    realized(`session_id,${sessionRelation}!inner(id)`, { head: true, count: 'exact' }),
    open ? sessions('mc_number,session_date').lte('session_date', today).not('mc_number', 'is', null)
      .order('session_date', { ascending: false }).order('starts_at', { ascending: false, nullsFirst: false })
      .order('id').limit(1).then(unwrap) : [],
    open && clubId && teamId ? client.from('training_tasks').select('id,name,created_at,training_task_library_links!inner(team_id)')
      .eq('club_id', clubId).eq('training_task_library_links.team_id', teamId).gte('created_at', since)
      .order('created_at', { ascending: false }).order('id').limit(5)
      .then(({ data, error }) => ({ rows: data || [], error: Boolean(error) })) : { rows: [], error: false },
  ]);
  if (countReceipt.error) throw countReceipt.error;
  const next = nextRows[0];
  const cycleAnchor = anchor[0] || (next?.mc_number != null ? next : null);
  const microcycle = cycleAnchor?.mc_number ?? null;
  const [details, cycle] = await Promise.all([
    next ? Promise.all([
      client.from('planned_session_slots').select('duration_minutes').eq('session_id', next.id),
      client.from('planned_session_items').select('id', { head: true, count: 'exact' }).eq('session_id', next.id),
      loadPlannedSessionPlayers(client, next.id, true).catch(() => null),
    ]).then(([slots, items, players]) => ({
      ...next,
      minutes: !slots.error && slots.data?.length ? slots.data.reduce((sum, row) => sum + row.duration_minutes, 0) : null,
      tasks: items.error ? null : items.count,
      available: players?.availability.length ? players.availability.filter((row) => row.status === 'available').length : null,
    })) : null,
    microcycle == null ? null : loadRealizedCycle(realized, microcycle).catch(() => null),
  ]);
  return { next: details, realizedCount: countReceipt.count, microcycle, microcycleDate: cycleAnchor?.session_date, cycle, tasksUnavailable: tasks.error,
    events: [
      ...plannedRows.map((row) => sessionEvent(row, 'Sesión planificada', row.created_at)),
      ...completedRows.map((row) => sessionEvent(row[sessionRelation], 'Sesión realizada', row.realized_at)),
      ...tasks.rows.map((row) => ({ id: `task-${row.id}`, kind: 'task', type: 'Tarea creada', label: row.name, timestamp: row.created_at })),
    ] };
}

async function loadRealizedCycle(realized, microcycle) {
  let count = 0;
  let minutes = 0;
  let known = true;
  for (let offset = 0; ; offset += 200) {
    const page = unwrap(await realized(`session_id,${sessionRelation}!inner(mc_number,planned_session_slots(duration_minutes))`)
      .eq(`${sessionRelation}.mc_number`, microcycle).order('session_id').range(offset, offset + 199));
    count += page.length;
    for (const row of page) {
      const slots = row[sessionRelation]?.planned_session_slots;
      if (!slots?.length) known = false;
      else minutes += slots.reduce((sum, slot) => sum + slot.duration_minutes, 0);
    }
    if (page.length < 200) return { count, minutes: known ? minutes : null };
  }
}

function sessionEvent(row, type, timestamp) {
  return { id: `${type}-${row.id}`, entityId: row.id, kind: 'session', type,
    label: row.session_number ? `Sesión ${row.session_number}` : 'Entrenamiento', timestamp };
}
