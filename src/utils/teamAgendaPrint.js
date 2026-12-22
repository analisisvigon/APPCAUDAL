import { AGENDA_TYPES, agendaEventsOn, agendaTime } from './teamAgenda.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const shortDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const cell = (date, events, microcycles) => {
  if (!date) return '<div class="day empty"></div>';
  return `<div class="day"><h3>${escape(shortDate(date))}</h3>
    ${microcycles.filter(mc => mc.start <= date && mc.end >= date).map(mc =>
      `<div class="mc">MC ${mc.number} · ${escape(shortDate(mc.start))} – ${escape(shortDate(mc.end))}</div>`).join('')}
    ${agendaEventsOn(events, date).map(event => {
      const meta = AGENDA_TYPES[event.type];
      return `<article style="border-color:${meta.color}">
        <strong>${escape(meta.icon)} ${escape(event.title)}${event.score ? ' · ' + escape(event.score) : ''}</strong>
        <div>${escape(agendaTime(event, date))} · ${escape(meta.label)}${event.microcycle ? ' · ' + escape(event.microcycle) : ''}</div>
        ${event.source === 'match' ? `<div>${escape(event.label)} ${escape(event.round)} · ${event.venue == null ? '' : event.venue ? 'Local' : 'Visitante'}</div>` : ''}
        ${event.location ? `<div>${escape(event.location)}</div>` : ''}
        ${event.notes ? `<div class="notes">${escape(event.notes)}</div>` : ''}
      </article>`;
    }).join('')}</div>`;
};

export function agendaPrintHtml({ view, days, events, microcycles, context, crest, period }) {
  const agenda = view === 'agenda';
  const rows = agenda ? days.filter(day => agendaEventsOn(events, day).length) : days;
  const weeks = [];
  for (let i = 0; i < rows.length; i += 7) weeks.push(rows.slice(i, i + 7));
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Agenda · ${escape(period)}</title><style>
    @page{size:A4 ${agenda ? 'portrait' : 'landscape'};margin:9mm}
    *{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#142438;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #142438;padding:0 0 7px;margin-bottom:8px}header img{width:45px;height:45px;object-fit:contain}
    h1{font-size:21px;margin:0 0 3px}h2{font-size:13px;margin:0}h3{font-size:11px;text-transform:capitalize;margin:0 0 5px}
    .legend{display:flex;flex-wrap:wrap;gap:4px 10px;margin-bottom:9px;font-size:9px}
    .legend span{border-left:3px solid;padding-left:4px}.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));break-inside:avoid}
    .day{border:1px solid #d5dce5;min-height:44px;padding:5px;min-width:0;overflow-wrap:anywhere}
    .empty{background:#f4f6f9}.mc{background:#e2eefb;color:#194782;font-size:9px;margin:0 0 3px;padding:3px}
    article{border-left:3px solid;background:#f4f6f9;margin:3px 0;padding:4px;font-size:10px;break-inside:avoid}
    article div{margin-top:2px;font-size:9px}.notes{white-space:pre-wrap}
    .agenda .day{border:0;border-bottom:1px solid #d5dce5;min-height:0;padding:7px 0;break-inside:auto}
    .agenda article{font-size:12px;padding:6px}.agenda article div{font-size:10px}
    </style><body><header>${crest ? `<img src="${escape(crest)}" alt="">` : ''}<div><h1>${escape(context.team_name)}</h1>
    <h2>${escape(context.team_code)} · ${escape(context.label)} · ${escape(period)}</h2></div></header>
    <div class="legend">${Object.values(AGENDA_TYPES).map(meta => `<span style="border-color:${meta.color}">${escape(meta.icon)} ${escape(meta.label)}</span>`).join('')}</div>
    <main class="${agenda ? 'agenda' : 'calendar'}">${agenda ? rows.map(day => cell(day, events, microcycles)).join('') :
      weeks.map(week => `<div class="week">${week.map(day => cell(day, events, microcycles)).join('')}</div>`).join('')}
      ${rows.length ? '' : '<p>Sin eventos registrados en el periodo.</p>'}</main></body></html>`;
}

export function printTeamAgenda(options) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Permite las ventanas emergentes para imprimir el calendario.');
  popup.opener = null;
  popup.document.open();
  popup.document.write(agendaPrintHtml({ ...options, crest: options.crest ? new URL(options.crest, window.location.href).href : '' }));
  popup.document.close();
  const images = [...popup.document.images];
  Promise.all(images.map(img => img.decode().catch(() => {}))).then(() => {
    popup.focus();
    popup.print();
  });
}
