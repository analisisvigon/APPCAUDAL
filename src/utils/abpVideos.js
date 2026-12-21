import { analyzeTrainingTaskMediaUrl } from './trainingTaskMedia.js';
import { detectVideoProvider, getVideoThumbnailUrl } from './videoProvider.js';

export const ABP_VIDEO_BUCKET = 'abp-private-videos';
export const ABP_VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const ABP_VIDEO_QUERY = 'abpVideo';
export const isAbpVideoId = id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '');

export function validateAbpVideoFile(file) {
  if (!file || !['video/mp4', 'video/webm'].includes(file.type) || !file.name.toLowerCase().endsWith(file.type === 'video/mp4' ? '.mp4' : '.webm')) throw new Error('Selecciona un vídeo MP4 o WebM.');
  if (!Number.isInteger(file.size) || file.size < 1 || file.size > ABP_VIDEO_MAX_BYTES) throw new Error('El vídeo debe pesar entre 1 byte y 50 MB.');
  return file;
}

export function normalizeAbpVideo(reference) {
  const title = String(reference.title || '').trim();
  const description = String(reference.description || '').trim();
  if (!title || title.length > 200 || description.length > 2000) throw new Error('Introduce un título (máximo 200 caracteres) y una descripción de hasta 2000 caracteres.');
  const startSeconds = reference.startSeconds === '' || reference.startSeconds == null ? null : Number(reference.startSeconds);
  if (startSeconds !== null && (!Number.isInteger(startSeconds) || startSeconds < 0 || startSeconds > 9999999)) throw new Error('El inicio debe ser un número entero de segundos.');
  const base = { id: reference.id || crypto.randomUUID(), title, description, startSeconds, source: reference.source };
  if (!isAbpVideoId(base.id)) throw new Error('Identificador de referencia inválido.');
  if (reference.source === 'upload') {
    if (!isAbpVideoId(reference.assetId)) throw new Error('Archivo de vídeo inválido.');
    return { ...base, assetId: reference.assetId };
  }
  if (reference.source !== 'url') throw new Error('Origen de vídeo inválido.');
  const { originalUrl } = analyzeTrainingTaskMediaUrl(reference.url);
  const url = new URL(originalUrl);
  if (url.username || url.password || new TextEncoder().encode(url.href).length > 2048 || /\/storage\/v1\/object\//i.test(url.pathname) || [...url.searchParams.keys()].some(key => /^(token|access_token|signature|x-amz-signature|x-goog-signature|key)$/i.test(key))) throw new Error('Utiliza un enlace HTTPS estable, sin credenciales ni firmas temporales (máximo 2048 bytes).');
  return { ...base, url: url.href };
}

export function abpVideoLink(reference, baseUrl = globalThis.location?.href) {
  if (reference.source === 'upload') {
    const url = new URL(baseUrl);
    url.search = '';
    url.hash = '';
    url.searchParams.set(ABP_VIDEO_QUERY, reference.assetId);
    if (reference.startSeconds != null) url.searchParams.set('start', reference.startSeconds);
    return url.href;
  }
  const validated = normalizeAbpVideo(reference);
  const provider = detectVideoProvider(validated.url);
  if (provider.provider === 'YouTube') {
    const url = new URL(`https://www.youtube.com/watch?v=${provider.providerKey}`);
    const start = validated.startSeconds ?? Number(new URL(provider.embedUrl).searchParams.get('start'));
    if (start > 0) url.searchParams.set('t', String(start));
    return url.href;
  }
  const url = new URL(validated.url);
  if (validated.startSeconds != null && (provider.kind === 'video' || provider.provider === 'Vimeo')) url.hash = `t=${validated.startSeconds}${provider.provider === 'Vimeo' ? 's' : ''}`;
  return url.href;
}

export function abpVideoThumbnail(reference) {
  if (reference.source !== 'url') return '';
  try { return getVideoThumbnailUrl(detectVideoProvider(abpVideoLink(reference))); } catch { return ''; }
}

export async function listAbpVideoRefs(client, clubId) {
  const { data, error } = await client.rpc('abp_list_video_refs_v1', { p_club: clubId });
  if (error) throw error;
  return new Map((data || []).map(row => [row.action_id, row.references_json.map(normalizeAbpVideo)]));
}

export async function saveAbpActionWithVideos(client, clubId, payload, expected, isNew, references) {
  const { data, error } = await client.rpc('abp_save_action_v1', { p_club: clubId, p_action: payload, p_expected: isNew ? null : expected, p_new: isNew, p_refs: references.map(normalizeAbpVideo) });
  if (error) throw error;
  const saved = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : data;
  if (saved?.id !== payload.id) throw new Error('No se pudo confirmar la jugada guardada. Comprueba la biblioteca antes de reintentar.');
  return saved;
}

export async function discardAbpVideo(client, assetId) {
  const { data: path, error } = await client.rpc('abp_abandon_video_v1', { p_id: assetId });
  if (error) throw error;
  if (!path) return; // Un archivo publicado jamás se elimina desde el editor.
  const result = await client.storage.from(ABP_VIDEO_BUCKET).remove([path]);
  if (result.error) throw result.error;
}

export async function cleanupAbpVideoUploads(client, clubId) {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError || !sessionData.session) throw new Error('La sesión ha caducado.');
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client.from('abp_video_assets').select('id').eq('club_id', clubId).eq('author_user_id', sessionData.session.user.id).or(`state.eq.abandoned,and(state.eq.pending,created_at.lt.${cutoff})`);
  if (error) throw error;
  for (const asset of data || []) await discardAbpVideo(client, asset.id);
  return data?.length || 0;
}

export async function uploadAbpVideo(client, clubId, file, { signal, onProgress = () => {} } = {}) {
  validateAbpVideoFile(file);
  const assetId = crypto.randomUUID();
  const { data: reserved, error } = await client.rpc('abp_reserve_video_v1', { p_club: clubId, p_id: assetId, p_mime: file.type, p_size: file.size });
  if (error) throw error;
  const asset = Array.isArray(reserved) ? (reserved.length === 1 ? reserved[0] : null) : reserved;
  try {
    if (asset?.id !== assetId || !asset.storage_path) throw new Error('No se pudo confirmar la reserva del vídeo.');
    const { data, error: sessionError } = await client.auth.getSession();
    if (sessionError || !data.session) throw new Error('La sesión ha caducado.');
    if (signal?.aborted) throw new Error('Subida cancelada.');
    await new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      const cancel = () => request.abort();
      const finish = callback => event => { signal?.removeEventListener('abort', cancel); callback(event); };
      request.open('POST', `${client.supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${ABP_VIDEO_BUCKET}/${asset.storage_path}`);
      request.setRequestHeader('Authorization', `Bearer ${data.session.access_token}`);
      request.setRequestHeader('apikey', client.supabaseKey);
      request.setRequestHeader('Content-Type', file.type);
      request.setRequestHeader('x-upsert', 'false');
      request.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded / event.total * 100)); };
      request.onload = finish(() => request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(`No se pudo subir el vídeo (${request.status}). Comprueba el límite de Storage.`)));
      request.onerror = finish(() => reject(new Error('Error de conexión durante la subida.')));
      request.onabort = finish(() => reject(new Error('Subida cancelada.')));
      signal?.addEventListener('abort', cancel, { once: true });
      request.send(file);
    });
    return assetId;
  } catch (failure) {
    try { await discardAbpVideo(client, assetId); } catch { throw new Error(`${failure.message} Limpieza pendiente del archivo temporal.`); }
    throw failure;
  }
}

export async function resolveAbpVideo(client, assetId, download = false) {
  if (!isAbpVideoId(assetId)) throw new Error('Acceso denegado.');
  const { data: asset, error } = await client.from('abp_video_assets').select('storage_path,mime_type,state').eq('id', assetId).maybeSingle();
  if (error || !asset || asset.state === 'abandoned') throw new Error('Acceso denegado o vídeo no disponible.');
  const { data, error: signError } = await client.storage.from(ABP_VIDEO_BUCKET).createSignedUrl(asset.storage_path, 900, download ? { download: `video-abp.${asset.mime_type === 'video/webm' ? 'webm' : 'mp4'}` } : undefined);
  if (signError || !data?.signedUrl) throw new Error('Acceso denegado o vídeo no disponible.');
  return { url: data.signedUrl, mime: asset.mime_type };
}
