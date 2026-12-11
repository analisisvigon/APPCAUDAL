// Los huecos se guardan vacíos en la misma sentencia que los titulares.
// La clave existente (partido_id, scope, slot) mantiene la identidad de cada plaza.
export async function savePreMatchLineup(client, matchId, scope, lineup, makeSlot) {
  if (!matchId || !['pre_caudal', 'pre_rival'].includes(scope) || !Array.isArray(lineup)) {
    throw new Error('No se pudo identificar la alineación PRE.');
  }
  const rows = Array.from({ length: 11 }, (_, slot) => ({
    ...makeSlot({ matchId, scope, slotIndex: slot, playerName: lineup[slot] || '' }),
    partido_id: matchId, scope, slot, player_name: lineup[slot] || '',
  }));
  const { data, error } = await client.from('partido_alineacion_slots')
    .upsert(rows, { onConflict: 'partido_id,scope,slot' }).select('slot,player_name');
  if (error) throw error;
  const namesBySlot = new Map((data || []).map((row) => [row.slot, row.player_name]));
  if (namesBySlot.size !== rows.length || rows.some((row) => namesBySlot.get(row.slot) !== row.player_name)) {
    throw new Error('El servidor no confirmó el once completo. Recarga el partido antes de continuar.');
  }
}
