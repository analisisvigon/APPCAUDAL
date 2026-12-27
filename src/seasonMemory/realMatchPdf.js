import { PDF_THEME, competitionColor } from './pdfTheme.js';

const { page: P, colors: C } = PDF_THEME;
const M = P.margin;
const W = P.width;
const RIGHT = W - M;
const clean = (value) => String(value ?? '').trim();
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
  pdf.text(String(value ?? ''), x, y, { align });
};
function fit(pdf, value, x, y, width, size = 7, color = C.ink, bold = false, align = 'left') {
  const text = clean(value); pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size);
  let nextSize = size;
  while (pdf.getTextWidth(text) > width && nextSize > 5.2) { nextSize -= .3; pdf.setFontSize(nextSize); }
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
function crest(pdf, data, x, y, w, h) {
  if (image(pdf, data, x, y, w, h)) return;
  pdf.setDrawColor(...C.line); pdf.circle(x + w / 2, y + h / 2, Math.min(w, h) / 2 - .5, 'S');
}
function titleFit(pdf, value, x, y, width, color = C.paper) {
  fit(pdf, value, x, y, width, 10.2, color, true, 'center');
}
function renderHeader(pdf, card, clubCrest, rivalCrests) {
  const color = competitionColor(card.match.competition.kind);
  fill(pdf, 0, 0, W, 2.5, C.navy); fill(pdf, 0, 2.5, W, 1, color);
  fill(pdf, M, 9, W - 2 * M, 40, C.navy, 3);
  const leftName = card.match.isHome ? card.context.teamName : card.match.opponent;
  const rightName = card.match.isHome ? card.match.opponent : card.context.teamName;
  const leftCrest = card.match.isHome ? clubCrest : rivalCrests[card.opponentCrest];
  const rightCrest = card.match.isHome ? rivalCrests[card.opponentCrest] : clubCrest;
  crest(pdf, leftCrest, M + 3, 14, 17, 19); crest(pdf, rightCrest, W - M - 20, 14, 17, 19);
  titleFit(pdf, leftName, M + 22, 24, 49);
  titleFit(pdf, rightName, W - M - 71, 24, 49);
  ink(pdf, card.match.result ? `${card.match.isHome ? card.match.result.goalsFor : card.match.result.goalsAgainst} – ${card.match.isHome ? card.match.result.goalsAgainst : card.match.result.goalsFor}` : '— : —', W / 2, 27, 16, C.paper, true, 'center');
  const info = [dateLabel(card.match.date), card.match.competition.name, card.match.round, card.match.isHome ? 'Local' : 'Visitante'].filter(Boolean).join('  ·  ');
  fit(pdf, info, M + 5, 43, W - 2 * M - 10, 7, [206, 219, 232], true, 'center');
}
function section(pdf, label, x, y, width, accent = C.blue) {
  fill(pdf, x, y - 3.8, 2.2, 4.2, accent, .8);
  fit(pdf, label.toUpperCase(), x + 5, y, width - 5, 7.1, C.navy, true);
}
function playerNode(pdf, row, x, y, size, playerImages, captainId) {
  const player = row.player;
  const photo = playerImages[player.globalPlayerId || player.id] || playerImages[player.id];
  pdf.setDrawColor(...C.paper); pdf.setFillColor(...C.navySoft); pdf.circle(x, y, size / 2, 'FD');
  if (photo) image(pdf, photo, x - size / 2 + .5, y - size / 2 + .5, size - 1, size - 1);
  else ink(pdf, player.number ?? row.slot + 1, x, y + 1.4, 7, C.paper, true, 'center');
  fill(pdf, x - 3.1, y + size / 2 - 1.6, 6.2, 3.4, C.navy, 1);
  ink(pdf, player.number ?? row.slot + 1, x, y + size / 2 + .9, 5.2, C.paper, true, 'center');
  if (player.id === captainId) { fill(pdf, x + size / 2 - 1, y - size / 2 - .3, 4.5, 4, C.amber, 1); ink(pdf, 'C', x + size / 2 + 1.2, y - size / 2 + 2.5, 5, C.navy, true, 'center'); }
  const eventKinds = [...new Set((player.events || []).map((event) => event.kind))];
  if (eventKinds.length) ink(pdf, eventKinds.map((kind) => ({ goal: 'G', out: '↓', in: '↑', card: 'A', dismissal: 'R', injury: 'L' }[kind] || '')).join(''), x + size / 2 + 1, y + .8, 5.2, C.amber, true);
  const name = clean(player.shirtName || player.name).split(/\s+/).slice(-2).join(' ');
  fit(pdf, name, x - 9, y + size / 2 + 6.2, 18, 5.4, C.paper, true, 'center');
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
  fill(pdf, x + 2, y + h - 8, w - 4, 6, C.navy, 1);
  ink(pdf, `XI INICIAL  ·  ${card.formation || 'Sistema no registrado'}  ·  ${card.lineupCoverage}/11`, x + w / 2, y + h - 3.7, 5.8, C.paper, true, 'center');
}
function lineupList(pdf, card, playerImages, x, y, w) {
  if (card.positions.length === 11) pitch(pdf, card, playerImages, x, y, w, 114);
  else {
    section(pdf, 'XI inicial', x, y + 2, w);
    let at = y + 8;
    card.lineup.forEach((row) => {
      const value = `${String(row.slot + 1).padStart(2, '0')}  ${row.player.number ?? '—'}  ${row.player.name}${row.player.id === card.captainPlayerId ? ' (C)' : ''}`;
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
  let by = y + 121;
  if (card.bench?.length) {
    by = Math.max(by, y + 121);
    section(pdf, `Banquillo · ${card.bench.length}`, x, by, w, C.green); by += 5;
    for (let index = 0; index < card.bench.length; index += 3) {
      const group = card.bench.slice(index, index + 3);
      const colW = (w - 2) / 3;
      const cells = group.map((player, col) => {
        const label = `${player.number ?? '—'}  ${player.name}${player.id === card.captainPlayerId ? ' (C)' : ''}`;
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.1);
        const lines = pdf.splitTextToSize(label, colW - 4);
        if (lines.length > 2) throw new Error(`Un nombre del banquillo del partido ${card.match.id} no cabe completo en la ficha A4.`);
        return { x: x + 1 + col * colW, lines };
      });
      const rows = Math.max(...cells.map((cell) => cell.lines.length));
      const height = Math.max(6, rows * 3.2 + 1.4);
      fill(pdf, x, by - 3.5, w, height, C.mist, .7);
      cells.forEach((cell) => cell.lines.forEach((line, rowIndex) =>
        ink(pdf, line, cell.x + 2, by + rowIndex * 3.2, 5.1, C.ink)));
      by += height + .7;
    }
  }
  return by;
}
function timelineLabel(event) {
  if (event.kind === 'substitution') return `↓ ${event.outgoing}   ↑ ${event.incoming}`;
  if (event.kind === 'goal') return `${event.team === 'own' ? 'Gol propio' : 'Gol rival'}${event.ownGoal ? ' (p.p.)' : ''}${event.scorer ? ` · ${event.scorer}` : ''}${event.assistant ? ` · asist. ${event.assistant}` : ''}`;
  if (['card', 'dismissal', 'injury'].includes(event.kind)) return `${event.label} · ${event.player}`;
  return `${event.label || event.kind}${event.detail ? ` · ${event.detail}` : ''}`;
}
function timeline(pdf, card, x, y, w, maxY) {
  section(pdf, 'Cronología completa', x, y, w, C.blue); y += 6;
  if (!card.timeline.length) { ink(pdf, 'Sin acontecimientos registrados.', x, y + 2, 7, C.slate); return y + 6; }
  for (const event of card.timeline) {
    const label = timelineLabel(event);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5);
    const lines = pdf.splitTextToSize(label, w - 15);
    if (lines.length > 3) throw new Error(`Un acontecimiento del partido ${card.match.id} no cabe completo en la ficha A4.`);
    const h = Math.max(5.2, lines.length * 3.7 + 1.8);
    if (y + h > maxY) throw new Error(`La cronología del partido ${card.match.id} no cabe completa en una página A4.`);
    fill(pdf, x, y - .5, w, h, C.mist, .6);
    const when = event.minuteText ? `${event.minuteText}′` : 'Sin min.';
    ink(pdf, when, x + 2, y + 3.1, 5.8, event.minuteText ? C.blue : C.slate, true);
    const symbol = event.kind === 'goal' ? 'G' : event.kind === 'substitution' ? '⇄'
      : event.kind === 'card' ? 'A' : event.kind === 'dismissal' ? 'R'
        : event.kind === 'injury' ? 'L' : event.kind === 'system' ? 'S' : 'D';
    ink(pdf, symbol, x + 10, y + 3.1, 5.8, event.kind === 'dismissal' ? C.red : C.blue, true, 'center');
    lines.forEach((line, index) => ink(pdf, line, x + 13, y + 3.1 + index * 3.7, 6.5, C.ink));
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
    if (pdf.getNumberOfPages() !== before + 1) throw new Error(`La ficha del partido ${card.match.id} excedió una página A4.`);
  });
}
