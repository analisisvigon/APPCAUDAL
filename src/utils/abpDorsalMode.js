// Presentation-only layers. Never write these overrides back to an ABP action.
export function getAbpDorsalLayers(layers, mode, print = false) {
  if (mode === 'structure') return {
    ...layers, dorsals: false, abbreviations: false, roles: false, chronology: false, zones: false, texts: false,
  };
  if (mode === 'numbers' && print) return { ...layers, dorsals: true };
  return layers;
}
