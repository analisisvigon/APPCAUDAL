const normalizePositionText = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

export const NATURAL_POSITION_OPTIONS = [
  { value: 'goalkeeper', label: 'Portero' },
  { value: 'defender', label: 'Defensa' },
  { value: 'midfielder', label: 'Mediocentro' },
  { value: 'forward', label: 'Delantero' },
];

export const SPECIFIC_POSITION_CATALOG = {
  goalkeeper: [
    { value: 'goalkeeper', label: 'Portero' },
    { value: 'sweeper_keeper', label: 'Portero-líbero' },
  ],
  defender: [
    { value: 'right_back', label: 'Lateral derecho' },
    { value: 'left_back', label: 'Lateral izquierdo' },
    { value: 'right_wing_back', label: 'Carrilero derecho' },
    { value: 'left_wing_back', label: 'Carrilero izquierdo' },
    { value: 'centre_back', label: 'Defensa central' },
    { value: 'right_centre_back', label: 'Central derecho' },
    { value: 'left_centre_back', label: 'Central izquierdo' },
    { value: 'libero', label: 'Líbero' },
  ],
  midfielder: [
    { value: 'holding_midfield', label: 'Pivote' },
    { value: 'defensive_midfield', label: 'Mediocentro defensivo' },
    { value: 'central_midfield', label: 'Mediocentro' },
    { value: 'right_central_midfield', label: 'Interior derecho' },
    { value: 'left_central_midfield', label: 'Interior izquierdo' },
    { value: 'attacking_midfield', label: 'Mediapunta' },
    { value: 'right_midfield', label: 'Centrocampista de banda derecha' },
    { value: 'left_midfield', label: 'Centrocampista de banda izquierda' },
  ],
  forward: [
    { value: 'right_winger', label: 'Extremo derecho' },
    { value: 'left_winger', label: 'Extremo izquierdo' },
    { value: 'second_striker', label: 'Segundo delantero' },
    { value: 'centre_forward', label: 'Delantero centro' },
    { value: 'mobile_forward', label: 'Delantero móvil' },
    { value: 'target_forward', label: 'Referencia ofensiva' },
  ],
};

export const ALL_SPECIFIC_POSITION_OPTIONS = Object.values(SPECIFIC_POSITION_CATALOG).flat();

const naturalLabelByKey = new Map(NATURAL_POSITION_OPTIONS.map((item) => [item.value, item.label]));
const specificLabelByKey = new Map(ALL_SPECIFIC_POSITION_OPTIONS.map((item) => [item.value, item.label]));
const naturalBySpecific = new Map(Object.entries(SPECIFIC_POSITION_CATALOG)
  .flatMap(([natural, items]) => items.map((item) => [item.value, natural])));

const exactAliases = new Map([
  ['portero', 'goalkeeper'], ['arquero', 'goalkeeper'], ['guardameta', 'goalkeeper'], ['goalkeeper', 'goalkeeper'], ['gk', 'goalkeeper'], ['por', 'goalkeeper'],
  ['portero libero', 'sweeper_keeper'], ['sweeper keeper', 'sweeper_keeper'],
  ['lateral derecho', 'right_back'], ['right back', 'right_back'], ['ld', 'right_back'], ['rb', 'right_back'],
  ['lateral izquierdo', 'left_back'], ['left back', 'left_back'], ['li', 'left_back'], ['lb', 'left_back'],
  ['carrilero derecho', 'right_wing_back'], ['right wing back', 'right_wing_back'],
  ['carrilero izquierdo', 'left_wing_back'], ['left wing back', 'left_wing_back'],
  ['defensa central', 'centre_back'], ['central', 'centre_back'], ['centre back', 'centre_back'], ['center back', 'centre_back'], ['dfc', 'centre_back'], ['cb', 'centre_back'],
  ['central derecho', 'right_centre_back'], ['central izquierdo', 'left_centre_back'], ['libero', 'libero'],
  ['pivote', 'holding_midfield'], ['mediocentro defensivo', 'defensive_midfield'], ['medio defensivo', 'defensive_midfield'], ['defensive midfield', 'defensive_midfield'], ['mcd', 'defensive_midfield'], ['dm', 'defensive_midfield'],
  ['mediocentro', 'central_midfield'], ['centrocampista', 'central_midfield'], ['medio centro', 'central_midfield'], ['central midfield', 'central_midfield'], ['mc', 'central_midfield'], ['cm', 'central_midfield'],
  ['interior derecho', 'right_central_midfield'], ['interior izquierdo', 'left_central_midfield'],
  ['mediapunta', 'attacking_midfield'], ['mediocentro ofensivo', 'attacking_midfield'], ['attacking midfield', 'attacking_midfield'], ['mco', 'attacking_midfield'], ['mp', 'attacking_midfield'], ['am', 'attacking_midfield'],
  ['centrocampista de banda derecha', 'right_midfield'], ['right midfield', 'right_midfield'],
  ['centrocampista de banda izquierda', 'left_midfield'], ['left midfield', 'left_midfield'],
  ['extremo derecho', 'right_winger'], ['right winger', 'right_winger'], ['ed', 'right_winger'], ['rw', 'right_winger'],
  ['extremo izquierdo', 'left_winger'], ['left winger', 'left_winger'], ['ei', 'left_winger'], ['lw', 'left_winger'],
  ['segundo delantero', 'second_striker'], ['second striker', 'second_striker'],
  ['delantero centro', 'centre_forward'], ['centre forward', 'centre_forward'], ['center forward', 'centre_forward'], ['delantero', 'centre_forward'], ['punta', 'centre_forward'], ['striker', 'centre_forward'], ['dc', 'centre_forward'], ['cf', 'centre_forward'], ['st', 'centre_forward'],
  ['delantero movil', 'mobile_forward'], ['referencia ofensiva', 'target_forward'],
]);

const naturalAliases = new Map([
  ['portero', 'goalkeeper'], ['goalkeeper', 'goalkeeper'],
  ['defensa', 'defender'], ['defender', 'defender'],
  ['mediocentro', 'midfielder'], ['centrocampista', 'midfielder'], ['midfielder', 'midfielder'],
  ['delantero', 'forward'], ['atacante', 'forward'], ['forward', 'forward'],
]);

const unique = (values) => Array.from(new Set(values.filter(Boolean)));

export const getNaturalPositionLabel = (key) => naturalLabelByKey.get(key) || '';
export const getSpecificPositionLabel = (key) => specificLabelByKey.get(key) || '';
export const getNaturalPositionForSpecific = (key) => naturalBySpecific.get(key) || '';

const getReadableSpecificPosition = (value) => {
  const raw = String(value || '').trim();
  if (!raw || ['null', 'undefined'].includes(raw.toLowerCase())) return '';
  const directLabel = getSpecificPositionLabel(raw);
  if (directLabel) return directLabel;
  const mapped = mapExternalPositionToPlayerPositions(raw);
  const mappedLabel = getSpecificPositionLabel(mapped.primarySpecificPosition);
  if (!mappedLabel) return /^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(raw) ? '' : raw;
  const normalizedRaw = normalizePositionText(raw);
  const normalizedMapped = normalizePositionText(mappedLabel);
  const rawWordCount = normalizedRaw.split(' ').filter(Boolean).length;
  const mappedWordCount = normalizedMapped.split(' ').filter(Boolean).length;
  return rawWordCount > mappedWordCount && normalizedRaw.includes(normalizedMapped)
    ? raw
    : mappedLabel;
};

export const getPlayerPositionLabel = (player = {}) => {
  const specificPosition = player.primarySpecificPosition
    || player.primary_specific_position
    || player.specificPosition
    || player.specific_position;
  const readableSpecificPosition = getReadableSpecificPosition(specificPosition);
  if (readableSpecificPosition) return readableSpecificPosition;
  const naturalPosition = player.primaryNaturalPosition
    || player.primary_natural_position
    || player.position;
  if (!naturalPosition || ['null', 'undefined'].includes(String(naturalPosition).trim().toLowerCase())) return 'Posición no indicada';
  return getNaturalPositionLabel(naturalPosition) || String(naturalPosition).trim() || 'Posición no indicada';
};

const POSITION_PRESENTATION = {
  goalkeeper: { short: 'POR', group: 'PORTEROS', order: 0 },
  sweeper_keeper: { short: 'POR-L', group: 'PORTEROS', order: 0 },
  right_back: { short: 'LD', group: 'LATERALES DERECHOS', order: 10 },
  left_back: { short: 'LI', group: 'LATERALES IZQUIERDOS', order: 20 },
  right_wing_back: { short: 'CAD', group: 'CARRILEROS', order: 30 },
  left_wing_back: { short: 'CAI', group: 'CARRILEROS', order: 30 },
  centre_back: { short: 'DFC', group: 'CENTRALES', order: 40 },
  right_centre_back: { short: 'DFC-D', group: 'CENTRALES', order: 40 },
  left_centre_back: { short: 'DFC-I', group: 'CENTRALES', order: 40 },
  libero: { short: 'LIB', group: 'CENTRALES', order: 40 },
  holding_midfield: { short: 'MCD', group: 'PIVOTES', order: 50 },
  defensive_midfield: { short: 'MCD', group: 'PIVOTES', order: 50 },
  central_midfield: { short: 'MC', group: 'MEDIOCENTROS', order: 60 },
  right_central_midfield: { short: 'ID', group: 'INTERIORES', order: 70 },
  left_central_midfield: { short: 'II', group: 'INTERIORES', order: 70 },
  attacking_midfield: { short: 'MP', group: 'MEDIAPUNTAS', order: 80 },
  right_midfield: { short: 'MD', group: 'INTERIORES', order: 70 },
  left_midfield: { short: 'MI', group: 'INTERIORES', order: 70 },
  right_winger: { short: 'ED', group: 'EXTREMOS DERECHOS', order: 90 },
  left_winger: { short: 'EI', group: 'EXTREMOS IZQUIERDOS', order: 100 },
  second_striker: { short: 'SD', group: 'SEGUNDOS PUNTAS', order: 110 },
  centre_forward: { short: 'DC', group: 'DELANTEROS CENTRO', order: 120 },
  mobile_forward: { short: 'DM', group: 'DELANTEROS CENTRO', order: 120 },
  target_forward: { short: 'DC', group: 'DELANTEROS CENTRO', order: 120 },
};

const NATURAL_POSITION_PRESENTATION = {
  goalkeeper: { short: 'POR', group: 'PORTEROS', order: 0 },
  defender: { short: 'DEF', group: 'DEFENSAS', order: 45 },
  midfielder: { short: 'MED', group: 'CENTROCAMPISTAS', order: 85 },
  forward: { short: 'DEL', group: 'DELANTEROS', order: 125 },
};

export const getPlayerPositionPresentation = (player = {}) => {
  const model = getPlayerPositionModel(player);
  const specificKey = model.primarySpecificPosition;
  const naturalKey = model.primaryNaturalPosition || getNaturalPositionForSpecific(specificKey);
  const presentation = POSITION_PRESENTATION[specificKey]
    || NATURAL_POSITION_PRESENTATION[naturalKey]
    || { short: 'POS', group: 'SIN POSICIÓN', order: 999 };
  return {
    ...presentation,
    specificKey,
    naturalKey,
    label: getPlayerPositionLabel(player),
  };
};

export const getPositionLineKey = (player = {}) => getPlayerPositionPresentation(player).naturalKey || '';

// Canonical roster groups. The primary specific position is authoritative;
// secondary positions never duplicate a player in another group.
export const POSITION_GROUPS = [
  { key: 'goalkeeper', label: 'Porteros' },
  { key: 'central', label: 'Centrales' },
  { key: 'lateral', label: 'Laterales' },
  { key: 'midfielder', label: 'Centrocampistas' },
  { key: 'winger', label: 'Extremos' },
  { key: 'forward', label: 'Delanteros' },
  { key: 'unknown', label: 'Sin posición' },
];

const POSITION_GROUP_BY_SPECIFIC = {
  goalkeeper: 'goalkeeper', sweeper_keeper: 'goalkeeper',
  centre_back: 'central', right_centre_back: 'central', left_centre_back: 'central', libero: 'central',
  right_back: 'lateral', left_back: 'lateral', right_wing_back: 'lateral', left_wing_back: 'lateral',
  holding_midfield: 'midfielder', defensive_midfield: 'midfielder', central_midfield: 'midfielder',
  right_central_midfield: 'midfielder', left_central_midfield: 'midfielder', attacking_midfield: 'midfielder',
  right_midfield: 'midfielder', left_midfield: 'midfielder',
  right_winger: 'winger', left_winger: 'winger',
  second_striker: 'forward', centre_forward: 'forward', mobile_forward: 'forward', target_forward: 'forward',
};

export const getPlayerPositionalGroupKey = (player = {}) => {
  const model = getPlayerPositionModel(player);
  if (model.primarySpecificPosition) return POSITION_GROUP_BY_SPECIFIC[model.primarySpecificPosition] || 'unknown';
  if (model.primaryNaturalPosition === 'goalkeeper') return 'goalkeeper';
  if (model.primaryNaturalPosition === 'midfielder') return 'midfielder';
  if (model.primaryNaturalPosition === 'forward') return 'forward';
  return 'unknown';
};

export const groupPlayersByPositionalGroup = (players = []) => {
  const groups = new Map(POSITION_GROUPS.map((group) => [group.key, { ...group, players: [] }]));
  for (const player of players) groups.get(getPlayerPositionalGroupKey(player)).players.push(player);
  return POSITION_GROUPS.map((group) => groups.get(group.key)).filter((group) => group.players.length);
};

export const mapExternalPositionToPlayerPositions = (rawPosition) => {
  const values = Array.isArray(rawPosition)
    ? rawPosition
    : String(rawPosition || '').split(/[\n,;/|]+/);
  const specificPositions = unique(values.map((value) => {
    const normalized = normalizePositionText(value);
    if (!normalized) return '';
    if (specificLabelByKey.has(value)) return value;
    if (exactAliases.has(normalized)) return exactAliases.get(normalized);
    const alias = Array.from(exactAliases.entries()).find(([candidate]) => normalized.includes(candidate));
    return alias?.[1] || '';
  }));
  const naturalPositions = unique(specificPositions.map(getNaturalPositionForSpecific));
  if (!specificPositions.length) {
    const natural = naturalAliases.get(normalizePositionText(values[0])) || '';
    if (natural) naturalPositions.push(natural);
  }
  const primaryNaturalPosition = naturalPositions[0] || '';
  const primarySpecificPosition = specificPositions[0] || '';
  return {
    primaryNaturalPosition,
    secondaryNaturalPositions: naturalPositions.slice(1),
    primarySpecificPosition,
    secondarySpecificPositions: specificPositions.slice(1),
    naturalPositions,
    specificPositions,
    position: getNaturalPositionLabel(primaryNaturalPosition),
    specificPosition: getSpecificPositionLabel(primarySpecificPosition) || String(values[0] || '').trim(),
  };
};

export const getPlayerPositionModel = (player = {}) => {
  const legacy = mapExternalPositionToPlayerPositions([player.specificPosition || player.specific_position, player.position].filter(Boolean));
  const primaryNaturalPosition = player.primaryNaturalPosition || player.primary_natural_position || legacy.primaryNaturalPosition || '';
  const secondaryNaturalPositions = unique([
    ...(player.secondaryNaturalPositions || player.secondary_natural_positions || []),
    ...legacy.secondaryNaturalPositions,
  ]).filter((key) => key !== primaryNaturalPosition);
  const primarySpecificPosition = player.primarySpecificPosition || player.primary_specific_position || legacy.primarySpecificPosition || '';
  const secondarySpecificPositions = unique([
    ...(player.secondarySpecificPositions || player.secondary_specific_positions || []),
    ...legacy.secondarySpecificPositions,
  ]).filter((key) => key !== primarySpecificPosition);
  return { primaryNaturalPosition, secondaryNaturalPositions, primarySpecificPosition, secondarySpecificPositions };
};

const equivalentSpecificGroups = [
  ['goalkeeper', 'sweeper_keeper'],
  ['right_back', 'right_wing_back'], ['left_back', 'left_wing_back'],
  ['centre_back', 'right_centre_back', 'left_centre_back', 'libero'],
  ['holding_midfield', 'defensive_midfield', 'central_midfield'],
  ['right_central_midfield', 'right_midfield'], ['left_central_midfield', 'left_midfield'],
  ['attacking_midfield', 'second_striker'],
  ['right_midfield', 'right_winger'], ['left_midfield', 'left_winger'],
  ['centre_forward', 'mobile_forward', 'target_forward', 'second_striker'],
];

const areEquivalentSpecificPositions = (left, right) => equivalentSpecificGroups.some((group) => group.includes(left) && group.includes(right));

export const getPlayerSlotCompatibility = (player, tacticalSlot) => {
  const model = getPlayerPositionModel(player);
  const slotModel = typeof tacticalSlot === 'string'
    ? mapExternalPositionToPlayerPositions(tacticalSlot)
    : tacticalSlot || {};
  const targetSpecific = slotModel.primarySpecificPosition || slotModel.primary_specific_position || '';
  const targetNatural = slotModel.primaryNaturalPosition || slotModel.primary_natural_position || getNaturalPositionForSpecific(targetSpecific);
  if (!targetSpecific && !targetNatural) return 0;
  if (targetSpecific && model.primarySpecificPosition === targetSpecific) return 100;
  if (targetSpecific && model.secondarySpecificPositions.includes(targetSpecific)) return 85;
  if (targetSpecific && [model.primarySpecificPosition, ...model.secondarySpecificPositions].some((key) => areEquivalentSpecificPositions(key, targetSpecific))) return 65;
  if (targetNatural && [model.primaryNaturalPosition, ...model.secondaryNaturalPositions].includes(targetNatural)) return 40;
  return 0;
};

export const getSpecificOptionsForNaturalPositions = (naturalPositions = []) => unique(naturalPositions)
  .flatMap((key) => SPECIFIC_POSITION_CATALOG[key] || []);
