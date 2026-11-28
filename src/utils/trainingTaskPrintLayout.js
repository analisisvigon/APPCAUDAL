const MM_IN_PX = 96 / 25.4;
const EPSILON_PX = 3;

const round = (value) => Math.round(Number(value || 0) * 100) / 100;
const nodeName = (node) => {
  if (node.classList?.contains('task-export-header')) return 'cabecera';
  if (node.classList?.contains('task-export-summary')) return 'datos de organización';
  if (node.classList?.contains('task-export-main')) return 'zona principal';
  if (node.classList?.contains('task-export-footer')) return 'pie de ficha';
  if (node.matches?.('svg')) return 'pizarra';
  if (node.matches?.('img')) return 'imagen';
  return node.tagName?.toLowerCase?.() || 'elemento imprimible';
};
const selectorOf = (node) => {
  const tag = node.tagName?.toLowerCase?.() || 'element';
  const id = node.id ? `#${node.id}` : '';
  const classes = [...(node.classList || [])].slice(0, 3).map((name) => `.${name}`).join('');
  return `${tag}${id}${classes}`;
};

export const trainingTaskPrintDiagnostics = (sheet) => {
  const bounds = sheet.getBoundingClientRect();
  const style = getComputedStyle(sheet);
  const usable = {
    top: bounds.top + (parseFloat(style.paddingTop) || 0),
    right: bounds.right - (parseFloat(style.paddingRight) || 0),
    bottom: bounds.bottom - (parseFloat(style.paddingBottom) || 0),
    left: bounds.left + (parseFloat(style.paddingLeft) || 0),
  };
  const nodes = sheet.querySelectorAll(
    ':scope > .task-export-header,:scope > .task-export-summary,:scope > .task-export-main,:scope > .task-export-footer,.task-export-board > svg,.task-export-image img',
  );
  const elements = [...nodes].map((node) => {
    const rect = node.getBoundingClientRect();
    const nodeStyle = getComputedStyle(node);
    if (nodeStyle.display === 'none' || (!rect.width && !rect.height)) return null;
    const overflow = {
      top: Math.max(0, usable.top - rect.top),
      right: Math.max(0, rect.right - usable.right),
      bottom: Math.max(0, rect.bottom - usable.bottom),
      left: Math.max(0, usable.left - rect.left),
    };
    return {
      node, name: nodeName(node), selector: selectorOf(node),
      rect: { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height),
        top: round(rect.top), right: round(rect.right), bottom: round(rect.bottom), left: round(rect.left) },
      parentRect: node.parentElement ? (() => { const parent = node.parentElement.getBoundingClientRect(); return {
        x: round(parent.x), y: round(parent.y), width: round(parent.width), height: round(parent.height) }; })() : null,
      overflow: Object.fromEntries(Object.entries(overflow).map(([key, value]) => [key, round(value)])),
      scrollOverflow: { horizontal: round(node.scrollWidth - node.clientWidth), vertical: round(node.scrollHeight - node.clientHeight) },
      transform: nodeStyle.transform || 'none',
    };
  }).filter(Boolean);
  return {
    sheet: { rect: { x: round(bounds.x), y: round(bounds.y), width: round(bounds.width), height: round(bounds.height) },
      usable: Object.fromEntries(Object.entries(usable).map(([key, value]) => [key, round(value)])),
      padding: { top: style.paddingTop, right: style.paddingRight, bottom: style.paddingBottom, left: style.paddingLeft },
      scrollOverflow: { horizontal: round(sheet.scrollWidth - sheet.clientWidth), vertical: round(sheet.scrollHeight - sheet.clientHeight) } },
    elements,
    escaped: elements.filter(({ overflow }) => Object.values(overflow).some((value) => value > EPSILON_PX)),
  };
};

export function renderedBoardSize(board) {
  if (!board) return null;
  const rect = board.getBoundingClientRect();
  const viewBox = board.viewBox?.baseVal;
  if (!viewBox?.width || !viewBox?.height || !rect.width || !rect.height) return null;
  const ratio = viewBox.width / viewBox.height;
  const width = Math.min(rect.width, rect.height * ratio);
  return { width, height: width / ratio, ratio };
}

export function taskSheetFits(sheet) {
  return trainingTaskPrintIssues(sheet).length === 0;
}

const panelLabel = (panel) => panel.classList?.contains('task-export-content') ? 'explicaciones'
  : panel.classList?.contains('task-export-visual') ? 'representación gráfica' : 'zona principal';

export function trainingTaskPrintIssues(sheet) {
  const issues = [];
  const diagnostics = trainingTaskPrintDiagnostics(sheet);
  if (diagnostics.sheet.scrollOverflow.horizontal > EPSILON_PX || diagnostics.sheet.scrollOverflow.vertical > EPSILON_PX) {
    issues.push('la ficha completa excede el área imprimible');
  }
  const panels = [...sheet.querySelectorAll('.task-export-main, .task-export-content, .task-export-visual')];
  panels.forEach((panel) => {
    if (panel.scrollHeight > panel.clientHeight + EPSILON_PX || panel.scrollWidth > panel.clientWidth + EPSILON_PX) {
      issues.push(panelLabel(panel));
    }
  });
  diagnostics.escaped.forEach(({ name, overflow }) => {
    const directions = Object.entries(overflow).filter(([, value]) => value > EPSILON_PX)
      .map(([direction, value]) => `${direction} ${value}px`).join(', ');
    issues.push(`${name} exterior a los márgenes (${directions})`);
  });
  const board = sheet.querySelector('.task-export-board svg');
  const size = renderedBoardSize(board);
  if (!board) return [...new Set(issues)];
  if (!size) return [...new Set([...issues, 'pizarra sin dimensiones renderizadas'])];
  const pitchType = board.closest('.task-export-board')?.dataset.pitchType;
  const minimumHeightMm = pitchType === 'half' ? 36 : pitchType === 'blank' ? 40 : 45;
  if (size.height < minimumHeightMm * MM_IN_PX) issues.push('pizarra demasiado pequeña');
  return [...new Set(issues)];
}

// Una tarea equivale siempre a una hoja. Primero ajustamos espacios a la
// densidad mínima legible (9 pt); si aún desborda, se impide imprimir para no
// truncar contenido ni crear una continuación silenciosa.
export function fitTrainingTaskPrintSheets(sheets) {
  const overflow = [];
  for (const sheet of sheets) {
    delete sheet.dataset.density;
    delete sheet.dataset.fit;
    if (!taskSheetFits(sheet)) sheet.dataset.density = 'compact';
    if (!taskSheetFits(sheet)) sheet.dataset.fit = 'text-heavy';
    const issues = trainingTaskPrintIssues(sheet);
    if (issues.length) overflow.push({ name: sheet.dataset.taskName || sheet.dataset.taskId || 'tarea sin nombre',
      issues, diagnostics: trainingTaskPrintDiagnostics(sheet) });
  }
  if (overflow.length) {
    const error = new Error(`No se ha generado el documento: ${overflow.map(({ name, issues }) =>
      `«${name}» no cabe completa y legible en una sola hoja A4 horizontal (${issues.join(', ')})`).join('; ')}.`);
    error.printDiagnostics = overflow.map(({ name, diagnostics }) => ({ name,
      sheet: diagnostics.sheet, escaped: diagnostics.escaped.map(({ node: _node, ...entry }) => entry) }));
    throw error;
  }
  return { sheets: sheets.length, continuations: 0 };
}
