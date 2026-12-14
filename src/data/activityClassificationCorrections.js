// Optional during rollout. Only an absent relation permits the legacy read path.
export async function loadActivityClassificationCorrections(client, items, loadRows) {
  if (!items.length) return { items, supported: false };
  try {
    const rows = await loadRows(client, 'planned_session_item_classification_corrections',
      'item_id,revision,correction', 'item_id', items.map(item => item.id), 'item_id');
    const byItem = new Map(rows.map(row => [row.item_id, row]));
    return { supported: true, items: items.map(item => ({ ...item, classificationCorrection: byItem.get(item.id) })) };
  } catch (error) {
    if (['42P01', 'PGRST205'].includes(error?.code)) return { items, supported: false };
    throw error;
  }
}

export async function saveActivityClassificationCorrection(client, ctsId, item, value, revision, original) {
  const { data, error } = await client.rpc('correct_planned_activity_classification_v1', {
    p_cts_id: ctsId, p_item_id: item.id, p_expected_revision: revision, p_value: value,
    p_expected_base: item.kind === 'free' ? original ?? null : null,
  });
  if (error) throw error;
  if (data?.item_id !== item.id || data.revision !== revision + 1 || !data.correction)
    throw new Error('No se pudo confirmar la corrección. Pulsa Actualizar antes de reintentar.');
  return data;
}
