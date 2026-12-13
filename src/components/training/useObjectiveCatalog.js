import { useEffect, useState } from 'react';
import { readObjectiveScope } from '../../data/trainingObjectiveAssignments.js';
import { loadTrainingObjectives, saveTrainingObjective, seedTrainingObjectives, trainingObjectiveError } from '../../data/trainingObjectivesStore.js';

export function useObjectiveCatalog(client, ctsId, refreshKey) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!ctsId) return undefined;
    let current = true;
    async function load() {
      try {
        const scope = await readObjectiveScope(client, ctsId);
        const catalog = scope?.canReadCatalog ? await loadTrainingObjectives(client, scope.teamId)
          : { families: [], objectives: [] };
        if (current) setState({ client, ctsId, scope, catalog });
      } catch (error) {
        if (current) setState({ client, ctsId, error: trainingObjectiveError(error) });
      }
    }
    load();
    return () => { current = false; };
  }, [client, ctsId, refreshKey]);
  if (!state || state.ctsId !== ctsId || state.client !== client) return { loading: Boolean(ctsId) };
  if (!state.scope || !state.catalog) return { error: state.error };
  const { teamId, canWrite, canSeed } = state.scope;
  const { families, objectives } = state.catalog;
  return {
    teamId, canWrite, families, options: objectives,
    onCreate: canWrite ? async draft => {
      const saved = await saveTrainingObjective(client, ctsId, 'objective', draft);
      setState(previous => previous?.ctsId === ctsId && previous.client === client ? {
        ...previous, catalog: {
          ...previous.catalog, objectives: [...previous.catalog.objectives.filter(row => row.id !== saved.id), saved],
        },
      } : previous);
      return saved;
    } : undefined,
    onSeed: canWrite && canSeed ? async () => {
      await seedTrainingObjectives(client, ctsId);
      const catalog = await loadTrainingObjectives(client, teamId);
      setState(previous => previous?.ctsId === ctsId && previous.client === client ? { ...previous, catalog } : previous);
    } : undefined,
  };
}
