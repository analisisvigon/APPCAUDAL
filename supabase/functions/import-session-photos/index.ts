import { createClient } from 'npm:@supabase/supabase-js@2';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const signatureMatches = (bytes: Uint8Array, mime: string) => {
  if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === 'image/png') return [137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v);
  const ascii = (start: number) => String.fromCharCode(...bytes.slice(start,start+4));
  return mime === 'image/webp' && ascii(0) === 'RIFF' && ascii(8) === 'WEBP';
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply({},405);
  const authorization = req.headers.get('authorization');
  if (!authorization) return reply({},401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:authorization}}});
  const { data: identity, error: authError } = await user.auth.getUser();
  if (authError || !identity.user) return reply({},401);
  const admin = createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const destination = admin.storage.from('planned-session-activity-images');
  let finalizing = false;
  try {
    const { payload } = await req.json();
    const tokens = [];
    for (const slot of payload.p_slots) for (const item of slot.items) {
      if (item.kind !== 'library_task' || !item.source_task_id) continue;
      const { data: preparation, error } = await user.rpc('prepare_session_photos_v1',{
        p_session:payload.p_session_id,p_revision:payload.p_expected_revision,p_item:item.id,p_task:item.source_task_id,
      });
      if (error) throw error;
      if (!preparation) continue;
      for (const file of preparation.files) {
        const { data: source, error: readError } = await user.storage.from('training-task-files').download(file.path);
        if (readError || !source || source.size !== file.bytes) throw new Error('Imagen original inaccesible o modificada.');
        const bytes = new Uint8Array(await source.arrayBuffer());
        if (!signatureMatches(bytes,file.mime)) throw new Error('El formato de la imagen no coincide con su contenido.');
        const { error: writeError } = await destination.upload(file.dest,bytes,{contentType:file.mime,upsert:false});
        if (writeError) throw writeError;
        const { data: copy, error: verifyError } = await destination.download(file.dest);
        if (verifyError || !copy || copy.size !== bytes.length) throw new Error('No se pudo verificar la copia.');
        const copied = new Uint8Array(await copy.arrayBuffer());
        if (!bytes.every((v,i) => copied[i] === v)) throw new Error('El contenido de la copia difiere del original.');
      }
      const { error: attestation } = await admin.rpc('attest_session_photos_v1',{p_token:preparation.token});
      if (attestation) throw attestation;
      tokens.push(preparation.token);
    }
    if (!tokens.length) throw new Error('No se encontraron imágenes subidas compatibles.');
    finalizing = true;
    const { data: revision, error } = await user.rpc('save_session_with_photos_v1',{p_payload:payload,p_tokens:tokens});
    if (error) throw error;
    return reply({revision});
  } catch (error) {
    // A transport failure during the last RPC may have happened after commit.
    // Never delete files here: the database owns reservation expiry and cleanup.
    const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Error al incorporar imágenes.';
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : (finalizing ? 'UNKNOWN' : 'PHOTO_PREP');
    return reply({error:message, code});
  }
});
