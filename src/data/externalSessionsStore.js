import { externalObjectives } from '../utils/externalSessions.js';

const table = 'external_training_sessions';
const columns = 'id,revision,title,observed_team,category,coach,session_date,objectives,updated_at';
const unwrap = ({ data, error }) => { if (error) throw error; return data; };

export async function listExternalSessions(client, userId) {
  const rows = [];
  const pageSize = 250;
  for (let offset = 0; ; offset += pageSize) {
    const page = unwrap(await client.from(table).select(columns).eq('author_user_id', userId)
      .order('session_date', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false })
      .order('id').range(offset, offset + pageSize - 1)) || [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
export const loadExternalSession = async (client, userId, id) => unwrap(await client.from(table).select('*')
  .eq('author_user_id', userId).eq('id', id).single());

export async function saveExternalSession(client, userId, session) {
  const { id, revision, title, observed_team, category, coach, player_count, goalkeeper_count, document } = session;
  const payload = {
    title: title.trim(), observed_team: observed_team.trim(), category: category || '', coach: coach || '',
    player_count: player_count === '' ? null : Number(player_count), goalkeeper_count: goalkeeper_count === '' ? null : Number(goalkeeper_count),
    session_date: document.editor.session_date || null, objectives: externalObjectives(document.editor), document,
  };
  const query = revision == null ? client.from(table).insert({ ...payload, id, author_user_id: userId }) :
    client.from(table).update({ ...payload, revision: revision + 1 }).eq('id', id).eq('author_user_id', userId).eq('revision', revision);
  const response = await query.select('*').maybeSingle();
  if (!response.error && response.data) return response.data;
  // A response can be lost after the write commits. The same UUID and
  // revision identify the attempted save, so verify before asking to retry.
  const check = await client.from(table).select('*').eq('id', id).eq('author_user_id', userId).maybeSingle();
  const stable = value => Array.isArray(value) ? value.map(stable) :
    value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
  const samePayload = check.data && Object.entries(payload).every(([key, value]) =>
    JSON.stringify(stable(check.data[key])) === JSON.stringify(stable(value)));
  if (!check.error && samePayload && check.data.revision === (revision ?? 0) + 1) return check.data;
  if (response.error) throw response.error;
  throw new Error('La sesión cambió o ya no está disponible. Conserva los cambios y recarga el archivo.');
}
export async function deleteExternalSession(client, userId, session) {
  const deleted = unwrap(await client.from(table).delete().eq('id', session.id).eq('author_user_id', userId)
    .eq('revision', session.revision).select('id').maybeSingle());
  if (!deleted) throw new Error('La sesión cambió o ya no está disponible. Recarga el archivo.');
}
export const hydrateExternalSession = session => ({ ...session, player_count: session.player_count ?? '', goalkeeper_count: session.goalkeeper_count ?? '' });
