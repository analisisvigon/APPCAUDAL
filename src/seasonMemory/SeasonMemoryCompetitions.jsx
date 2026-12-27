import React from 'react';
import SeasonMemoryStandingPanel from './SeasonMemoryStandingPanel.jsx';
import SeasonMemoryVideoSelection from './SeasonMemoryVideoSelection.jsx';

const ownCrest = (context) => context?.crest
  ? context.crest.startsWith('/branding/') ? `${import.meta.env.BASE_URL}${context.crest.slice(1)}` : context.crest
  : '';
const resultLabel = (match) => !match.result ? 'Pendiente'
  : `${match.isHome ? match.result.goalsFor : match.result.goalsAgainst} – ${match.isHome ? match.result.goalsAgainst : match.result.goalsFor}`;
const dateLabel = (value) => {
  const found = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return found ? `${found[3]}/${found[2]}/${found[1]}` : String(value || 'Fecha sin registrar');
};
const eventGlyph = (event) => ({ goal: '⚽', substitution: '⇄', card: '🟨', dismissal: '🟥',
  injury: '✚', system: '↔', disposition: '⌖' }[event.kind] || '•');
const eventTone = (event) => ({ goal: 'text-emerald-300', substitution: 'text-cyan-300',
  card: 'text-amber-300', dismissal: 'text-rose-300', injury: 'text-orange-300',
  system: 'text-violet-300', disposition: 'text-fuchsia-200' }[event.kind] || 'text-slate-300');
const eventLabel = (event) => {
  if (event.kind === 'substitution') return <>{event.outgoing} <span className="text-rose-300">↓</span> <span className="text-emerald-300">↑</span> {event.incoming}</>;
  if (event.kind === 'goal') return <>{event.team === 'own' ? 'Gol' : 'Gol rival'}{event.ownGoal ? ' (propia puerta)' : ''}{event.scorer ? ` · ${event.scorer}` : ''}{event.assistant ? ` · asist. ${event.assistant}` : ''}</>;
  if (event.kind === 'card' || event.kind === 'dismissal' || event.kind === 'injury') return <>{event.label} · {event.player}</>;
  return <>{event.label}{event.detail ? ` · ${event.detail}` : ''}</>;
};
const eventBadges = (events = []) => events.map((event, index) => <span key={`${event.kind}-${index}`} title={`${event.label || event.kind}${event.minuteText ? ` · ${event.minuteText}′` : ''}`} aria-label={`${event.label || event.kind}${event.minuteText ? `, ${event.minuteText} minutos` : ''}`} className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/35 px-1 text-[11px] ${event.kind === 'out' ? 'text-rose-300' : event.kind === 'in' ? 'text-emerald-300' : event.kind === 'goal' ? 'text-amber-200' : event.kind === 'dismissal' ? 'text-rose-300' : event.kind === 'injury' ? 'text-orange-300' : 'text-yellow-200'}`}>{event.kind === 'out' ? '↓' : event.kind === 'in' ? '↑' : event.kind === 'goal' ? '⚽' : event.kind === 'injury' ? '✚' : event.kind === 'dismissal' ? '🟥' : '🟨'}</span>);

function Crest({ src, label }) {
  return src ? <img src={src} alt={`Escudo ${label}`} className="h-9 w-9 shrink-0 object-contain" loading="lazy" />
    : <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-black text-slate-400">{label?.slice(0, 1) || '•'}</span>;
}

function PlayerNode({ player, captain = false, slot = null }) {
  return <div className="flex min-w-0 flex-col items-center text-center" title={`${player.name}${captain ? ' · Capitán' : ''}`}>
    <div className="relative h-9 w-9 overflow-visible rounded-full border-2 border-white/80 bg-slate-800 shadow-lg sm:h-10 sm:w-10">
      {player.photoUrl ? <img src={player.photoUrl} alt="" className="h-full w-full rounded-full object-cover" loading="lazy" /> : <span className="flex h-full w-full items-center justify-center rounded-full text-sm font-black text-white">{player.number || '•'}</span>}
      <span className="absolute -bottom-1 -right-1 min-w-4 rounded bg-slate-950 px-1 text-[10px] font-black text-white">{player.number ?? slot ?? '•'}</span>
      {captain ? <span className="absolute -left-2 -top-2 rounded-full bg-amber-300 px-1 text-[9px] font-black text-slate-950">C</span> : null}
      <span className="absolute -right-3 top-0 flex gap-0.5">{eventBadges(player.events)}</span>
    </div>
    <span className="mt-1 max-w-[74px] truncate text-[10px] font-semibold text-slate-100 sm:max-w-[88px]">{player.name}</span>
  </div>;
}

function TacticalPitch({ card }) {
  return <div className="relative mx-auto aspect-[0.72] w-full max-w-[390px] overflow-hidden rounded-xl border border-emerald-100/70 bg-[#125840] shadow-inner">
    <div className="absolute inset-[3%] rounded-lg border border-white/65" />
    <div className="absolute inset-x-[3%] top-1/2 border-t border-white/65" />
    <div className="absolute left-1/2 top-1/2 h-[19%] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/65" />
    <div className="absolute left-[22%] right-[22%] top-[3%] h-[15%] border border-t-0 border-white/60" />
    <div className="absolute left-[34%] right-[34%] top-[3%] h-[6%] border border-t-0 border-white/60" />
    <div className="absolute bottom-[3%] left-[22%] right-[22%] h-[15%] border border-b-0 border-white/60" />
    <div className="absolute bottom-[3%] left-[34%] right-[34%] h-[6%] border border-b-0 border-white/60" />
    {card.positions.map(({ slot, player, x, y }) => <div key={`${card.id}-field-${slot}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
      <PlayerNode player={player} captain={player.id === card.captainPlayerId} slot={slot + 1} />
    </div>)}
    {card.formation ? <span className="absolute bottom-1 left-2 rounded bg-black/40 px-2 py-1 text-[10px] font-black text-white">{card.formation}</span> : null}
  </div>;
}

function MatchCard({ card, context, client }) {
  const match = card.match;
  const ownName = card.context?.teamName || context?.teamName || 'Equipo';
  const homeName = match.isHome ? ownName : match.opponent;
  const awayName = match.isHome ? match.opponent : ownName;
  const ownBadge = ownCrest(card.context || context);
  const rivalBadge = match.raw?.opponent_crest || card.opponentCrest || '';
  const actual = Boolean(match.result);
  const bench = card.bench || [];
  return <details className="overflow-hidden rounded-2xl border border-white/10 bg-[#0e1928] shadow-lg shadow-black/15">
    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 sm:p-4">
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <Crest src={match.isHome ? ownBadge : rivalBadge} label={homeName} />
        <div className="min-w-0 flex-1 text-right"><p className="truncate text-xs font-bold text-white sm:text-sm">{homeName}</p><p className="text-[10px] text-slate-500">{match.isHome ? 'Local' : 'Rival'}</p></div>
        <strong className={`shrink-0 rounded-lg px-2 py-2 text-base font-black tabular-nums sm:px-4 sm:text-xl ${actual ? 'bg-white/10 text-white' : 'bg-amber-300/10 text-amber-200'}`}>{resultLabel(match)}</strong>
        <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-white sm:text-sm">{awayName}</p><p className="text-[10px] text-slate-500">{match.isHome ? 'Rival' : 'Local'}</p></div>
        <Crest src={match.isHome ? rivalBadge : ownBadge} label={awayName} />
      </div>
      <span className="text-xs text-slate-500" aria-hidden="true">⌄</span>
      <div className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/[0.07] pt-2 text-[11px] text-slate-400">
        <span className="font-bold text-slate-200">{dateLabel(match.date)}</span><span>{match.competition.name}</span>{match.round ? <span>{match.round}</span> : null}<span className={`rounded-full px-2 py-0.5 ${actual ? 'bg-emerald-400/10 text-emerald-200' : 'bg-amber-300/10 text-amber-200'}`}>{actual ? 'Disputado' : match.status === 'postponed' ? 'Aplazado' : match.status === 'cancelled' ? 'Cancelado' : 'Pendiente'}</span>
      </div>
    </summary>
    <div className="border-t border-white/10 p-3 sm:p-4">
      {!actual ? <p className="rounded-lg border border-amber-300/15 bg-amber-300/[0.04] p-3 text-xs text-amber-100/80">Sin participación real acreditada. No se muestran alineación ni cronología de partido disputado.</p> : <>
        <div className="grid gap-4 lg:grid-cols-[minmax(300px,0.9fr)_minmax(0,1.1fr)]">
          <section aria-label="Alineación inicial definitiva">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><h5 className="text-xs font-black uppercase tracking-wider text-caudal-electric">XI inicial</h5><span className="text-[11px] text-slate-400">{card.formation ? `Sistema ${card.formation}` : 'Sistema no registrado'} · {card.lineupCoverage}/11</span></div>
            {card.positions.length === 11 ? <TacticalPitch card={card} /> : <div className="grid grid-cols-3 gap-x-2 gap-y-3 rounded-xl bg-white/[0.025] p-3 sm:grid-cols-4">{card.lineup.map((row) => <PlayerNode key={row.player.id} player={row.player} slot={row.slot + 1} captain={row.player.id === card.captainPlayerId} />)}</div>}
            {bench.length ? <div className="mt-3 rounded-xl border border-white/[0.07] bg-black/15 p-3"><h6 className="mb-2 text-[10px] font-black uppercase tracking-wider text-slate-400">Banquillo · {bench.length}</h6><div className="flex flex-wrap gap-x-3 gap-y-3">{bench.map((player) => <PlayerNode key={player.id} player={player} captain={player.id === card.captainPlayerId} />)}</div></div> : null}
          </section>
          <section aria-label="Cronología completa" className="min-w-0">
            <div className="mb-2 flex items-baseline justify-between"><h5 className="text-xs font-black uppercase tracking-wider text-caudal-electric">Cronología</h5><span className="text-[10px] text-slate-500">{card.timeline.length} eventos</span></div>
            {card.timeline.length ? <ol className="relative space-y-0.5 border-l border-white/10 pl-4">
              {card.timeline.map((event) => <li key={event.id} className="relative grid grid-cols-[44px_20px_minmax(0,1fr)] items-start gap-2 rounded-lg px-1 py-1.5 hover:bg-white/[0.025]">
                <span className="pt-0.5 text-right text-[11px] font-black tabular-nums text-slate-300">{event.minuteText ? `${event.minuteText}′` : 'Sin min.'}</span><span className={`text-sm leading-5 ${eventTone(event)}`} aria-hidden="true">{eventGlyph(event)}</span><span className="text-xs leading-5 text-slate-200">{eventLabel(event)}</span>
              </li>)}
            </ol> : <p className="rounded-lg bg-white/[0.025] p-3 text-xs text-slate-500">Sin acontecimientos registrados.</p>}
          </section>
        </div>
        {card.notes.length || card.videos.length ? <div className="mt-4 grid gap-3 border-t border-white/[0.08] pt-3 sm:grid-cols-2">
          {card.notes.length ? <section><h5 className="text-[10px] font-black uppercase tracking-wider text-slate-400">Resumen y conclusiones · POST</h5><ul className="mt-1 space-y-1">{card.notes.map((note, i) => <li key={`${card.id}-post-${i}`} className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{note}</li>)}</ul></section> : null}
          {card.videos.length ? <section><h5 className="text-[10px] font-black uppercase tracking-wider text-violet-300">Referencias audiovisuales</h5><ul className="mt-1 space-y-1">{card.videos.map((video) => <li key={`${card.id}-${video.url}-${video.label}`}><a href={video.url} target="_blank" rel="noreferrer" className="break-words text-xs font-semibold text-violet-200 underline decoration-violet-300/40 underline-offset-2">▶ {video.label}{video.minute != null ? ` · ${video.minute}′` : ''}</a></li>)}</ul></section> : null}
        </div> : null}
      </>}
      <SeasonMemoryVideoSelection client={client} context={context} card={card} />
    </div>
  </details>;
}

export default function SeasonMemoryCompetitions({ model, client, context, sessionUserId, sessionMembershipId }) {
  const competitions = model?.competitions || [];
  const cards = new Map((model?.matchCards || []).map((card) => [card.id, { ...card, client }]));
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0b1220] p-5 text-white"><div><p className="text-xs font-black uppercase tracking-[0.2em] text-caudal-electric">03 · Competiciones</p><h3 className="mt-1 text-2xl font-black">Competiciones de la temporada</h3><p className="mt-1 text-xs text-slate-400">Partidos y datos recuperados del registro deportivo y POST.</p></div>{!competitions.length ? <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5"><p className="font-bold text-slate-200">Todavía no hay partidos registrados para este equipo y temporada.</p><p className="mt-1 text-xs text-slate-500">Las competiciones y sus encuentros aparecerán aquí al vincularse al CTS.</p></div> : <div className="space-y-4">{competitions.map((competition) => <section key={competition.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h4 className="text-lg font-black">{competition.name}</h4><p className="text-xs text-slate-400">{competition.kind === 'friendly' ? 'Amistosos' : competition.kind === 'cup' ? 'Eliminatoria' : 'Competición oficial'}</p></div><div className="grid grid-cols-4 gap-2 text-center text-[10px]"><span><b className="block text-lg text-white">{competition.totals.played}</b>Jugados</span><span><b className="block text-lg text-emerald-300">{competition.totals.wins}</b>V</span><span><b className="block text-lg text-amber-300">{competition.totals.draws}</b>E</span><span><b className="block text-lg text-rose-300">{competition.totals.losses}</b>D</span></div></div><p className="mt-2 text-xs text-slate-400">{competition.totals.goalsFor} goles a favor · {competition.totals.goalsAgainst} en contra · diferencia {competition.totals.goalDifference >= 0 ? '+' : ''}{competition.totals.goalDifference}</p>{competition.kind !== 'friendly' ? <SeasonMemoryStandingPanel client={client} context={context} competition={competition} sessionUserId={sessionMembershipId || sessionUserId} /> : null}<div className="mt-3 space-y-2">{competition.matches.map((match) => <MatchCard key={match.id} context={model.context} card={cards.get(match.id) || { id: match.id, match, context: model.context, lineup: [], bench: [], lineupCoverage: 0, stats: [], timeline: [], videos: [], notes: [] }} client={client} />)}</div></section>)}</div>}</section>;
}
