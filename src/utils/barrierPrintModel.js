const cleanId = (value) => String(value || '').trim();
import { setSetPieceTacticalMeta } from './setPieceProfessional.js';

export const BARRIER_SCENARIOS = Object.freeze(['general', 'left', 'center', 'right']);

const barrierPlayer = (id, x, y, label, role, note) => ({ id, type: 'player', x, y, label: '', name: '', player_id: '', roles: [role], note, barrierRole: role });

export const createDefaultBarrierDiagram = (scenario = 'general') => ({
  id: `barrier-${scenario}`,
  tipo: 'falta_lateral_defensiva',
  titulo: scenario === 'general' ? 'Falta frontal' : `Falta ${scenario === 'left' ? 'lateral izquierda' : scenario === 'right' ? 'lateral derecha' : 'central'}`,
  fullField: false,
  elements: setSetPieceTacticalMeta([
    barrierPlayer('barrier-gk', 50, 57, '', 'Portero', 'Organiza y protege la portería'),
    barrierPlayer('barrier-wall-1', 42, 42, '', 'Primer jugador de barrera', 'Mantener altura'),
    barrierPlayer('barrier-wall-2', 46, 41, '', 'Segundo jugador de barrera', 'Mantener altura'),
    barrierPlayer('barrier-wall-3', 50, 40, '', 'Tercer jugador de barrera', 'Mantener altura'),
    barrierPlayer('barrier-wall-4', 54, 41, '', 'Barrera', 'Mantener altura'),
    barrierPlayer('barrier-runner', 58, 35, '', 'Salida al lanzamiento en corto', 'Salir al golpeo'),
    barrierPlayer('barrier-mark-1', 34, 50, '', 'Marca', 'Marca individual'),
    barrierPlayer('barrier-mark-2', 66, 50, '', 'Marca', 'Marca individual'),
    barrierPlayer('barrier-rebound', 50, 29, '', 'Rechace', 'Atacar el rechace'),
    barrierPlayer('barrier-cover', 28, 35, '', 'Cobertura', 'Equilibrar'),
    barrierPlayer('barrier-floor', 57, 44, '', 'Jugador tumbado', 'Proteger tiro raso'),
    { id: 'barrier-rival', type: 'opponent', x: 50, y: 16, label: 'R', name: 'Lanzador rival', roles: ['Lanzador'] },
    { id: 'barrier-ball', type: 'ball', x: 50, y: 20 },
    { id: 'barrier-run-arrow', type: 'curved_arrow', x1: 58, y1: 35, x2: 50, y2: 24, controlX: 57, controlY: 28 },
    { id: 'barrier-rebound-arrow', type: 'arrow', x1: 50, y1: 29, x2: 50, y2: 36 },
    { id: 'barrier-instruction', type: 'text_box', x: 7, y: 8, width: 28, height: 12, label: 'ORGANIZACIÓN DEFENSIVA\nBarrera + marcas + rechace' },
  ], {
    printIdentityMode: 'number-and-abbreviation',
    displayLayers: { dorsals: true, abbreviations: true, roles: true, chronology: false, zones: true, texts: true },
  }),
});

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
    diagram: createDefaultBarrierDiagram('general'),
  },
  custom: Object.fromEntries(BARRIER_SCENARIOS.slice(1).map((scenario) => [scenario, {
    priorities: [], compositions: Object.fromEntries([1, 2, 3, 4, 5].map((size) => [size, emptyComposition(size === 1)])),
    alternatives: [], responsibilities: [], instructions: '', diagram: createDefaultBarrierDiagram(scenario),
  }])),
});

const normalizeScenario = (scenario = {}, scenarioId = 'general') => {
  const result = {
    priorities: [...new Set((scenario.priorities || []).map(cleanId).filter(Boolean))].slice(0, 5),
    compositions: {},
    alternatives: [...new Set((scenario.alternatives || []).map(cleanId).filter(Boolean))],
    responsibilities: Array.isArray(scenario.responsibilities) ? scenario.responsibilities.slice(0, 8).map((row) => ({
      label: String(row?.label || '').slice(0, 80), playerId: cleanId(row?.playerId), alternativeId: cleanId(row?.alternativeId), notes: String(row?.notes || '').slice(0, 240),
    })).filter((row) => row.label || row.playerId || row.alternativeId || row.notes) : [],
    instructions: String(scenario.instructions || '').slice(0, 1200),
    diagram: scenario.diagram && Array.isArray(scenario.diagram.elements)
      ? { ...createDefaultBarrierDiagram(), ...scenario.diagram, elements: scenario.diagram.elements }
      : createDefaultBarrierDiagram(scenarioId),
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
    general: normalizeScenario(source.general, 'general'),
    custom: Object.fromEntries(BARRIER_SCENARIOS.slice(1).map((scenario) => [scenario, normalizeScenario(source.custom?.[scenario], scenario)])),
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

