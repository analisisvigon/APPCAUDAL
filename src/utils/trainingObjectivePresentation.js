import { objectiveNameKey } from '../data/trainingObjectivesStore.js';

const familyColors = {
  attack: ['Ataque organizado', '#38bdf8'],
  defense: ['Defensa organizada', '#fb7185'],
  'attack-transition': ['Transición ofensiva', '#34d399'],
  'defense-transition': ['Transición defensiva', '#fbbf24'],
  technical: ['Técnica individual', '#a78bfa'],
  'attack-set-piece': ['ABP ofensivas', '#22d3ee'],
  'defense-set-piece': ['ABP defensivas', '#fb923c'],
  keepers: ['Porteros', '#818cf8'],
  physical: ['Preparación física', '#a3e635'],
  cognitive: ['Cognitivos y psicológicos', '#e879f9'],
  collective: ['Colectivos y sociales', '#2dd4bf'],
};
const palette = Object.values(familyColors).map(([, color]) => color);
const colorByName = new Map(Object.values(familyColors).map(([name, color]) => [objectiveNameKey(name), color]));

export function trainingObjectiveFamilyColor(family, familyId = family?.id, snapshotName) {
  if (Object.hasOwn(familyColors, family?.seed_key)) return familyColors[family.seed_key][1];
  const knownColor = colorByName.get(objectiveNameKey(snapshotName || family?.name || ''));
  if (knownColor) return knownColor;
  if (!familyId) return '#94a3b8';
  let hash = 0;
  for (const char of familyId) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

export function availableTrainingObjectiveGroups(options, families, selectedIds, query, familyFilter) {
  const search = objectiveNameKey(query);
  if (!search && !familyFilter) return [];
  const selected = new Set(selectedIds);
  const groups = new Map(families.filter(family => !family.archived_at &&
    (search || !familyFilter || family.id === familyFilter))
    .map(family => [family.id, { family, objectives: [] }]));
  for (const objective of options) {
    if (objective.archived_at || selected.has(objective.id) ||
        (search && !objectiveNameKey(objective.name).includes(search))) continue;
    groups.get(objective.family_id)?.objectives.push(objective);
  }
  return [...groups.values()].filter(group => group.objectives.length);
}
