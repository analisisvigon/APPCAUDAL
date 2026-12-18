const EPSILON_PX = 4;
const PX_PER_MM = 96 / 25.4;
const guardedEdges = '.planned-print-external-identity,.planned-print-external-roster,.planned-print-exercise,.planned-print-roster,.planned-print-field,.planned-distribution-field,img,svg';
const guardedContents = '.planned-print-external-identity,.planned-print-external-roster,.planned-print-exercise,.planned-print-tasks,.planned-print-task,.planned-print-task-content,.planned-print-development,.planned-print-graphic,.planned-print-task-objectives,.planned-print-video-links';
const detailBlocks = '.planned-print-identity,.planned-print-meta,.planned-print-cover-details,.planned-print-roster,.planned-print-cover-lower,.planned-print-exercise,.planned-print-task-name,.planned-print-task-objectives,.planned-print-development,.planned-print-graphic,.planned-print-video-links';

const cssNumber = (style, property) => parseFloat(style[property]) || 0;
const boundsFor = (sheet) => {
  const box = sheet.getBoundingClientRect();
  const style = getComputedStyle(sheet);
  return {
    top: (box.top ?? box.bottom - sheet.clientHeight) + cssNumber(style, 'paddingTop'),
    bottom: box.bottom - cssNumber(style, 'paddingBottom'),
    right: box.right - cssNumber(style, 'paddingRight'),
  };
};
const pageExcess = (node, bounds) => {
    const rect = node.getBoundingClientRect();
    return { x: Math.max(0, rect.right - bounds.right), y: Math.max(0, rect.bottom - bounds.bottom) };
};
const scrollExcess = node => ({
  x: Math.max(0, (node.scrollWidth || 0) - (node.clientWidth || 0)),
  y: Math.max(0, (node.scrollHeight || 0) - (node.clientHeight || 0)),
});
const exceeds = excess => excess.x > EPSILON_PX || excess.y > EPSILON_PX;

const blockLabel = (node) => {
  const exercise = node.closest?.('.planned-print-exercise');
  const exerciseName = exercise?.querySelector?.('.planned-print-exercise-head strong')?.textContent?.trim();
  const taskName = node.closest?.('.planned-print-task')?.querySelector?.('.planned-print-task-name strong')?.textContent?.trim();
  const activity = taskName || exerciseName || 'una actividad';
  if (node.matches?.('.planned-distribution-field,.planned-distribution-legend')) return 'distribución táctica de portada';
  if (node.classList?.contains('planned-print-roster')) return 'plantilla de jugadores';
  if (node.classList?.contains('planned-print-field')) return 'datos generales';
  if (node.matches?.('.planned-print-task-objectives')) return `objetivos de ${activity}`;
  if (node.matches?.('.planned-print-video-links')) return `enlaces de ${activity}`;
  if (node.classList?.contains('planned-print-development')) return `texto de ${activity}`;
  if (node.classList?.contains('planned-print-graphic') || node.matches?.('img,svg')) {
    return `representación gráfica de ${activity}`;
  }
  return taskName || exerciseName || 'composición de la hoja';
};

const printDocuments = (root) => root?.matches?.('.planned-print-pages')
  ? [root] : [...(root?.querySelectorAll?.('.planned-print-pages') || [])];
const documentLabel = (documentNode, index) => {
  const number = documentNode.dataset.sessionNumber;
  const date = documentNode.dataset.sessionDate;
  return [documentNode.dataset.sessionTitle || (number !== undefined && number !== '' ? `sesión ${number}` : `sesión ${index + 1}`), date]
    .filter(Boolean).join(' · ');
};

function inspectPrint(root, includeMeasurements = false) {
  const documents = printDocuments(root);
  const issues = [], measurements = [];
  if (!documents.length) issues.push({ reason: 'No se encontró la vista imprimible.' });
  documents.forEach((documentNode, documentIndex) => {
    const sheets = [...documentNode.querySelectorAll(':scope > .planned-print-sheet')];
    const label = documentLabel(documentNode, documentIndex);
    if (!sheets.length) issues.push({ label, reason: 'no contiene hojas' });
    if (sheets.length > 2) issues.push({ label, reason: `necesita ${sheets.length} hojas` });
    sheets.forEach((sheet, sheetIndex) => {
      const bounds = boundsFor(sheet);
      const hits = new Map();
      for (const node of sheet.querySelectorAll(guardedContents)) {
        const excess = scrollExcess(node);
        if (exceeds(excess)) hits.set(node, { internal: excess });
      }
      for (const node of sheet.querySelectorAll(guardedEdges)) {
        const excess = pageExcess(node, bounds);
        if (exceeds(excess)) hits.set(node, { ...hits.get(node), page: excess });
      }
      if (!hits.size && exceeds(scrollExcess(sheet))) hits.set(sheet, { internal: scrollExcess(sheet) });
      const page = sheetIndex + 1;
      const blockers = [...hits].map(([node, excess]) => ({
        label, page, block: blockLabel(node), reason: 'el contenido desborda el A4 horizontal',
        ...(includeMeasurements ? {
          element: node.getAttribute?.('class') || node.localName,
          exerciseId: node.closest?.('[data-print-slot-id]')?.dataset.printSlotId,
          taskId: node.closest?.('[data-print-task-id]')?.dataset.printTaskId,
          heightPx: node.getBoundingClientRect().height,
          internalOverflowPx: excess.internal, outsidePagePx: excess.page,
        } : {}),
      }));
      issues.push(...blockers);
      if (!includeMeasurements) return;
      const nodes = [...sheet.querySelectorAll(detailBlocks)];
      const availablePx = bounds.bottom - bounds.top;
      const end = Math.max(bounds.top, ...[...sheet.children, ...nodes].map(node => node.getBoundingClientRect().bottom));
      const occupiedPx = Math.max(end - bounds.top, sheet.scrollHeight - (sheet.clientHeight - availablePx));
      measurements.push({
        label, page, availablePx, occupiedPx, remainingPx: availablePx - occupiedPx,
        excessPx: Math.max(0, occupiedPx - availablePx),
        excessMm: Math.max(0, occupiedPx - availablePx) / PX_PER_MM,
        blocks: nodes.map(node => {
          const box = node.getBoundingClientRect();
          return {
            element: node.getAttribute('class'), heightPx: box.height,
            topPx: box.top - bounds.top, bottomPx: box.bottom - bounds.top,
            excessBelowMarginPx: Math.max(0, box.bottom - bounds.bottom),
            exerciseId: node.closest('[data-print-slot-id]')?.dataset.printSlotId,
            taskId: node.closest('[data-print-task-id]')?.dataset.printTaskId,
          };
        }),
        blockers,
      });
    });
  });
  return { issues, measurements };
}

export function plannedSessionPrintIssues(root) {
  return inspectPrint(root).issues;
}

export function plannedSessionPrintReport(root) {
  const documents = printDocuments(root);
  const densities = documents.map(node => node.dataset.density);
  const report = { unit: 'px CSS', tolerancePx: EPSILON_PX,
    pendingImages: [...(root?.querySelectorAll('img') || [])].filter(image => !image.complete).length };
  try {
    for (const density of ['normal', 'compact']) {
      documents.forEach(node => {
        if (density === 'compact') node.dataset.density = density;
        else delete node.dataset.density;
      });
      report[density] = inspectPrint(root, true);
    }
  } finally {
    documents.forEach((node, index) => {
      if (densities[index] === undefined) delete node.dataset.density;
      else node.dataset.density = densities[index];
    });
  }
  return report;
}

export function fitPlannedSessionPrint(root) {
  const documents = printDocuments(root);
  documents.forEach((documentNode) => { delete documentNode.dataset.density; });
  let issues = plannedSessionPrintIssues(root);
  if (!issues.length) return [];
  const affected = new Set(issues.map((issue) => issue.label));
  documents.forEach((documentNode, index) => {
    const label = documentLabel(documentNode, index);
    if (affected.has(label)) documentNode.dataset.density = 'compact';
  });
  issues = plannedSessionPrintIssues(root);
  return issues;
}

export function assertPlannedSessionPrintFits(root) {
  const issues = fitPlannedSessionPrint(root);
  if (!issues.length) return true;
  const affected = [...new Set(issues.map((issue) => issue.label).filter(Boolean))].join(', ');
  const blocks = [...new Set(issues.map((issue) => issue.block).filter(Boolean))].join(', ');
  throw new Error(`La impresión no se ha generado porque ${affected || 'la sesión'} no cabe completa y legible en un máximo de dos hojas A4 horizontales${blocks ? `. Bloque que desborda: ${blocks}` : ''}.`);
}
