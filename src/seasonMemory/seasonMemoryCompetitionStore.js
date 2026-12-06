import { isRevisionConflictError } from '../utils/revisionConflict.js';

export const STANDINGS_BUCKET = 'season-memory-standings';
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MAX_LENGTH = 2048;
const safeName = (value) => String(value || 'clasificacion').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-120);

export const isHttps = (value) => {
  const raw = String(value ?? '');
  if (!raw || raw !== raw.trim() || raw.length > VIDEO_MAX_LENGTH || /[\u0000-\u001f\u007f<>"']/.test(raw)) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return false;
    if (/\/storage\/v1\/object\/(?:sign|authenticated)\//i.test(url.pathname)) return false;
    return ![...url.searchParams.keys()].some((key) => /^(?:token|expire|expires|signature|x-amz-[^=]*|x-goog-[^=]*)$/i.test(key));
  } catch { return false; }
};

const classifyStandingReadError = (error) => {
  const code = String(error?.code || '').toUpperCase();
  const status = Number(error?.status || error?.statusCode || 0);
  const message = String(error?.message || '').toLowerCase();
  if (code === '42P01' || code === 'PGRST205' || /does not exist|not found|relation .* missing/.test(message)) return { status: 'unavailable', message: 'El contrato todavía no está instalado.' };
  if (code === '42501' || status === 401 || status === 403 || /permission|forbidden|jwt/.test(message)) return { status: 'forbidden', message: 'No tienes permiso para consultar este CTS.' };
  return { status: 'error', message: 'No se pudo leer el registro. Comprueba la conexión y vuelve a intentarlo.' };
};

const classifyReadError = (error) => {
  const code = String(error?.code || '').toUpperCase();
  const status = Number(error?.status || error?.statusCode || 0);
  const message = String(error?.message || '').toLowerCase();
  if (code === '42P01' || code === 'PGRST205' || /does not exist|not found|relation .* missing/.test(message)) {
    return { status: 'unavailable', message: 'El contrato de vídeos todavía no está instalado.' };
  }
  if (code === '42501' || status === 401 || status === 403 || /permission|forbidden|jwt/.test(message)) {
    return { status: 'forbidden', message: 'No tienes permiso para consultar los vídeos de este CTS.' };
  }
  return { status: 'error', message: 'No se pudo leer la selección de vídeos. Comprueba la conexión y vuelve a intentarlo.' };
};

export const normalizeVideoRows = (values) => {
  if (!Array.isArray(values) || values.length > 100) throw new Error('La selección de vídeos no es válida.');
  const urls = new Set();
  return values.map((row, index) => {
    if (!row || !isHttps(row.reference_url)) throw new Error(`El vídeo ${index + 1} no contiene una URL HTTPS válida y permanente.`);
    const referenceUrl = String(row.reference_url);
    if (urls.has(referenceUrl)) throw new Error('No se permiten referencias de vídeo duplicadas.');
    urls.add(referenceUrl);
    const title = String(row.title || 'Vídeo destacado').trim().slice(0, 200);
    if (!title) throw new Error(`El vídeo ${index + 1} necesita un título.`);
    const seconds = row.video_seconds == null ? undefined : Number(row.video_seconds);
    if (seconds !== undefined && (!Number.isInteger(seconds) || seconds < 0)) throw new Error(`La duración del vídeo ${index + 1} no es válida.`);
    return {
      ...(row.id ? { id: String(row.id) } : {}),
      reference_url: referenceUrl,
      title,
      source_kind: ['goal', 'post', 'quick_event', 'manual'].includes(row.source_kind) ? row.source_kind : 'manual',
      ...(row.source_id ? { source_id: String(row.source_id) } : {}),
      ...(row.event_minute != null ? { event_minute: String(row.event_minute).slice(0, 100) } : {}),
      ...(seconds !== undefined ? { video_seconds: seconds } : {}),
      included: row.included !== false,
      sort_order: index,
    };
  });
};

export async function loadSeasonMemoryStandings(client, context, competitionId) {
  if (!client || !context?.id || !competitionId || competitionId.startsWith('key:') || competitionId.startsWith('legacy:')) return { status: 'unavailable', rows: [], message: 'La competición todavía no tiene un identificador persistente.' };
  const { data, error } = await client.from('season_memory_standings').select('*').eq('club_team_season_id', context.id).eq('competition_id', competitionId.replace(/^catalog:/, '')).order('standing_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) return { ...classifyStandingReadError(error), rows: [] };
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
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error('La imagen está vacía.');
  if (file.size > 10 * 1024 * 1024) throw new Error('La imagen no puede superar 10 MB.');
  if (!standingDate) throw new Error('Indica la fecha de la clasificación.');
  const competitionUuid = competitionId.replace(/^catalog:/, '');
  const rowId = crypto.randomUUID();
  const path = `${context.id}/${competitionUuid}/${rowId}/${safeName(file.name)}`;
  const bucket = client.storage.from(STANDINGS_BUCKET);
  const { data, error } = await client.from('season_memory_standings').insert({ id: rowId, club_team_season_id: context.id, competition_id: competitionUuid, standing_date: standingDate, round_label: roundLabel || null, storage_path: path, original_name: file.name || null, content_type: file.type, byte_size: file.size, created_by_membership_id: userId }).select('*').single();
  if (error) throw error;
  const upload = await bucket.upload(path, file, { upsert: false, contentType: file.type });
  if (upload.error) {
    const cleanup = await client.from('season_memory_standings').delete().eq('id', rowId).select('id');
    if (cleanup.error || !cleanup.data?.some((row) => row.id === rowId)) throw new Error('La subida falló y la referencia pendiente no pudo limpiarse. Conserva el registro para recuperarlo.');
    throw upload.error;
  }
  return data;
}

export async function removeSeasonMemoryStanding(client, row) {
  if (!row?.id) return;
  if (row.storage_path) {
    const result = await client.storage.from(STANDINGS_BUCKET).remove([row.storage_path]);
    if (result.error) throw new Error('No se pudo eliminar la imagen de Storage; la clasificación se conserva.');
  }
  const { data, error } = await client.from('season_memory_standings').delete().eq('id', row.id).select('id');
  if (error || !data?.some((item) => item.id === row.id)) throw new Error('La imagen se eliminó, pero la referencia de clasificación no pudo limpiarse.');
}

export async function loadSeasonMemoryVideoSelections(client, context, matchIds = []) {
  if (!client || !context?.id || !matchIds.length) return { status: 'ready', rows: [], expectedCount: 0, expectedUpdatedAt: null };
  const { data, error } = await client.from('season_memory_match_videos').select('*').eq('club_team_season_id', context.id).in('partido_id', matchIds).order('sort_order', { ascending: true });
  if (error) return { ...classifyReadError(error), rows: [], expectedCount: 0, expectedUpdatedAt: null };
  const rows = data || [];
  if (rows.some((row) => !isHttps(row.reference_url))) return { status: 'error', rows: [], expectedCount: 0, expectedUpdatedAt: null, message: 'La selección contiene una referencia de vídeo inválida; no se ha sobrescrito.' };
  const latest = rows.reduce((candidate, row) => {
    if (!row.updated_at) return candidate;
    if (!candidate || Date.parse(row.updated_at) > Date.parse(candidate)) return String(row.updated_at);
    return candidate;
  }, null);
  const expectedUpdatedAt = latest;
  return { status: 'ready', rows, expectedCount: rows.length, expectedUpdatedAt };
}

export async function saveSeasonMemoryVideoSelection(client, { context, matchId, values, expectedCount, expectedUpdatedAt }) {
  if (!client || !context?.id || !matchId) throw new Error('Falta el contexto del partido.');
  if (!Number.isInteger(expectedCount) || expectedCount < 0) throw new Error('La selección no se ha cargado completamente; recarga antes de guardar.');
  const rows = normalizeVideoRows(values);
  const { data, error } = await client.rpc('save_season_memory_match_videos_v1', {
    p_cts_id: context.id,
    p_partido_id: matchId,
    p_expected_count: expectedCount,
    p_expected_updated_at: expectedUpdatedAt || null,
    p_rows: rows,
  });
  if (error) {
    if (isRevisionConflictError(error)) {
      const conflict = new Error('La selección cambió en otra pestaña o por otro usuario. Recarga antes de reintentar.');
      conflict.code = String(error.code || '').toUpperCase();
      throw conflict;
    }
    if (String(error.code || '') === '42501') throw new Error('No tienes permiso para modificar los vídeos de este CTS o la temporada está cerrada.');
    throw new Error(error.message || 'No se pudo guardar la selección de vídeos.');
  }
  return { status: 'ready', rows: Array.isArray(data?.rows) ? data.rows : [], expectedCount: Number(data?.count || 0), expectedUpdatedAt: data?.updated_at || null };
}
