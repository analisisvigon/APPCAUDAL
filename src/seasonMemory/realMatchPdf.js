import { PDF_THEME, competitionColor } from './pdfTheme.js';

const { page: P, colors: C } = PDF_THEME;
const M = P.margin;
const W = P.width;
const RIGHT = W - M;
const normalizePdfText = (value) => String(value ?? '')
  .replace(/\u00c3\u00a1/g, '\u00e1').replace(/\u00c3\u00a9/g, '\u00e9').replace(/\u00c3\u00ad/g, '\u00ed')
  .replace(/\u00c3\u00b3/g, '\u00f3').replace(/\u00c3\u00ba/g, '\u00fa').replace(/\u00c3\u00b1/g, '\u00f1')
  .replace(/\u00c3\u0081/g, '\u00c1').replace(/\u00c3\u0089/g, '\u00c9').replace(/\u00c3\u008d/g, '\u00cd')
  .replace(/\u00c3\u0093/g, '\u00d3').replace(/\u00c3\u009a/g, '\u00da').replace(/\u00c3\u0091/g, '\u00d1')
  .replace(/\u00c3\u00bc/g, '\u00fc').replace(/\u00c2\u00b7/g, '\u00b7')
  .replace(/\u00e2\u0080\u0094/g, '-').replace(/\u00e2\u0080\u0093/g, '-')
  .replace(/\u00e2\u0080\u0098/g, "'").replace(/\u00e2\u0080\u0099/g, "'")
  .replace(/\u00c2\u00bf/g, '\u00bf').replace(/\u00c2\u00a1/g, '\u00a1');
const clean = (value) => normalizePdfText(value).trim();
const dateLabel = (value) => {
  const found = clean(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return found ? `${found[3]}/${found[2]}/${found[1]}` : clean(value);
};
const fill = (pdf, x, y, w, h, color, radius = 0) => {
  pdf.setFillColor(...color);
  if (radius) pdf.roundedRect(x, y, w, h, radius, radius, 'F'); else pdf.rect(x, y, w, h, 'F');
};
const ink = (pdf, value, x, y, size = 8, color = C.ink, bold = false, align = 'left') => {
  pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color);
  pdf.text(normalizePdfText(value), x, y, { align });
};
function fit(pdf, value, x, y, width, size = 7, color = C.ink, bold = false, align = 'left', minSize = 5.2) {
  const text = clean(value); pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size);
  let nextSize = size;
  while (pdf.getTextWidth(text) > width && nextSize > minSize) { nextSize -= .3; pdf.setFontSize(nextSize); }
  ink(pdf, text, x, y, nextSize, color, bold, align);
}
function wrapped(pdf, value, x, y, width, { size = 7, color = C.ink, bold = false, leading = 3.8, maxRows = 10 } = {}) {
  pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color);
  const rows = pdf.splitTextToSize(clean(value), width);
  if (rows.length > maxRows) throw new Error('El texto del partido supera el espacio A4 de una ficha. Ajusta la extensión de las notas antes de exportar.');
  rows.forEach((row, i) => pdf.text(row, x, y + i * leading));
  return rows.length * leading;
}
function image(pdf, data, x, y, w, h) {
  if (!data?.startsWith('data:image/')) return false;
  try {
    const props = pdf.getImageProperties(data); const scale = Math.min(w / props.width, h / props.height);
    const format = data.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    pdf.addImage(data, format, x + (w - props.width * scale) / 2,
      y + (h - props.height * scale) / 2, props.width * scale, props.height * scale, undefined, 'FAST');
    return true;
  } catch { return false; }
}
function crest(pdf, data, initials, x, y, w, h) {
  if (image(pdf, data, x, y, w, h)) return;
  fill(pdf, x, y, w, h, C.mist, 2);
  const mark = clean(initials).split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
  ink(pdf, mark || 'FC', x + w / 2, y + h / 2 + 1.5, 7, C.navy, true, 'center');
}
function titleFit(pdf, value, x, y, width, color = C.paper) {
  fit(pdf, value, x, y, width, 10.2, color, true, 'center');
}
function renderHeader(pdf, card, clubCrest, rivalCrests) {
  const color = competitionColor(card.match.competition.kind);
  fill(pdf, 0, 0, W, 2.5, C.navy); fill(pdf, 0, 2.5, W, 1, color);
  fill(pdf, M, 9, W - 2 * M, 42, C.navy, 3);
  const leftName = card.match.isHome ? card.context.teamName : card.match.opponent;
  const rightName = card.match.isHome ? card.match.opponent : card.context.teamName;
  const leftCrest = card.match.isHome ? clubCrest : rivalCrests[card.opponentCrest];
  const rightCrest = card.match.isHome ? rivalCrests[card.opponentCrest] : clubCrest;
  crest(pdf, leftCrest, leftName, M + 30, 12, 14, 14);
  crest(pdf, rightCrest, rightName, W - M - 44, 12, 14, 14);
  fit(pdf, leftName, M + 37, 33, 66, 7, C.paper, true, 'center');
  fit(pdf, rightName, W - M - 37, 33, 66, 7, C.paper, true, 'center');
  const home = card.match.isHome ? card.match.result?.goalsFor : card.match.result?.goalsAgainst;
  const away = card.match.isHome ? card.match.result?.goalsAgainst : card.match.result?.goalsFor;
  ink(pdf, card.match.result ? String(home) + ' - ' + String(away) : '- : -', W / 2, 26, 17, C.paper, true, 'center');
  const info = [dateLabel(card.match.date), card.match.competition.name, card.match.round, card.match.isHome ? 'Local' : 'Visitante'].filter(Boolean).join(' | ');
  fit(pdf, info, W / 2, 46, W - 2 * M - 10, 6.5, [206, 219, 232], true, 'center');
}
function section(pdf, label, x, y, width, accent = C.blue) {
  fill(pdf, x, y - 3.8, 2.2, 4.2, accent, .8);
  fit(pdf, label.toUpperCase(), x + 5, y, width - 5, 7.1, C.navy, true);
}
function playerNode(pdf, row, x, y, size, playerImages, captainId) {
  const player = row.player;
  const photo = playerImages[player.globalPlayerId || player.id] || playerImages[player.id];
  pdf.setDrawColor(...C.paper); pdf.setFillColor(...C.navySoft); pdf.circle(x, y, size / 2, 'FD');
  const photoSize = size - 3;
  if (photo) image(pdf, photo, x - photoSize / 2, y - photoSize / 2, photoSize, photoSize);
  else ink(pdf, player.number > 0 ? player.number : '-', x, y + 1.4, 7, C.paper, true, 'center');
  pdf.setDrawColor(...C.paper); pdf.setLineWidth(.45); pdf.circle(x, y, size / 2, 'S');
  fill(pdf, x - 3.1, y + size / 2 - 1.6, 6.2, 3.4, C.navy, 1);
  ink(pdf, player.number > 0 ? player.number : '-', x, y + size / 2 + .9, 5.2, C.paper, true, 'center');
  if (player.id === captainId) { fill(pdf, x + size / 2 - 1, y - size / 2 - .3, 4.5, 4, C.amber, 1); ink(pdf, 'C', x + size / 2 + 1.2, y - size / 2 + 2.5, 5, C.navy, true, 'center'); }
  (player.events || []).slice(0, 3).forEach((event, index) => {
    const goalkeeper = row.y >= 85;
    const markX = goalkeeper ? x + size / 2 + 2 : x - 9;
    const markY = goalkeeper ? y - 4 + index * 3.6 : y - size / 2 - 11 + index * 3.6;
    timelineMark(pdf, event, markX, markY);
    ink(pdf, event.minuteText ? `${event.minuteText}'` : 'Sin minuto', markX + 3.8, markY + 2.5, 4.1, C.paper, true);
  });
  if ((player.events || []).length > 3) ink(pdf, `+${player.events.length - 3}`, x + size / 2 + 1, y + size / 2 + 6, 4.2, C.paper, true);
  const name = clean(player.shirtName || player.name).split(/\s+/).slice(-2).join(' ');
  fit(pdf, name, x, y + size / 2 + 5.8, 19, 5.3, C.paper, true, 'center');
}
function pitch(pdf, card, playerImages, x, y, w, h) {
  fill(pdf, x, y, w, h, C.pitch, 2);
  for (let i = 0; i < 6; i++) fill(pdf, x + .5, y + i * h / 6, w - 1, h / 12, C.pitchAlt);
  pdf.setDrawColor(230, 245, 237); pdf.setLineWidth(.3);
  pdf.rect(x + 2.5, y + 2.5, w - 5, h - 5); pdf.line(x + 2.5, y + h / 2, x + w - 2.5, y + h / 2);
  pdf.circle(x + w / 2, y + h / 2, 6.5); pdf.rect(x + w * .22, y + 2.5, w * .56, h * .14);
  pdf.rect(x + w * .34, y + 2.5, w * .32, h * .06); pdf.rect(x + w * .22, y + h - h * .14 - 2.5, w * .56, h * .14);
  pdf.rect(x + w * .34, y + h - h * .06 - 2.5, w * .32, h * .06);
  const nodeSize = card.lineup.length === 11 ? 9 : 8;
  card.positions.forEach((row) => {
    const px = x + 4 + row.x / 100 * (w - 8); const py = y + 4 + row.y / 100 * (h - 8);
    playerNode(pdf, row, px, py, nodeSize, playerImages, card.captainPlayerId);
  });
  fill(pdf, x + 2, y - 4.5, w - 4, 4.2, C.navy, 1);
  ink(pdf, `XI INICIAL  ·  ${card.formation || 'Sistema no registrado'}  ·  ${card.lineupCoverage}/11`, x + w / 2, y - 1.5, 5.8, C.paper, true, 'center');
}
function lineupList(pdf, card, playerImages, x, y, w) {
  const fieldHeight = card.bench?.length > 12 ? 114 : 120;
  if (card.positions.length === 11) pitch(pdf, card, playerImages, x, y, w, fieldHeight);
  else {
    section(pdf, 'XI inicial', x, y + 2, w);
    let at = y + 8;
    card.lineup.forEach((row) => {
      const value = `${String(row.slot + 1).padStart(2, '0')}  ${row.player.number > 0 ? row.player.number : '-'}  ${row.player.name}${row.player.id === card.captainPlayerId ? ' (C)' : ''}`;
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.1);
      const lines = pdf.splitTextToSize(value, w - 4);
      if (lines.length > 2) throw new Error(`Un nombre del XI del partido ${card.match.id} no cabe completo en la ficha A4.`);
      const height = Math.max(6.2, lines.length * 3.6 + 1.5);
      fill(pdf, x, at - 4, w, height, C.mist, .7);
      lines.forEach((line, index) => ink(pdf, line, x + 2, at + index * 3.6, 6.1, C.ink, row.player.id === card.captainPlayerId));
      at += height + .8;
    });
    if (at > y + 119) throw new Error(`El XI del partido ${card.match.id} no cabe completo en la ficha A4.`);
  }
  let by = y + (card.positions.length === 11 ? fieldHeight + 7 : 121);
  if (card.bench?.length) {
    const denseBench = card.bench.length > 12;
    by = Math.max(by, y + (card.positions.length === 11 ? fieldHeight + 7 : 121));
    section(pdf, `Banquillo · ${card.bench.length}`, x, by, w, C.green); by += 5;
    for (let index = 0; index < card.bench.length; index += 3) {
      const group = card.bench.slice(index, index + 3);
      const colW = (w - 2) / 3;
      const cells = group.map((player, col) => {
        const events = player.events || [];
        const entries = events.filter((event) => event.kind === 'in');
        const entry = entries.length ? `Entrada ${entries.map((event) => event.minuteText ? `${event.minuteText}'` : 'Sin minuto').join(', ')}` : 'Sin participación';
        const duration = entries.length && player.minutes !== null ? ` · ${player.minutes}' jugados` : '';
        const displayName = denseBench ? clean(player.shirtName || player.name).split(/\s+/).slice(-2).join(' ') : player.name;
        const label = `${player.number > 0 ? player.number : '-'}  ${displayName}${player.id === card.captainPlayerId ? ' (C)' : ''}`;
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(5.2);
        const nameLines = denseBench ? [label] : pdf.splitTextToSize(label, colW - 4);
        return { x: x + 1 + col * colW, nameLines, detail: entry + duration, events };
      });
      const nameRows = Math.max(...cells.map((cell) => cell.nameLines.length));
      const extra = (nameRows - 1) * 3.2;
      const height = (cells.some((cell) => cell.events.some((event) => event.kind !== 'in')) ? 10.6 : 8) + extra;
      fill(pdf, x, by - 3.5, w, height, C.mist, .7);
      cells.forEach((cell) => {
        cell.nameLines.forEach((line, index) => denseBench
          ? fit(pdf, line, cell.x + 2, by + index * 3.2, colW - 4, 5.2, C.ink, true, 'left', 4.2)
          : ink(pdf, line, cell.x + 2, by + index * 3.2, 5.2, C.ink, true));
        fit(pdf, cell.detail, cell.x + 2, by + 3.1 + extra, colW - 4, 4.5, C.slate, false, 'left', 4.2);
        cell.events.filter((event) => event.kind !== 'in').slice(0, 3).forEach((event, index) => {
          timelineMark(pdf, event, cell.x + 2 + index * 9, by + 4.2 + extra);
          ink(pdf, event.minuteText ? `${event.minuteText}'` : 'Sin minuto', cell.x + 5.5 + index * 9, by + 6.9 + extra, 3.4, C.slate);
        });
      });
      by += height + .7;
    }
  }
  return by;
}
function timelineLabel(event, score = null) {
  if (event.kind === 'substitution') return `Sale ${event.outgoing} / Entra ${event.incoming}`;
  if (event.kind === 'goal') return `${event.team === 'own' ? 'Gol a favor' : 'Gol en contra'}${event.ownGoal ? ' (autogol)' : ''}${event.scorer ? ` · ${event.scorer}` : ''}${event.assistant ? ` · asist. ${event.assistant}` : ''}${score ? ` · ${score}` : ''}`;
  if (['card', 'dismissal', 'injury'].includes(event.kind)) return `${event.label} · ${event.player}`;
  return `${event.label || event.kind}${event.detail ? ` · ${event.detail}` : ''}`;
}
function timelineMark(pdf, event, x, y) {
  const kind = event.kind;
  const color = kind === 'goal' ? (event.team === 'own' ? C.green : C.red)
    : kind === 'in' ? C.green : kind === 'out' ? C.red : kind === 'assist' ? C.blue
      : kind === 'substitution' ? C.blue : kind === 'card' ? C.amber : kind === 'dismissal' ? C.red
      : kind === 'injury' ? C.violet : kind === 'system' ? C.blue : C.slate;
  pdf.setDrawColor(...color); pdf.setFillColor(...color); pdf.setLineWidth(.55);
  if (kind === 'goal') {
    pdf.circle(x + 1.7, y + 1.6, 1.7, 'S');
    pdf.circle(x + 1.7, y + 1.6, .45, 'F');
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 2 / 5;
      pdf.line(x + 1.7 + Math.cos(angle) * .6, y + 1.6 + Math.sin(angle) * .6,
        x + 1.7 + Math.cos(angle) * 1.4, y + 1.6 + Math.sin(angle) * 1.4);
    }
  } else if (kind === 'in' || kind === 'out') {
    const tip = kind === 'in' ? y : y + 3.2;
    const tail = kind === 'in' ? y + 3.2 : y;
    pdf.line(x + 1.6, tail, x + 1.6, tip);
    pdf.line(x + 1.6, tip, x + .5, kind === 'in' ? y + 1.1 : y + 2.1);
    pdf.line(x + 1.6, tip, x + 2.7, kind === 'in' ? y + 1.1 : y + 2.1);
  } else if (kind === 'assist') {
    pdf.circle(x + 1.6, y + 1.6, 1.5, 'S');
    ink(pdf, 'A', x + 1.6, y + 2.4, 5, color, true, 'center');
  } else if (kind === 'substitution') {
    pdf.setDrawColor(...C.green);
    pdf.line(x, y + .8, x + 2.8, y + .8); pdf.line(x + 2.8, y + .8, x + 1.9, y);
    pdf.line(x + 2.8, y + .8, x + 1.9, y + 1.6);
    pdf.setDrawColor(...C.red);
    pdf.line(x + 2.8, y + 2.4, x, y + 2.4); pdf.line(x, y + 2.4, x + .9, y + 1.6);
    pdf.line(x, y + 2.4, x + .9, y + 3.2);
  } else if (kind === 'card' || kind === 'dismissal') {
    pdf.roundedRect(x + .5, y, 2.1, 3.2, .25, .25, 'F');
    if (event.incident === 'yellow2') { pdf.setFillColor(...C.amber); pdf.roundedRect(x - .5, y - .3, 1.2, 2.6, .2, .2, 'F'); }
  } else if (kind === 'injury') {
    pdf.line(x + 1.6, y, x + 1.6, y + 3.2); pdf.line(x, y + 1.6, x + 3.2, y + 1.6);
  } else if (kind === 'disposition') {
    pdf.rect(x + .2, y + .2, 2.8, 2.8, 'S'); pdf.circle(x + 1.6, y + 1.6, .55, 'F');
  } else {
    pdf.line(x, y + 1.6, x + 3.1, y + 1.6); pdf.line(x + 3.1, y + 1.6, x + 2.2, y + .7);
    pdf.line(x + 3.1, y + 1.6, x + 2.2, y + 2.5);
  }
}
function timeline(pdf, card, x, y, w, maxY) {
  section(pdf, 'Cronología completa', x, y, w, C.blue); y += 6;
  if (!card.timeline.length) { ink(pdf, 'Sin acontecimientos registrados.', x, y + 2, 7, C.slate); return y + 6; }
  const scoredGoals = card.timeline.filter((event) => event.kind === 'goal' && event.team);
  const finalFor = card.match.result?.goalsFor, finalAgainst = card.match.result?.goalsAgainst;
  const certainScore = scoredGoals.filter((event) => event.team === 'own').length === finalFor
    && scoredGoals.filter((event) => event.team === 'rival').length === finalAgainst;
  let goalsFor = 0, goalsAgainst = 0;
  for (const event of card.timeline) {
    if (event.kind === 'goal') event.team === 'own' ? goalsFor++ : goalsAgainst++;
    const score = certainScore && event.kind === 'goal' ? `${card.match.isHome ? goalsFor : goalsAgainst}-${card.match.isHome ? goalsAgainst : goalsFor}` : null;
    const label = timelineLabel(event, score);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5);
    const lines = pdf.splitTextToSize(label, w - 26);
    if (lines.length > 3) throw new Error(`Un acontecimiento del partido ${card.match.id} no cabe completo en la ficha A4.`);
    const h = Math.max(event.kind === 'substitution' ? 8.6 : 5.2, lines.length * 3.7 + 1.8);
    if (y + h > maxY) throw new Error(`La cronología del partido ${card.match.id} no cabe completa en una página A4.`);
    fill(pdf, x, y - .5, w, h, C.mist, .6);
    const when = event.minuteText ? normalizePdfText(event.minuteText) + "'" : 'Sin minuto';
    ink(pdf, when, x + 2, y + 3.1, 5.6, event.minuteText ? C.blue : C.slate, true);
    if (event.kind === 'substitution') {
      timelineMark(pdf, { kind: 'out' }, x + 18, y + .4);
      timelineMark(pdf, { kind: 'in' }, x + 18, y + 4);
      fit(pdf, event.outgoing || '', x + 23, y + 3.1, w - 26, 6.2, C.red);
      fit(pdf, event.incoming || '', x + 23, y + 6.7, w - 26, 6.2, C.green);
    } else {
      timelineMark(pdf, event, x + 18, y + .4);
      lines.forEach((line, index) => ink(pdf, line, x + 23, y + 3.1 + index * 3.7, 6.2, C.ink));
    }
    y += h + .7;
  }
  return y;
}
function notesAndVideos(pdf, card, y) {
  const notes = card.notes || []; const videos = (card.videos || []).filter((item) => {
    try { return new URL(item.url).protocol === 'https:'; } catch { return false; }
  });
  if (!notes.length && !videos.length) return;
  const leftX = M, gap = 6, leftW = notes.length && videos.length ? 99 : W - 2 * M;
  if (notes.length) {
    section(pdf, 'Resumen y conclusiones · POST', leftX, y, leftW, C.green); let at = y + 5;
    for (const note of notes) {
      const used = wrapped(pdf, note, leftX, at + 2.5, leftW, { size: 6.5, color: C.ink, leading: 3.8, maxRows: 10 });
      at += used + 3;
      if (at > 286) throw new Error(`Las notas del partido ${card.match.id} no caben completas en una página A4.`);
    }
  }
  if (videos.length) {
    const x = notes.length ? M + leftW + gap : M; const width = notes.length ? W - M - x : W - 2 * M;
    section(pdf, 'Vídeos y referencias', x, y, width, C.violet); let at = y + 5;
    for (const video of videos) {
      if (at + 7 > 285) throw new Error(`Las referencias del partido ${card.match.id} no caben completas en una página A4.`);
      const label = clean(video.label || 'Vídeo del partido');
      const used = wrapped(pdf, label, x, at + 2.5, width - 18, { size: 6.3, color: C.ink, leading: 3.7, maxRows: 2 });
      ink(pdf, 'Abrir', x + width, at + 2.5, 6.3, C.violet, true, 'right');
      pdf.link(x, at - 2, width, Math.max(6, used + 2), { url: video.url }); at += Math.max(6, used + 2.5);
    }
  }
}
function matchSymbolLegend(pdf) {
  const entries = [['goal', 'Gol'], ['assist', 'Asistencia'], ['out', 'Sale'], ['in', 'Entra'],
    ['card', 'Amarilla'], ['dismissal', 'Roja'], ['injury', 'Lesión']];
  entries.forEach(([kind, label], index) => {
    const x = M + index * 26;
    timelineMark(pdf, { kind, team: 'own' }, x, 288);
    ink(pdf, label, x + 4, 290.7, 5.2, C.slate);
  });
}

export function renderRealMatchCards(pdf, competition, cards, sections, crestDataUrl, rivalCrests = {}, options = {}) {
  const selected = cards.filter((card) => card.match.competition.id === competition.id && card.match.result);
  selected.forEach((card) => {
    const before = pdf.getNumberOfPages();
    pdf.addPage('a4', 'portrait');
    const pageNumber = pdf.getNumberOfPages();
    sections.push({ name: `Ficha · ${card.match.opponent} · ${card.match.date}`,
      matchData: { competition: card.match.competition.name, opponent: card.match.opponent, date: card.match.date }, page: pageNumber });
    renderHeader(pdf, card, crestDataUrl, rivalCrests);
    const leftX = M, leftW = 91, gap = 7, rightX = leftX + leftW + gap, rightW = RIGHT - rightX;
    const playerImages = options.playerImages || {};
    const benchY = lineupList(pdf, card, playerImages, leftX, 56, leftW);
    timeline(pdf, card, rightX, 56, rightW, 210);
    const bottomY = Math.max(benchY + 2, 218);
    notesAndVideos(pdf, card, bottomY);
    matchSymbolLegend(pdf);
    if (pdf.getNumberOfPages() !== before + 1) throw new Error(`La ficha del partido ${card.match.id} excedió una página A4.`);
  });
}
