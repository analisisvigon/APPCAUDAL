import { methodologyMatrix, METHODOLOGY_VIEWS } from '../utils/microcycleMethodology.js';
import { jsPDF } from 'jspdf';
import { formatTrainingDuration } from './seasonMemoryTrainingUtils.js';
import { orderSeasonMemoryPlayers } from './seasonMemoryPlayerOrdering.js';
import { POSITION_GROUPS, getPlayerPositionalGroupKey } from '../constants/playerPositions.js';
import { formatSeasonMemoryPercentage, summarizeSeasonMemoryTraining } from './realRosterData.js';
import { buildPlayerPositionMapModel } from '../utils/playerPositionMap.js';
import { renderRealGroup } from './realPerformancePdf.js';
import { renderRealMatchCards } from './realMatchPdf.js';
import { trainingObjectiveFamilyColor } from '../utils/trainingObjectivePresentation.js';

const PAGE = { portrait: { width: 210, height: 297 }, landscape: { width: 297, height: 210 } };
const M = 14;
const C = { ink: [17, 24, 39], muted: [107, 114, 128], line: [209, 213, 219], paper: [255, 255, 255], dark: [17, 24, 39], soft: [243, 244, 246], accent: [148, 163, 184] };
const themeAccent = (context) => pdfColor(context?.primaryColor || context?.brandColor || context?.colors?.primary || context?.accentColor) || C.accent;
const visibleScope = (context) => `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`;
const plural = (count, singular, pluralForm) => `${count} ${Number(count) === 1 ? singular : pluralForm}`;
const normalizePdfText = (value) => {
  const replacements = [['\u00c3\u00a1', 'á'], ['\u00c3\u00a9', 'é'], ['\u00c3\u00ad', 'í'], ['\u00c3\u00b3', 'ó'], ['\u00c3\u00ba', 'ú'], ['\u00c3\u00b1', 'ñ'], ['\u00c3\u0081', 'Á'], ['\u00c3\u0089', 'É'], ['\u00c3\u008d', 'Í'], ['\u00c3\u0093', 'Ó'], ['\u00c3\u009a', 'Ú'], ['\u00c3\u0091', 'Ñ'], ['\u00c3\u00bc', 'ü'], ['\u00c2\u00b7', '·'], ['\u00e2\u0080\u0094', '—'], ['\u00e2\u0080\u0093', '–'], ['\u00e2\u0080\u0098', '‘'], ['\u00e2\u0080\u0099', '’'], ['\u00c2\u00bf', '¿'], ['\u00c2\u00a1', '¡']];
  return replacements.reduce((result, [from, to]) => result.split(from).join(to), String(value ?? ''))
    .replace(/\u00c3\u00a1/g, String.fromCharCode(0xe1)).replace(/\u00c3\u00a9/g, String.fromCharCode(0xe9)).replace(/\u00c3\u00ad/g, String.fromCharCode(0xed)).replace(/\u00c3\u00b3/g, String.fromCharCode(0xf3)).replace(/\u00c3\u00ba/g, String.fromCharCode(0xfa)).replace(/\u00c3\u00b1/g, String.fromCharCode(0xf1))
    .replace(/\u00c3\u0081/g, String.fromCharCode(0xc1)).replace(/\u00c3\u0089/g, String.fromCharCode(0xc9)).replace(/\u00c3\u008d/g, String.fromCharCode(0xcd)).replace(/\u00c3\u0093/g, String.fromCharCode(0xd3)).replace(/\u00c3\u009a/g, String.fromCharCode(0xda)).replace(/\u00c3\u0091/g, String.fromCharCode(0xd1)).replace(/\u00c3\u00bc/g, String.fromCharCode(0xfc))
    .replace(/\u00c2\u00b7/g, String.fromCharCode(0xb7)).replace(/\u00e2\u0080\u0094/g, String.fromCharCode(0x2014)).replace(/\u00e2\u0080\u0093/g, String.fromCharCode(0x2013)).replace(/\u00c2\u00bf/g, String.fromCharCode(0xbf)).replace(/\u00c2\u00a1/g, String.fromCharCode(0xa1)).replace(/\bsesion\b/g, String.fromCharCode(115, 101, 115, 105, 243, 110)).replace(/\bTipologias\b/g, `Tipolog${String.fromCharCode(237)}as`).replace(/\bDistribucion\b/g, `Distribuci${String.fromCharCode(243)}n`).replace(/\bCompeticion\b/g, `Competici${String.fromCharCode(243)}n`).replace(/\bAnalisis\b/g, `An${String.fromCharCode(225)}lisis`).replace(/\bmetodologico\b/g, `metodol${String.fromCharCode(243)}gico`).replace(/\bDocumentacion\b/g, `Documentaci${String.fromCharCode(243)}n`);
};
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
const text = (pdf, value, x, y, options = {}) => { pdf.setFont('helvetica', options.bold ? 'bold' : 'normal'); pdf.setFontSize(options.size || 9); pdf.setTextColor(...(options.color || C.ink)); pdf.text(normalizePdfText(value), x, y, { align: options.align || 'left', maxWidth: options.maxWidth }); };
const wrap = (pdf, value, x, y, width, options = {}) => { pdf.setFont('helvetica', options.bold ? 'bold' : 'normal'); pdf.setFontSize(options.size || 9); pdf.setTextColor(...(options.color || C.ink)); const rows = pdf.splitTextToSize(normalizePdfText(value), width); rows.forEach((row, i) => pdf.text(row, x, y + i * (options.leading || 5))); return y + rows.length * (options.leading || 5); };
const rect = (pdf, x, y, w, h, color, radius = 0) => { pdf.setFillColor(...color); radius ? pdf.roundedRect(x, y, w, h, radius, radius, 'F') : pdf.rect(x, y, w, h, 'F'); };
const pdfColor = (value) => {
  if (Array.isArray(value)) return value;
  const match = typeof value === 'string' ? value.trim().match(/^#([0-9a-f]{6})$/i) : null;
  return match ? [parseInt(match[1].slice(0, 2), 16), parseInt(match[1].slice(2, 4), 16), parseInt(match[1].slice(4, 6), 16)] : C.accent;
};
const addContainedImage = (pdf, dataUrl, x, y, width, height) => {
  if (!dataUrl) return;
  try {
    const properties = pdf.getImageProperties(dataUrl);
    const scale = Math.min(width / properties.width, height / properties.height);
    const imageWidth = properties.width * scale;
    const imageHeight = properties.height * scale;
    const format = dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    pdf.addImage(dataUrl, format, x + (width - imageWidth) / 2, y + (height - imageHeight) / 2, imageWidth, imageHeight, undefined, 'SLOW');
  } catch { /* marcador neutro cuando la imagen no es utilizable */ }
};
const safeUrl = (value) => { try { const url = new URL(String(value || '')); return url.protocol === 'https:' ? url.toString() : null; } catch { return null; } };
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
function addCover(pdf, context, crestDataUrl) { const { width, height } = PAGE.portrait; const accent = themeAccent(context); rect(pdf, 0, 0, width, height, C.dark); rect(pdf, 0, 0, 5, height, accent); text(pdf, 'NEXO CLUB', M, 28, { size: 13, bold: true, color: C.paper }); if (crestDataUrl) { try { const p = pdf.getImageProperties(crestDataUrl); const ratio = Math.min(72 / p.width, 72 / p.height); pdf.addImage(crestDataUrl, 'PNG', 105 - p.width * ratio / 2, 55, p.width * ratio, p.height * ratio, undefined, 'FAST'); } catch { /* el documento sigue siendo válido sin escudo */ } } else rect(pdf, 73, 58, 64, 64, [55, 65, 81], 5); text(pdf, 'MEMORIA DE TEMPORADA', M, 164, { size: 24, bold: true, color: C.paper }); text(pdf, context?.displayName || context?.teamName || 'Equipo', M, 184, { size: 14, bold: true, color: C.paper }); text(pdf, context?.seasonLabel || 'Temporada no seleccionada', M, 196, { size: 10, color: [203, 213, 225] }); text(pdf, 'Documentación deportiva · NEXO CLUB', M, 272, { size: 7, color: [203, 213, 225] }); }
function addIndex(pdf, sections, context) { addHeader(pdf, 'Índice general'); text(pdf, 'ÍNDICE', M, 43, { size: 22, bold: true, color: C.dark }); text(pdf, `${context?.displayName || 'Equipo'} · ${context?.seasonLabel || ''}`, M, 52, { size: 8, color: C.muted }); let y = 70; sections.forEach((section) => { text(pdf, section.number || '', M, y, { size: 11, bold: true, color: C.muted }); text(pdf, section.title, M + 20, y, { size: 9, bold: true }); text(pdf, String(section.page), 196, y, { size: 9, bold: true, color: [37, 99, 235], align: 'right' }); pdf.setDrawColor(...C.line); pdf.line(M + 20, y + 4, 196, y + 4); pdf.link(M, y - 6, 182, 11, { pageNumber: section.page }); y += 14; }); addFooter(pdf, context); }
function addSummaryLegacy(pdf, context, roster, training, model) { newPage(pdf, 'Resumen de temporada'); const accent = themeAccent(context); text(pdf, 'Resumen de temporada', M, 42, { size: 21, bold: true }); text(pdf, visibleScope(context), M, 51, { size: 8, color: C.muted }); const blocks = [
  { title: 'PLANTILLA', rows: [['Jugadores activos', roster?.active?.length ?? '—'], ['Jugadores de la temporada', roster?.historical?.length ?? '—']] },
  { title: 'ENTRENAMIENTOS', rows: [['Sesiones realizadas', training?.realizedCount ?? '—'], ['Tiempo total de entrenamiento', training?.minutes == null ? '—' : formatTrainingDuration(training.minutes)]] },
  { title: 'COMPETICIÓN', rows: model?.totals?.played ? [['Partidos', model.totals.played], ['Victorias · Empates · Derrotas', `${model.totals.wins} · ${model.totals.draws} · ${model.totals.losses}`], ['Goles a favor · contra', `${model.totals.goalsFor} · ${model.totals.goalsAgainst}`]] : [['Estado', 'Sin partidos acreditados']] },
];
  blocks.forEach((block, index) => { const x = M + index * 61; const width = index === 2 ? 60 : 59; rect(pdf, x, 67, width, 65, C.soft, 3); rect(pdf, x, 67, width, 5, index === 0 ? accent : C.accent, 2); text(pdf, block.title, x + 5, 82, { size: 6.5, bold: true, color: C.muted }); block.rows.forEach(([label, value], rowIndex) => { const yy = 94 + rowIndex * 12; wrap(pdf, label, x + 5, yy, width - 10, { size: 5.2, color: C.muted, leading: 4.5 }); text(pdf, value, x + 5, yy + 7, { size: rowIndex === 0 ? 10 : 6.5, bold: true, maxWidth: width - 10 }); }); });
  rect(pdf, M, 151, 182, 80, [249, 250, 251], 3); text(pdf, 'ALCANCE DOCUMENTAL', M + 7, 164, { size: 7, bold: true, color: C.muted }); wrap(pdf, 'La memoria reúne exclusivamente registros acreditados del equipo y temporada seleccionados. Los datos ausentes se muestran como no disponibles y no se convierten en ceros.', M + 7, 175, 168, { size: 8, color: C.ink, leading: 5 }); if (!model?.totals?.played) wrap(pdf, 'No existen partidos disputados acreditados en este equipo y temporada.', M + 7, 211, 168, { size: 8, bold: true, color: C.muted }); addFooter(pdf, context); }
function addSummary(pdf, context, roster, training, model) {
  newPage(pdf, 'Resumen de temporada');
  const accent = themeAccent(context);
  text(pdf, 'La temporada en cifras', M, 40, { size: 20, bold: true });
  text(pdf, visibleScope(context), M, 49, { size: 8, color: C.muted });
  const active = roster?.active || [];
  const memberships = { regular: 0, first_team: 0, academy: 0 };
  active.forEach((player) => { memberships[player.membershipType || 'regular'] = (memberships[player.membershipType || 'regular'] || 0) + 1; });
  const competitions = model?.competitions || [];
  const summarize = (items) => items.reduce((total, item) => {
    for (const key of ['played', 'wins', 'draws', 'losses', 'goalsFor', 'goalsAgainst']) total[key] += Number(item.totals?.[key] || 0);
    return total;
  }, { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
  const official = model ? summarize(competitions.filter((item) => ['league', 'cup'].includes(item.kind))) : null;
  const friendly = model ? summarize(competitions.filter((item) => item.kind === 'friendly')) : null;
  const metric = (label, value, x, y, width = 78) => {
    text(pdf, label, x, y, { size: 7, color: C.muted, maxWidth: width - 18 });
    text(pdf, value ?? '—', x + width, y, { size: 9, bold: true, align: 'right' });
  };
  const panel = (title, x, y, color) => {
    rect(pdf, x, y, 88, 91, C.soft, 3); rect(pdf, x, y, 88, 4, color, 1);
    text(pdf, title, x + 5, y + 13, { size: 8, bold: true });
  };
  panel('PLANTILLA', M, 61, accent);
  text(pdf, roster?.active?.length ?? '—', M + 5, 89, { size: 24, bold: true });
  text(pdf, 'jugadores activos', M + 31, 86, { size: 8, color: C.muted });
  metric('En la temporada', roster?.historical?.length, M + 5, 101);
  metric('Habituales', roster?.active ? memberships.regular : null, M + 5, 114);
  metric('Primer equipo', roster?.active ? memberships.first_team : null, M + 5, 127);
  metric('Cantera', roster?.active ? memberships.academy : null, M + 5, 140);
  panel('ENTRENAMIENTOS', 108, 61, [22, 163, 74]);
  text(pdf, training?.realizedCount ?? '—', 113, 89, { size: 24, bold: true });
  text(pdf, 'sesiones realizadas', 139, 86, { size: 8, color: C.muted });
  metric('Microciclos', training?.analysis?.microcycles?.length ?? training?.microcycles, 113, 101);
  metric('Tiempo total', training?.minutes == null ? null : formatTrainingDuration(training.minutes), 113, 114);
  metric('Media por sesión', training?.realizedCount && training?.minutes != null ? formatTrainingDuration(Math.round(training.minutes / training.realizedCount)) : null, 113, 127);
  metric('Tareas', training?.analysis?.activityCount, 113, 140);
  const competitionPanel = (title, result, x, color) => {
    panel(title, x, 159, color);
    text(pdf, result?.played ?? '—', x + 5, 187, { size: 24, bold: true });
    text(pdf, 'partidos disputados', x + 31, 184, { size: 8, color: C.muted });
    metric('Victorias / Empates / Derrotas', result ? `${result.wins} / ${result.draws} / ${result.losses}` : null, x + 5, 199);
    metric('Goles a favor / en contra', result ? `${result.goalsFor} / ${result.goalsAgainst}` : null, x + 5, 212);
    metric('Diferencia', result ? result.goalsFor - result.goalsAgainst : null, x + 5, 225);
    if (result?.played) metric('Victorias', formatSeasonMemoryPercentage(result.wins / result.played * 100), x + 5, 238);
  };
  competitionPanel('COMPETICIÓN OFICIAL', official, M, accent);
  competitionPanel('AMISTOSOS', friendly, 108, [124, 58, 237]);
  text(pdf, 'Cifras acreditadas del equipo y temporada seleccionados.', M, 263, { size: 7, color: C.muted });
  addFooter(pdf, context);
}
function addChapterCover(pdf, context, number, title, description) { newPage(pdf, title); const accent = themeAccent(context); const crest = context?.crestDataUrl || pdf.__seasonMemoryCrest; rect(pdf, 0, 23, 210, 274, C.dark); rect(pdf, 0, 23, 5, 274, accent); if (crest) { try { const p = pdf.getImageProperties(crest); const ratio = Math.min(28 / p.width, 28 / p.height); pdf.addImage(crest, 'PNG', 168, 37, p.width * ratio, p.height * ratio, undefined, 'FAST'); } catch { /* recurso opcional */ } } text(pdf, number, M, 150, { size: 64, bold: true, color: [75, 85, 99] }); text(pdf, title.toUpperCase(), M, 190, { size: 22, bold: true, color: C.paper }); wrap(pdf, description, M, 202, 175, { size: 9, color: [203, 213, 225], leading: 5 }); text(pdf, visibleScope(context), M, 266, { size: 8, color: [203, 213, 225] }); }
function addRoster(pdf, context, roster, images = {}) { const rows = roster?.active || []; if (rows.length > 28) throw new Error('La plantilla supera la capacidad legible de una página A4.'); newPage(pdf, '01 · Plantilla'); text(pdf, `Plantilla activa · ${rows.length}`, M, 42, { size: 18, bold: true }); const groups = POSITION_GROUPS.map(({ key, label }) => ({ key, label, rows: rows.filter((player) => getPlayerPositionalGroupKey(player) === key) })).filter((group) => group.rows.length); let cursor = 58; groups.forEach((group) => { text(pdf, `${group.label} · ${group.rows.length}`, M, cursor, { size: 7, bold: true, color: C.muted }); cursor += 5; group.rows.forEach((player, groupIndex) => { const col = groupIndex % 2; const x = M + col * 91; const y = cursor; rect(pdf, x, y - 7, 85, 14, groupIndex % 2 ? C.paper : C.soft, 1); const image = images[player.globalPlayerId]; if (image) { try { pdf.addImage(image, image.startsWith('data:image/png') ? 'PNG' : 'JPEG', x + 2, y - 5, 10, 10, undefined, 'FAST'); } catch { /* recurso opcional */ } } text(pdf, player.shirtName || player.name, x + 14, y - 1, { size: 7, bold: true, maxWidth: 42 }); text(pdf, `${player.number || '—'} · ${player.ageYears == null ? 'Edad —' : `${player.ageYears} años`}`, x + 82, y - 1, { size: 6, color: C.muted, align: 'right' }); text(pdf, `${player.foot || 'Pie no indicado'} · ${player.specificPositionLabel || 'Posición no indicada'}`, x + 14, y + 4, { size: 5.5, color: C.muted, maxWidth: 65 }); if (col === 1) cursor += 17; }); if (group.rows.length % 2) cursor += 17; }); addFooter(pdf, context); }
function addCompetitionChapter(pdf, context, model) { addChapterCover(pdf, context, '03', 'Competiciones', 'Resultados, clasificaciones y partidos acreditados.'); const competitions = model?.competitions || []; newPage(pdf, '03 · Competiciones'); text(pdf, 'Competiciones', M, 42, { size: 20, bold: true }); competitions.forEach((comp, i) => { const y = 58 + i * 18; rect(pdf, M, y - 8, 182, 13, i % 2 ? C.paper : C.soft, 1); text(pdf, comp.name, M + 4, y, { size: 8, bold: true }); text(pdf, `${comp.totals.played} PJ · ${comp.totals.wins} V · ${comp.totals.draws} E · ${comp.totals.losses} D`, 192, y, { size: 7, color: C.muted, align: 'right' }); }); (model?.matches || []).forEach((match) => { newPage(pdf, 'Ficha de partido'); text(pdf, `${match.date} · ${match.competition?.name || 'Competición'}`, M, 42, { size: 12, bold: true }); text(pdf, `${match.isHome ? context?.teamName : match.opponent}  ${match.result ? `${match.result.goalsFor}-${match.result.goalsAgainst}` : 'Resultado no disponible'}  ${match.isHome ? match.opponent : context?.teamName}`, M, 58, { size: 12, bold: true }); const card = (model?.matchCards || []).find((item) => item.id === match.id); const videos = (card?.videos || []).map((video) => ({ ...video, url: safeUrl(video.url) })).filter((video) => video.url); if (videos.length) { text(pdf, 'Vídeos seleccionados', M, 86, { size: 8, bold: true }); videos.forEach((video, index) => { const y = 96 + index * 8; text(pdf, video.label || `Vídeo ${index + 1}`, M, y, { size: 8, color: [37, 99, 235] }); pdf.link(M, y - 5, 120, 7, { url: video.url }); }); } else text(pdf, 'Sin vídeos seleccionados.', M, 86, { size: 8, color: C.muted }); wrap(pdf, 'Ficha de partido generada con los datos acreditados disponibles. Los acontecimientos sin dato validado no se inventan.', M, videos.length ? 110 + videos.length * 8 : 98, 182, { size: 8, color: C.muted }); }); }
function addCompetitionChapterV2(pdf, context, model, playerImages = {}, rivalCrests = {}) {
  addChapterCover(pdf, context, '03', 'Competiciones', 'Competiciones, clasificaciones y partidos acreditados.');
  const competitions = model?.competitions || []; const cards = model?.matchCards || [];
  newPage(pdf, '03 · Competiciones'); text(pdf, 'Competiciones de la temporada', M, 42, { size: 18, bold: true });
  if (model?.sourceErrors?.some(error => !error.recovered)) text(pdf, 'Lectura parcial: fuentes no disponibles. Consultar avisos en Memoria.', M, 50, { size: 7, color: [146, 64, 14] });
  if (!competitions.length || !model?.matches?.length) { rect(pdf, M, 60, 182, 38, C.soft, 3); text(pdf, 'Sin partidos disputados acreditados', M + 8, 77, { size: 11, bold: true }); wrap(pdf, competitions.length ? 'Hay competiciones configuradas, pero todavía no existen encuentros vinculados al equipo y temporada seleccionados.' : 'No hay competiciones ni encuentros registrados para el equipo y temporada seleccionados.', M + 8, 87, 165, { size: 7, color: C.muted, leading: 4.5 }); addFooter(pdf, context); return; }
  competitions.forEach((comp, index) => { const y = 61 + index * 23; if (y > 246) return; rect(pdf, M, y - 7, 182, 18, index % 2 ? C.paper : C.soft, 2); text(pdf, comp.name, M + 5, y, { size: 8, bold: true }); text(pdf, comp.kind === 'friendly' ? 'Amistosos' : comp.kind === 'cup' ? 'Eliminatoria' : 'Competición oficial', M + 5, y + 7, { size: 5.5, color: C.muted }); text(pdf, `${comp.totals.played} PJ · ${comp.totals.wins} V · ${comp.totals.draws} E · ${comp.totals.losses} D · ${comp.totals.goalsFor}-${comp.totals.goalsAgainst}`, 192, y + 3, { size: 6, color: C.ink, align: 'right' }); }); addFooter(pdf, context);
  const matchSections = []; competitions.forEach((comp) => renderRealMatchCards(pdf, comp, cards, matchSections, context?.crestDataUrl || null, rivalCrests, { singlePage: true, playerImages }));
}

function trainingDate(value) {
  if (!value) return 'Sin fecha';
  const [year, month, day] = String(value).split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(value);
}

function trainingGroups(rows) {
  const groups = new Map();
  for (const row of rows) {
      const key = row.mc_number == null ? 'unassigned' : `mc:${row.mc_number}`;
    if (!groups.has(key)) groups.set(key, { key, mcNumber: row.mc_number ?? null, rows: [], from: row.session_date, to: row.session_date,
      periodLabel: row.period_label || row.period_name || null });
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

function addTrainingChapterLegacy(pdf, context, training, trainingCards = null) {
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
function addTrainingChapter(pdf, context, training, trainingCards = null) {
  addChapterCoverV2(pdf, context, '04', 'Sesiones de entrenamiento', 'Microciclos y sesiones realizadas.');
  const rows = training?.sessions || [];
  const cards = Array.isArray(trainingCards) ? trainingCards : [];
  if (cards.length && (cards.length !== rows.length || rows.some((row) => !cards.some((card) => card.id === row.id))))
    throw new Error('La exportación de Sesiones no contiene una ficha para cada sesión realizada.');
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const groups = trainingGroups(rows).map((group) => ({ ...group,
    periodLabel: training?.groups?.find((item) => item.key === group.key)?.periodLabel || group.periodLabel,
    rows: [...group.rows]
    .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)) || Number(a.session_number || 0) - Number(b.session_number || 0)) }));
  const indexPages = Math.max(1, Math.ceil(groups.length / 18));
  const pageStarts = new Map(); const groupStarts = new Map();
  let page = pdf.getNumberOfPages() + indexPages + 1;
  for (const group of groups) {
    groupStarts.set(group.key, page++);
    for (const session of group.rows) { pageStarts.set(session.id, page); page += Math.max(1, Number(cardsById.get(session.id)?.pageCount) || 1); }
  }
  for (let index = 0; index < indexPages; index++) {
    newPage(pdf, '04 · Índice de microciclos', 'landscape');
    text(pdf, 'Índice de microciclos', M, 41, { size: 18, bold: true });
    text(pdf, visibleScope(context), M, 49, { size: 8, color: C.muted });
    groups.slice(index * 18, (index + 1) * 18).forEach((group, offset) => {
      const y = 61 + offset * 7.3; const minutes = group.rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0);
      const numbers = group.rows.map((row) => Number(row.session_number)).filter(Number.isFinite);
      const range = numbers.length ? `${Math.min(...numbers)}-${Math.max(...numbers)}` : '—';
      const label = group.mcNumber == null ? 'Sin microciclo' : `Microciclo ${group.mcNumber}`;
      const period = group.periodLabel || group.period_name || group.seasonPeriod || '';
      rect(pdf, M, y - 5, 269, 6, offset % 2 ? C.paper : C.soft, 1);
      text(pdf, label, M + 3, y - .5, { size: 7, bold: true, maxWidth: 42 });
      if (period) text(pdf, period, M + 48, y - .5, { size: 6, maxWidth: 37 });
      text(pdf, `${trainingDate(group.from)} - ${trainingDate(group.to)}`, M + 88, y - .5, { size: 6 });
      text(pdf, `${group.rows.length} ses. · nº ${range}`, M + 153, y - .5, { size: 6 });
      text(pdf, formatTrainingDuration(minutes), M + 218, y - .5, { size: 6, align: 'right' });
      text(pdf, String(groupStarts.get(group.key)), 278, y - .5, { size: 7, bold: true, align: 'right' });
      pdf.link(M, y - 5, 269, 6, { pageNumber: groupStarts.get(group.key) });
    });
    addFooter(pdf, context, 'landscape');
  }
  for (const group of groups) {
    newPage(pdf, group.mcNumber == null ? '04 · Sin microciclo' : `04 · Microciclo ${group.mcNumber}`, 'landscape');
    const title = group.mcNumber == null ? 'Sesiones sin microciclo' : `Microciclo ${group.mcNumber}`;
    text(pdf, title, M, 41, { size: 20, bold: true });
    text(pdf, `${visibleScope(context)} · ${trainingDate(group.from)} - ${trainingDate(group.to)}${group.periodLabel ? ` · ${group.periodLabel}` : ''}`, M, 50, { size: 8, color: C.muted });
    const crest = context?.crestDataUrl;
    if (crest) addContainedImage(pdf, crest, 258, 27, 24, 24);
    const minutes = group.rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0);
    const tasks = group.rows.reduce((sum, row) => sum + (Number(row.taskCount) || 0), 0);
    const values = [['Sesiones', group.rows.length], ['Tiempo total', formatTrainingDuration(minutes)],
      ['Media por sesión', formatTrainingDuration(Math.round(minutes / group.rows.length))], ['Tareas', tasks]];
    values.forEach(([label, value], i) => { const x = M + i * 68; rect(pdf, x, 61, 63, 24, C.soft, 2);
      text(pdf, label, x + 4, 69, { size: 7, color: C.muted }); text(pdf, value, x + 4, 80, { size: 14, bold: true }); });
    rect(pdf, M, 91, 133, 91, C.soft, 2);
    text(pdf, 'DURACIÓN DE CADA ENTRENAMIENTO', M + 5, 101, { size: 8, bold: true });
    const max = Math.max(1, ...group.rows.map((row) => Number(row.minutes) || 0));
    const step = 123 / Math.max(1, group.rows.length);
    group.rows.forEach((session, i) => { const x = M + 5 + i * step; const width = Math.max(1.4, step - 1.4);
      const height = 31 * (Number(session.minutes) || 0) / max;
      rect(pdf, x, 147 - height, width, height, themeAccent(context), .5);
      text(pdf, Number(session.minutes) || 0, x + width / 2, 144 - height, { size: group.rows.length > 16 ? 4.2 : 5.3, align: 'center' });
      text(pdf, session.session_number || i + 1, x + width / 2, 154, { size: group.rows.length > 16 ? 4.2 : 5.3, align: 'center' }); });
    text(pdf, 'Sesión · minutos acreditados', M + 5, 158, { size: 6, color: C.muted });
    const cycleKey = group.mcNumber == null ? 'none' : String(group.mcNumber);
    const breakdown = training?.analysis?.microcycleBreakdown?.find((row) => String(row.key) === cycleKey);
    const profile = training?.methodology?.profiles?.find((row) => String(row.key) === cycleKey);
    const panels = [['TIPOLOGÍAS', 'types', 'type'], ['FASES DEL JUEGO', 'phases', 'phase'], ['MOMENTOS DEL JUEGO', 'moments', 'moment']]
      .map(([heading, key, colorKey]) => {
        const view = profile?.views?.[key];
        const rows = (view?.rows || breakdown?.[key] || []).filter((row) => row.count > 0);
        const denominator = view?.denominator ?? (key === 'types' ? profile?.count ?? group.rows.reduce((sum, row) => sum + (Number(row.taskCount) || 0), 0)
          : rows.reduce((sum, row) => sum + row.count, 0));
        return { heading, rows, denominator, colorKey };
      }).filter((panel) => panel.rows.length);
    if (panels.length) {
      const totalRows = panels.reduce((sum, panel) => sum + panel.rows.length, 0);
      const rowStep = Math.min(5.5, 83 / (totalRows + panels.length));
      let detailY = 98;
      for (const panel of panels) {
        text(pdf, `${panel.heading} · base ${panel.denominator} act.`, 157, detailY, { size: 6.6, bold: true });
        detailY += rowStep;
        for (const row of panel.rows) {
          text(pdf, row.label, 157, detailY, { size: 5.8, maxWidth: 83 });
          const percentage = panel.denominator ? row.count / panel.denominator * 100 : null;
          text(pdf, `${row.count}${percentage == null ? '' : ` · ${formatSeasonMemoryPercentage(percentage)}`}`, 279, detailY,
            { size: 5.8, bold: true, align: 'right' });
          rect(pdf, 157, detailY + .8, 118, .8, C.line);
          rect(pdf, 157, detailY + .8, 118 * (percentage || 0) / 100, .8, pdfColor(trainingChartColor(row, panel.colorKey)));
          detailY += rowStep;
        }
      }
    } else {
      rect(pdf, 154, 91, 128, 91, C.soft, 2);
      text(pdf, 'CLASIFICACIÓN METODOLÓGICA', 159, 102, { size: 7, bold: true });
      wrap(pdf, 'Sin tipologías, fases ni momentos acreditados para este microciclo.', 159, 112, 116,
        { size: 7, color: C.muted, leading: 5 });
    }
    const objectives = (training?.objectives?.rows || []).filter((row) => row.microcycles?.some((item) => String(item.key) === cycleKey));
    if (objectives.length) {
      text(pdf, 'OBJETIVOS TRABAJADOS', M + 5, 165, { size: 6.5, bold: true });
      const labels = objectives.map((row) => row.name).join(' · ');
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6);
      if (pdf.splitTextToSize(normalizePdfText(labels), 124).length <= 5) {
        wrap(pdf, labels, M + 5, 171, 124, { size: 6, leading: 4 });
      } else {
        const families = [...objectives.reduce((map, row) => {
          const family = row.familyName || 'Sin familia'; map.set(family, (map.get(family) || 0) + 1); return map;
        }, new Map())].map(([label, count]) => `${label} (${count})`).join(' · ');
        wrap(pdf, `${objectives.length} objetivos: ${families}. Detalle individual en Análisis grupal.`, M + 5, 171, 124,
          { size: 5.7, leading: 3.8 });
      }
    }
    text(pdf, 'Las actividades simultáneas no duplican el tiempo.', 157, 184, { size: 6, color: C.muted });
    addFooter(pdf, context, 'landscape');
    for (const session of group.rows) {
      const count = Math.max(1, Number(cardsById.get(session.id)?.pageCount) || 1);
      for (let i = 0; i < count; i++) {
        pdf.addPage('a4', 'landscape');
        if (!cards.length) { addHeader(pdf, `04 · Sesión ${session.session_number || ''}`, 'landscape');
          text(pdf, `${trainingDate(session.session_date)} · ${formatTrainingDuration(session.minutes)}`, M, 42, { size: 12, bold: true });
          addFooter(pdf, context, 'landscape'); }
      }
    }
  }
  Object.defineProperty(pdf, 'seasonMemoryTrainingPageMap', { value: pageStarts, enumerable: false, configurable: true });
  Object.defineProperty(pdf, 'seasonMemoryMicrocyclePageMap', { value: groupStarts, enumerable: false, configurable: true });
}
function addGroupMetricPage(pdf, context, title, rows, subtitle = '') {
  newPage(pdf, title);
  text(pdf, title, M, 42, { size: 18, bold: true });
  if (subtitle) text(pdf, subtitle, M, 51, { size: 7, color: C.muted });
  rows.forEach(([label, value], index) => {
    const x = M + (index % 2) * 91; const y = 66 + Math.floor(index / 2) * 24;
    rect(pdf, x, y, 85, 17, C.soft, 2); text(pdf, label, x + 4, y + 7, { size: 6.2, color: C.muted });
    text(pdf, value, x + 81, y + 13, { size: 9, bold: true, align: 'right' });
  });
  addFooter(pdf, context);
}

function addGroupDistributionPage(pdf, context, title, rows, denominator, subtitle = '') {
  newPage(pdf, title); text(pdf, title, M, 42, { size: 18, bold: true });
  if (subtitle) text(pdf, subtitle, M, 51, { size: 7, color: C.muted });
  const visible = (rows || []).filter((row) => row.count > 0);
  if (!denominator || !visible.length) { text(pdf, 'Sin datos clasificables acreditados.', M, 75, { size: 9, color: C.muted }); addFooter(pdf, context); return; }
  const maximum = Math.max(...visible.map((row) => row.count), 1);
  visible.forEach((row, index) => {
    const y = 70 + index * 17; const percentage = row.count / denominator * 100;
    text(pdf, row.label, M, y + 5, { size: 7, maxWidth: 62 });
    const color = pdfColor(row.color);
    rect(pdf, M + 66, y, 92, 8, C.soft, 1); rect(pdf, M + 66, y, 92 * row.count / maximum, 8, color, 1);
    text(pdf, `${row.count} · ${formatSeasonMemoryPercentage(percentage)} · ${row.minutes ? formatTrainingDuration(row.minutes) : '—'}`, 190, y + 5.5, { size: 5.5, align: 'right', color: C.muted });
  });
  addFooter(pdf, context);
}

function addTrainingEvolutionPage(pdf, context, sessions) {
  if (!sessions?.length) return;
  const grouped = sessions.length > 12
    ? [...sessions.reduce((map, row) => map.set(String(row.session_date || '').slice(0, 7), [...(map.get(String(row.session_date || '').slice(0, 7)) || []), row]), new Map())]
      .map(([period, rows]) => ({ label: period, minutes: rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0), sessions: rows.length }))
    : sessions.map((row) => ({ label: String(row.session_date || '').slice(5), minutes: Number(row.minutes) || 0, sessions: 1 }));
  newPage(pdf, grouped.length > 12 ? 'Evolución mensual' : 'Evolución del entrenamiento');
  text(pdf, grouped.length > 12 ? 'Evolución mensual del tiempo de entrenamiento' : 'Evolución del tiempo de entrenamiento por sesión', M, 42, { size: 18, bold: true });
  text(pdf, 'Minutos acreditados por franjas; no se suman actividades simultáneas.', M, 51, { size: 7, color: C.muted });
  const max = Math.max(1, ...grouped.map((row) => row.minutes)); const chartX = M + 12; const chartY = 70; const chartW = 165; const chartH = 145; const step = chartW / grouped.length; const barW = Math.min(20, step * .6);
  pdf.setDrawColor(...C.line); pdf.line(chartX, chartY + chartH, chartX + chartW, chartY + chartH); pdf.line(chartX, chartY, chartX, chartY + chartH);
  grouped.forEach((row, index) => { const height = row.minutes / max * chartH; const x = chartX + index * step + (step - barW) / 2; const y = chartY + chartH - height; rect(pdf, x, y, barW, height, C.accent, 1); text(pdf, String(row.minutes), x + barW / 2, Math.max(chartY - 2, y - 3), { size: 5.5, align: 'center', color: C.muted }); text(pdf, row.label, x + barW / 2, chartY + chartH + 10, { size: 5.5, align: 'center', color: C.muted }); });
  text(pdf, `${grouped.reduce((sum, row) => sum + row.sessions, 0)} periodos · unidad: minutos`, M, 244, { size: 6.5, color: C.muted }); addFooter(pdf, context);
}

function addGroupChapterLegacy(pdf, context, training, model) {
  addChapterCover(pdf, context, '05', 'Análisis grupal', 'Informe metodológico y competitivo de los registros acreditados.');
  const analysis = training?.analysis;
  if (!analysis) {
    addGroupMetricPage(pdf, context, '05.1 · Entrenamientos', [['Sesiones realizadas', training?.realizedCount ?? '—'], ['Tiempo', training?.minutes == null ? '—' : formatTrainingDuration(training.minutes)], ['Microciclos', training?.microcycles ?? '—']], 'No se pudo cargar el detalle de clasificaciones del análisis grupal.');
  } else {
    const avg = analysis.sessionCount ? analysis.minutes / analysis.sessionCount : null;
    addGroupMetricPage(pdf, context, '05.1 · Entrenamientos', [
      ['Sesiones realizadas', analysis.sessionCount], ['Microciclos', analysis.microcycles.length],
      ['Tiempo de entrenamiento', formatTrainingDuration(analysis.minutes)], ['Duración media', avg == null ? '—' : formatTrainingDuration(Math.round(avg))],
      ['Actividades / tareas', analysis.activityCount], ['Media de tareas por sesión', analysis.sessionCount ? (analysis.activityCount / analysis.sessionCount).toFixed(1).replace('.', ',') : '—'],
    ], `${training?.sessions?.[0]?.session_date || ''} – ${training?.sessions?.at(-1)?.session_date || ''} · franjas sumadas una vez; actividades simultáneas no duplican tiempo de entrenamiento.`);
    addTrainingEvolutionPage(pdf, context, training?.sessions);
    const typeDenominator = analysis.types.reduce((sum, row) => sum + row.count, 0);
    addGroupDistributionPage(pdf, context, 'Tipologías de tareas', analysis.types, typeDenominator, `Denominador: ${typeDenominator} actividades con tipología válida de ${analysis.activityCount} totales.`);
    addGroupDistributionPage(pdf, context, 'Fases del juego', analysis.phases, analysis.phaseActivityCount, 'El denominador excluye actividades sin fase válida.');
    addGroupDistributionPage(pdf, context, 'Momentos del juego', analysis.moments, analysis.momentActivityCount, 'Solo combinaciones válidas de fase y momento; sin categorías artificiales.');
    newPage(pdf, 'Microciclos acreditados'); text(pdf, 'Distribución por microciclos', M, 42, { size: 18, bold: true });
    const microRows = analysis.microcycles;
    if (!microRows.length) text(pdf, 'No hay microciclos acreditados.', M, 70, { size: 9, color: C.muted });
    microRows.forEach((row, index) => { const y = 62 + index * 22; const period = row.from && row.to && row.from === row.to ? row.from : `${row.from || '—'} a ${row.to || '—'}`; rect(pdf, M, y, 182, 17, index % 2 ? C.paper : C.soft, 1); text(pdf, row.label, M + 4, y + 6, { size: 7, bold: true }); text(pdf, `${period} · ${plural(row.sessions, 'sesión', 'sesiones')} · ${row.count} tareas · ${formatTrainingDuration(Math.round(row.minutes / Math.max(1, row.sessions)))}/sesión`, M + 4, y + 13, { size: 5.8, color: C.muted }); text(pdf, formatTrainingDuration(row.minutes), 192, y + 9, { size: 7, bold: true, align: 'right' }); });
    const breakdown = analysis.microcycleBreakdown || [];
    for (let offset = 0; offset < breakdown.length; offset += 3) {
      const pageRows = breakdown.slice(offset, offset + 3);
      newPage(pdf, 'Comparativa por microciclo'); text(pdf, 'Comparativa metodológica por microciclo', M, 42, { size: 16, bold: true });
      pageRows.forEach((row, rowIndex) => {
        const top = 58 + rowIndex * 67; text(pdf, row.key === 'none' ? 'Sin microciclo' : `Microciclo ${row.key}`, M, top, { size: 8, bold: true });
        [['Tipologías', row.types], ['Fases', row.phases], ['Momentos', row.moments]].forEach(([label, values], index) => {
          const summary = values.filter((item) => item.count > 0).sort((a, b) => b.count - a.count).slice(0, 4).map((item) => `${item.label}: ${item.count}`).join(' · ') || 'Sin datos clasificables';
          text(pdf, `${label}: ${summary}`, M + 4, top + 13 + index * 12, { size: 6.2, color: C.muted, maxWidth: 178 });
        });
      });
      addFooter(pdf, context);
    }
    const quality = analysis.quality || {}; addGroupMetricPage(pdf, context, 'Calidad del registro', [['Sin tipología válida', quality.missingType || 0], ['Sin fase válida', quality.missingPhase || 0], ['Sin momento válido', quality.missingMoment || 0], ['Minutos indeterminados', quality.indeterminate || 0]], 'Las incidencias quedan fuera de los denominadores de clasificación y no se corrigen ni reinterpretan en la Memoria.');
  }
  const totals = model?.totals;
  if (!totals?.played) addGroupMetricPage(pdf, context, '05.2 · Competición', [['Partidos disputados', '—'], ['Resultados', '—'], ['Goles', '—']], 'No existen partidos disputados acreditados en este equipo y temporada.');
  else addGroupMetricPage(pdf, context, '05.2 · Competición', [['Partidos disputados', totals.played], ['Victorias', totals.wins], ['Empates', totals.draws], ['Derrotas', totals.losses], ['Goles a favor', totals.goalsFor], ['Goles en contra', totals.goalsAgainst], ['Diferencia', totals.goalsFor - totals.goalsAgainst], ['% victorias', formatSeasonMemoryPercentage(totals.played ? totals.wins / totals.played * 100 : null)]], 'Resumen colectivo acreditado; el capítulo 03 contiene las fichas detalladas de partidos.');
  if (model?.groupAnalysis) renderRealGroup(pdf, model.groupAnalysis, []);
}

function beginGroupPage(pdf, context, title) {
  const page = newPage(pdf, title); return { page, cursor: 31, bottom: PAGE.portrait.height - 23 };
}
function groupNeed(pdf, context, state, height, title) {
  if (state.cursor + height <= state.bottom) return state;
  addFooter(pdf, context); return beginGroupPage(pdf, context, title);
}
function addGroupMetricsCompact(pdf, context, state, analysis, training) {
  const avg = analysis?.sessionCount ? analysis.minutes / analysis.sessionCount : null;
  const rows = [['Sesiones realizadas', analysis?.sessionCount ?? training?.realizedCount ?? '—'], ['Microciclos', analysis?.microcycles?.length ?? training?.microcycles ?? '—'], ['Tiempo total de entrenamiento', analysis?.minutes == null ? '—' : formatTrainingDuration(analysis.minutes)], ['Duración media', avg == null ? '—' : formatTrainingDuration(Math.round(avg))], ['Actividades / tareas', analysis?.activityCount ?? '—'], ['Media de tareas por sesión', analysis?.sessionCount ? (analysis.activityCount / analysis.sessionCount).toFixed(1).replace('.', ',') : '—']];
  rows.forEach(([label, value], index) => { const x = M + (index % 2) * 91; const y = state.cursor + Math.floor(index / 2) * 19; rect(pdf, x, y, 85, 14, C.soft, 2); text(pdf, label, x + 4, y + 6, { size: 5.7, color: C.muted }); text(pdf, value, x + 81, y + 10.5, { size: 8, bold: true, align: 'right' }); });
  state.cursor += 62; return state;
}
function addEvolutionCompactLegacy(pdf, state, sessions) {
  if (!sessions?.length) return state;
  const grouped = sessions.length > 12 ? [...sessions.reduce((map, row) => map.set(String(row.session_date || '').slice(0, 7), [...(map.get(String(row.session_date || '').slice(0, 7)) || []), row]), new Map())].map(([label, rows]) => ({ label, minutes: rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0) })) : sessions.map((row) => ({ label: trainingDate(row.session_date), minutes: Number(row.minutes) || 0 }));
  const top = state.cursor + 10; const chartH = 43; const chartW = 170; const chartX = M + 7; const max = Math.max(1, ...grouped.map((row) => row.minutes)); const step = chartW / grouped.length; const barW = Math.min(12, step * .62);
  text(pdf, grouped.length > 12 ? 'Evolución mensual del tiempo de entrenamiento' : 'Evolución del tiempo de entrenamiento', M, state.cursor + 5, { size: 7, bold: true }); text(pdf, 'Minutos acreditados · actividades simultáneas no duplican tiempo de entrenamiento', M + 60, state.cursor + 5, { size: 5.5, color: C.muted });
  pdf.setDrawColor(...C.line); pdf.line(chartX, top + chartH, chartX + chartW, top + chartH); grouped.forEach((row, index) => { const height = row.minutes / max * chartH; const x = chartX + index * step + (step - barW) / 2; rect(pdf, x, top + chartH - height, barW, height, C.accent, 1); if (grouped.length <= 12) text(pdf, row.label.slice(0, 10), x + barW / 2, top + chartH + 7, { size: 4.2, align: 'center', color: C.muted }); });
  state.cursor += 65; return state;
}
function addDistributionCompactLegacy(pdf, context, state, title, rows, denominator, columns = 1) {
  const visible = (rows || []).filter((row) => row.count > 0); const perColumn = Math.ceil(visible.length / columns); const height = Math.max(18, perColumn * 10 + 13); state = groupNeed(pdf, context, state, height, title); text(pdf, title, M, state.cursor + 6, { size: 7, bold: true });
  if (!denominator || !visible.length) { text(pdf, 'Sin datos clasificables acreditados.', M, state.cursor + 15, { size: 6, color: C.muted }); state.cursor += 22; return state; }
  visible.forEach((row, index) => { const column = Math.floor(index / perColumn); const rowIndex = index % perColumn; const x = M + column * (182 / columns); const y = state.cursor + 12 + rowIndex * 10; const width = 78; const percentage = row.count / denominator * 100; text(pdf, row.label, x, y + 3.8, { size: 5.2, maxWidth: 42 }); rect(pdf, x + 44, y, width, 5, C.soft, 1); rect(pdf, x + 44, y, width * Math.min(1, row.count / Math.max(...visible.map((item) => item.count), 1)), 5, pdfColor(row.color), 1); text(pdf, `${row.count} · ${formatSeasonMemoryPercentage(percentage)} · ${row.minutes ? formatTrainingDuration(row.minutes) : '—'}`, x + 124, y + 3.8, { size: 4.3, align: 'right', color: C.muted }); });
  state.cursor += height; return state;
}
function addEvolutionCompact(pdf, state, sessions) {
  if (!sessions?.length) return state;
  const grouped = sessions.length > 12 ? [...sessions.reduce((map, row) => map.set(String(row.session_date || '').slice(0, 7), [...(map.get(String(row.session_date || '').slice(0, 7)) || []), row]), new Map())].map(([label, rows]) => ({ label, minutes: rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0) })) : sessions.map((row) => ({ label: trainingDate(row.session_date), minutes: Number(row.minutes) || 0 }));
  const top = state.cursor + 13; const chartH = 40; const chartW = 168; const chartX = M + 13;
  const tick = Math.ceil(Math.max(1, ...grouped.map(row => row.minutes)) / 4);
  const max = tick * 4; const step = chartW / grouped.length; const barW = Math.min(13, step * .62);
  text(pdf, grouped.length > 12 ? 'Evolución mensual del tiempo de entrenamiento' : 'Evolución del tiempo de entrenamiento', M, state.cursor + 5, { size: 7, bold: true }); text(pdf, 'Minutos acreditados · actividades simultáneas no duplican tiempo de entrenamiento', M + 60, state.cursor + 5, { size: 5.5, color: C.muted });
  pdf.setDrawColor(...C.line);
  for (let index = 0; index <= 4; index++) {
    const y = top + chartH - chartH * index / 4;
    pdf.line(chartX, y, chartX + chartW, y);
    text(pdf, String(tick * index), chartX - 2, y + 1, { size: 6, align: 'right', color: C.muted });
  }
  grouped.forEach((row, index) => {
    const height = row.minutes / max * chartH;
    const x = chartX + index * step + (step - barW) / 2;
    if (height) rect(pdf, x, top + chartH - height, barW, height, [34, 123, 164]);
    text(pdf, String(row.minutes), x + barW / 2, top + chartH - height - 1.1, { size: 6, align: 'center' });
    const label = row.label.length === 7 && /^\d{4}-/.test(row.label) ? row.label.slice(5) + '/' + row.label.slice(2, 4) : row.label.slice(0, 5);
    text(pdf, label, x + barW / 2, top + chartH + 5.5, { size: 6, align: 'center', color: C.muted });
  });
  state.cursor += 65; return state;
}
function addMicrocycleVolumeCharts(pdf, context, state, sessions) {
  const groups = trainingGroups(sessions || []).filter((group) => group.mcNumber != null);
  if (!groups.length) return state;
  for (let offset = 0; offset < groups.length; offset += 12) {
    state = groupNeed(pdf, context, state, 155, '05.1 · Entrenamientos');
    const chunk = groups.slice(offset, offset + 12).map((group) => ({
      label: `MC ${group.mcNumber}`, count: group.rows.length,
      minutes: group.rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0),
    }));
    text(pdf, `Tiempo de entrenamiento por microciclo · ${offset + 1}-${offset + chunk.length}`, M, state.cursor + 6, { size: 9, bold: true });
    const charts = [
      ['Tiempo total', (row) => row.minutes, (row) => formatTrainingDuration(row.minutes)],
      ['Media por sesión', (row) => row.minutes / row.count, (row) => formatTrainingDuration(Math.round(row.minutes / row.count))],
      ['Sesiones realizadas', (row) => row.count, (row) => String(row.count)],
    ];
    charts.forEach(([title, value, display], chartIndex) => {
      const top = state.cursor + 15 + chartIndex * 43; const baseline = top + 29;
      text(pdf, title, M, top, { size: 7, bold: true });
      const maximum = Math.max(1, ...chunk.map(value)); const step = 182 / chunk.length;
      pdf.setDrawColor(...C.line); pdf.line(M, baseline, 196, baseline);
      const points = [];
      chunk.forEach((row, i) => {
        const x = M + i * step + step * .2; const w = step * .6;
        const h = Math.max(.3, 18 * value(row) / maximum);
        if (chartIndex === 1) points.push([x + w / 2, baseline - h]);
        else rect(pdf, x, baseline - h, w, h, chartIndex === 0 ? themeAccent(context) : [22, 163, 74], .5);
        text(pdf, display(row), x + w / 2, baseline - h - 1.5, { size: 5.1, align: 'center' });
        text(pdf, row.label, x + w / 2, baseline + 4.5, { size: 5.1, align: 'center', color: C.muted });
      });
      if (chartIndex === 1) {
        pdf.setDrawColor(31, 91, 165); pdf.setLineWidth(.65);
        points.forEach(([px, py], index) => {
          if (index) pdf.line(points[index - 1][0], points[index - 1][1], px, py);
          pdf.setFillColor(31, 91, 165); pdf.circle(px, py, 1.1, 'F');
        });
      }
    });
    text(pdf, 'Tiempo de entrenamiento acreditado; no representa carga física ni intensidad.', M, state.cursor + 149, { size: 6, color: C.muted });
    state.cursor += 157;
  }
  return state;
}
function addDistributionCompact(pdf, context, state, title, rows, denominator, totalActivities, columns = 1) {
  if ((totalActivities === 1 || totalActivities === 2) && columns === 1) { columns = totalActivities; totalActivities = pdf.__groupActivityCount || denominator; }
  const visible = (rows || []).filter((row) => row.count > 0); const perColumn = Math.ceil(visible.length / columns); const height = Math.max(18, perColumn * 10 + 19); state = groupNeed(pdf, context, state, height, title); text(pdf, title, M, state.cursor + 6, { size: 7, bold: true }); text(pdf, `Denominador: ${denominator || 0} de ${totalActivities || 0} actividades`, M, state.cursor + 12, { size: 4.8, color: C.muted });
  if (!denominator || !visible.length) { text(pdf, 'Sin datos clasificables acreditados.', M, state.cursor + 21, { size: 6, color: C.muted }); state.cursor += 28; return state; }
  const columnWidth = 182 / columns; const labelWidth = columns === 1 ? 46 : 24; const barWidth = columns === 1 ? 68 : 25; const maxCount = Math.max(...visible.map((item) => item.count), 1);
  visible.forEach((row, index) => { const column = Math.floor(index / perColumn); const rowIndex = index % perColumn; const x = M + column * columnWidth; const y = state.cursor + 16 + rowIndex * 10; const percentage = row.count / denominator * 100; text(pdf, row.label, x, y + 3.8, { size: columns === 1 ? 5.2 : 4.5, maxWidth: labelWidth }); rect(pdf, x + labelWidth, y, barWidth, 5, C.soft, 1); rect(pdf, x + labelWidth, y, barWidth * Math.min(1, row.count / maxCount), 5, pdfColor(row.color), 1); text(pdf, `${row.count} · ${formatSeasonMemoryPercentage(percentage)} · ${row.minutes ? formatTrainingDuration(row.minutes) : '—'}`, x + columnWidth - 2, y + 3.8, { size: columns === 1 ? 4.3 : 3.8, align: 'right', color: C.ink }); });
  state.cursor += height; return state;
}
function addGroupChapter(pdf, context, training, model) {
  addChapterCover(pdf, context, '05', 'Análisis grupal', 'Informe metodológico y competitivo de los registros acreditados.');
  const analysis = training?.analysis; let state = beginGroupPage(pdf, context, '05.1 · Entrenamientos');
  if (!analysis) { text(pdf, 'Análisis de entrenamientos no disponible.', M, state.cursor, { size: 8, color: C.muted }); addFooter(pdf, context); return; }
  pdf.__groupActivityCount = analysis.activityCount; state = addGroupMetricsCompact(pdf, context, state, analysis, training); state = addEvolutionCompact(pdf, state, training?.sessions); const dates = (training?.sessions || []).map((row) => row.session_date).filter(Boolean).sort(); if (dates.length) { const period = dates[0] === dates[dates.length - 1] ? trainingDate(dates[0]) : `${trainingDate(dates[0])} – ${trainingDate(dates[dates.length - 1])}`; text(pdf, `Periodo analizado: ${period}`, M, state.cursor - 2, { size: 5.5, color: C.muted }); }
  const microRows = analysis.microcycles || [];
  state = groupNeed(pdf, context, state, Math.min(55, 16 + microRows.length * 9), '05.1 · Entrenamientos'); text(pdf, 'Resumen por microciclo', M, state.cursor + 6, { size: 7, bold: true });
  microRows.forEach((row, index) => { const y = state.cursor + 12 + index * 9; text(pdf, row.label, M, y, { size: 5.5, bold: true }); const period = row.from && row.to && row.from === row.to ? memoryDate(row.from) : `${memoryDate(row.from) || '—'} – ${memoryDate(row.to) || '—'}`; const average = row.sessions ? ` · media ${formatTrainingDuration(Math.round((row.minutes || 0) / row.sessions))}/sesión` : ''; text(pdf, `${period} · ${plural(row.sessions, 'sesión', 'sesiones')} · ${row.count} tareas${average}`, M + 35, y, { size: 5.2, color: C.muted, maxWidth: 130 }); text(pdf, formatTrainingDuration(row.minutes), 196, y, { size: 5.5, bold: true, align: 'right' }); }); state.cursor += 18 + microRows.length * 9;
  state = groupNeed(pdf, context, state, 80, '05.1 · Entrenamientos'); text(pdf, 'Distribución metodológica', M, state.cursor + 6, { size: 8, bold: true }); state.cursor += 9;
  const typeDenominator = analysis.types.reduce((sum, row) => sum + row.count, 0); state = addDistributionCompact(pdf, context, state, 'Tipologías de tareas', analysis.types, typeDenominator, 1); state = addDistributionCompact(pdf, context, state, 'Fases del juego', analysis.phases, analysis.phaseActivityCount, 2); state = addDistributionCompact(pdf, context, state, 'Momentos del juego', analysis.moments, analysis.momentActivityCount, 2);
  const quality = analysis.quality || {}; state = groupNeed(pdf, context, state, 35, '05.2 · Competición'); text(pdf, 'Calidad del registro', M, state.cursor + 6, { size: 7, bold: true }); [['Sin tipología válida', quality.missingType || 0], ['Sin fase válida', quality.missingPhase || 0], ['Sin momento válido', quality.missingMoment || 0], ['Minutos indeterminados', quality.indeterminate || 0]].forEach(([label, value], index) => { const x = M + (index % 2) * 91; const y = state.cursor + 11 + Math.floor(index / 2) * 13; rect(pdf, x, y, 85, 10, C.soft, 1); text(pdf, label, x + 3, y + 6, { size: 5, color: C.muted }); text(pdf, value, x + 81, y + 6, { size: 6.5, bold: true, align: 'right' }); }); state.cursor += 38;
  const microMeta = new Map((analysis.microcycles || []).map((item) => [item.key, item])); const breakdown = (analysis.microcycleBreakdown || []).map((row) => ({ ...row, ...(microMeta.get(row.key) || {}) })); let comparisonPage = false;
  for (const row of breakdown) { if (!comparisonPage || state.cursor > state.bottom - 42) { addFooter(pdf, context); state = beginGroupPage(pdf, context, 'Comparativa por microciclo'); comparisonPage = true; } text(pdf, row.key === 'none' ? 'Sin microciclo' : `Microciclo ${row.key}`, M, state.cursor + 6, { size: 7, bold: true }); text(pdf, `Sesiones: ${row.sessions ?? '—'} · Tiempo: ${formatTrainingDuration(row.minutes || 0)} · Tareas: ${row.count ?? '—'}`, M, state.cursor + 13, { size: 5.4, color: C.muted }); let y = state.cursor + 22; [['Tipologías', row.types], ['Fases', row.phases], ['Momentos', row.moments]].forEach(([label, values]) => { const summary = (values || []).filter((item) => item.count > 0).map((item) => `${item.label}: ${item.count}`).join(' · ') || 'Sin datos clasificables'; text(pdf, `${label}:`, M, y, { size: 5.2, bold: true, color: C.muted }); y = wrap(pdf, summary, M + 24, y, 158, { size: 5.1, color: C.muted, leading: 5 }) + 2; }); state.cursor = y + 6; }
  const totals = model?.totals; state = groupNeed(pdf, context, state, 25, '05.2 · Competición'); text(pdf, '05.2 · Competición', M, state.cursor + 6, { size: 7, bold: true }); if (!totals?.played) text(pdf, 'No hay partidos disputados acreditados en este equipo y temporada.', M, state.cursor + 15, { size: 6.2, color: C.muted }); else { text(pdf, `${totals.played} partidos · ${totals.wins} victorias · ${totals.draws} empates · ${totals.losses} derrotas`, M, state.cursor + 15, { size: 6.2, color: C.muted }); if (model?.groupAnalysis) renderRealGroup(pdf, model.groupAnalysis, []); }
  addFooter(pdf, context);
}

const memoryDate = (value) => {
  const [year, month, day] = String(value || '').slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
};
const memoryPeriod = (period) => {
  const start = memoryDate(period?.start);
  const end = memoryDate(period?.end);
  if (!start && !end) return 'Fecha de incorporación no registrada';
  return `${start || 'Fecha de incorporación no registrada'} a ${end || 'actual'}`;
};

// Composición específica de las fichas 7B.2B; mantiene separado el render
// histórico de los capítulos ya existentes.
function addRosterV2(pdf, context, roster, images = {}, crestDataUrl = null) {
  const rows = roster?.active || [];
  const groups = [['goalkeeper', 'Porteros'], ['defender', 'Defensas'], ['midfielder', 'Centrocampistas'], ['forward', 'Delanteros'], ['', 'Sin posición']]
    .flatMap((_, index) => index === 0 ? POSITION_GROUPS.map(({ key, label }) => ({ key, label, rows: orderSeasonMemoryPlayers(rows.filter((player) => getPlayerPositionalGroupKey(player) === key)) })) : [])
    .filter((group) => group.rows.length);
  const headingHeight = 4.5;
  const cardHeight = 26;
  const rowStep = 27;
  const groupGap = 1.5;
  const startY = 47;
  const maxCardBottom = PAGE.portrait.height - 21;
  const fits = (columns) => startY + groups.reduce((height, group) =>
    height + headingHeight + Math.ceil(group.rows.length / columns) * rowStep + groupGap, 0) - (rowStep - cardHeight) - groupGap <= maxCardBottom;
  const preferredColumns = rows.length <= 19 ? 4 : rows.length <= 30 ? 5 : 6;
  const columns = [preferredColumns, ...[4, 5, 6].filter((count) => count > preferredColumns)].find(fits) || 6;
  const cardGap = 2;
  const cardWidth = (PAGE.portrait.width - 2 * M - (columns - 1) * cardGap) / columns;
  const photoSize = columns === 4 ? 13 : columns === 5 ? 12 : 11;
  const textOffset = photoSize + 4;
  const textWidth = cardWidth - textOffset - 2;
  const drawPageHeader = (continued) => {
    newPage(pdf, continued ? '01 · Plantilla · continuación' : '01 · Plantilla');
    text(pdf, `Plantilla activa · ${rows.length}${continued ? ' · continuación' : ''}`, M, 34, { size: 15, bold: true });
    text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`, M, 42, { size: 7.5, color: C.muted, maxWidth: 145 });
    if (crestDataUrl) {
      try {
        const properties = pdf.getImageProperties(crestDataUrl);
        const scale = Math.min(19 / properties.width, 19 / properties.height);
        const format = crestDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        pdf.addImage(crestDataUrl, format, 181 - properties.width * scale / 2, 25, properties.width * scale, properties.height * scale, undefined, 'FAST');
      } catch { /* el escudo es opcional; la ficha sigue siendo válida */ }
    }
  };
  drawPageHeader(false);
  let cursor = startY;
  let hasGroupOnPage = false;
  for (const group of groups) {
    let offset = 0;
    while (offset < group.rows.length) {
      const availableRows = Math.floor((maxCardBottom - (cursor + headingHeight + cardHeight)) / rowStep) + 1;
      if (availableRows < 1) {
        addFooter(pdf, context);
        drawPageHeader(true);
        cursor = startY;
        hasGroupOnPage = false;
        continue;
      }
      const take = Math.min(columns * availableRows, group.rows.length - offset);
      const continuedGroup = offset > 0;
      text(pdf, `${group.label} · ${group.rows.length}${continuedGroup ? ' · continuación' : ''}`, M, cursor, { size: 7, bold: true, color: C.muted });
      cursor += headingHeight;
      for (let index = offset; index < offset + take; index += 1) {
        const player = group.rows[index];
        const localIndex = index - offset;
        const col = localIndex % columns; const row = Math.floor(localIndex / columns); const x = M + col * (cardWidth + cardGap); const y = cursor + row * rowStep;
        const membershipStyle = player.membershipType === 'first_team'
          ? { fill: [239, 248, 255], border: [125, 211, 252], label: [3, 105, 161] }
          : player.membershipType === 'academy'
            ? { fill: [240, 253, 244], border: [134, 239, 172], label: [21, 128, 61] }
            : null;
        pdf.setFillColor(...(membershipStyle?.fill || (index % 2 ? C.paper : C.soft)));
        pdf.setDrawColor(...(membershipStyle?.border || [226, 232, 240]));
        pdf.setLineWidth(.25);
        pdf.roundedRect(x, y, cardWidth, cardHeight, 1.5, 1.5, 'FD');
        const image = images[player.globalPlayerId];
        if (image) addContainedImage(pdf, image, x + 2, y + 2, photoSize, photoSize);
        else { rect(pdf, x + 2, y + 2, photoSize, photoSize, [226, 232, 240], 1);
          text(pdf, player.number || '—', x + 2 + photoSize / 2, y + 2 + photoSize / 2 + 1, { size: 7, bold: true, align: 'center', color: C.muted }); }
        const sportingName = String(player.shirtName || player.name || 'Nombre no registrado');
        pdf.setFont('helvetica', 'bold');
        let nameSize = 6.2; let nameLines;
        do { pdf.setFontSize(nameSize); nameLines = pdf.splitTextToSize(normalizePdfText(sportingName), textWidth); if (nameLines.length <= 4) break; nameSize -= .3; }
        while (nameSize >= 4.3);
        if (!/\s/.test(sportingName) && nameLines.length > 1) {
          while (pdf.getTextWidth(normalizePdfText(sportingName)) > textWidth && nameSize > 4.0) { nameSize -= .2; pdf.setFontSize(nameSize); }
          nameLines = [normalizePdfText(sportingName)];
        }
        if (nameLines.length > 4 || (!/\s/.test(sportingName) && pdf.getTextWidth(normalizePdfText(sportingName)) > textWidth))
          throw new Error(`El nombre deportivo de ${player.name || player.globalPlayerId} no cabe completo en la tarjeta de plantilla.`);
        nameLines.forEach((line, lineIndex) => text(pdf, line, x + textOffset, y + 5 + lineIndex * 2.5,
          { size: nameSize, bold: true, color: membershipStyle?.label || C.ink }));
        text(pdf, `${player.number ? `#${player.number}` : 'Sin dorsal'} · ${player.ageYears == null ? 'Edad —' : `${player.ageYears} años`}`, x + textOffset, y + 16, { size: 5.4, color: C.muted, maxWidth: textWidth });
        const positionLabel = normalizePdfText(player.specificPositionLabel || 'Sin posición');
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.3);
        const positionX = pdf.getTextWidth(positionLabel) <= textWidth ? x + textOffset : x + 2;
        const positionWidth = positionX === x + 2 ? cardWidth - 4 : textWidth;
        let positionSize = 5.3;
        while (pdf.getTextWidth(positionLabel) > positionWidth && positionSize > 4.2) { positionSize -= .2; pdf.setFontSize(positionSize); }
        if (pdf.getTextWidth(positionLabel) > positionWidth) throw new Error(`La posición de ${player.name || player.globalPlayerId} no cabe completa en la tarjeta de plantilla.`);
        text(pdf, positionLabel, positionX, y + 19.5, { size: positionSize, color: C.muted });
        const reinforcement = player.membershipType === 'first_team' ? 'Refuerzo · primer equipo' : player.membershipType === 'academy' ? 'Refuerzo · cantera' : '';
        if (reinforcement) {
          rect(pdf, x + 1.5, y + 22, cardWidth - 3, 3, player.membershipType === 'academy' ? [220, 252, 231] : [224, 242, 254], 1);
          text(pdf, reinforcement, x + 3, y + 24.3, { size: 5.2, bold: true, color: membershipStyle.label, maxWidth: cardWidth - 6 });
        }
      }
      const renderedRows = Math.ceil(take / columns);
      cursor += renderedRows * rowStep + 1.5;
      offset += take;
      hasGroupOnPage = true;
      if (offset < group.rows.length) {
        addFooter(pdf, context);
        drawPageHeader(true);
        cursor = startY;
        hasGroupOnPage = false;
      }
    }
    cursor += 0.5;
  }
  if (!groups.length) text(pdf, 'No hay jugadores activos registrados en esta plantilla.', M, cursor + 5, { size: 8, color: C.muted });
  if (hasGroupOnPage || !groups.length) addFooter(pdf, context);
}

function addPlayerV2(pdf, context, player, index, total, trainingRows = [], images = {}) {
  newPage(pdf, `02 · Jugadores · ${index + 1}/${total}`);
  const image = images[player.globalPlayerId];
  addContainedImage(pdf, image, 163, 31, 32, 32);
  text(pdf, player.shirtName || player.name, M, 43, { size: 20, bold: true });
  text(pdf, `${player.number ? `Dorsal ${player.number}` : 'Dorsal no indicado'} · ${player.ageYears == null ? 'Edad no indicada' : `${player.ageYears} años`} · ${player.specificPositionLabel || 'Posición no indicada'} · ${player.foot || 'Pie no indicado'}`, M, 53, { size: 8, color: C.muted });
  text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`, M, 60, { size: 7, color: C.muted });
  text(pdf, `Pertenencia: ${player.periods?.length ? player.periods.map(memoryPeriod).join(' · ') : 'Fecha de incorporación no registrada'}`, M, 66, { size: 6.5, color: C.muted });
  const training = summarizeSeasonMemoryTraining(trainingRows, player);
  const hasTraining = training.total > 0;
  const states = [['Completos', training.counts.available, [37, 99, 235]], ['Adaptados', training.counts.adapted, [245, 158, 11]], ['Ausentes', training.counts.absent, [239, 68, 68]], ['Lesionados', training.counts.injured, [190, 24, 93]], ['Primer equipo', training.counts.first_team, [124, 58, 237]]];
  text(pdf, 'ENTRENAMIENTOS REALIZADOS', M, 82, { size: 7, bold: true, color: C.muted });
  const trainingTotal = training.total; let barX = M; states.forEach(([label, count, color]) => { if (!count || !trainingTotal) return; const width = 182 * count / trainingTotal; rect(pdf, barX, 87, width, 7, color, 1); barX += width; });
  states.forEach(([label, count, color], stateIndex) => { const x = M + (stateIndex % 3) * 61; const y = 101 + Math.floor(stateIndex / 3) * 7; pdf.setFillColor(...color); pdf.roundedRect(x, y - 3.5, 3, 3, .5, .5, 'F'); text(pdf, `${label} ${hasTraining ? count : '—'}`, x + 5, y, { size: 5.3, color: C.muted }); });
  const trainingRowsPdf = [['Sesiones computables', hasTraining ? training.total : '—'], ['Participadas', hasTraining ? training.participated : '—'], ['Participación', formatSeasonMemoryPercentage(hasTraining ? training.participationPercentage : null)], ['Adaptadas', hasTraining ? training.counts.adapted : '—'], ['Ausencias', hasTraining ? training.counts.absent : '—'], ['Lesiones', hasTraining ? training.counts.injured : '—']];
  trainingRowsPdf.forEach(([label, value], rowIndex) => { const x = M + (rowIndex % 2) * 91; const y = 116 + Math.floor(rowIndex / 2) * 16; rect(pdf, x, y, 85, 12, C.soft, 2); text(pdf, label, x + 4, y + 5, { size: 5.7, color: C.muted }); text(pdf, value, x + 81, y + 9, { size: 8, bold: true, align: 'right' }); });
  const competition = player.competition;
  if (!competition?.played) { text(pdf, 'COMPETICIÓN', M, 174, { size: 7, bold: true, color: C.muted }); text(pdf, 'Sin partidos disputados acreditados en este equipo y temporada.', M, 183, { size: 7, color: C.muted }); }
  else { text(pdf, 'COMPETICIÓN ACREDITADA', M, 174, { size: 7, bold: true, color: C.muted }); [['Partidos', competition.played], ['Minutos', competition.minutes?.value ?? '—'], ['Titularidades', competition.starts?.value ?? '—'], ['Suplente', competition.bench?.value ?? '—'], ['Goles', competition.goals?.value ?? '—'], ['Asistencias', competition.assists?.value ?? '—'], ['Amarillas', competition.yellow?.value ?? '—'], ['Rojas', competition.red?.value ?? '—']].forEach(([label, value], rowIndex) => { const x = M + (rowIndex % 4) * 45.5; const y = 180 + Math.floor(rowIndex / 4) * 16; rect(pdf, x, y, 42.5, 12, C.soft, 2); text(pdf, label, x + 3, y + 5, { size: 5, color: C.muted }); text(pdf, value, x + 39, y + 9, { size: 7.5, bold: true, align: 'right' }); }); }
  addFooter(pdf, context);
}

// Reemplazo de maquetacion del indice: filas mas visibles y mejor uso vertical.
function addIndexV2(pdf, sections, context) {
  addHeader(pdf, 'Índice general');
  text(pdf, 'ÍNDICE', M, 43, { size: 24, bold: true, color: C.dark });
  text(pdf, `${context?.displayName || 'Equipo'} · ${context?.seasonLabel || ''}`, M, 54, { size: 9, color: C.muted });
  const descriptions = { '': 'Visión general de la temporada.', '01': 'Composición e identidad del equipo.', '02': 'Seguimiento y participación individual.', '03': 'Resultados, clasificaciones y partidos acreditados.', '04': 'Cuaderno histórico, microciclos y sesiones realizadas.', '05': 'Balance metodológico y competitivo.' };
  let y = 72;
  sections.forEach((section, index) => {
    rect(pdf, M, y - 10, 182, 18, index % 2 ? C.paper : C.soft, 2);
    text(pdf, section.number || '—', M + 5, y - 1, { size: 11, bold: true, color: C.muted });
    text(pdf, section.title, M + 24, y - 2, { size: 10, bold: true });
    text(pdf, section.description || descriptions[section.number || ''] || '', M + 24, y + 4, { size: 5.2, color: C.muted, maxWidth: 140 });
    text(pdf, String(section.page), 191, y, { size: 10, bold: true, color: [37, 99, 235], align: 'right' });
    pdf.link(M, y - 10, 182, 18, { pageNumber: section.page });
    y += 21;
  });
  addFooter(pdf, context);
}

// Render institucional con el escudo sin compresion rapida, que producia
// bordes blandos al ampliar la portada y las aperturas de capitulo.
function addCoverV2Legacy(pdf, context, crestDataUrl) {
  const { width, height } = PAGE.portrait; const accent = themeAccent(context);
  rect(pdf, 0, 0, width, height, C.dark); rect(pdf, 0, 0, 5, height, accent);
  text(pdf, 'NEXO CLUB', M, 28, { size: 13, bold: true, color: C.paper });
  if (crestDataUrl) { try { const p = pdf.getImageProperties(crestDataUrl); const ratio = Math.min(72 / p.width, 72 / p.height); const format = crestDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG'; pdf.addImage(crestDataUrl, format, 105 - p.width * ratio / 2, 55, p.width * ratio, p.height * ratio, undefined, 'SLOW'); } catch { /* el documento sigue siendo valido sin escudo */ } }
  else rect(pdf, 73, 58, 64, 64, [55, 65, 81], 5);
  text(pdf, 'MEMORIA DE TEMPORADA', M, 164, { size: 24, bold: true, color: C.paper }); text(pdf, context?.displayName || context?.teamName || 'Equipo', M, 184, { size: 14, bold: true, color: C.paper }); text(pdf, context?.seasonLabel || 'Temporada no seleccionada', M, 196, { size: 10, color: [203, 213, 225] }); text(pdf, 'Documentacion deportiva · NEXO CLUB', M, 272, { size: 7, color: [203, 213, 225] });
}

function addCoverV2(pdf, context, crestDataUrl) {
  const accent = themeAccent(context);
  rect(pdf, 0, 0, 210, 297, C.dark);
  rect(pdf, 0, 0, 5, 297, accent);
  rect(pdf, 0, 0, 210, 4, accent);
  if (crestDataUrl) {
    try {
      const image = pdf.getImageProperties(crestDataUrl);
      const maxWidth = Math.min(56, image.width * 25.4 / 72);
      const maxHeight = Math.min(64, image.height * 25.4 / 72);
      const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
      const format = crestDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      pdf.addImage(crestDataUrl, format, 105 - image.width * scale / 2,
        51 + (64 - image.height * scale) / 2, image.width * scale, image.height * scale, undefined, 'SLOW');
    } catch { text(pdf, context?.teamName || 'CLUB', 105, 91, { size: 12, bold: true, color: C.paper, align: 'center' }); }
  } else text(pdf, context?.teamName || 'CLUB', 105, 91, { size: 12, bold: true, color: C.paper, align: 'center' });
  text(pdf, context?.displayName || context?.teamName || 'Equipo', 105, 139,
    { size: 15, bold: true, color: C.paper, align: 'center', maxWidth: 155 });
  text(pdf, 'Memoria deportiva de temporada', M, 188, { size: 22, bold: true, color: C.paper, maxWidth: 180 });
  rect(pdf, M, 199, 31, 1.5, accent);
  text(pdf, context?.seasonLabel || 'Temporada no seleccionada', M, 215,
    { size: 13, bold: true, color: [203, 213, 225] });
  text(pdf, 'NEXO CLUB', M, 275, { size: 8, color: [203, 213, 225] });
}
function addChapterCoverV2(pdf, context, number, title, description) {
  newPage(pdf, title); const accent = themeAccent(context); const crest = context?.crestDataUrl || pdf.__seasonMemoryCrest;
  rect(pdf, 0, 23, 210, 274, C.dark); rect(pdf, 0, 23, 5, 274, accent);
  if (crest) { try { const p = pdf.getImageProperties(crest); const ratio = Math.min(28 / p.width, 28 / p.height); const format = crest.startsWith('data:image/png') ? 'PNG' : 'JPEG'; pdf.addImage(crest, format, 168, 37, p.width * ratio, p.height * ratio, undefined, 'SLOW'); } catch { /* recurso opcional */ } }
  text(pdf, number, M, 150, { size: 64, bold: true, color: [75, 85, 99] }); text(pdf, title.toUpperCase(), M, 190, { size: 22, bold: true, color: C.paper }); wrap(pdf, description, M, 202, 175, { size: 9, color: [203, 213, 225], leading: 5 }); text(pdf, visibleScope(context), M, 266, { size: 8, color: [203, 213, 225] });
}

// Ficha individual equilibrada: elimina la linea de pertenencia (redundante
// en este capitulo) y libera espacio para los resumenes sin inventar datos.
function addPlayerV2Compact(pdf, context, player, index, total, trainingRows = [], images = {}) {
  newPage(pdf, `02 · Jugadores · ${index + 1}/${total}`);
  addContainedImage(pdf, images[player.globalPlayerId], 163, 31, 32, 32);
  text(pdf, player.shirtName || player.name, M, 43, { size: 20, bold: true });
  text(pdf, `${player.number ? `Dorsal ${player.number}` : 'Dorsal no indicado'} · ${player.ageYears == null ? 'Edad no indicada' : `${player.ageYears} años`} · ${player.specificPositionLabel || 'Posición no indicada'} · ${player.foot || 'Pie no indicado'}`, M, 53, { size: 8, color: C.muted });
  text(pdf, `${context?.displayName || context?.teamName || 'Equipo'} · ${context?.seasonLabel || 'Temporada'}`, M, 60, { size: 7, color: C.muted });
  const training = summarizeSeasonMemoryTraining(trainingRows, player); const hasTraining = training.total > 0;
  const states = [['Completos', training.counts.available, [37, 99, 235]], ['Adaptados', training.counts.adapted, [245, 158, 11]], ['Ausentes', training.counts.absent, [239, 68, 68]], ['Lesionados', training.counts.injured, [190, 24, 93]], ['Primer equipo', training.counts.first_team, [124, 58, 237]]];
  text(pdf, 'ENTRENAMIENTOS REALIZADOS', M, 76, { size: 7, bold: true, color: C.muted });
  const trainingTotal = training.total; let barX = M; states.forEach(([, count, color]) => { if (!count || !trainingTotal) return; const width = 182 * count / trainingTotal; rect(pdf, barX, 81, width, 7, color, 1); barX += width; });
  states.forEach(([label, count, color], stateIndex) => { const x = M + (stateIndex % 3) * 61; const y = 95 + Math.floor(stateIndex / 3) * 7; pdf.setFillColor(...color); pdf.roundedRect(x, y - 3.5, 3, 3, .5, .5, 'F'); text(pdf, `${label} ${hasTraining ? count : '—'}`, x + 5, y, { size: 5.3, color: C.muted }); });
  const trainingRowsPdf = [['Sesiones computables', hasTraining ? training.total : '—'], ['Participadas', hasTraining ? training.participated : '—'], ['Participación', formatSeasonMemoryPercentage(hasTraining ? training.participationPercentage : null)], ['Adaptadas', hasTraining ? training.counts.adapted : '—'], ['Ausencias', hasTraining ? training.counts.absent : '—'], ['Lesiones', hasTraining ? training.counts.injured : '—']];
  trainingRowsPdf.forEach(([label, value], rowIndex) => { const x = M + (rowIndex % 2) * 91; const y = 110 + Math.floor(rowIndex / 2) * 16; rect(pdf, x, y, 85, 12, C.soft, 2); text(pdf, label, x + 4, y + 5, { size: 5.7, color: C.muted }); text(pdf, value, x + 81, y + 9, { size: 8, bold: true, align: 'right' }); });
  const competition = player.competition;
  if (!competition?.played) { text(pdf, 'LIGA Y COPA', M, 168, { size: 7, bold: true, color: C.muted }); text(pdf, 'Sin partidos de competición oficial disputados.', M, 177, { size: 7, color: C.muted }); }
  else { text(pdf, 'COMPETICIÓN OFICIAL · LIGA Y COPA', M, 168, { size: 7, bold: true, color: C.muted }); [['Partidos', competition.played], ['Minutos', competition.minutes?.value ?? '—'], ['Titularidades', competition.starts?.value ?? '—'], ['Suplente', competition.bench?.value ?? '—'], ['Goles', competition.goals?.value ?? '—'], ['Asistencias', competition.assists?.value ?? '—'], ['Amarillas', competition.yellow?.value ?? '—'], ['Rojas', competition.red?.value ?? '—']].forEach(([label, value], rowIndex) => { const x = M + (rowIndex % 4) * 45.5; const y = 174 + Math.floor(rowIndex / 4) * 16; rect(pdf, x, y, 42.5, 12, C.soft, 2); text(pdf, label, x + 3, y + 5, { size: 5, color: C.muted }); text(pdf, value, x + 39, y + 9, { size: 7.5, bold: true, align: 'right' }); }); }
  addFooter(pdf, context);
}

// Composicion compacta del capitulo 05: evita paginas casi vacias cuando no
// existen partidos y mantiene las clasificaciones en bloques de dos columnas.
function addMicrocycleComparisonCards(pdf, context, state, analysis) {
  const metadata = new Map((analysis?.microcycles || []).map((item) => [String(item.key), item]));
  const rows = (analysis?.microcycleBreakdown || []).map((row) => ({ ...(metadata.get(String(row.key)) || {}), ...row }));
  for (const row of rows) {
    const period = row.from === row.to ? memoryDate(row.from) : `${memoryDate(row.from) || '—'} – ${memoryDate(row.to) || '—'}`;
    const categories = [['Tipología', row.types || [], 'type'], ['Fase', row.phases || [], 'phase'], ['Momento', row.moments || [], 'moment']];
    const max = Math.max(1, ...categories.flatMap(([, values]) => values.map(item => item.count)));
    const rows = categories.flatMap(([label, values, category]) => values.filter(item => item.count > 0).map(item => ({
      cells: [item.label, label, { fraction: item.count / max, color: trainingChartColor(item, category) }, String(item.count)],
    })));
    const note = `${period || '—'} · ${plural(row.sessions, 'sesión', 'sesiones')} · ${row.count ?? '—'} tareas · media ${formatTrainingDuration(Math.round((row.minutes || 0) / Math.max(1, row.sessions || 0)))}/sesión`;
    state = addTrainingTable(pdf, context, state, `Comparativa · ${row.label || (row.key === 'none' ? 'Sin microciclo' : `Microciclo ${row.key}`)}`,
      [{ label: 'Contenido', width: 73 }, { label: 'Clasificación', width: 30 }, { label: 'Frecuencia', width: 62 }, { label: 'Act.', width: 17 }],
      rows.length ? rows : [{ cells: ['Sin clasificaciones acreditadas', '—', '—', '—'] }], { note });
  }
  return state;
}

const groupNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const graphValue = value => value == null ? '—' : groupNumber.format(value);
const phaseChartColors = { offensive: '#38bdf8', defensive: '#f59e0b', transition: '#22c55e', set_piece: '#a78bfa' };
const momentChartColors = {
  build_up: '#38bdf8', creation: '#818cf8', finishing: '#f472b6', high_block: '#f59e0b', mid_block: '#fbbf24',
  low_block: '#d97706', offensive_transition: '#22c55e', defensive_transition: '#84cc16',
  offensive_set_piece: '#a78bfa', defensive_set_piece: '#c084fc',
};
const trainingChartColor = (row, category) => row.color || (category === 'phase' ? phaseChartColors[row.key]
  : category === 'moment' ? momentChartColors[row.key?.split(':').at(-1)] : null) || '#64748b';

function addTrainingTable(pdf, context, state, title, columns, rows, { note, intro = [] } = {}) {
  const leading = 3.5;
  const heights = rows.map(row => Math.max(8, ...row.cells.map((cell, index) => {
    if (cell?.fraction != null) return 8;
    pdf.setFont('helvetica', index === 0 ? 'bold' : 'normal');
    pdf.setFontSize(7.5);
    return 3.5 + pdf.splitTextToSize(normalizePdfText(cell?.text ?? cell), columns[index].width - 4).length * leading;
  })));
  const headingHeight = note ? 20 : 15;
  const introHeight = intro.reduce((height, line) => height + line.height, 0);
  const heading = (continuation) => {
    text(pdf, continuation ? `${title} · continuación` : title, M, state.cursor + 4, { size: 9, bold: true });
    if (note) text(pdf, note, M, state.cursor + 9, { size: 6.2, color: C.muted });
    let x = M;
    for (const column of columns) {
      rect(pdf, x, state.cursor + headingHeight - 8, column.width, 7, C.dark);
      text(pdf, column.label, x + 2, state.cursor + headingHeight - 3.2, { size: 6.2, bold: true, color: C.paper });
      x += column.width;
    }
    state.cursor += headingHeight;
  };
  const total = introHeight + headingHeight + heights.reduce((sum, height) => sum + height, 0);
  const freshCapacity = state.bottom - 31;
  const initialHeight = total <= freshCapacity ? total
    : introHeight + headingHeight + heights.slice(0, 3).reduce((sum, height) => sum + height, 0);
  state = groupNeed(pdf, context, state, Math.min(initialHeight, freshCapacity), title);
  for (const line of intro) {
    text(pdf, line.text, M, state.cursor + 5, { size: line.size || 6.5, bold: line.bold });
    state.cursor += line.height;
  }
  const drawRow = (row, index) => {
    let x = M;
    for (const [columnIndex, column] of columns.entries()) {
      const cell = row.cells[columnIndex];
      rect(pdf, x, state.cursor, column.width, heights[index] - .35, cell?.fill || (index % 2 ? C.soft : [249, 250, 252]));
      if (cell?.fraction != null) {
        const width = column.width - 4;
        const y = state.cursor + (heights[index] - 3) / 2;
        rect(pdf, x + 2, y, width, 3, C.line, .6);
        if (cell.fraction > 0) rect(pdf, x + 2, y, width * cell.fraction, 3, pdfColor(cell.color), .6);
      } else {
        wrap(pdf, cell?.text ?? cell, x + 2, state.cursor + 4.5, column.width - 4,
          { size: 7.5, leading, bold: columnIndex === 0, color: cell?.ink || C.ink });
      }
      x += column.width;
    }
    state.cursor += heights[index];
  };
  let start = 0;
  do {
    if (start > 0) {
      addFooter(pdf, context);
      state = beginGroupPage(pdf, context, title);
    }
    let remaining = state.bottom - state.cursor - headingHeight;
    let end = start;
    while (end < rows.length && heights[end] <= remaining) remaining -= heights[end++];
    if (end === start && start < rows.length) throw new Error(`Una fila de «${title}» supera el espacio imprimible.`);
    const tail = rows.length - end;
    if (tail > 0 && tail < 3 && end - start >= 6 - tail) {
      const balancedStart = end - (3 - tail);
      if (heights.slice(balancedStart).reduce((sum, height) => sum + height, headingHeight) <= freshCapacity)
        end = balancedStart;
    }
    heading(start > 0);
    for (let index = start; index < end; index++) drawRow(rows[index], index);
    start = end;
  } while (start < rows.length);
  state.cursor += 5;
  return state;
}

function addFrequencyChart(pdf, context, state, title, rows, { note, sessions = false, intro } = {}) {
  const ordered = [...rows].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
  const max = ordered[0]?.count || 1;
  const columns = [
    { label: 'Nombre', width: 63 }, { label: 'Frecuencia', width: sessions ? 41 : 61 },
    { label: 'Act.', width: 16 }, { label: '%', width: 18 }, { label: 'Min asociados', width: 24 },
    ...(sessions ? [{ label: 'Sesiones', width: 20 }] : []),
  ];
  return addTrainingTable(pdf, context, state, title, columns, ordered.map(row => ({
    cells: [row.name, { fraction: row.count / max, color: row.color }, graphValue(row.count),
      formatSeasonMemoryPercentage(row.percentage), graphValue(row.minutes), ...(sessions ? [graphValue(row.sessions)] : [])],
  })), { note, intro });
}

const objectiveCycleKey = key => key == null || ['unassigned', 'none'].includes(String(key)) ? 'none' : String(key).replace(/^mc:/, '');

function addObjectiveHeatmaps(pdf, context, state, rows, cycles) {
  const byKey = new Map(cycles.map(row => [objectiveCycleKey(row.key), { label: row.label, covered: row.count > 0 }]));
  for (const row of rows) for (const mc of row.microcycles) {
    const key = objectiveCycleKey(mc.key);
    if (!byKey.has(key)) byKey.set(key, { label: mc.label, covered: true });
  }
  const keys = [...byKey.keys()];
  const byObjective = new Map(rows.map(row => [row.id, new Map(row.microcycles.map(mc => [objectiveCycleKey(mc.key), mc]))]));
  for (const metric of ['count', 'minutes']) {
    const minutes = metric === 'minutes';
    const max = rows.reduce((value, row) => row.microcycles.reduce((maximum, mc) => Math.max(maximum, mc[metric] || 0), value), 1);
    for (let offset = 0; offset < keys.length; offset += 7) {
      const part = keys.slice(offset, offset + 7);
      const columns = [{ label: 'Objetivo', width: 54 },
        ...part.map(key => ({ label: key === 'none' ? 'Sin MC' : `MC ${key}`, width: 91 / part.length })),
        { label: 'Total', width: 17 }, { label: 'Último MC', width: 20 }];
      state = addTrainingTable(pdf, context, state,
        minutes ? 'Minutos asociados por microciclo' : 'Intensidad de objetivos por microciclo',
        columns, rows.map(row => ({
          cells: [row.name, ...part.map(key => {
            const cell = byObjective.get(row.id).get(key);
            const value = cell ? cell[metric] : byKey.get(key).covered ? 0 : null;
            const strength = (value || 0) / max;
            return { text: graphValue(value), fill: value == null ? C.soft : [239, 249, 253].map((c, i) => Math.round(c * (1 - strength) + [20, 90, 139][i] * strength)),
              ink: strength > .58 ? C.paper : C.ink };
          }), graphValue(row[metric]), row.lastMicrocycle || '—'],
        })), { note: '0 · Sin registros   /   — · Sin datos acreditados   /   Total y último microciclo del periodo' });
    }
  }
  return state;
}

function addTrainingObjectives(pdf, context, state, objectives, cycles, includeHeatmaps = true) {
  if (!objectives) return state;
  const heading = 'Objetivos de entrenamiento';
  const summary = `${objectives.classified} de ${objectives.total} actividades con objetivos · ${objectives.objectiveCount} objetivos · ${objectives.familyCount} familias`;
  if (!objectives.classified) {
    state = groupNeed(pdf, context, state, 17, heading);
    text(pdf, heading, M, state.cursor + 5, { size: 8, bold: true });
    text(pdf, summary, M, state.cursor + 11, { size: 6.5 });
    state.cursor += 15;
    return state;
  }
  const rows = [...objectives.rows].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'));
  state = addFrequencyChart(pdf, context, state, 'Ranking de objetivos', rows.map(row => ({
    ...row, color: trainingObjectiveFamilyColor(null, row.familyId, row.familyName),
  })), { sessions: true, note: `Porcentaje sobre ${objectives.total} actividades realizadas`, intro: [
    { text: heading, height: 7, size: 8, bold: true },
    { text: summary, height: 6 },
    { text: 'Minutos de actividades etiquetadas. Una actividad puede contribuir a varios objetivos.', height: 8, size: 6 },
  ] });
  state = addFrequencyChart(pdf, context, state, 'Familias trabajadas', objectives.familyRows.map(row => ({
    ...row, color: trainingObjectiveFamilyColor(null, row.id, row.name),
  })), { sessions: true });
  return includeHeatmaps ? addObjectiveHeatmaps(pdf, context, state, rows, cycles) : state;
}

function addLandscapeMethodologyTable(pdf, context, title, columns, rows, minutes, percentages, view, maximum) {
  const contentWidth = 75, aggregateWidth = 23, cycleWidth = 269 - contentWidth - 2 * aggregateWidth;
  const perPage = Math.max(6, Math.min(9, Math.floor(cycleWidth / 17)));
  for (let offset = 0; offset < Math.max(1, columns.length); offset += perPage) {
    const part = columns.slice(offset, offset + perPage);
    const cellWidth = cycleWidth / Math.max(1, part.length);
    let first = 0;
    while (first < rows.length) {
      newPage(pdf, `05 · Comparativa · ${title}`, 'landscape');
      text(pdf, `Comparativa · ${title}`, M, 37, { size: 12, bold: true });
      text(pdf, `Microciclos ${offset + 1}-${offset + part.length} · m: minutos · a: actividades · %: proporción`, M, 44, { size: 6.5, color: C.muted });
      const headings = [{ label: 'Contenido', width: contentWidth }, ...part.map((column) => ({ label: column.label, width: cellWidth })),
        { label: 'Total', width: aggregateWidth }, { label: 'Media', width: aggregateWidth }];
      let x = M;
      headings.forEach((column) => { rect(pdf, x, 49, column.width, 9, C.dark); text(pdf, column.label, x + 2, 55, { size: 6, bold: true, color: C.paper, maxWidth: column.width - 3 }); x += column.width; });
      let y = 58, shown = 0;
      while (first + shown < rows.length) {
        const row = rows[first + shown];
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6);
        const labelLines = pdf.splitTextToSize(normalizePdfText(row.label), contentWidth - 4);
        const height = Math.max(9.4, 3 + labelLines.length * 3.1);
        if (y + height > 181 && shown) break;
        rect(pdf, M, y, 269, height, shown % 2 ? C.paper : C.soft);
        labelLines.forEach((line, index) => text(pdf, line, M + 2, y + 4 + index * 3.1, { size: 6, bold: true }));
        const time = minutes.get(row.key), pct = percentages.get(row.key);
        const cells = part.map((column, index) => {
          const value = row.values[offset + index], strength = Math.min(1, (value || 0) / maximum);
          return { count: value, minutes: time?.values[offset + index], percentage: pct?.values[offset + index], strength,
            partial: column.views[view].rows.find((item) => item.key === row.key)?.unknownMinutes > 0 };
        });
        cells.push({ count: row.total, minutes: time?.total, percentage: pct?.total, strength: 0, partial: row.unknownMinutes > 0 },
          { count: row.average, minutes: time?.average, percentage: pct?.average, strength: 0 });
        let at = M + contentWidth;
        cells.forEach((cell, index) => {
          const width = index < part.length ? cellWidth : aggregateWidth;
          if (cell.strength > .08) rect(pdf, at + .5, y + .5, width - 1, height - 1,
            [239, 249, 253].map((base, channel) => Math.round(base * (1 - cell.strength) + [20, 90, 139][channel] * cell.strength)));
          const color = cell.strength > .58 ? C.paper : C.ink;
          text(pdf, `${cell.minutes == null ? '—' : graphValue(cell.minutes) + (cell.partial ? '*' : '')}m / ${cell.count == null ? '—' : graphValue(cell.count)}a`, at + 1, y + 3.8, { size: 5.4, color, maxWidth: width - 2 });
          text(pdf, cell.percentage == null ? '—' : `${graphValue(cell.percentage)} %`, at + 1, y + 7.7, { size: 5.2, color, maxWidth: width - 2 });
          at += width;
        });
        y += height; shown++;
      }
      first += shown;
      text(pdf, '* Tiempo parcial cuando falta duración registrada. Frecuencia de actividades; no mide intensidad.', M, 189, { size: 6, color: C.muted });
      addFooter(pdf, context, 'landscape');
    }
  }
}

function addMethodologyComparisons(pdf, context, state, methodology) {
  if (!methodology.profiles.length) { addFooter(pdf, context); return state; }
  state = addTrainingTable(pdf, context, state, 'Perfil metodológico por microciclo', [
    { label: 'MC / periodo', width: 36 }, { label: 'Tiempo / sesiones', width: 28 },
    { label: 'Tipología', width: 28 }, { label: 'Fase / momento', width: 40 }, { label: 'Objetivos principales', width: 50 },
  ], methodology.profiles.map(profile => ({ cells: [
    `${profile.label}\n${memoryDate(profile.from)} – ${memoryDate(profile.to)}`,
    `${graphValue(profile.minutes)} min\n${profile.sessions} ses. / ${profile.count} act.`,
    profile.views.types.rows[0]?.label || '—',
    [profile.views.phases.rows[0]?.label, profile.views.moments.rows[0]?.label].filter(Boolean).join(' / ') || '—',
    [profile.views.objectives.rows.slice(0, 3).map(row => row.label).join(', ') || '—', profile.status && `${profile.status.classified} clas. / ${profile.status.pending} pend. / ${profile.status.omitted} omit.`].filter(Boolean).join('\n'),
  ] })), { note: 'Predominio por frecuencia de actividades. Tiempo de franjas contado una sola vez.' });
  addFooter(pdf, context);
  for (const [view, title] of METHODOLOGY_VIEWS) {
    const { columns, rows } = methodologyMatrix(methodology, view, 'count');
    const minutes = new Map(methodologyMatrix(methodology, view, 'minutes').rows.map(row => [row.key, row]));
    const percentages = new Map(methodologyMatrix(methodology, view, 'percentage').rows.map(row => [row.key, row]));
    if (!rows.length) continue;
    const maximum = Math.max(1, ...rows.flatMap(row => row.values.map(value => value || 0)));
    addLandscapeMethodologyTable(pdf, context, title, columns, rows, minutes, percentages, view, maximum);
  }
  return state;
}

function addGroupChapterV2(pdf, context, training, model) {
  addChapterCoverV2(pdf, context, '05', 'Análisis grupal', 'Informe metodológico y competitivo de los registros acreditados.');
  const analysis = training?.analysis; let state = beginGroupPage(pdf, context, '05.1 · Entrenamientos');
  if (!analysis) { text(pdf, 'Análisis de entrenamientos no disponible.', M, state.cursor, { size: 8, color: C.muted }); addFooter(pdf, context); return; }
  pdf.__groupActivityCount = analysis.activityCount;
  state = addGroupMetricsCompact(pdf, context, state, analysis, training);
  state = addMicrocycleVolumeCharts(pdf, context, state, training?.sessions);
  const dates = (training?.sessions || []).map((row) => row.session_date).filter(Boolean).sort();
  if (dates.length) { const period = dates[0] === dates[dates.length - 1] ? memoryDate(dates[0]) : `${memoryDate(dates[0])} – ${memoryDate(dates[dates.length - 1])}`; text(pdf, `Periodo analizado: ${period} · franjas sumadas una vez`, M, state.cursor - 2, { size: 5.5, color: C.muted }); }
  const microRows = analysis.microcycles || [];
  if (microRows.length) {
    state = addTrainingTable(pdf, context, state, 'Resumen por microciclo', [
      { label: 'Microciclo', width: 32 }, { label: 'Periodo', width: 56 }, { label: 'Sesiones', width: 20 },
      { label: 'Tareas', width: 16 }, { label: 'Tiempo', width: 26 }, { label: 'Media por sesión', width: 32 },
    ], microRows.map(row => ({ cells: [
      row.label, row.from === row.to ? memoryDate(row.from) : `${memoryDate(row.from) || '—'} – ${memoryDate(row.to) || '—'}`,
      graphValue(row.sessions), graphValue(row.count), formatTrainingDuration(row.minutes),
      row.sessions ? formatTrainingDuration(Math.round(row.minutes / row.sessions)) : '—',
    ] })));
  }
  for (const [title, values, denominator, category] of [
    ['Tipologías de tareas', analysis.types, analysis.activityCount, 'type'],
    ['Fases del juego', analysis.phases, analysis.phaseActivityCount, 'phase'],
    ['Momentos del juego', analysis.moments, analysis.momentActivityCount, 'moment'],
  ]) {
    const rows = (values || []).filter(row => row.count > 0).map(row => ({
      ...row, name: row.label, color: trainingChartColor(row, category), percentage: denominator ? row.count / denominator * 100 : null,
    }));
    state = addFrequencyChart(pdf, context, state, title, rows, {
      note: rows.length ? `Denominador: ${denominator || 0} de ${analysis.activityCount} actividades` : 'Sin datos clasificables acreditados',
      intro: category === 'type' ? [{ text: 'Distribución metodológica', height: 9, size: 8, bold: true }] : undefined,
    });
  }
  state = addTrainingObjectives(pdf, context, state, training?.objectives, microRows, !training?.methodology);
  if (!training?.methodology) state = addMicrocycleComparisonCards(pdf, context, state, analysis);
  const quality = analysis.quality || {}; state = groupNeed(pdf, context, state, 28, '05.1 · Entrenamientos');
  rect(pdf, M, state.cursor, 182, 20, C.soft, 2); text(pdf, 'Calidad del registro', M + 5, state.cursor + 7, { size: 6.5, bold: true, color: C.muted }); text(pdf, `Sin tipologia ${quality.missingType || 0} · Sin fase ${quality.missingPhase || 0} · Sin momento ${quality.missingMoment || 0} · Minutos indeterminados ${quality.indeterminate || 0}`, M + 5, state.cursor + 15, { size: 5.1, color: C.muted, maxWidth: 172 }); state.cursor += 26;
  const competitionTotals = (kinds) => (model?.competitions || []).filter((item) => kinds.includes(item.kind))
    .reduce((acc, item) => { for (const key of ['played', 'wins', 'draws', 'losses', 'goalsFor', 'goalsAgainst']) acc[key] += Number(item.totals?.[key] || 0); return acc; },
      { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
  state = groupNeed(pdf, context, state, 48, '05.2 · Competición');
  [['Competición oficial · Liga y Copa', competitionTotals(['league', 'cup']), [37, 99, 235]],
    ['Amistosos', competitionTotals(['friendly']), [22, 163, 74]]].forEach(([title, totals, color], index) => {
    const y = state.cursor + index * 23;
    rect(pdf, M, y, 182, 20, C.soft, 2); rect(pdf, M, y, 2.5, 20, totals.played ? color : C.line);
    text(pdf, title, M + 6, y + 7, { size: 7, bold: true });
    text(pdf, `${totals.played} PJ · ${totals.wins} V · ${totals.draws} E · ${totals.losses} D · ${totals.goalsFor} GF · ${totals.goalsAgainst} GC`, M + 6, y + 15, { size: 6, color: C.muted });
  });
  state.cursor += 49;
  if (training?.methodology) addMethodologyComparisons(pdf, context, state, training.methodology);
  else addFooter(pdf, context);
}

export function composeSeasonMemoryPdf({ context, rosterData, training, model, crestDataUrl, playerImages = {}, rivalCrests = {}, trainingCards = null }) {
  if (!context?.id) throw new Error('CTS no acreditado para exportar la Memoria.');
  const documentContext = { ...context, crestDataUrl };
  const orderedRoster = { ...(rosterData || {}), active: orderSeasonMemoryPlayers(rosterData?.active || []), historical: orderSeasonMemoryPlayers(rosterData?.historical || []) };
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  Object.defineProperty(pdf, '__seasonMemoryCrest', { value: crestDataUrl, enumerable: false, configurable: true });
  pdf.setProperties({ title: `Memoria de temporada · ${context.displayName || context.teamName} · ${context.seasonLabel}`, subject: 'Memoria de temporada NEXO CLUB', author: 'NEXO CLUB' });
  addCoverV2(pdf, documentContext, crestDataUrl);
  const indexPage = pdf.getNumberOfPages() + 1; newPage(pdf, 'Índice general');
  const sections = [{ number: '', title: 'Resumen de temporada', page: 0 }, { number: '01', title: 'Plantilla', page: 0 }, { number: '02', title: 'Jugadores', page: 0 }, { number: '03', title: 'Competiciones', page: 0 }, { number: '04', title: 'Sesiones de entrenamiento', page: 0 }, { number: '05', title: 'Análisis grupal', page: 0 }];
  sections[0].page = pdf.getNumberOfPages() + 1; addSummary(pdf, documentContext, rosterData, training, model);
  sections[1].page = pdf.getNumberOfPages() + 1; addChapterCoverV2(pdf, context, '01', 'Plantilla', 'Composición e identidad del equipo.'); addRosterV2(pdf, context, orderedRoster, playerImages, crestDataUrl);
  sections[2].page = pdf.getNumberOfPages() + 1; addChapterCoverV2(pdf, context, '02', 'Jugadores', 'Seguimiento y participación individual.'); orderedRoster.historical.forEach((player, index, all) => addPlayerV2Compact(pdf, context, player, index, all.length, orderedRoster.trainingRows || [], playerImages));
  sections[3].page = pdf.getNumberOfPages() + 1; addCompetitionChapterV2(pdf, documentContext, model, playerImages, rivalCrests);
  sections[4].page = pdf.getNumberOfPages() + 1; addTrainingChapter(pdf, documentContext, training, trainingCards);
  sections[5].page = pdf.getNumberOfPages() + 1; addGroupChapterV2(pdf, documentContext, training, model);
  pdf.setPage(indexPage); addIndexV2(pdf, sections, documentContext);
  const individualRowsByGlobal = new Map((model?.individual?.rows || []).filter((row) => row.globalPlayerId).map((row) => [row.globalPlayerId, row]));
  orderedRoster.historical.forEach((player, index) => addPlayerPositionMap(pdf, individualRowsByGlobal.get(player.globalPlayerId)?.positionUsage, sections[2].page + 1 + index));
  if (!trainingCards) addSeasonMemoryPageNumbers(pdf);
  return pdf;
}

// Selective variant used by the custom export. It composes only the requested
// chapters; the legacy full composer above remains the default path.
export function composeSeasonMemoryPdfSelected({ context, rosterData, training, model, crestDataUrl, playerImages = {}, rivalCrests = {}, trainingCards = null, selectedChapters = [], includeCover = true, includeIndex = true }) {
  if (!context?.id || !selectedChapters.length) throw new Error('Selecciona al menos un apartado y un CTS acreditado.');
  const documentContext = { ...context, crestDataUrl };
  const selected = new Set(selectedChapters);
  const orderedRoster = { ...(rosterData || {}), active: orderSeasonMemoryPlayers(rosterData?.active || []), historical: orderSeasonMemoryPlayers(rosterData?.historical || []) };
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  Object.defineProperty(pdf, '__seasonMemoryCrest', { value: crestDataUrl, enumerable: false, configurable: true });
  pdf.setProperties({ title: `Memoria de temporada · ${context.displayName || context.teamName} · ${context.seasonLabel}`, subject: 'Memoria de temporada NEXO CLUB', author: 'NEXO CLUB' });
  if (includeCover) addCoverV2(pdf, documentContext, crestDataUrl); else pdf.deletePage(1);
  const definitions = [['summary', '', 'Resumen de temporada'], ['roster', '01', 'Plantilla'], ['players', '02', 'Jugadores'], ['competitions', '03', 'Competiciones'], ['sessions', '04', 'Sesiones de entrenamiento'], ['group', '05', 'Análisis grupal']];
  const sections = definitions.filter(([key]) => selected.has(key)).map(([, number, title]) => ({ number, title, page: 0 }));
  const pageFor = (key) => sections.find((section) => section.number === definitions.find(([candidate]) => candidate === key)?.[1]);
  const indexPage = includeIndex ? pdf.getNumberOfPages() + 1 : null;
  if (includeIndex) newPage(pdf, 'Índice general');
  if (selected.has('summary')) { const section = pageFor('summary'); section.page = pdf.getNumberOfPages() + 1; addSummary(pdf, documentContext, rosterData, training, model); }
  if (selected.has('roster')) { const section = pageFor('roster'); section.page = pdf.getNumberOfPages() + 1; addChapterCoverV2(pdf, context, '01', 'Plantilla', 'Composición e identidad del equipo.'); addRosterV2(pdf, context, orderedRoster, playerImages, crestDataUrl); }
  if (selected.has('players')) { const section = pageFor('players'); section.page = pdf.getNumberOfPages() + 1; addChapterCoverV2(pdf, context, '02', 'Jugadores', 'Seguimiento y participación individual.'); orderedRoster.historical.forEach((player, index, all) => addPlayerV2Compact(pdf, context, player, index, all.length, orderedRoster.trainingRows || [], playerImages)); }
  if (selected.has('competitions')) { const section = pageFor('competitions'); section.page = pdf.getNumberOfPages() + 1; addCompetitionChapterV2(pdf, documentContext, model, playerImages, rivalCrests); }
  if (selected.has('sessions')) { const section = pageFor('sessions'); section.page = pdf.getNumberOfPages() + 1; addTrainingChapter(pdf, documentContext, training, trainingCards); }
  if (selected.has('group')) { const section = pageFor('group'); section.page = pdf.getNumberOfPages() + 1; addGroupChapterV2(pdf, documentContext, training, model); }
  if (includeIndex) { pdf.setPage(indexPage); addIndexV2(pdf, sections, documentContext); }
  const individualRowsByGlobal = new Map((model?.individual?.rows || []).filter((row) => row.globalPlayerId).map((row) => [row.globalPlayerId, row]));
  if (selected.has('players')) { const section = pageFor('players'); orderedRoster.historical.forEach((player, index) => addPlayerPositionMap(pdf, individualRowsByGlobal.get(player.globalPlayerId)?.positionUsage, section.page + 1 + index)); }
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
