const cleanId = (value) => String(value || '').trim();

export const BARRIER_SCENARIOS = Object.freeze(['general', 'left', 'center', 'right']);

const emptyComposition = (enabled = true) => ({ enabled, playerIds: [], order: [] });

export const createEmptyBarrierConfiguration = () => ({
  version: 1,
  mode: 'general',
  general: {
    priorities: [],
    compositions: Object.fromEntries([1, 2, 3, 4, 5].map((size) => [size, emptyComposition(size === 1)])),
    alternatives: [],
    responsibilities: [],
    instructions: '',
  },
  custom: Object.fromEntries(BARRIER_SCENARIOS.slice(1).map((scenario) => [scenario, {
    priorities: [], compositions: Object.fromEntries([1, 2, 3, 4, 5].map((size) => [size, emptyComposition(size === 1)])),
    alternatives: [], responsibilities: [], instructions: '',
  }])),
});

const normalizeScenario = (scenario = {}) => {
  const result = {
    priorities: [...new Set((scenario.priorities || []).map(cleanId).filter(Boolean))].slice(0, 5),
    compositions: {},
    alternatives: [...new Set((scenario.alternatives || []).map(cleanId).filter(Boolean))],
    responsibilities: Array.isArray(scenario.responsibilities) ? scenario.responsibilities.slice(0, 8).map((row) => ({
      label: String(row?.label || '').slice(0, 80), playerId: cleanId(row?.playerId), alternativeId: cleanId(row?.alternativeId), notes: String(row?.notes || '').slice(0, 240),
    })).filter((row) => row.label || row.playerId || row.alternativeId || row.notes) : [],
    instructions: String(scenario.instructions || '').slice(0, 1200),
  };
  [1, 2, 3, 4, 5].forEach((size) => {
    const source = scenario.compositions?.[size] || scenario.compositions?.[String(size)] || {};
    result.compositions[size] = {
      enabled: source.enabled !== false,
      playerIds: [...new Set((source.playerIds || []).map(cleanId).filter(Boolean))].slice(0, size),
      order: [...new Set((source.order || source.playerIds || []).map(cleanId).filter(Boolean))].slice(0, size),
    };
  });
  return result;
};

export const normalizeBarrierConfiguration = (source) => {
  const empty = createEmptyBarrierConfiguration();
  if (!source || typeof source !== 'object') return empty;
  return {
    ...empty,
    ...source,
    mode: source.mode === 'custom' ? 'custom' : 'general',
    general: normalizeScenario(source.general),
    custom: Object.fromEntries(BARRIER_SCENARIOS.slice(1).map((scenario) => [scenario, normalizeScenario(source.custom?.[scenario])])),
  };
};

export const getBarrierScenario = (configuration, scenario = 'general') => {
  const normalized = normalizeBarrierConfiguration(configuration);
  return normalized.mode === 'custom' && scenario !== 'general'
    ? normalized.custom[scenario] : normalized.general;
};

export const buildAutomaticBarrierCompositions = (priorities = []) => [1, 2, 3, 4, 5].reduce((result, size) => ({
  ...result,
  [size]: { enabled: size <= priorities.length, playerIds: priorities.slice(0, size), order: priorities.slice(0, size) },
}), {});

export const buildBarrierPlayerRows = (scenario, playersById) => [1, 2, 3, 4, 5].map((size) => {
  const composition = scenario.compositions[size];
  const ids = composition.order.length ? composition.order : composition.playerIds;
  return { size, enabled: composition.enabled, players: ids.map((id) => playersById.get(id)).filter(Boolean) };
}).filter((row) => row.enabled && row.players.length);

