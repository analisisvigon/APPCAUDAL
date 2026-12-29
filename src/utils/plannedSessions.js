export const PLANNED_PHASES = [
  { key: 'activation', label: 'Activación' },
  { key: 'main', label: 'Parte principal' },
  { key: 'cooldown', label: 'Vuelta a la calma' },
];

export const PLANNED_HEADER_FIELDS = [
  'starts_at', 'location', 'period_label', 'morphology_pattern',
  'next_opponent_label', 'objectives', 'notes', 'material', 'staff_observations',
];

export const PLANNED_MICROCYCLE_OPTIONS = [
  ['', 'Sin asignar'],
  ...Array.from({ length: 7 }, (_, index) => `MD-${7 - index}`).map((value) => [value, value]),
  ['MD', 'MD'],
  ...Array.from({ length: 7 }, (_, index) => `MD+${index + 1}`).map((value) => [value, value]),
];
export const isPlannedMicrocycle = (value) =>
  Boolean(value) && PLANNED_MICROCYCLE_OPTIONS.some(([option]) => option === value);
export const plannedMicrocycleDisplay = (value) =>
  !value ? '' : isPlannedMicrocycle(value) ? value : `Valor anterior: ${value}`;

const text = (value) => value == null ? '' : String(value);
const timeInput = (value) => text(value).slice(0, 5);
const positiveInteger = (value) => {
  const valueText = text(value).trim();
  return /^[1-9]\d*$/.test(valueText) ? Number(valueText) : null;
};

export const hasPlannedLibraryItems = (editor) => Boolean(editor?.slots?.some((slot) =>
  slot.items.some((item) => item.kind === 'library_task')));

export const canWritePlannedContext = (membership, context) =>
  membership?.is_active === true && ['owner', 'admin'].includes(membership?.role) &&
  context?.status === 'open';

export const getPlannedLibrarySource = (item) => item?.snapshot?.source || item?.preview || {};
export const getPlannedLibraryValue = (item, field) =>
  Object.prototype.hasOwnProperty.call(item?.working || {}, field)
    ? item.working[field] : getPlannedLibrarySource(item)[field];

export const validPlannedHttpsLink = (value) => typeof value === 'string' && value.length <= 2048 &&
  /^https:\/\/[^\s<>"']+$/.test(value);
export const normalizePlannedVideoUrls = (values) => [...new Set((Array.isArray(values) ? values : [values])
  .map((value) => String(value || '').trim())
  .filter(validPlannedHttpsLink))];
export const getPlannedLibraryVideoUrls = (item) => {
  if (Object.prototype.hasOwnProperty.call(item?.working || {}, 'video_urls')) {
    return normalizePlannedVideoUrls(item.working.video_urls);
  }
  if (Object.prototype.hasOwnProperty.call(item?.working || {}, 'video_url')) {
    const mediaUrls = (item?.snapshot?.media || item?.previewMedia || [])
      .filter((row) => row?.source === 'url' && row?.kind === 'video')
      .map((row) => row.original_url || row.originalUrl);
    return normalizePlannedVideoUrls([item.working.video_url, ...mediaUrls]);
  }
  const media = item?.snapshot?.media || item?.previewMedia || [];
  return normalizePlannedVideoUrls(media.filter((row) => row?.source === 'url' && row?.kind === 'video')
    .map((row) => row.original_url || row.originalUrl));
};
export const getPlannedLibraryVideoUrl = (item) => {
  return getPlannedLibraryVideoUrls(item)[0] || '';
};
export const getPlannedFreeVideoUrls = (item) => normalizePlannedVideoUrls(item?.video_urls ?? item?.url);

export const plannedLibraryVideoLinkChanges = (editor, original) => {
  const previous = new Map((original?.slots || []).flatMap((slot) => slot.items)
    .filter((item) => item.kind === 'library_task').map((item) => [item.id, item]));
  return (editor?.slots || []).flatMap((slot) => slot.items)
    .filter((item) => item.kind === 'library_task' &&
      (Object.prototype.hasOwnProperty.call(item.working || {}, 'video_url') ||
       Object.prototype.hasOwnProperty.call(item.working || {}, 'video_urls')))
    .flatMap((item) => {
      const before = previous.get(item.id);
      const expectedUrls = getPlannedLibraryVideoUrls(before);
      const nextUrls = normalizePlannedVideoUrls(item.working.video_urls ?? item.working.video_url);
      return JSON.stringify(expectedUrls) === JSON.stringify(nextUrls) ? [] : [{
        item_id: item.id,
        expected_urls: expectedUrls,
        urls: nextUrls,
        expected_present: expectedUrls.length > 0,
        expected_value: expectedUrls[0] || null,
        value: nextUrls[0] || null,
      }];
    });
};

export const plannedFreeVideoLinkChanges = (editor, original) => {
  const previous = new Map((original?.slots || []).flatMap((slot) => slot.items)
    .filter((item) => item.kind === 'free').map((item) => [item.id, item]));
  return (editor?.slots || []).flatMap((slot) => slot.items)
    .filter((item) => item.kind === 'free' && Array.isArray(item.video_urls))
    .flatMap((item) => {
      const expectedUrls = normalizePlannedVideoUrls(previous.get(item.id)?.video_urls ?? previous.get(item.id)?.url);
      const urls = normalizePlannedVideoUrls(item.video_urls);
      return JSON.stringify(expectedUrls) === JSON.stringify(urls) ? [] : [{ item_id: item.id, expected_urls: expectedUrls, urls }];
    });
};

export const plannedSeriesDuration = (count, minutes) => {
  const a = positiveInteger(count);
  const b = positiveInteger(minutes);
  const total = a && b ? a * b : null;
  return total && total <= 2147483647 ? total : null;
};

export const plannedExerciseTaskDuration = (items, fallback = '') => {
  const durations = items.map((item) => positiveInteger(item.minutes)).filter(Boolean);
  return durations.length ? String(Math.max(...durations)) : fallback;
};

// A duration entered on the exercise itself is authoritative when it is a
// valid value greater than the calculated task duration.  Series changes may
// only raise an empty/too-small slot duration; they must not silently replace
// a deliberately longer manual duration.
export const plannedExerciseTaskDurationPreservingManual = (items, current = '') => {
  const calculated = plannedExerciseTaskDuration(items, '');
  if (!calculated) return current;
  const manual = positiveInteger(current);
  return !manual || Number(manual) < Number(calculated) ? calculated : String(current);
};

const plannedLibraryDosePatch = (item, previous = null) => {
  const raw = Object.fromEntries(Object.entries(item.working || {})
    .filter(([key]) => !['video_url', 'video_urls'].includes(key))
    .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(previous?.working?.[key])));
  const count = getPlannedLibraryValue(item, 'series_count');
  const perSeries = getPlannedLibraryValue(item, 'minutes_per_series');
  const total = plannedSeriesDuration(count, perSeries);
  const hasDosePatch = ['series_count', 'minutes_per_series', 'duration_minutes']
    .some((key) => Object.prototype.hasOwnProperty.call(item.working || {}, key));
  if (total && (hasDosePatch || Number(item.minutes) !== total)) {
    // Keep all three values aligned even when only one input was changed.
    // The RPC validates the product against activity_minutes and rejects a
    // stale duration before writing the snapshot.
    raw.series_count = Number(count);
    raw.minutes_per_series = Number(perSeries);
    raw.duration_minutes = total;
  }
  return raw;
};

const plannedLibraryActivityMinutes = (item) => {
  const count = getPlannedLibraryValue(item, 'series_count');
  const perSeries = getPlannedLibraryValue(item, 'minutes_per_series');
  const total = plannedSeriesDuration(count, perSeries);
  const hasDosePatch = ['series_count', 'minutes_per_series', 'duration_minutes']
    .some((key) => Object.prototype.hasOwnProperty.call(item.working || {}, key));
  if (total && (hasDosePatch || Number(item.minutes) !== total)) return total;
  if (Object.prototype.hasOwnProperty.call(item.working || {}, 'duration_minutes') &&
      positiveInteger(item.working.duration_minutes)) return Number(item.working.duration_minutes);
  return item.minutes === '' ? null : Number(item.minutes);
};

export const parseSessionMaterial = (value) => {
  const found = new Set();
  const materials = [];
  for (const part of String(value || '').split(/[,;\n]+/)) {
    const material = part.trim().replace(/\s+/g, ' ');
    const key = material.toLocaleLowerCase('es');
    if (material && !found.has(key)) { found.add(key); materials.push(material); }
  }
  return materials;
};

export const sessionMaterialKey = (value) => String(value || '').trim()
  .replace(/\s+/g, ' ').toLocaleLowerCase('es');

export const sessionExerciseMaterials = (slots = []) => {
  const found = new Set();
  const materials = [];
  for (const slot of slots) for (const item of slot.items || []) {
    const written = item.kind === 'library_task' ? getPlannedLibraryValue(item, 'material') : '';
    for (const material of parseSessionMaterial(written)) {
      const key = sessionMaterialKey(material);
      if (material && !found.has(key)) { found.add(key); materials.push(material); }
    }
  }
  return materials;
};

export const deriveSessionMaterial = (slots = []) => sessionExerciseMaterials(slots).join(', ');

export const readSessionMaterialState = (value) => value?.version === 1 &&
  Array.isArray(value.manual) && Array.isArray(value.excluded) &&
  value.manual.every((entry) => typeof entry === 'string') &&
  value.excluded.every((entry) => typeof entry === 'string')
  ? { version: 1, manual: parseSessionMaterial(value.manual.join(',')),
    excluded: [...new Set(value.excluded.map(sessionMaterialKey).filter(Boolean))] } : null;

export const sessionMaterialStateFromInput = (input, slots, previous = null) => {
  const desired = parseSessionMaterial(input);
  const desiredKeys = new Set(desired.map(sessionMaterialKey));
  const automatic = sessionExerciseMaterials(slots);
  const autoKeys = new Set(automatic.map(sessionMaterialKey));
  const previousManual = new Set((previous?.manual || []).map(sessionMaterialKey));
  return { version: 1,
    manual: desired.filter((entry) => !autoKeys.has(sessionMaterialKey(entry)) ||
      previousManual.has(sessionMaterialKey(entry))),
    excluded: [...new Set([...(previous?.excluded || []),
      ...automatic.map(sessionMaterialKey)].map(sessionMaterialKey)
      .filter((key) => key && !desiredKeys.has(key)))],
  };
};

export const composeSessionMaterial = (slots, state) => {
  const normalized = readSessionMaterialState(state);
  if (!normalized) return '';
  const excluded = new Set(normalized.excluded);
  return parseSessionMaterial([...sessionExerciseMaterials(slots)
    .filter((entry) => !excluded.has(sessionMaterialKey(entry))),
  ...normalized.manual].join(', ')).join(', ');
};

const stableJson = (value) => Array.isArray(value) ? value.map(stableJson)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableJson(value[key])]))
    : value;

const comparablePlannedWorking = (item) => {
  const working = { ...(item.working || {}) };
  const doseKeys = ['series_count', 'minutes_per_series', 'duration_minutes'];
  if (doseKeys.some((key) => Object.prototype.hasOwnProperty.call(working, key))) {
    const duration = plannedSeriesDuration(getPlannedLibraryValue(item, 'series_count'),
      getPlannedLibraryValue(item, 'minutes_per_series'));
    if (duration) {
      working.series_count = Number(getPlannedLibraryValue(item, 'series_count'));
      working.minutes_per_series = Number(getPlannedLibraryValue(item, 'minutes_per_series'));
      working.duration_minutes = duration;
    }
  }
  return stableJson(Object.fromEntries(Object.entries(working).map(([key, value]) => [key,
    doseKeys.includes(key) && positiveInteger(value) !== null ? Number(value) : value])));
};

export const reconcilePlannedDoseSave = (pending, saved, revision) => {
  const serverSlots = new Map(saved.slots.map((slot) => [slot.id, slot]));
  if (saved.id !== pending.id || saved.revision !== revision ||
      saved.slots.length !== pending.slots.length || pending.slots.some((slot) => {
        const remote = serverSlots.get(slot.id);
        return !remote || remote.phase !== slot.phase || remote.items.length !== slot.items.length ||
          slot.items.some((item, index) => {
            const received = remote.items[index];
            return received.id !== item.id || received.kind !== item.kind ||
              (item.kind === 'library_task' && (!received.snapshot || received.sourceTaskId !== item.sourceTaskId));
          });
      })) return null;
  return {
    ...pending, revision, session_number: saved.session_number,
    slots: pending.slots.map((slot) => ({
      ...slot, items: slot.items.map((item, index) => item.kind === 'library_task'
        ? { ...item, snapshot: serverSlots.get(slot.id).items[index].snapshot }
        : item),
    })),
  };
};

export const assertPlanned03cReload = (expected, actual, revision, allowOperationalRenumber = false) => {
  const expectedItems = expected.slots.flatMap((slot) => slot.items);
  const actualItems = actual.slots.flatMap((slot) => slot.items);
  const actualById = new Map(actualItems.map((item) => [item.id, item]));
  const orderedExpected = PLANNED_PHASES.flatMap((phase) =>
    expected.slots.filter((slot) => slot.phase === phase.key));
  const sameSlots = orderedExpected.length === actual.slots.length &&
    orderedExpected.every((slot, index) => {
      const received = actual.slots[index];
      return received?.id === slot.id && received.phase === slot.phase &&
        Number(received.duration) === Number(slot.duration) &&
        received.items.map((item) => item.id).join(',') === slot.items.map((item) => item.id).join(',');
    });
  if ((allowOperationalRenumber ? actual.revision < revision : actual.revision !== revision) ||
      actual.session_date !== expected.session_date ||
      JSON.stringify(stableJson(actual.header)) !== JSON.stringify(stableJson(expected.header)) ||
      !sameSlots ||
      (!allowOperationalRenumber && expected.session_number != null &&
        actual.session_number !== expected.session_number) ||
      (allowOperationalRenumber && expected.session_number != null &&
        actual.session_number == null) ||
      expectedItems.length !== actualItems.length ||
      expectedItems.some((item) => {
        const received = actualById.get(item.id);
        return !received || received.kind !== item.kind ||
          (item.kind === 'free' && (received.title !== item.title ||
            received.description !== item.description || received.comments !== item.comments ||
            received.minutes !== text(item.minutes === '' ? null : Number(item.minutes)) ||
            JSON.stringify(stableJson(received.statisticalClassification)) !==
              JSON.stringify(stableJson(item.statisticalClassification)))) ||
          (item.kind === 'library_task' && (!received.snapshot ||
            received.sourceTaskId !== item.sourceTaskId ||
            received.minutes !== text(plannedLibraryActivityMinutes(item)) ||
            JSON.stringify(comparablePlannedWorking(received)) !==
              JSON.stringify(comparablePlannedWorking(item))));
      })) throw new Error('La lectura posterior no coincide con el guardado de sesión; verifica la revisión antes de continuar.');
};

export const createPlannedLibraryItem = (id, task) => ({
  id, kind: 'library_task', sourceTaskId: task.id, snapshot: null,
  ...(task.objectiveEntries ? { objectiveEntries: task.objectiveEntries } : {}),
  previewMedia: task.media || [],
  hasUploadedImages: Boolean(task.hasUploadedImages ||
    (String(task.attachment_mime || '').startsWith('image/') && task.attachment_path) ||
    task.preview_path),
  preview: Object.fromEntries([
    'name', 'description', 'objective', 'material', 'technical_content',
    'tactical_content', 'observations', 'editor_payload', 'duration_minutes',
    'exercise_rules', 'tactical_content_offensive', 'tactical_content_defensive',
    'series_count', 'minutes_per_series',
    'space_width_m', 'space_length_m',
  ].map((field) => [field, task[field]])),
  working: {}, minutes: task.duration_minutes == null ? '' : String(task.duration_minutes),
});

export const createEmptyPlannedEditor = () => ({
  id: null,
  revision: null,
  planning_state: 'draft',
  cancelled_at: null,
  session_number: null,
  session_date: '',
  header: Object.fromEntries(PLANNED_HEADER_FIELDS.map((field) => [field, ''])),
  slots: [],
});

export const hydratePlannedEditor = (session, slots = [], items = []) => {
  const bySlot = new Map();
  for (const item of items) {
    const list = bySlot.get(item.slot_id) || [];
    if (item.kind === 'free') list.push({
      id: item.id,
      kind: 'free',
      title: text(item.free_title),
      statisticalClassification: item.statistical_classification || null,
      description: text(item.free_description),
      comments: text(item.free_comments),
      url: text(item.free_url),
      video_urls: normalizePlannedVideoUrls(item.free_video_links?.length ? item.free_video_links : item.free_url),
      minutes: text(item.activity_minutes),
      sort_order: item.sort_order,
    });
    else if (item.kind === 'library_task') list.push({
      id: item.id, kind: 'library_task',
      sourceTaskId: item.source_task_uuid_snapshot,
      snapshot: item.task_snapshot, working: { ...item.task_snapshot?.working,
        ...(item.library_video_edits?.length
          ? { video_urls: (() => {
              const latest = item.library_video_edits.at(-1);
              if (Array.isArray(latest.video_urls)) return normalizePlannedVideoUrls(latest.video_urls);
              const snapshotVideos = (item.task_snapshot?.media || [])
                .filter((media) => media?.source === 'url' && media?.kind === 'video')
                .map((media) => media.original_url || media.originalUrl);
              const originalPrimary = snapshotVideos[0];
              return normalizePlannedVideoUrls([latest.video_url, ...snapshotVideos.filter((url) => url !== originalPrimary)]);
            })() }
          : {}) },
      minutes: text(item.activity_minutes), sort_order: item.sort_order,
    });
    else list.push({ id: item.id, kind: item.kind, sort_order: item.sort_order });
    if (item.objectiveEntries) list[list.length - 1].objectiveEntries = item.objectiveEntries;
    bySlot.set(item.slot_id, list);
  }
  const header = Object.fromEntries(PLANNED_HEADER_FIELDS.map((field) => [
    field, field === 'starts_at' ? timeInput(session[field]) : text(session[field]),
  ]));
  return {
    id: session.id,
    revision: session.revision,
    planning_state: session.planning_state,
    cancelled_at: session.cancelled_at || null,
    session_number: session.session_number,
    session_date: text(session.session_date),
    header,
    slots: [...slots].sort((a, b) =>
      PLANNED_PHASES.findIndex((phase) => phase.key === a.phase) -
        PLANNED_PHASES.findIndex((phase) => phase.key === b.phase) ||
      a.sort_order - b.sort_order || a.id.localeCompare(b.id)).map((slot) => ({
      id: slot.id,
      phase: slot.phase,
      duration: text(slot.duration_minutes),
      items: (bySlot.get(slot.id) || []).sort((a, b) =>
        a.sort_order - b.sort_order || a.id.localeCompare(b.id)),
    })),
  };
};

export const getPlannedDuration = (slots = []) =>
  slots.reduce((total, slot) => total + (Number(slot.duration_minutes ?? slot.duration) || 0), 0);

export const getPlannedEditorIssues = (editor, season) => {
  const issues = [];
  const add = (message, field, slotId = null, itemId = null) =>
    issues.push({ message, field, slotId, itemId });
  if (!editor.session_date || editor.session_date < season.starts_on ||
      editor.session_date > season.ends_on) {
    add('La fecha debe estar dentro de la temporada seleccionada.', 'session_date');
  }
  const seenSlots = new Set();
  const seenItems = new Set();
  const orderedSlots = [
    ...PLANNED_PHASES.flatMap((phase) => editor.slots.filter((slot) => slot.phase === phase.key)),
    ...editor.slots.filter((slot) => !PLANNED_PHASES.some((phase) => phase.key === slot.phase)),
  ];
  for (const [slotIndex, slot] of orderedSlots.entries()) {
    const exercise = `Ejercicio ${slotIndex + 1}`;
    if (!PLANNED_PHASES.some((phase) => phase.key === slot.phase) ||
        !slot.id || seenSlots.has(slot.id)) add(`${exercise}: identidad o fase inválida.`, 'phase', slot.id);
    seenSlots.add(slot.id);
    const minutes = positiveInteger(slot.duration);
    if (!minutes || minutes > 2147483647) add(`${exercise}: indica una duración positiva en minutos.`, 'duration', slot.id);
    if (!slot.items.length) add(`${exercise}: la Tarea A es obligatoria.`, 'items', slot.id);
    if (slot.items.length > 2) add(`${exercise}: 03B admite un máximo de dos tareas.`, 'items', slot.id);
    for (const [itemIndex, item] of slot.items.entries()) {
      const task = `${exercise}, Tarea ${String.fromCharCode(65 + itemIndex)}`;
      if (!item.id || seenItems.has(item.id)) add(`${task}: identidad inválida o repetida.`, 'id', slot.id, item.id);
      seenItems.add(item.id);
      if (item.kind === 'library_task') {
        if (!item.sourceTaskId || (!item.snapshot && !item.preview))
          add(`${task}: falta el origen o la copia de Biblioteca.`, 'library', slot.id, item.id);
        if (item.snapshot && (item.snapshot.source_task_id !== item.sourceTaskId ||
            item.snapshot.snapshot_version !== 1 || !item.snapshot.source || !item.snapshot.working))
          add(`${task}: snapshot de Biblioteca incompatible.`, 'library', slot.id, item.id);
        const name = text(getPlannedLibraryValue(item, 'name'));
        if (!name.trim() || name.length > 160)
          add(`${task}: escribe un nombre de hasta 160 caracteres.`, 'name', slot.id, item.id);
        const videoValues = Object.prototype.hasOwnProperty.call(item.working || {}, 'video_urls')
          ? (Array.isArray(item.working.video_urls) ? item.working.video_urls : [null])
          : [item.working?.video_url];
        if (videoValues.length > 50 || videoValues.some((url) => url != null && !validPlannedHttpsLink(url)) ||
            normalizePlannedVideoUrls(videoValues).length !== videoValues.filter((url) => url != null && String(url).trim()).length) {
          add(`${task}: utiliza enlaces HTTPS válidos y no repetidos.`, 'url', slot.id, item.id);
        }
        for (const field of ['exercise_rules', 'tactical_content_offensive', 'tactical_content_defensive']) {
          if (String(getPlannedLibraryValue(item, field) ?? '').length > 10000)
            add(`${task}: el contenido supera 10000 caracteres.`, field, slot.id, item.id);
        }
        const count = getPlannedLibraryValue(item, 'series_count');
        const perSeries = getPlannedLibraryValue(item, 'minutes_per_series');
        const hasCount = count !== null && count !== undefined && count !== '';
        const hasPerSeries = perSeries !== null && perSeries !== undefined && perSeries !== '';
        if (hasCount !== hasPerSeries || (hasCount && !plannedSeriesDuration(count, perSeries)))
          add(`${task}: indica series y minutos por serie como enteros positivos.`, 'series', slot.id, item.id);
        if (hasCount && hasPerSeries && plannedSeriesDuration(count, perSeries) &&
            Number(item.minutes) !== plannedSeriesDuration(count, perSeries))
          add(`${task}: el tiempo propio debe coincidir con la duración por series.`, 'minutes', slot.id, item.id);
      } else if (item.kind !== 'free') {
        add(`${task}: tipo de tarea no admitido.`, 'library', slot.id, item.id);
      } else {
        if (!item.title.trim() || item.title.length > 160) {
          add(`${task}: escribe un título de hasta 160 caracteres.`, 'title', slot.id, item.id);
        }
        if (item.description.length > 10000) add(`${task}: la descripción supera 10000 caracteres.`, 'description', slot.id, item.id);
        if (item.comments.length > 5000) add(`${task}: los comentarios superan 5000 caracteres.`, 'comments', slot.id, item.id);
        if (item.url && (item.url.length > 2048 || !/^https:\/\/[^\s<>]+$/.test(item.url))) {
          add(`${task}: utiliza un enlace HTTPS de hasta 2048 caracteres.`, 'url', slot.id, item.id);
        }
      }
      if (item.minutes !== '') {
        const itemMinutes = positiveInteger(item.minutes);
        if (!itemMinutes || itemMinutes > minutes) {
          add(`${task}: la duración propia debe ser positiva y no superar el ejercicio.`, 'minutes', slot.id, item.id);
        }
      }
    }
  }
  const headerLimits = {
    location: 300, period_label: 160, morphology_pattern: 160,
    next_opponent_label: 300, objectives: 10000, notes: 10000,
    material: 5000, staff_observations: 10000,
  };
  for (const [field, max] of Object.entries(headerLimits)) {
    if (editor.header[field]?.length > max) add(`El campo ${field} supera ${max} caracteres.`, field);
  }
  if (editor.header.starts_at && !/^([01]\d|2[0-3]):[0-5]\d$/.test(editor.header.starts_at)) {
    add('La hora de inicio debe tener formato HH:MM.', 'starts_at');
  }
  return issues;
};

export const validatePlannedEditor = (editor, season) =>
  [...new Set(getPlannedEditorIssues(editor, season).map((issue) => issue.message))];

export const buildPlannedSavePayload = (editor, original) => {
  const p_header = {};
  for (const field of PLANNED_HEADER_FIELDS) {
    const next = editor.header[field] || '';
    const previous = original?.header[field] || '';
    if (next !== previous) p_header[field] = next || null;
  }
  const originalSlots = new Set((original?.slots || []).map((slot) => slot.id));
  const originalItems = new Set((original?.slots || []).flatMap((slot) => slot.items.map((item) => item.id)));
  const desiredSlots = new Set(editor.slots.map((slot) => slot.id));
  const desiredItems = new Set(editor.slots.flatMap((slot) => slot.items.map((item) => item.id)));
  const p_slots = editor.slots.map((slot) => ({
    id: slot.id,
    phase: slot.phase,
    sort_order: editor.slots.filter((other) => other.phase === slot.phase)
      .findIndex((other) => other.id === slot.id),
    duration_minutes: Number(slot.duration),
    items: slot.items.map((item, index) => item.kind === 'library_task' ? {
      id: item.id,
      sort_order: index,
      kind: 'library_task',
      activity_minutes: plannedLibraryActivityMinutes(item),
      ...(!item.snapshot ? {
        source_task_id: item.sourceTaskId,
        // The first save creates the immutable snapshot.  Keep only the
        // per-session dosage patch here; the store bootstraps the snapshot
        // and applies this patch in a CAS-safe follow-up RPC.
        ...(Object.keys(plannedLibraryDosePatch(item)).length
          ? { working: plannedLibraryDosePatch(item) } : {}),
      } : (() => {
        const previous = original?.slots.flatMap((row) => row.items).find((row) => row.id === item.id);
        const patch = plannedLibraryDosePatch(item, previous);
        return Object.keys(patch).length ? { working: patch } : {};
      })()),
    } : ({
      id: item.id,
      sort_order: index,
      kind: 'free',
      free_title: item.title,
      statistical_classification: item.statisticalClassification || null,
      statistical_classification_expected: original?.slots.flatMap(row => row.items).find(row => row.id === item.id)?.statisticalClassification || null,
      free_description: item.description || null,
      free_comments: item.comments || null,
      free_url: item.url || null,
      activity_minutes: item.minutes === '' ? null : Number(item.minutes),
    })),
  }));
  return {
    p_session_id: editor.id,
    p_expected_revision: editor.revision,
    p_session_date: editor.session_date,
    p_header,
    p_slots,
    p_requested_number: null,
    p_removed_slot_ids: [...originalSlots].filter((id) => !desiredSlots.has(id)),
    p_removed_item_ids: [...originalItems].filter((id) => !desiredItems.has(id)),
  };
};
