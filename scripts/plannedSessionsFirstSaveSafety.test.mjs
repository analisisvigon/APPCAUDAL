import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { isRevisionConflictError } from '../src/utils/revisionConflict.js';

const source = readFileSync(new URL('../src/components/training/PlannedSessionsSection.jsx', import.meta.url), 'utf8');

assert.match(source, /let creating = false;[\s\S]*?creating = true;\s*const id = await createPlannedDraft\([\s\S]*?creating = false;/,
  'el primer guardado reconoce si falló antes de recibir el UUID del borrador');
assert.match(source, /else if \(creating\) \{\s*setCreationUncertain\(true\);/,
  'una respuesta incierta bloquea el reintento de creación');
assert.match(source, /creating && \['42501', '23514', '22023'\]\.includes\(cause\?\.code\)/,
  'un rechazo explícito de permisos o validación no se confunde con una respuesta incierta');
assert.match(source, /operationRef\.current \|\| creationUncertain\) return;/,
  'Guardar no vuelve a crear un borrador tras una respuesta incierta');
assert.match(source, /disabled=\{busy \|\| !dirty \|\| conflict \|\| creationUncertain \|\| dateNeedsReconciliation\}/,
  'el botón Guardar comunica el bloqueo');
assert.match(source, /const nextRevision = [\s\S]*?savePlannedSession\([\s\S]*?advance\(nextRevision\)[\s\S]*?const data = await loadPlannedSession\([\s\S]*?assertPlanned03cReload\(working, fresh, revision, orderChanged\)[\s\S]*?Guardado y verificado/,
  'el éxito completo solo se muestra después de confirmar y recargar el snapshot');
assert.match(source, /if \(!\['42501', '23514', '22023', '0A000', '22001'\].includes\(cause\?\.code\)\) setCreationUncertain\(true\);/,
  'si 03C confirma pero falla la recarga se bloquean nuevos guardados hasta verificar el snapshot');
assert.match(source, /if \(dateNeedsReconciliation\) \{[\s\S]*?return;[\s\S]*?const issues = getPlannedEditorIssues/,
  'el guardado 03A/03C no envía una fecha de plantilla congelada');
assert.match(source, /reconcilePlannedDate\(client, editor\.id, editor\.revision, editor\.session_date/,
  'la conciliación de fecha utiliza la revisión CAS de 04B');

// Exercise the actual save handler up to a failure after the creation RPC,
// or after the general-data CAS succeeds but its verification read fails.
const handler = source.slice(source.indexOf('const save = async () =>'), source.indexOf('const confirm = async', source.indexOf('const save = async () =>')));
for (const scenario of ['validation', 'conflict', 'lost-read', 'parallel-video-probe']) {
  const calls = [], errors = [], revisions = [], uncertain = [], conflicts = [];
  let allowRead = false;
  const fail = code => { throw Object.assign(new Error('fallo de prueba'), { code }); };
  const noop = () => {};
  const ctx = {
    editor: { session_date: '2026-11-30', header: {}, slots: [] }, selected: { id: 'cts' }, baseline: null,
    canEdit: true, busy: false, conflict: false, operationRef: { current: false }, creationUncertain: false,
    pendingSessionVerificationRef: { current: null },
    dateNeedsReconciliation: false, getPlannedEditorIssues: () => [], roster: [], guestsDirty: false,
    fieldDimensions: { length_m: '', width_m: '' }, fieldDirty: false, distribution: null,
    savableDistributionDirty: false, exerciseDimensionsDirty: false, v12Supported: false, valueDirty: false,
    mcDirty: false, mcV4Supported: false, materialSupported: false, rosterSyncReady: false,
    objectiveCatalog: {},
    rosterSyncProbeComplete: true, editorDirty: true, client: {}, hasPlannedLibraryItems: () => false,
    plannedLibraryVideoLinkChanges: () => [],
    plannedObjectiveChanges: () => [],
    plannedFreeVideoLinkChanges: () => scenario === 'parallel-video-probe' ? [{ urls: [], expected_urls: [] }] : [],
    checkPlannedFreeVideoLinksReady: async () => { calls.push('video-probe'); return true; },
    savePlannedLibraryVideoLinks: async () => {}, savePlannedFreeVideoLinks: async () => {},
    setEditor: noop, setBaseline: noop, setBusy: noop, setNotice: noop, setError: e => errors.push(e),
    setCreationUncertain: v => uncertain.push(v), setConflict: v => conflicts.push(v),
    createPlannedDraft: () => { calls.push('create'); return 'draft'; }, createEmptyPlannedEditor: () => ({}),
    buildPlannedSavePayload: e => e, savePlannedSession: (_client, e) => {
      calls.push('save'); revisions.push(e.revision);
      if (scenario !== 'lost-read') fail(scenario === 'conflict' ? '40001' : '23514');
      return 2;
    },
    loadPlannedSession: () => { calls.push('read'); if (!allowRead) fail('08006');
      return { session: { id: 'draft', revision: 2, header: {}, slots: [] }, slots: [], items: [] }; },
    readError: e => e.message, errorKind: e => e.code,
    isRevisionConflictError,
  };
  const invocation = scenario === 'parallel-video-probe' ? 'Promise.all([save(), save()])' : 'save()';
  await runInNewContext(handler + '\n' + invocation, ctx);
  const expectedCalls = scenario === 'parallel-video-probe' ? ['video-probe', 'create', 'save']
    : scenario === 'lost-read' ? ['create', 'save', 'read'] : ['create', 'save'];
  assert.deepEqual(calls, expectedCalls);
  assert.deepEqual(revisions, [1]);
  assert.match(errors.at(-1), /borrador creado/);
  assert.equal(conflicts.includes(true), scenario === 'conflict');
  assert.equal(uncertain.includes(true), scenario === 'lost-read');
  if (scenario === 'lost-read') assert.match(errors.at(-1), /datos generales y ejercicios/);
  if (scenario === 'lost-read') {
    allowRead = true;
    Object.assign(ctx, {
      hydratePlannedEditor: (session) => session, assertPlanned03cReload: () => {},
      BOARD_V11_ENABLED: false, loadPlannedRosterCandidates: async () => [],
      eligibleRosterCandidates: () => [], readPlannedSessionValue: () => ({ value: '', supported: false }),
      setCandidates: noop, setSelectedMembershipIds: noop, setInitialSelectedMembershipIds: noop,
      setBaselineSessionValue: noop, setValueSupported: noop, setUnsupportedItems: noop,
      setDistribution: noop,
      unsupportedSession: () => false, refreshList: async () => {},
    });
    await runInNewContext('recheckPendingSession()', ctx);
    assert.equal(ctx.pendingSessionVerificationRef.current, null);
    assert.ok(uncertain.includes(false), 'la relectura segura permite reanudar sin descartar dimensiones');
  }
}
console.log('planned sessions first-save safety audit passed');
