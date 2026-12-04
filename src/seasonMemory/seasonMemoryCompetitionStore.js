export const STANDINGS_BUCKET = 'season-memory-standings';
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const safeName = (value) => String(value || 'clasificacion').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-120);
const isHttps = (value) => {
  try { const url = new URL(String(value || '').trim()); return url.protocol === 'https:' && !/[?&](?:token|expires?|signature|x-amz-|x-goog-)=/i.test(url.search); } catch { return false; }
};

export async function loadSeasonMemoryStandings(client, context, competitionId) {
  if (!client || !context?.id || !competitionId || competitionId.startsWith('key:') || competitionId.startsWith('legacy:')) return { status: 'unavailable', rows: [], message: 'La competición todavía no tiene un identificador persistente.' };
  const { data, error } = await client.from('season_memory_standings').select('*').eq('club_team_season_id', context.id).eq('competition_id', competitionId.replace(/^catalog:/, '')).order('standing_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) return { status: 'unavailable', rows: [], message: 'Clasificaciones no disponibles hasta instalar su contrato.' };
  return { status: 'ready', rows: data || [] };
}

export async function signedStandingUrl(client, storagePath) {
  if (!storagePath) return null;
  const { data, error } = await client.storage.from(STANDINGS_BUCKET).createSignedUrl(storagePath, 3600);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function uploadSeasonMemoryStanding(client, { context, competitionId, userId, file, standingDate, roundLabel }) {
  if (!context?.id || !competitionId || !userId) throw new Error('Falta el contexto CTS de la clasificación.');
  if (!file || !IMAGE_TYPES.has(file.type)) throw new Error('La clasificación debe ser JPG, PNG o WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('La imagen no puede superar 10 MB.');
  if (!standingDate) throw new Error('Indica la fecha de la clasificación.');
  const competitionUuid = competitionId.replace(/^catalog:/, '');
  const rowId = crypto.randomUUID();
  const path = `${context.id}/${competitionUuid}/${rowId}/${safeName(file.name)}`;
  const bucket = client.storage.from(STANDINGS_BUCKET);
  const { data, error } = await client.from('season_memory_standings').insert({ id: rowId, club_team_season_id: context.id, competition_id: competitionUuid, standing_date: standingDate, round_label: roundLabel || null, storage_path: path, original_name: file.name || null, content_type: file.type, byte_size: file.size, created_by_membership_id: userId }).select('*').single();
  if (error) throw error;
  const upload = await bucket.upload(path, file, { upsert: false, contentType: file.type });
  if (upload.error) { await client.from('season_memory_standings').delete().eq('id', rowId); throw upload.error; }
  return data;
}

export async function removeSeasonMemoryStanding(client, row) {
  if (!row?.id) return;
  if (row.storage_path) { const result = await client.storage.from(STANDINGS_BUCKET).remove([row.storage_path]); if (result.error) throw result.error; }
  const { error } = await client.from('season_memory_standings').delete().eq('id', row.id);
  if (error) throw error;
}

export async function loadSeasonMemoryVideoSelections(client, context, matchIds = []) {
  if (!client || !context?.id || !matchIds.length) return [];
  const { data, error } = await client.from('season_memory_match_videos').select('*').eq('club_team_season_id', context.id).in('partido_id', matchIds).order('sort_order', { ascending: true });
  if (error) return [];
  return (data || []).filter((row) => isHttps(row.reference_url));
}

export async function saveSeasonMemoryVideoSelection(client, { context, matchId, values }) {
  const rows = (values || []).filter((row) => isHttps(row.reference_url)).map((row, index) => ({ ...row, club_team_season_id: context.id, partido_id: matchId, sort_order: index }));
  const { error: deleteError } = await client.from('season_memory_match_videos').delete().eq('club_team_season_id', context.id).eq('partido_id', matchId);
  if (deleteError) throw deleteError;
  if (!rows.length) return [];
  const { data, error } = await client.from('season_memory_match_videos').insert(rows).select('*');
  if (error) throw error;
  return data || [];
}
