export const SET_PIECE_META_TYPE = 'tactical_meta';
export const SET_PIECE_PRINT_IDENTITY_MODES = Object.freeze({
  NUMBER: 'number',
  ABBREVIATION: 'abbreviation',
  NUMBER_AND_ABBREVIATION: 'number-and-abbreviation',
});

export const SET_PIECE_DELIVERY_TYPES = Object.freeze([
  { id: 'open', label: 'Abierto' },
  { id: 'closed', label: 'Cerrado' },
]);

export const getSetPieceDeliveryTypeLabel = (value) => (
  SET_PIECE_DELIVERY_TYPES.find((entry) => entry.id === value)?.label || ''
);

export const SET_PIECE_DISPLAY_LAYER_KEYS = Object.freeze([
  'dorsals',
  'abbreviations',
  'roles',
  'chronology',
  'zones',
  'texts',
]);

export const createDefaultSetPieceDisplayLayers = () => ({
  dorsals: true,
  abbreviations: true,
  roles: true,
  chronology: true,
  zones: true,
  texts: true,
});

export const normalizeSetPieceDisplayLayers = (value) => {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const defaults = createDefaultSetPieceDisplayLayers();
  return Object.fromEntries(SET_PIECE_DISPLAY_LAYER_KEYS.map((key) => {
    const legacyKey = key === 'dorsals' ? 'numbers' : key;
    const candidate = source[key] ?? source[legacyKey];
    return [key, typeof candidate === 'boolean' ? candidate : defaults[key]];
  }));
};

export const SET_PIECE_ROLES = [
  'Lanzador',
  'Rematador',
  'Bloqueador',
  'Arrastre',
  'Pantalla',
  'Zona 1',
  'Zona 2',
  'Zona 3',
  'Marca individual',
  'Rechace',
  'Primer rechace',
  'Segundo rechace',
  'Segundo palo',
  'Primer palo',
  'Cobertura',
  'Vigilancia',
  'Salida transición',
  'Jugador arriba',
  'Primera descarga',
  'Barrera',
  'Primer jugador de barrera',
  'Segundo jugador de barrera',
  'Tercer jugador de barrera',
  'Cuarto jugador de barrera',
  'Quinto jugador de barrera',
  'Jugador tumbado detrás de la barrera',
  'Salida al lanzamiento en corto',
  'Protección segundo palo',
];

export const SET_PIECE_FUNCTION_GROUPS = Object.freeze({
  offensive: Object.freeze([
    { id: 'launch', label: 'Lanzamiento', roles: ['Lanzador'] },
    { id: 'movement', label: 'Movimientos', roles: ['Arrastre'] },
    { id: 'blocks', label: 'Bloqueos', roles: ['Bloqueador', 'Pantalla'] },
    { id: 'finish', label: 'Remate', roles: ['Rematador', 'Primer palo', 'Segundo palo'] },
    { id: 'rebound', label: 'Rechace', roles: ['Rechace', 'Primer rechace', 'Segundo rechace'] },
    { id: 'watch', label: 'Vigilancia', roles: ['Vigilancia', 'Cobertura', 'Protección segundo palo'] },
    { id: 'transition', label: 'Salida / Transición', roles: ['Salida transición', 'Jugador arriba', 'Primera descarga'] },
  ]),
  defensive: Object.freeze([
    { id: 'zone', label: 'Zona', roles: ['Zona 1', 'Zona 2', 'Zona 3'] },
    { id: 'marks', label: 'Marcas', roles: ['Marca individual'] },
    { id: 'barrier', label: 'Barrera', roles: ['Barrera', 'Primer jugador de barrera', 'Segundo jugador de barrera', 'Tercer jugador de barrera', 'Cuarto jugador de barrera', 'Quinto jugador de barrera', 'Jugador tumbado detrás de la barrera', 'Salida al lanzamiento en corto'] },
    { id: 'rebound', label: 'Rechace', roles: ['Rechace', 'Primer rechace', 'Segundo rechace'] },
    { id: 'watch', label: 'Vigilancia', roles: ['Vigilancia', 'Cobertura', 'Protección segundo palo'] },
    { id: 'transition', label: 'Salida / Transición', roles: ['Salida transición', 'Jugador arriba', 'Primera descarga'] },
  ]),
});

export const isSetPiecePrimaryFinisher = (value = {}) => (
  Boolean(value.primaryResponsibility ?? value.primary)
  && (Array.isArray(value.roles) ? value.roles : []).includes('Rematador')
);

export const isDefensiveSetPieceType = (type) => {
  const normalized = String(type || '').toLocaleLowerCase('es');
  return normalized.includes('defensiv') || normalized.includes('falta_directa');
};

const getLegacySetPieceRoleOptions = (type) => {
  if (!isDefensiveSetPieceType(type)) {
    return ['Lanzador', 'Rematador', 'Bloqueador', 'Arrastre', 'Pantalla', 'Rechace', 'Primer rechace', 'Segundo rechace', 'Primer palo', 'Segundo palo', 'Cobertura', 'Vigilancia', 'Salida transición', 'Jugador arriba', 'Primera descarga'];
  }
  return ['Zona 1', 'Zona 2', 'Zona 3', 'Marca individual', 'Barrera', 'Primer jugador de barrera', 'Segundo jugador de barrera', 'Tercer jugador de barrera', 'Salida al lanzamiento en corto', 'Rechace', 'Primer rechace', 'Segundo rechace', 'Vigilancia', 'Cobertura', 'Protección segundo palo', 'Salida transición', 'Jugador arriba', 'Primera descarga'];
};

export const getSetPieceRoleOptions = (type) => {
  const options = getLegacySetPieceRoleOptions(type);
  if (!isDefensiveSetPieceType(type)) return options;
  return [...new Set([...options, 'Cuarto jugador de barrera', 'Quinto jugador de barrera', 'Jugador tumbado detrás de la barrera'])];
};

export const getSetPieceDefenseTypeLabel = (value) => ({
  Zonal: 'Zonal',
  Individual: 'Individual',
  Mixto: 'Mixta',
  Mixta: 'Mixta',
}[String(value || '').trim()] || '');

export const getSetPieceRoleAbbreviation = (role) => ({
  'Primer jugador de barrera': 'B1',
  'Segundo jugador de barrera': 'B2',
  'Tercer jugador de barrera': 'B3',
  'Cuarto jugador de barrera': 'B4',
  'Quinto jugador de barrera': 'B5',
  PJ: 'B1', SJ: 'B2', TJ: 'B3',
}[String(role || '').trim()] || '');

export const createDefaultSetPieceTacticalMeta = () => ({
  version: 3,
  signal: '',
  objective: '',
  saqueType: '',
  whenToUse: '',
  generalInstruction: '',
  risk: '',
  alternative: '',
  observations: '',
  collectiveInstructions: [],
  rating: 0,
  tags: [],
  lastUsedAt: '',
  printIdentityMode: SET_PIECE_PRINT_IDENTITY_MODES.NUMBER_AND_ABBREVIATION,
  displayLayers: createDefaultSetPieceDisplayLayers(),
  displayLayersBeforeStructure: null,
  libraryId: '',
  libraryVersion: '',
  importedAt: '',
  linkStatus: 'detached',
  libraryZone: '',
  libraryMechanism: '',
  libraryMarking: '',
  deliveryType: '',
  libraryStatus: 'draft',
  libraryFavorite: false,
  libraryCreatedAt: '',
  libraryUpdatedAt: '',
});

const cleanString = (value) => String(value || '').trim();
const preserveText = (value) => value === null || value === undefined ? '' : String(value);
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export const normalizeSetPieceTacticalMeta = (value) => {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const defaults = createDefaultSetPieceTacticalMeta();
  const legacyAlternative = (Array.isArray(source.variants) ? source.variants : [])
    .map((variant) => cleanString(variant?.changes))
    .filter(Boolean)
    .join(' / ');
  const identityMode = Object.values(SET_PIECE_PRINT_IDENTITY_MODES).includes(source.printIdentityMode)
    ? source.printIdentityMode
    : defaults.printIdentityMode;
  const libraryId = cleanString(source.libraryId);
  const displayLayersBeforeStructure = source.displayLayersBeforeStructure
    ? normalizeSetPieceDisplayLayers(source.displayLayersBeforeStructure)
    : null;
  const legacyDisplayLayers = {
    ...createDefaultSetPieceDisplayLayers(),
    dorsals: identityMode !== SET_PIECE_PRINT_IDENTITY_MODES.ABBREVIATION,
    abbreviations: identityMode !== SET_PIECE_PRINT_IDENTITY_MODES.NUMBER,
  };
  return {
    ...defaults,
    version: 3,
    signal: preserveText(source.signal),
    objective: preserveText(source.objective),
    saqueType: preserveText(hasOwn(source, 'saqueType') ? source.saqueType : source.saque_type ?? source.typeOfSaque),
    whenToUse: preserveText(source.whenToUse),
    generalInstruction: preserveText(source.generalInstruction),
    risk: preserveText(source.risk),
    alternative: preserveText(hasOwn(source, 'alternative') ? source.alternative : source.variation ?? legacyAlternative),
    observations: preserveText(source.observations),
    collectiveInstructions: (Array.isArray(source.collectiveInstructions) ? source.collectiveInstructions : [])
      .map((instruction, index) => {
        const text = cleanString(typeof instruction === 'string' ? instruction : instruction?.text);
        return {
          id: cleanString(typeof instruction === 'object' ? instruction?.id : '') || `instruction-${index + 1}`,
          text,
          order: Number(typeof instruction === 'object' ? instruction?.order : index + 1) || index + 1,
        };
      })
      .sort((a, b) => a.order - b.order)
      .map((instruction, index) => ({ ...instruction, order: index + 1 })),
    rating: Math.max(0, Math.min(5, Number(source.rating) || 0)),
    tags: (Array.isArray(source.tags) ? source.tags : [])
      .map(cleanString)
      .filter(Boolean)
      .slice(0, 12),
    lastUsedAt: cleanString(source.lastUsedAt),
    printIdentityMode: identityMode,
    displayLayers: normalizeSetPieceDisplayLayers(source.displayLayers || legacyDisplayLayers),
    displayLayersBeforeStructure,
    libraryId,
    libraryVersion: cleanString(source.libraryVersion),
    importedAt: cleanString(source.importedAt),
    linkStatus: libraryId ? cleanString(source.linkStatus) || 'linked' : 'detached',
    libraryZone: cleanString(source.libraryZone),
    libraryMechanism: cleanString(source.libraryMechanism),
    libraryMarking: cleanString(source.libraryMarking),
    deliveryType: SET_PIECE_DELIVERY_TYPES.some((entry) => entry.id === source.deliveryType) ? source.deliveryType : '',
    libraryStatus: ['draft', 'ready', 'archived'].includes(source.libraryStatus) ? source.libraryStatus : 'draft',
    libraryFavorite: Boolean(source.libraryFavorite),
    libraryCreatedAt: cleanString(source.libraryCreatedAt),
    libraryUpdatedAt: cleanString(source.libraryUpdatedAt),
  };
};

export const getSetPieceTacticalMeta = (elements) => {
  const metaElement = (Array.isArray(elements) ? elements : []).find((element) => element?.type === SET_PIECE_META_TYPE);
  return normalizeSetPieceTacticalMeta(metaElement?.data);
};

export const getDrawableSetPieceElements = (elements) => (
  (Array.isArray(elements) ? elements : []).filter((element) => (
    element?.type !== 'player_note' && element?.type !== SET_PIECE_META_TYPE
  ))
);

export const setSetPieceTacticalMeta = (elements, nextMeta) => {
  const currentMeta = (Array.isArray(elements) ? elements : []).find((element) => element?.type === SET_PIECE_META_TYPE);
  const drawable = getDrawableSetPieceElements(elements);
  return [
    ...drawable,
    {
      id: currentMeta?.id || createSetPieceEntityId('meta'),
      type: SET_PIECE_META_TYPE,
      data: normalizeSetPieceTacticalMeta(nextMeta),
    },
  ];
};

export const getSetPiecePlayerName = (element, playersById) => {
  const player = playersById?.get?.(element?.player_id);
  return cleanString(
    player?.shirtName
    || player?.shirt_name
    || player?.abbreviation
    || player?.abreviatura
    || player?.shortName
    || player?.short_name
    || player?.name
    || element?.name,
  );
};

const createSetPieceEntityId = (prefix = 'abp') => {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const getPreferredPrintIdentity = (element, player, fallbackIndex) => {
  const shirtName = [
    player?.shirtName,
    player?.shirt_name,
    element?.shirtName,
    element?.shirt_name,
  ].map(cleanString).find(Boolean);
  if (shirtName) return shirtName;

  const configuredAbbreviation = [
    player?.abbreviation,
    player?.abreviatura,
    element?.abbreviation,
    element?.abreviatura,
  ].map(cleanString).find(Boolean);
  if (configuredAbbreviation) return configuredAbbreviation;

  const usefulName = [
    player?.shortName,
    player?.short_name,
    element?.shortName,
    element?.short_name,
    player?.name,
    element?.name,
    element?.roles?.[0],
  ].map(cleanString).find(Boolean);
  if (usefulName) return usefulName;

  const dorsal = cleanString(element?.label || player?.number || player?.dorsal);
  if (dorsal) return dorsal;

  return `J${String(fallbackIndex + 1).padStart(2, '0').slice(-2)}`;
};

export const getSetPieceGeometrySnapshot = (elements) => getDrawableSetPieceElements(elements).map((element) => {
  const geometry = { id: element.id, type: element.type };
  ['x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'curve', 'curvature', 'controlX', 'controlY']
    .forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(element, key)) geometry[key] = element[key];
    });
  return geometry;
});

const getLabelPlacement = ({ element, text, players, occupied }) => {
  const width = Math.max(5.5, Math.min(19, text.length * 1.55));
  const height = 3.4;
  const radialCandidates = [
    [0, 5.4], [0, -4.3], [width / 2 + 3, 1], [-(width / 2 + 3), 1],
    [width / 2 + 3, 5.4], [-(width / 2 + 3), 5.4], [width / 2 + 3, -4.3], [-(width / 2 + 3), -4.3],
    [0, 9], [0, -8], [width / 2 + 6, 3], [-(width / 2 + 6), 3],
  ];
  const candidates = radialCandidates.map(([dx, dy]) => {
    const centerX = Math.max(width / 2 + 1, Math.min(99 - width / 2, Number(element.x || 0) + dx));
    const baselineY = Math.max(height + 1, Math.min(70, Number(element.y || 0) + dy));
    const box = { left: centerX - width / 2, right: centerX + width / 2, top: baselineY - height, bottom: baselineY + 0.5 };
    const labelCollisions = occupied.filter((other) => !(
      box.right + 0.8 < other.left || box.left - 0.8 > other.right || box.bottom + 0.6 < other.top || box.top - 0.6 > other.bottom
    )).length;
    const playerCollisions = players.filter((player) => player.id !== element.id && (
      Number(player.x) >= box.left - 2.5 && Number(player.x) <= box.right + 2.5
      && Number(player.y) >= box.top - 2.5 && Number(player.y) <= box.bottom + 2.5
    )).length;
    const displacement = Math.hypot(centerX - Number(element.x || 0), baselineY - Number(element.y || 0));
    return { centerX, baselineY, box, score: labelCollisions * 100 + playerCollisions * 18 + displacement };
  });
  return candidates.sort((a, b) => a.score - b.score)[0];
};

export const optimizeSetPieceElementsForPrint = (elements, players = []) => {
  const playersById = new Map(players.map((player) => [player.id, player]));
  const drawable = getDrawableSetPieceElements(elements).map((element) => ({ ...element }));
  const playerElements = drawable.filter((element) => ['player', 'opponent'].includes(element.type));
  const abbreviationCounts = new Map();
  const abbreviations = playerElements.map((element, index) => {
    const player = playersById.get(element.player_id);
    const base = getPreferredPrintIdentity(element, player, index);
    const key = base.toLocaleLowerCase('es');
    abbreviationCounts.set(key, (abbreviationCounts.get(key) || 0) + 1);
    return base;
  });
  const usedAbbreviations = new Set();
  const labelBoxes = [];

  playerElements.forEach((element, index) => {
    const base = abbreviations[index];
    const duplicate = abbreviationCounts.get(base.toLocaleLowerCase('es')) > 1;
    const dorsal = cleanString(element.label);
    let uniqueAbbreviation = duplicate ? `${base}${dorsal && dorsal.toLocaleLowerCase('es') !== base.toLocaleLowerCase('es') ? ` · ${dorsal}` : ` ${index + 1}`}` : base;
    let fallbackIndex = index + 1;
    while (usedAbbreviations.has(uniqueAbbreviation.toLocaleLowerCase('es'))) {
      uniqueAbbreviation = `${base}${dorsal && dorsal.toLocaleLowerCase('es') !== base.toLocaleLowerCase('es') ? ` · ${dorsal}` : ''} ${fallbackIndex}`;
      fallbackIndex += 1;
    }
    usedAbbreviations.add(uniqueAbbreviation.toLocaleLowerCase('es'));
    element.printName = uniqueAbbreviation;
    const placement = getLabelPlacement({ element, text: uniqueAbbreviation, players: playerElements, occupied: labelBoxes });
    element.printLabelX = placement.centerX;
    element.printLabelY = placement.baselineY;
    element.printLabelLeader = Math.hypot(placement.centerX - Number(element.x || 0), placement.baselineY - Number(element.y || 0)) > 6;
    labelBoxes.push(placement.box);
  });

  return drawable;
};

export const cloneSetPieceElementsWithFreshIds = (elements) => {
  const source = JSON.parse(JSON.stringify(Array.isArray(elements) ? elements : []));
  const idMap = new Map();
  const collectIds = (value) => {
    if (Array.isArray(value)) return value.forEach(collectIds);
    if (!value || typeof value !== 'object') return;
    Object.entries(value).forEach(([key, entry]) => {
      if (key === 'id' && typeof entry === 'string' && entry) idMap.set(entry, createSetPieceEntityId('copy'));
      collectIds(entry);
    });
  };
  const replaceIds = (value) => {
    if (Array.isArray(value)) return value.map(replaceIds);
    if (typeof value === 'string') return idMap.get(value) || value;
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, replaceIds(entry)]));
  };
  collectIds(source);
  return replaceIds(source);
};

export const getSetPieceChronology = (elements, players = []) => {
  const playersById = new Map(players.map((player) => [player.id, player]));
  return getDrawableSetPieceElements(elements)
    .filter((element) => ['player', 'opponent'].includes(element.type) && Number(element.sequenceOrder) > 0)
    .sort((a, b) => Number(a.sequenceOrder) - Number(b.sequenceOrder))
    .map((element) => ({
      id: element.id,
      order: Number(element.sequenceOrder),
      playerName: getSetPiecePlayerName(element, playersById) || cleanString(element.roles?.[0]) || `Jugador ${element.label || ''}`.trim(),
      role: cleanString(element.roles?.[0]),
      instruction: cleanString(element.note),
    }));
};

export const getSetPieceIndividualInstructions = (elements, players = []) => {
  const playersById = new Map(players.map((player) => [player.id, player]));
  return getDrawableSetPieceElements(elements)
    .map((element, sourceIndex) => ({ element, sourceIndex }))
    .filter(({ element }) => (
      ['player', 'opponent'].includes(element.type)
      && cleanString(element.player_id)
      && cleanString(element.note)
    ))
    .sort((left, right) => {
      const getNumericDorsal = (element) => {
        const player = playersById.get(element.player_id);
        const dorsal = cleanString(player?.number ?? player?.dorsal ?? element.label);
        const numericDorsal = Number(dorsal);
        return dorsal && Number.isFinite(numericDorsal) ? numericDorsal : Number.MAX_SAFE_INTEGER;
      };
      return getNumericDorsal(left.element) - getNumericDorsal(right.element) || left.sourceIndex - right.sourceIndex;
    })
    .map(({ element }) => {
      const player = playersById.get(element.player_id);
      const dorsal = cleanString(player?.number ?? player?.dorsal ?? element.label);
      const resolvedName = getSetPiecePlayerName(element, playersById);
      return {
        id: element.id,
        dorsal,
        playerName: resolvedName || (!dorsal ? cleanString(element.roles?.[0]) || 'Jugador' : ''),
        roles: (Array.isArray(element.roles) ? element.roles : []).map(cleanString).filter(Boolean),
        role: cleanString(element.roles?.[0]),
        primary: Boolean(element.primaryResponsibility),
        instruction: cleanString(element.note),
      };
    });
};

const getInstructionNumericDorsal = (instruction) => {
  const dorsal = cleanString(instruction?.dorsal);
  const numeric = Number(dorsal);
  return dorsal && Number.isFinite(numeric) ? numeric : Number.MAX_SAFE_INTEGER;
};

export const groupSetPieceIndividualInstructions = (instructions = [], type = '') => {
  const taxonomy = isDefensiveSetPieceType(type)
    ? SET_PIECE_FUNCTION_GROUPS.defensive
    : SET_PIECE_FUNCTION_GROUPS.offensive;
  const groupsById = new Map(taxonomy.map((group) => [group.id, { id: group.id, label: group.label, items: [] }]));
  const other = { id: 'other', label: 'Otras funciones', items: [] };

  (Array.isArray(instructions) ? instructions : []).forEach((instruction) => {
    const roles = Array.isArray(instruction?.roles) ? instruction.roles : [instruction?.role].filter(Boolean);
    const group = isSetPiecePrimaryFinisher(instruction)
      ? taxonomy.find((candidate) => candidate.id === 'finish')
      : taxonomy.find((candidate) => candidate.roles.some((role) => roles.includes(role)));
    (group ? groupsById.get(group.id) : other).items.push(instruction);
  });

  return [...taxonomy.map((group) => groupsById.get(group.id)), other]
    .filter((group) => group.items.length)
    .map((group) => ({
      ...group,
      items: group.items
        .map((item, sourceIndex) => ({ item, sourceIndex }))
        .sort((left, right) => Number(isSetPiecePrimaryFinisher(right.item)) - Number(isSetPiecePrimaryFinisher(left.item))
          || getInstructionNumericDorsal(left.item) - getInstructionNumericDorsal(right.item)
          || left.sourceIndex - right.sourceIndex)
        .map(({ item }) => item),
    }));
};

export const getSetPieceDefensiveStructure = (elements = []) => {
  const defensiveParticipants = getDrawableSetPieceElements(elements)
    .filter((element) => element.type === 'player');
  const countFamily = (roles) => defensiveParticipants.filter((element) => (
    (Array.isArray(element.roles) ? element.roles : []).some((role) => roles.some((candidate) => {
      const current = String(role).toLocaleLowerCase('es').trim();
      const target = String(candidate).toLocaleLowerCase('es').trim();
      return current === target || (target !== 'barrera' && current.includes(target));
    }))
  )).length;
  const zones = countFamily(['Zona 1', 'Zona 2', 'Zona 3']);
  const rebounds = countFamily(['Rechace', 'Primer rechace', 'Segundo rechace']);
  const marks = countFamily(['Marca individual']);
  const barrier = countFamily(['Barrera', 'Primer jugador de barrera', 'Segundo jugador de barrera', 'Tercer jugador de barrera', 'Cuarto jugador de barrera', 'Quinto jugador de barrera']);
  const coverage = countFamily(['Cobertura', 'Vigilancia']);
  const shortExit = countFamily(['Salida al lanzamiento en corto', 'Salida transición']);
  const prone = countFamily(['Jugador tumbado', 'Jugador tumbado detrás de la barrera']);
  return [
    zones ? `${zones} ZONA` : '',
    barrier ? `${barrier} BARRERA` : '',
    rebounds ? `${rebounds} RECHACE` : '',
    marks ? `${marks} MARCAS` : '',
    coverage ? `${coverage} COBERTURA` : '',
    shortExit ? `${shortExit} SALIDA` : '',
    prone ? `${prone} TUMBADO` : '',
  ].filter(Boolean).join(' · ');
};

export const getSetPieceResponsibilities = (elements, players = []) => {
  const playersById = new Map(players.map((player) => [player.id, player]));
  return getDrawableSetPieceElements(elements)
    .filter((element) => ['player', 'opponent'].includes(element.type) && Array.isArray(element.roles) && element.roles.length)
    .flatMap((element) => element.roles.map((role) => ({
      role,
      playerName: getSetPiecePlayerName(element, playersById) || `Jugador ${element.label || ''}`.trim(),
      primary: Boolean(element.primaryResponsibility),
    })))
    .sort((a, b) => Number(b.primary) - Number(a.primary) || a.role.localeCompare(b.role, 'es'));
};
