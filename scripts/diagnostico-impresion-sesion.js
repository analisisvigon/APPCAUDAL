// Ejecutar como fragmento de DevTools con la ficha individual abierta.
(async () => {
  await document.fonts.ready;
  const root = document.querySelector('body > .planned-print-portal:not(.planned-print-batch-portal) .planned-print-pages');
  if (!root) throw new Error('Abre la ficha individual de la sesión y vuelve a ejecutar el fragmento.');
  const tolerance = 4;
  const sheets = [...root.querySelectorAll(':scope > .planned-print-sheet')];
  const round = n => Math.round(n * 100) / 100;
  const height = n => n ? round(n.getBoundingClientRect().height) : 0;
  const selector = (node, sheet) => {
    const path = [];
    while (node && node !== sheet) {
      path.unshift(node.localName + [...node.classList].map(c => '.' + c).join('') +
        ':nth-child(' + ([...node.parentElement.children].indexOf(node) + 1) + ')');
      node = node.parentElement;
    }
    return path.join(' > ') || '.planned-print-sheet';
  };
  const measure = (sheet, index) => {
    const box = sheet.getBoundingClientRect();
    const css = getComputedStyle(sheet);
    const top = box.top + parseFloat(css.paddingTop);
    const bottom = box.bottom - parseFloat(css.paddingBottom);
    const right = box.right - parseFloat(css.paddingRight);
    const blockers = [];
    const boundary = '.planned-print-exercise,.planned-print-roster,.planned-print-field,img,svg';
    const internal = '.planned-print-exercise,.planned-print-tasks,.planned-print-task,.planned-print-task-content,.planned-print-development,.planned-print-graphic,.planned-distribution-field,.planned-distribution-legend';
    let end = top;
    const outside = [];
    for (const n of [sheet, ...sheet.querySelectorAll('*')]) {
      const r = n.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (n !== sheet) end = Math.max(end, r.bottom);
      const dy = n.scrollHeight - n.clientHeight;
      const dx = n.scrollWidth - n.clientWidth;
      const edge = n !== sheet && (r.bottom > bottom + tolerance || r.right > right + tolerance);
      const internalFail = (n === sheet || n.matches(internal)) && (dy > tolerance || dx > tolerance);
      if (!edge && !internalFail) continue;
      const entry = { elemento: selector(n, sheet), ejercicio: n.closest('[data-print-slot-id]')?.dataset.printSlotId,
        x: round(r.left-box.left), y: round(r.top-box.top), ancho: round(r.width), alto: round(r.height),
        excesoInferior: round(Math.max(0,r.bottom-bottom)), excesoDerecho: round(Math.max(0,r.right-right)),
        scrollExtraY: dy, scrollExtraX: dx, overflowY: getComputedStyle(n).overflowY };
      if (internalFail || (edge && n.matches(boundary))) blockers.push(entry);
      else if (edge) outside.push(entry);
    }
    const parts = [...sheet.children].map(n => ({ bloque: n.className, alto: height(n) }));
    const exercises = [...sheet.querySelectorAll('[data-print-slot-id]')].map(n => ({
      id: n.dataset.printSlotId, ejercicio: n.querySelector('.planned-print-exercise-head strong')?.textContent,
      alto: height(n), tareas: n.querySelectorAll('[data-print-task-id]').length,
      superaUmbralDeLineas: n.classList.contains('planned-print-exercise-overflow'),
    }));
    return { pagina: index + 1, alturaUtil: round(bottom-top), alturaOcupadaPorCajas: round(end-top),
      espacioRestante: round(bottom-end), alturaScrollHoja: sheet.scrollHeight,
      cabecera: round(parts.filter(p => /planned-print-(identity|meta|cover-details|page-title)/.test(p.bloque))
        .reduce((sum,p) => sum+p.alto,0)), jugadores: height(sheet.querySelector('.planned-print-roster')),
      distribuciones: [...sheet.querySelectorAll('.planned-print-cover-lower > .planned-distribution-board')].map(board => ({
        nombre: board.getAttribute('aria-label'), alto: height(board),
        partes: [...board.children].map(child => ({ clase: child.className, alto: height(child) })),
      })),
      bloques: parts, ejercicios: exercises, bloqueos: blockers, otrosElementosFuera: outside };
  };
  const capture = () => sheets.map(measure);
  const density = root.dataset.density;
  const avisoVisible = !!document.querySelector('.planned-document-print-warning');
  let normal, compacta;
  try {
    delete root.dataset.density;
    normal = capture();
    root.dataset.density = 'compact';
    compacta = capture();
  } finally {
    if (density === undefined) delete root.dataset.density;
    else root.dataset.density = density;
  }
  const exercises = normal.flatMap(p => p.ejercicios);
  const first = exercises[0];
  const motivoPortada = normal[0]?.ejercicios.length ? 'La primera actividad cumple los criterios de portada.'
    : !first ? 'Sin ejercicios.'
    : exercises.length > 1 && !first.ejercicio?.startsWith('ACTIVACIÓN') ? 'Hay varios ejercicios y el primero no es una activación.'
    : first.tareas > 1 ? 'La portada solo admite ejercicios de una tarea.'
    : first.superaUmbralDeLineas ? 'El primer ejercicio supera la estimación de líneas para portada.'
    : 'Con varios ejercicios, solo la primera activación puede entrar en portada.';
  const report = { sesion: root.dataset.sessionNumber, fecha: root.dataset.sessionDate, unidad: 'px CSS',
    tolerancia: tolerance, avisoVisible, densidadAlAbrir: density || 'normal', motivoPortada,
    criterio: 'Orden activación, principal y vuelta a la calma. Portada admite el único ejercicio o la primera activación con una tarea y hasta 18 líneas estimadas (55 caracteres por línea). El resto se asigna a la segunda hoja y se mide en el DOM.',
    imagenesPendientes: [...root.querySelectorAll('img')].filter(img => !img.complete).length,
    normal, compacta };
  const json = JSON.stringify(report, null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `sesion-${report.sesion}-${report.fecha}-impresion.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  console.log('Informe generado', link.download);
  return report;
})();
