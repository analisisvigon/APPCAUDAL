export async function updateTrainingLibraryItem(client, id, fields, expectedUpdatedAt) {
  let request = client.from('training_library').update(fields).eq('id', id);
  request = expectedUpdatedAt == null
    ? request.is('updated_at', null)
    : request.eq('updated_at', expectedUpdatedAt);
  const { data, error } = await request.select('*').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('El elemento cambió o ya no está disponible. Conserva tus cambios y reabre la versión actual.');
  if (data.id !== id) throw new Error('Supabase devolvió una fila distinta de la que se quería editar.');
  return data;
}
