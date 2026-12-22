import { AGENDA_TYPES, agendaEventsOn, agendaTime } from './teamAgenda.js';
import { agendaDatedWeeks, agendaStatusText, agendaWeekRows, microcycleSegments } from './teamAgendaPresentation.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const shortDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const bands = (days, microcycles, showDates = false) => {
  const segments = microcycleSegments(days, microcycles);
  if (!segments.length) return '';
  return `<div class="bands">${showDates ? `<div class="band-dates">${days.map(day => `<span>${day ? escape(shortDate(day)) : ''}</span>`).join('')}</div>` : ''}
    <div class="tracks">${segments.map(({ mc, first, last, lane, tone }) => `<div class="mc tone-${tone}" style="grid-column:${first+1}/${last+2};grid-row:${lane+1}">MC ${mc.number} · ${escape(shortDate(mc.start))} – ${escape(shortDate(mc.end))}</div>`).join('')}</div></div>`;
};
const cell = (date, events) => {
  if (!date) return '<div class="day empty"></div>';
  return `<div class="day"><h3>${escape(shortDate(date))}</h3>
    ${agendaEventsOn(events, date).map(event => {
      const meta = AGENDA_TYPES[event.type];
      const status = agendaStatusText(event, meta);
      return `<article class="${event.source === 'match' ? 'match' : ''}" style="border-color:${meta.color};--event-color:${meta.color}">
        <strong>${event.source === 'match' && event.crest ? `<img class="rival" src="${escape(event.crest)}" alt="">` : escape(meta.icon)} ${escape(event.title)}${event.score ? ' · ' + escape(event.score) : ''}</strong>
        <div><b>${escape(agendaTime(event, date))}</b>${status ? ' · ' + escape(status) : ''}${event.microcycle ? ' · ' + escape(event.microcycle) : ''}</div>
        ${event.source === 'match' ? `<div>${escape(event.label || meta.label)} ${escape(event.round)} ${event.venue == null ? '' : event.venue ? '· ⌂ Local' : '· ↗ Visitante'}${['postponed','cancelled','suspended','pending_result'].includes(event.status) ? ' · ' + escape(event.statusText) : ''}</div>` : ''}
        ${event.location ? `<div>${escape(event.location)}</div>` : ''}
        ${event.notes ? `<div class="notes">${escape(event.notes)}</div>` : ''}
      </article>`;
    }).join('')}</div>`;
};

export function agendaPrintHtml({ view, days, events, microcycles, context, crest, period }) {
  const agenda = view === 'agenda';
  const rows = agenda ? days.filter(day => agendaEventsOn(events, day).length) : days;
  const weeks = agenda ? agendaDatedWeeks(days) : agendaWeekRows(days);
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Agenda · ${escape(period)}</title><style>
    @page{size:A4 ${agenda ? 'portrait' : 'landscape'};margin:9mm}
    *{box-sizing:border-box}body{font:11px Arial,sans-serif;color:#142438;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #142438;padding:0 0 7px;margin-bottom:8px}header img{width:45px;height:45px;object-fit:contain}
    h1{font-size:21px;margin:0 0 3px}h2{font-size:13px;margin:0}h3{font-size:11px;text-transform:capitalize;margin:0 0 5px}
    .legend{display:flex;flex-wrap:wrap;gap:4px 10px;margin-bottom:9px;font-size:9px}
    .legend span{border-left:3px solid;padding-left:4px}.week{break-inside:avoid}.week-cells,.tracks,.band-dates{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
    .day{border:1px solid #d5dce5;min-height:44px;padding:5px;min-width:0;overflow-wrap:anywhere}
    .empty{background:#f4f6f9}.mc{background:#e2eefb;color:#194782;font-size:9px;margin:1px 2px;padding:3px;font-weight:bold;border-left:3px solid #6394c8;border-radius:3px}
    .mc.tone-1{background:#e8e5f1;color:#484266;border-color:#9388b9}.band-dates{text-align:center;font-size:9px;color:#516278}.bands{break-after:avoid}
    .match{background:color-mix(in srgb,var(--event-color) 13%,#fff)}.rival{width:20px;height:20px;object-fit:contain;vertical-align:middle;margin-right:3px}
    article{border-left:3px solid;background:#f4f6f9;margin:3px 0;padding:4px;font-size:10px;break-inside:avoid}
    article div{margin-top:2px;font-size:9px}.notes{white-space:pre-wrap}
    .agenda .day{border:0;border-bottom:1px solid #d5dce5;min-height:0;padding:7px 0;break-inside:auto}
    .agenda article{font-size:12px;padding:6px}.agenda article div{font-size:10px}
    </style><body><header>${crest ? `<img src="${escape(crest)}" alt="">` : ''}<div><h1>${escape(context.team_name)}</h1>
    <h2>${escape(context.team_code)} · ${escape(context.label)} · ${escape(period)}</h2></div></header>
    <div class="legend">${Object.values(AGENDA_TYPES).map(meta => `<span style="border-color:${meta.color}">${escape(meta.icon)} ${escape(meta.label)}</span>`).join('')}</div>
    <main class="${agenda ? 'agenda' : 'calendar'}">${agenda ? weeks.map(week => `${bands(week,microcycles,true)}${week.filter(day=>day && agendaEventsOn(events,day).length).map(day=>cell(day,events)).join('')}`).join('') :
      weeks.map(week => `<div class="week">${bands(week,microcycles)}<div class="week-cells">${week.map(day => cell(day, events)).join('')}</div></div>`).join('')}
      ${rows.length ? '' : '<p>Sin eventos registrados en el periodo.</p>'}</main></body></html>`;
}

export function printTeamAgenda(options) {
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('Permite las ventanas emergentes para imprimir el calendario.');
  popup.opener = null;
  popup.document.open();
  const events = options.events.map(event => ({ ...event, crest: event.crest ? new URL(event.crest, window.location.href).href : '' }));
  popup.document.write(agendaPrintHtml({ ...options, events, crest: options.crest ? new URL(options.crest, window.location.href).href : '' }));
  popup.document.close();
  const images = [...popup.document.images];
  Promise.all(images.map(img => img.decode().catch(() => {}))).then(() => {
    popup.focus();
    popup.print();
  });
}
