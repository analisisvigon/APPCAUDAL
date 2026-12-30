import { getSetPieceDiagramIdentity, sortSetPieceDiagramsByOrder } from './setPieceDiagramOrder.js';
import { getSetPieceTypesForPhase } from './setPieceLaboratory.js';

export const selectAbpDossierDiagrams = (diagrams, phase, layout, selectedIds) => {
  const allowed = new Set(getSetPieceTypesForPhase(phase).map((type) => type.id).filter((type) => type !== 'saque_inicio_ofensivo'));
  const source = (Array.isArray(diagrams) ? diagrams : []).filter((diagram) => allowed.has(diagram.tipo));
  const filtered = layout === 'selected' && selectedIds !== null
    ? source.filter((diagram) => selectedIds.includes(getSetPieceDiagramIdentity(diagram)))
    : source;
  return sortSetPieceDiagramsByOrder(filtered);
};
