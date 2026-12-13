import { objectiveNameKey } from '../data/trainingObjectivesStore.js';

const catalogHeading = '«Objetivos del catálogo» ';
const manualHeading = '\n\n«Ampliación descriptiva»\n';

export function trainingObjectiveNames(entries = [], selection, options = []) {
  const ids = selection?.objectiveIds ?? entries.map(entry => entry.id);
  const primary = selection?.primaryObjectiveId ?? (!selection ? entries.find(entry => entry.primary)?.id : null);
  const byId = new Map([...options, ...entries].map(entry => [entry.id, entry.name]));
  const seen = new Set();
  return (primary ? [primary, ...ids.filter(id => id !== primary)] : ids).flatMap(id => {
    const name = byId.get(id)?.trim().replace(/\s+/g, ' ');
    if (!name || seen.has(objectiveNameKey(name))) return [];
    seen.add(objectiveNameKey(name));
    return [name];
  });
}

export function splitTrainingObjectiveText(value = '') {
  const text = String(value ?? '');
  if (!text.startsWith(catalogHeading)) return { generated: '', manual: text };
  const body = text.slice(catalogHeading.length);
  const split = body.indexOf(manualHeading);
  const generated = split < 0 ? body : body.slice(0, split);
  if (!generated || /[\r\n]/.test(generated)) return { generated: '', manual: text };
  return { generated, manual: split < 0 ? '' : body.slice(split + manualHeading.length) };
}

export function composeTrainingObjectiveText(generated, manual) {
  const description = String(manual ?? '').trim();
  if (!generated) return description;
  return catalogHeading + generated + (description ? manualHeading + description : '');
}
