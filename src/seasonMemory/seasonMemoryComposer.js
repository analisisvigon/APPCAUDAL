import { jsPDF } from 'jspdf';
import { MEMORY_DOCUMENT_THEME } from './pdfTheme.js';
import { formatTrainingDuration } from './seasonMemoryTrainingUtils.js';
import { orderSeasonMemoryPlayers } from './seasonMemoryPlayerOrdering.js';
import { buildPlayerPositionMapModel } from '../utils/playerPositionMap.js';

const PAGE = { portrait: { width: 210, height: 297 }, landscape: { width: 297, height: 210 } };
const M = 14;
const C = { ink: [17, 24, 39], muted: [107, 114, 128], line: [209, 213, 219], paper: [255, 255, 255], dark: [17, 24, 39], soft: [243, 244, 246], accent: [148, 163, 184] };
function addPlayerPositionMap(pdf, usage, page) {
  const model = buildPlayerPositionMapModel(usage);
  if (!model.officialMinutes || !model.positions.length) return;
  pdf.setPage(page);
  const x = 145; const y = 216; const width = 20; const height = 37;
  pdf.setFillColor(11, 91, 70); pdf.setDrawColor(63, 143, 114); pdf.roundedRect(x, y, width, height, 1, 1, 'FD');
  pdf.setDrawColor(215, 245, 231); pdf.setLineWidth(.25); pdf.rect(x + 1.5, y + 1.5, width - 3, height - 3); pdf.line(x + 1.5, y + height / 2, x + width - 1.5, y + height / 2); pdf.circle(x + width / 2, y + height / 2, 2.2);
  model.markers.forEach((position) => { const markerX = x + 1.5 + position.coordinates.x * (width - 3); const markerY = y + 1.5 + position.coordinates.y * (height - 3); pdf.setFillColor(32, 191, 234); pdf.setDrawColor(255, 255, 255); pdf.circle(markerX, markerY, 1.4, 'FD'); text(pdf, position.markerNumber, markerX, markerY + .45, { size: 2.3, bold: true, color: [6, 20, 38], align: 'center' }); });
  const legendX = 168; text(pdf, 'POSICIONES', legendX, y + 3, { size: 4.2, bold: true, color: C.muted });
  model.positions.slice(0, 4).forEach((position, index) => { const yy = y + 9 + index * 6; text(pdf, `${position.markerNumber}. ${position.position}`, legendX, yy, { size: 4.1, bold: true, maxWidth: 27 }); text(pdf, `${Math.round(position.minutes)}' · ${position.percentage}%`, 196, yy + 3.5, { size: 3.8, color: C.muted, align: 'right' }); });
}
const text = (pdf, value, x, y, options = {}) => { pdf.setFont('helvetica', options.bold ? 'bold' : 'normal'); pdf.setFontSize(options.size || 9); pdf.setTextColor(...(options.color || C.ink)); pdf.text(String(value ?? ''), x, y, { align: options.align || 'left', maxWidth: options.maxWidth }); };
const wrap = (pdf, value, x, y, width, options = {}) => { pdf.setFont('helvetica', options.bold ? 'bold' : 'normal'); pdf.setFontSize(options.size || 9); pdf.setTextColor(...(options.color || C.ink)); const rows = pdf.splitTextToSize(String(value ?? ''), width); rows.forEach((row, i) => pdf.text(row, x, y + i * (options.leading || 5))); return y + rows.length * (options.leading || 5); };
const rect = (pdf, x, y, w, h, color, radius = 0) => { pdf.setFillColor(...color); radius ? pdf.roundedRect(x, y, w, h, radius, radius, 'F') : pdf.rect(x, y, w, h, 'F'); };
const safeUrl = (value) => { try { const url = new URL(String(value || '')); return url.protocol === 'https:' ? url.toString() : null; } catch { return null; } };
const trainingForPlayer = (rows = [], player) => {
  const eligible = rows.filter((row) => row.player_id === player.globalPlayerId && (!player.periods?.length || player.periods.some((period) => (!period.start || row.session_date >= period.start) && (!period.end || row.session_date <= period.end))));
  const bySession = new Map(); eligible.forEach((row) => { if (!bySession.has(row.session_id)) bySession.set(row.session_id, row.status); });
  const counts = { available: 0, adapted: 0, absent: 0, injured: 0, first_team: 0 }; bySession.forEach((status) => { if (Object.hasOwn(counts, status)) counts[status] += 1; });
  const total = bySession.size; const participated = counts.available + counts.adapted;
  return { total, participated, participationPercentage: total ? participated / total * 100 : null, counts };
};
async function loadImageData(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  if (url.startsWith('data:image/')) return url;
  const address = safeUrl(url); if (!address) return null;
  try { const response = await fetch(address, { signal: AbortSignal.timeout(8000) }); const type = response.headers.get('content-type') || ''; if (!response.ok || !type.startsWith('image/')) return null; const bytes = new Uint8Array(await response.arrayBuffer()); if (bytes.length > 1_000_000) return null; let binary = ''; for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768)); return `data:${type};base64,${btoa(binary)}`; } catch { return null; }
}
export async function resolveSeasonMemoryPlayerImages(players = []) { const entries = await Promise.all(players.map(async (player) => [player.globalPlayerId, await loadImageData(player.photoUrl || player.image)])); return Object.fromEntries(entries.filter(([, value]) => value)); }

function addHeader(pdf, title, orientation = 'portrait') { const { width } = PAGE[orientation]; rect(pdf, 0, 0, width, 5, C.dark); text(pdf, 'NEXO CLUB', M, 16, { size: 8, bold: true, color: C.dark }); text(pdf, title.toUpperCase(), width - M, 16, { size: 7, color: C.muted, align: 'right' }); pdf.setDrawColor(...C.line); pdf.line(M, 22, width - M, 22); }
function addFooter(pdf, context, orientation = 'portrait') { const { width, height } = PAGE[orientation]; pdf.setDrawColor(...C.line); pdf.line(M, height - 16, width - M, height - 16); text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`, M, height - 8, { size: 6, color: C.muted }); }
function newPage(pdf, title, orientation = 'portrait') { pdf.addPage('a4', orientation); addHeader(pdf, title, orientation); return pdf.getNumberOfPages(); }
function addCover(pdf, context, crestDataUrl) { const { width, height } = PAGE.portrait; rect(pdf, 0, 0, width, height, C.dark); rect(pdf, 0, 0, 5, height, MEMORY_DOCUMENT_THEME.accent === '#2563eb' ? [148, 163, 184] : [148, 163, 184]); text(pdf, 'NEXO CLUB', M, 28, { size: 13, bold: true, color: C.paper }); if (crestDataUrl) { try { const p = pdf.getImageProperties(crestDataUrl); const ratio = Math.min(72 / p.width, 72 / p.height); pdf.addImage(crestDataUrl, 'PNG', 105 - p.width * ratio / 2, 55, p.width * ratio, p.height * ratio, undefined, 'FAST'); } catch { /* el documento sigue siendo válido sin escudo */ } } else rect(pdf, 73, 58, 64, 64, [55, 65, 81], 5); text(pdf, 'MEMORIA DE TEMPORADA', M, 164, { size: 24, bold: true, color: C.paper }); text(pdf, context?.displayName || context?.teamName || 'Equipo', M, 184, { size: 14, bold: true, color: C.paper }); text(pdf, context?.seasonLabel || 'Temporada no seleccionada', M, 196, { size: 10, color: [203, 213, 225] }); text(pdf, 'Documentación deportiva · NEXO CLUB', M, 272, { size: 7, color: [203, 213, 225] }); }
function addIndex(pdf, sections, context) { addHeader(pdf, 'Índice general'); text(pdf, 'ÍNDICE', M, 43, { size: 22, bold: true, color: C.dark }); text(pdf, `${context?.displayName || 'Equipo'} · ${context?.seasonLabel || ''}`, M, 52, { size: 8, color: C.muted }); let y = 70; sections.forEach((section) => { text(pdf, section.number || '', M, y, { size: 11, bold: true, color: C.muted }); text(pdf, section.title, M + 20, y, { size: 9, bold: true }); text(pdf, String(section.page), 196, y, { size: 9, bold: true, color: [37, 99, 235], align: 'right' }); pdf.setDrawColor(...C.line); pdf.line(M + 20, y + 4, 196, y + 4); pdf.link(M, y - 6, 182, 11, { pageNumber: section.page }); y += 14; }); addFooter(pdf, context); }
function addSummary(pdf, context, roster, training, model) { newPage(pdf, 'Resumen de temporada'); text(pdf, 'Resumen de temporada', M, 42, { size: 21, bold: true }); text(pdf, `${context?.displayName || 'Equipo'} · ${context?.seasonLabel || ''}`, M, 51, { size: 8, color: C.muted }); const cards = [['Jugadores activos', roster?.active?.length ?? '—'], ['Jugadores acreditados', roster?.historical?.length ?? '—'], ['Sesiones realizadas', training?.realizedCount ?? '—'], ['Volumen de entrenamiento', training?.minutes == null ? '—' : formatTrainingDuration(training.minutes)], ['Partidos disputados', model?.totals?.played ?? '—'], ['Competiciones', model?.competitions?.length ?? '—']]; cards.forEach(([label, value], i) => { const x = M + (i % 2) * 91; const y = 66 + Math.floor(i / 2) * 34; rect(pdf, x, y, 85, 25, C.soft, 3); text(pdf, label.toUpperCase(), x + 5, y + 8, { size: 6.5, bold: true, color: C.muted }); text(pdf, value, x + 5, y + 19, { size: 13, bold: true }); }); rect(pdf, M, 174, 182, 66, [249, 250, 251], 3); text(pdf, 'ALCANCE DOCUMENTAL', M + 7, 187, { size: 7, bold: true, color: C.muted }); wrap(pdf, 'La memoria reúne exclusivamente registros acreditados del CTS seleccionado. Los datos ausentes se muestran como no disponibles y no se convierten en ceros.', M + 7, 198, 168, { size: 8, color: C.ink, leading: 5 }); if (!model?.totals?.played) wrap(pdf, 'No existen partidos disputados acreditados en este CTS.', M + 7, 226, 168, { size: 8, bold: true, color: C.muted }); addFooter(pdf, context); }
function addChapterCover(pdf, context, number, title, description) { newPage(pdf, title); rect(pdf, 0, 23, 210, 274, C.dark); text(pdf, number, M, 150, { size: 64, bold: true, color: [75, 85, 99] }); text(pdf, title.toUpperCase(), M, 190, { size: 22, bold: true, color: C.paper }); wrap(pdf, description, M, 202, 175, { size: 9, color: [203, 213, 225], leading: 5 }); text(pdf, `${context?.displayName || 'Equipo'} · ${context?.seasonLabel || ''}`, M, 266, { size: 8, color: [203, 213, 225] }); }
function addRoster(pdf, context, roster, images = {}) { const rows = roster?.active || []; if (rows.length > 28) throw new Error('La plantilla supera la capacidad legible de una página A4.'); newPage(pdf, '01 · Plantilla'); text(pdf, `Plantilla activa · ${rows.length}`, M, 42, { size: 18, bold: true }); const groups = [['goalkeeper', 'Porteros'], ['defender', 'Defensas'], ['midfielder', 'Centrocampistas'], ['forward', 'Delanteros']].map(([key, label]) => ({ key, label, rows: rows.filter((player) => player.primaryNaturalPosition === key) })).filter((group) => group.rows.length); let cursor = 58; groups.forEach((group) => { text(pdf, `${group.label} · ${group.rows.length}`, M, cursor, { size: 7, bold: true, color: C.muted }); cursor += 5; group.rows.forEach((player, groupIndex) => { const col = groupIndex % 2; const x = M + col * 91; const y = cursor; rect(pdf, x, y - 7, 85, 14, groupIndex % 2 ? C.paper : C.soft, 1); const image = images[player.globalPlayerId]; if (image) { try { pdf.addImage(image, image.startsWith('data:image/png') ? 'PNG' : 'JPEG', x + 2, y - 5, 10, 10, undefined, 'FAST'); } catch { /* recurso opcional */ } } text(pdf, player.shirtName || player.name, x + 14, y - 1, { size: 7, bold: true, maxWidth: 42 }); text(pdf, `${player.number || '—'} · ${player.ageYears == null ? 'Edad —' : `${player.ageYears} años`}`, x + 82, y - 1, { size: 6, color: C.muted, align: 'right' }); text(pdf, `${player.foot || 'Pie no indicado'} · ${player.specificPositionLabel || 'Posición no indicada'}`, x + 14, y + 4, { size: 5.5, color: C.muted, maxWidth: 65 }); if (col === 1) cursor += 17; }); if (group.rows.length % 2) cursor += 17; }); addFooter(pdf, context); }
function addPlayer(pdf, context, player, index, total, trainingRows = [], images = {}) { newPage(pdf, `02 · Jugadores · ${index + 1}/${total}`); const image = images[player.globalPlayerId]; if (image) { try { pdf.addImage(image, 'JPEG', 163, 31, 32, 32, undefined, 'FAST'); } catch { /* recurso opcional */ } } text(pdf, player.shirtName || player.name, M, 43, { size: 20, bold: true }); text(pdf, `${player.number || 'Dorsal no indicado'} · ${player.specificPositionLabel || 'Posición no indicada'} · ${player.foot || 'Pie no indicado'}`, M, 53, { size: 8, color: C.muted }); const t = trainingForPlayer(trainingRows, player); const rows = [['Edad', player.ageYears == null ? '—' : `${player.ageYears} años`], ['Sesiones computables', t.total], ['Participadas', t.participated], ['Asistencia', t.participationPercentage == null ? '—' : `${t.participationPercentage.toFixed(1)} %`], ['Adaptadas', t.counts.adapted], ['Ausencias', t.counts.absent], ['Lesiones', t.counts.injured], ['Primer equipo', t.counts.first_team], ['Partidos', player.competition?.played ?? '—'], ['Minutos', player.competition?.minutes?.value ?? '—'], ['Titularidades', player.competition?.starts?.value ?? '—'], ['Goles', player.competition?.goals?.value ?? '—'], ['Asistencias', player.competition?.assists?.value ?? '—'], ['Amarillas', player.competition?.yellow?.value ?? '—'], ['Rojas', player.competition?.red?.value ?? '—']]; rows.forEach(([label, value], i) => { const x = M + (i % 2) * 91; const y = 70 + Math.floor(i / 2) * 18; rect(pdf, x, y, 85, 13, C.soft, 2); text(pdf, label, x + 4, y + 5.5, { size: 6.2, color: C.muted }); text(pdf, value, x + 81, y + 10, { size: 8.5, bold: true, align: 'right' }); }); text(pdf, player.periods?.length ? `Pertenencia: ${player.periods.map((period) => `${period.start || 'inicio'} → ${period.end || 'actual'}`).join(' · ')}` : 'Periodo de pertenencia no indicado', M, 222, { size: 7, color: C.muted }); addFooter(pdf, context); }
function addCompetitionChapter(pdf, context, model) { addChapterCover(pdf, context, '03', 'Competiciones', 'Resultados, clasificaciones y partidos acreditados.'); const competitions = model?.competitions || []; newPage(pdf, '03 · Competiciones'); text(pdf, 'Competiciones', M, 42, { size: 20, bold: true }); competitions.forEach((comp, i) => { const y = 58 + i * 18; rect(pdf, M, y - 8, 182, 13, i % 2 ? C.paper : C.soft, 1); text(pdf, comp.name, M + 4, y, { size: 8, bold: true }); text(pdf, `${comp.totals.played} PJ · ${comp.totals.wins} V · ${comp.totals.draws} E · ${comp.totals.losses} D`, 192, y, { size: 7, color: C.muted, align: 'right' }); }); (model?.matches || []).forEach((match) => { newPage(pdf, 'Ficha de partido'); text(pdf, `${match.date} · ${match.competition?.name || 'Competición'}`, M, 42, { size: 12, bold: true }); text(pdf, `${match.isHome ? context?.teamName : match.opponent}  ${match.result ? `${match.result.goalsFor}-${match.result.goalsAgainst}` : 'Resultado no disponible'}  ${match.isHome ? match.opponent : context?.teamName}`, M, 58, { size: 12, bold: true }); const card = (model?.matchCards || []).find((item) => item.id === match.id); const videos = (card?.videos || []).map((video) => ({ ...video, url: safeUrl(video.url) })).filter((video) => video.url); if (videos.length) { text(pdf, 'Vídeos seleccionados', M, 86, { size: 8, bold: true }); videos.forEach((video, index) => { const y = 96 + index * 8; text(pdf, video.label || `Vídeo ${index + 1}`, M, y, { size: 8, color: [37, 99, 235] }); pdf.link(M, y - 5, 120, 7, { url: video.url }); }); } else text(pdf, 'Sin vídeos seleccionados.', M, 86, { size: 8, color: C.muted }); wrap(pdf, 'Ficha de partido generada con los datos acreditados disponibles. Los acontecimientos sin dato validado no se inventan.', M, videos.length ? 110 + videos.length * 8 : 98, 182, { size: 8, color: C.muted }); }); }
function trainingDate(value) {
  if (!value) return 'Sin fecha';
  const [year, month, day] = String(value).split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(value);
}

function trainingGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.mc_number == null ? 'unassigned' : `mc:${row.mc_number}`;
    if (!groups.has(key)) groups.set(key, { key, mcNumber: row.mc_number ?? null, rows: [], from: row.session_date, to: row.session_date });
    const group = groups.get(key);
    group.rows.push(row);
    if (row.session_date < group.from) group.from = row.session_date;
    if (row.session_date > group.to) group.to = row.session_date;
  }
  return [...groups.values()].sort((a, b) => {
    if (a.key === 'unassigned') return 1;
    if (b.key === 'unassigned') return -1;
    return String(a.from).localeCompare(String(b.from)) || Number(a.mcNumber) - Number(b.mcNumber);
  });
}

function trainingIndexEntries(rows) {
  return trainingGroups(rows).flatMap((group) => [
    { kind: 'group', group },
    ...group.rows.map((session) => ({ kind: 'session', session })),
  ]);
}

function addTrainingIndexPage(pdf, context, entries, pageStarts, indexPage) {
  newPage(pdf, `04 · Índice de sesiones${indexPage > 1 ? ` · ${indexPage}` : ''}`, 'landscape');
  text(pdf, 'Índice de sesiones realizadas', M, 42, { size: 18, bold: true });
  text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || ''}`, M, 51, { size: 8, color: C.muted });
  const start = indexPage * 18;
  entries.slice(start, start + 18).forEach((entry, index) => {
    const y = 62 + index * 7.2;
    if (entry.kind === 'group') {
      rect(pdf, M, y - 5, PAGE.landscape.width - M * 2, 6, [226, 232, 240], 1);
      text(pdf, entry.group.mcNumber == null ? 'SIN MICROCICLO' : `MICROCICLO ${entry.group.mcNumber}`, M + 3, y - .5, { size: 6.5, bold: true, color: C.muted });
      text(pdf, `${trainingDate(entry.group.from)} – ${trainingDate(entry.group.to)} · ${entry.group.rows.length} sesiones`, PAGE.landscape.width - M - 3, y - .5, { size: 6.2, color: C.muted, align: 'right' });
      return;
    }
    const session = entry.session;
    const page = pageStarts.get(session.id);
    rect(pdf, M, y - 5, PAGE.landscape.width - M * 2, 6, index % 2 ? C.paper : C.soft, 1);
    text(pdf, `${trainingDate(session.session_date)} · ${session.session_number ? `Sesión nº ${session.session_number}` : 'Sesión sin número'}`, M + 5, y - .5, { size: 7, bold: true });
    text(pdf, `${formatTrainingDuration(session.minutes)} · ${session.taskCount || 0} tareas`, 190, y - .5, { size: 6.5, color: C.muted, align: 'right' });
    if (page) { text(pdf, String(page), PAGE.landscape.width - M - 3, y - .5, { size: 6.5, bold: true, color: [37, 99, 235], align: 'right' }); pdf.link(M, y - 5, PAGE.landscape.width - M * 2, 6, { pageNumber: page }); }
  });
  addFooter(pdf, context, 'landscape');
}

function addTrainingChapter(pdf, context, training, trainingCards = null) {
  addChapterCover(pdf, context, '04', 'Sesiones de entrenamiento', 'Cuaderno histórico, microciclos y sesiones realizadas.');
  const rows = training?.sessions || [];
  const cards = Array.isArray(trainingCards) ? trainingCards : [];
  const pageStarts = new Map();
  if (cards.length && (cards.length !== rows.length || rows.some((row) => !cards.some((card) => card.id === row.id)))) {
    throw new Error('La exportación de Sesiones no contiene una ficha para cada sesión realizada.');
  }
  const indexEntries = trainingIndexEntries(rows);
  const indexPages = Math.max(1, Math.ceil(indexEntries.length / 18));
  let nextCardPage = pdf.getNumberOfPages() + indexPages + 1;
  if (cards.length) {
    cards.forEach((card) => {
      pageStarts.set(card.id, nextCardPage);
      nextCardPage += Math.max(1, Number(card.pageCount) || 1);
    });
  } else if (rows.length) {
    rows.forEach((session) => { pageStarts.set(session.id, nextCardPage); nextCardPage += 1; });
  }
  for (let index = 0; index < indexPages; index += 1) addTrainingIndexPage(pdf, context, indexEntries, pageStarts, index);
  if (!cards.length && rows.length) {
    rows.forEach((session) => {
      newPage(pdf, `04 · Sesión ${session.session_number || session.id.slice(0, 8)}`, 'landscape');
      text(pdf, session.session_number ? `Sesión nº ${session.session_number}` : 'Sesión realizada', M, 42, { size: 18, bold: true });
      text(pdf, `${trainingDate(session.session_date)} · ${formatTrainingDuration(session.minutes)} · MC ${session.mc_number ?? '—'}`, M, 53, { size: 8, color: C.muted });
      text(pdf, `${session.taskCount || 0} ejercicios incorporados`, M, 72, { size: 10, bold: true });
      wrap(pdf, 'La ficha histórica original se carga desde Sesiones al generar el documento. No se reconstruye desde la Biblioteca actual.', M, 84, 260, { size: 8, color: C.muted });
    });
  } else {
    cards.forEach((card) => {
      const pageCount = Math.max(1, Number(card.pageCount) || 1);
      for (let page = 0; page < pageCount; page += 1) pdf.addPage('a4', 'landscape');
    });
  }
  // Keep the map on the document so the browser adapter can fill the reserved
  // pages with the original React print cards after this synchronous layout.
  Object.defineProperty(pdf, 'seasonMemoryTrainingPageMap', { value: pageStarts, enumerable: false, configurable: true });
}
function addGroupChapter(pdf, context, training, model) { addChapterCover(pdf, context, '05', 'Análisis grupal', 'Balance metodológico y competitivo de los registros acreditados.'); newPage(pdf, '05 · Análisis grupal'); text(pdf, 'Análisis colectivo', M, 42, { size: 20, bold: true }); const rows = [['Sesiones realizadas', training?.realizedCount ?? '—'], ['Volumen', training?.minutes == null ? '—' : formatTrainingDuration(training.minutes)], ['Partidos', model?.totals?.played ?? '—'], ['Victorias / Empates / Derrotas', model ? `${model.totals.wins} / ${model.totals.draws} / ${model.totals.losses}` : '—']]; rows.forEach(([label, value], i) => { const y = 62 + i * 24; rect(pdf, M, y - 9, 182, 16, C.soft, 2); text(pdf, label, M + 5, y, { size: 8 }); text(pdf, value, 190, y, { size: 9, bold: true, align: 'right' }); }); addFooter(pdf, context); }

const memoryDate = (value) => {
  const [year, month, day] = String(value || '').slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
};

// Composición específica de las fichas 7B.2B; mantiene separado el render
// histórico de los capítulos ya existentes.
function addRosterV2(pdf, context, roster, images = {}, crestDataUrl = null) {
  const rows = roster?.active || [];
  const groups = [['goalkeeper', 'Porteros'], ['defender', 'Defensas'], ['midfielder', 'Centrocampistas'], ['forward', 'Delanteros'], ['', 'Sin posición']]
    .map(([key, label]) => ({ key, label, rows: orderSeasonMemoryPlayers(rows.filter((player) => (player.primaryNaturalPosition || '') === key)) }))
    .filter((group) => group.rows.length);
  const totalRows = groups.reduce((sum, group) => sum + Math.ceil(group.rows.length / 4), 0);
  if (totalRows > 7) throw new Error('La plantilla no cabe en una página A4 vertical legible; reduce el número de jugadores o utiliza una exportación específica.');
  newPage(pdf, '01 · Plantilla');
  text(pdf, `Plantilla activa · ${rows.length}`, M, 42, { size: 18, bold: true });
  text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`, M, 51, { size: 8, color: C.muted });
  if (crestDataUrl) {
    try {
      const properties = pdf.getImageProperties(crestDataUrl);
      const scale = Math.min(24 / properties.width, 24 / properties.height);
      pdf.addImage(crestDataUrl, 'PNG', 172 - properties.width * scale / 2, 27, properties.width * scale, properties.height * scale, undefined, 'FAST');
    } catch { /* el escudo es opcional; la ficha sigue siendo válida */ }
  }
  let cursor = 61;
  groups.forEach((group) => {
    text(pdf, `${group.label} · ${group.rows.length}`, M, cursor, { size: 7, bold: true, color: C.muted });
    cursor += 5;
    group.rows.forEach((player, index) => {
      const col = index % 4; const row = Math.floor(index / 4); const x = M + col * 45.5; const y = cursor + row * 28;
      rect(pdf, x, y, 42.5, 24, index % 2 ? C.paper : C.soft, 1.5);
      const image = images[player.globalPlayerId];
      if (image) { try { pdf.addImage(image, image.startsWith('data:image/png') ? 'PNG' : 'JPEG', x + 1.5, y + 2, 18, 18, undefined, 'FAST'); } catch { /* marcador neutro */ } }
      text(pdf, player.shirtName || player.name, x + 21, y + 6, { size: 5.4, bold: true, maxWidth: 20 });
      text(pdf, `#${player.number || '—'} · ${player.ageYears == null ? 'Edad —' : `${player.ageYears} años`}`, x + 21, y + 12, { size: 4.5, color: C.muted, maxWidth: 20 });
      text(pdf, player.specificPositionLabel || 'Sin posición', x + 21, y + 19, { size: 4.2, color: C.muted, maxWidth: 20 });
    });
    cursor += Math.ceil(group.rows.length / 4) * 28 + 3;
  });
  addFooter(pdf, context);
}

function addPlayerV2(pdf, context, player, index, total, trainingRows = [], images = {}) {
  newPage(pdf, `02 · Jugadores · ${index + 1}/${total}`);
  const image = images[player.globalPlayerId];
  if (image) { try { pdf.addImage(image, image.startsWith('data:image/png') ? 'PNG' : 'JPEG', 163, 31, 32, 32, undefined, 'FAST'); } catch { /* marcador neutro */ } }
  text(pdf, player.shirtName || player.name, M, 43, { size: 20, bold: true });
  text(pdf, `${player.number ? `Dorsal ${player.number}` : 'Dorsal no indicado'} · ${player.specificPositionLabel || 'Posición no indicada'} · ${player.foot || 'Pie no indicado'}`, M, 53, { size: 8, color: C.muted });
  text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`, M, 60, { size: 7, color: C.muted });
  if (player.periods?.length) text(pdf, `Pertenencia: ${player.periods.map((period) => `${memoryDate(period.start) || 'inicio'} → ${memoryDate(period.end) || 'actual'}`).join(' · ')}`, M, 66, { size: 6.5, color: C.muted });
  const training = trainingForPlayer(trainingRows, player);
  const states = [['Completos', training.counts.available, [37, 99, 235]], ['Adaptados', training.counts.adapted, [245, 158, 11]], ['Ausentes', training.counts.absent, [239, 68, 68]], ['Lesionados', training.counts.injured, [190, 24, 93]], ['Primer equipo', training.counts.first_team, [124, 58, 237]]];
  text(pdf, 'ENTRENAMIENTOS REALIZADOS', M, 82, { size: 7, bold: true, color: C.muted });
  const trainingTotal = training.total; let barX = M; states.forEach(([label, count, color]) => { if (!count || !trainingTotal) return; const width = 182 * count / trainingTotal; rect(pdf, barX, 87, width, 7, color, 1); barX += width; });
  states.forEach(([label, count], stateIndex) => text(pdf, `${label} ${count}`, M + (stateIndex % 3) * 61, 101 + Math.floor(stateIndex / 3) * 7, { size: 5.3, color: C.muted }));
  const trainingRowsPdf = [['Sesiones computables', training.total], ['Participadas', training.participated], ['Participación', training.participationPercentage == null ? '—' : `${training.participationPercentage.toFixed(1)} %`], ['Adaptadas', training.counts.adapted], ['Ausencias', training.counts.absent], ['Lesiones', training.counts.injured]];
  trainingRowsPdf.forEach(([label, value], rowIndex) => { const x = M + (rowIndex % 2) * 91; const y = 116 + Math.floor(rowIndex / 2) * 16; rect(pdf, x, y, 85, 12, C.soft, 2); text(pdf, label, x + 4, y + 5, { size: 5.7, color: C.muted }); text(pdf, value, x + 81, y + 9, { size: 8, bold: true, align: 'right' }); });
  const competition = player.competition;
  if (!competition?.played) { text(pdf, 'COMPETICIÓN', M, 174, { size: 7, bold: true, color: C.muted }); text(pdf, 'Sin partidos disputados acreditados en este CTS.', M, 183, { size: 7, color: C.muted }); }
  else { text(pdf, 'COMPETICIÓN ACREDITADA', M, 174, { size: 7, bold: true, color: C.muted }); [['Partidos', competition.played], ['Minutos', competition.minutes?.value ?? '—'], ['Titularidades', competition.starts?.value ?? '—'], ['Suplente', competition.bench?.value ?? '—'], ['Goles', competition.goals?.value ?? '—'], ['Asistencias', competition.assists?.value ?? '—'], ['Amarillas', competition.yellow?.value ?? '—'], ['Rojas', competition.red?.value ?? '—']].forEach(([label, value], rowIndex) => { const x = M + (rowIndex % 4) * 45.5; const y = 180 + Math.floor(rowIndex / 4) * 16; rect(pdf, x, y, 42.5, 12, C.soft, 2); text(pdf, label, x + 3, y + 5, { size: 5, color: C.muted }); text(pdf, value, x + 39, y + 9, { size: 7.5, bold: true, align: 'right' }); }); }
  addFooter(pdf, context);
}

export function composeSeasonMemoryPdf({ context, rosterData, training, model, crestDataUrl, playerImages = {}, trainingCards = null }) {
  if (!context?.id) throw new Error('CTS no acreditado para exportar la Memoria.');
  const orderedRoster = { ...(rosterData || {}), active: orderSeasonMemoryPlayers(rosterData?.active || []), historical: orderSeasonMemoryPlayers(rosterData?.historical || []) };
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: `Memoria de temporada · ${context.displayName || context.teamName} · ${context.seasonLabel}`, subject: 'Memoria de temporada NEXO CLUB', author: 'NEXO CLUB' });
  addCover(pdf, context, crestDataUrl);
  const indexPage = pdf.getNumberOfPages() + 1; newPage(pdf, 'Índice general');
  const sections = [{ number: '', title: 'Resumen de temporada', page: 0 }, { number: '01', title: 'Plantilla', page: 0 }, { number: '02', title: 'Jugadores', page: 0 }, { number: '03', title: 'Competiciones', page: 0 }, { number: '04', title: 'Sesiones de entrenamiento', page: 0 }, { number: '05', title: 'Análisis grupal', page: 0 }];
  sections[0].page = pdf.getNumberOfPages() + 1; addSummary(pdf, context, rosterData, training, model);
  sections[1].page = pdf.getNumberOfPages() + 1; addChapterCover(pdf, context, '01', 'Plantilla', 'Composición e identidad del equipo.'); addRosterV2(pdf, context, orderedRoster, playerImages, crestDataUrl);
  sections[2].page = pdf.getNumberOfPages() + 1; addChapterCover(pdf, context, '02', 'Jugadores', 'Seguimiento y participación individual.'); orderedRoster.historical.forEach((player, index, all) => addPlayerV2(pdf, context, player, index, all.length, orderedRoster.trainingRows || [], playerImages));
  sections[3].page = pdf.getNumberOfPages() + 1; addCompetitionChapter(pdf, context, model);
  sections[4].page = pdf.getNumberOfPages() + 1; addTrainingChapter(pdf, context, training, trainingCards);
  sections[5].page = pdf.getNumberOfPages() + 1; addGroupChapter(pdf, context, training, model);
  pdf.setPage(indexPage); addIndex(pdf, sections, context);
  const individualRowsByGlobal = new Map((model?.individual?.rows || []).filter((row) => row.globalPlayerId).map((row) => [row.globalPlayerId, row]));
  orderedRoster.historical.forEach((player, index) => addPlayerPositionMap(pdf, individualRowsByGlobal.get(player.globalPlayerId)?.positionUsage, sections[2].page + 1 + index));
  if (!trainingCards) addSeasonMemoryPageNumbers(pdf);
  return pdf;
}

export function addSeasonMemoryPageNumbers(pdf) {
  const total = pdf.getNumberOfPages();
  for (let i = 1; i <= total; i += 1) {
    pdf.setPage(i);
    if (i !== 1) {
      const width = Number(pdf.internal.pageSize.getWidth());
      const height = Number(pdf.internal.pageSize.getHeight());
      text(pdf, `${String(i).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, width - M, height - 2.5, { size: 6, color: C.muted, align: 'right' });
    }
  }
  return pdf;
}

export const seasonMemoryPdfInternals = { PAGE, safeUrl };
