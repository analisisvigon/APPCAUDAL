import { useEffect, useState } from 'react';
import { loadSessionObjectives } from '../../data/trainingObjectiveAssignments.js';
import { trainingObjectiveError } from '../../data/trainingObjectivesStore.js';

export function useRealizedObjectiveAssignments(client, ctsId, activities, enabled) {
  const ids = [...new Set(activities.map(item => item.id))].sort().join(',');
  const [result, setResult] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const scope = { client, ctsId, ids, reload };
    loadSessionObjectives(client, ids ? ids.split(',') : []).then(rows => {
      if (active) setResult({ ...scope, rows });
    }).catch(error => {
      if (active) setResult({ ...scope, error: trainingObjectiveError(error) });
    });
    return () => { active = false; };
  }, [client, ctsId, ids, reload, enabled]);

  const current = result?.client === client && result?.ctsId === ctsId && result?.ids === ids && result?.reload === reload
    ? result : null;
  return {
    rows: enabled ? current?.rows : undefined,
    error: enabled ? current?.error : undefined,
    loading: enabled && !current,
    refresh: () => setReload(value => value + 1),
    onSaved: row => setResult(previous => {
      if (previous?.client !== client || previous?.ctsId !== ctsId || previous?.ids !== ids || !previous?.rows ||
          (previous.rows.get(row.item_id)?.revision ?? 0) >= row.revision) return previous;
      return { ...previous, rows: new Map(previous.rows).set(row.item_id, row) };
    }),
  };
}
