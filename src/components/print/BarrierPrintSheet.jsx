import { getPlayerDisplayName } from '../../utils/playerDisplayName';
import { buildBarrierPlayerRows } from '../../utils/barrierPrintModel';

const dateLabel = (value) => value ? new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : 'Sin fecha';
const playerNumber = (player) => player?.shirt_number ?? player?.dorsal ?? player?.number ?? '—';

function PlayerCard({ player, priority, compact = false }) {
  return <div className={`barrier-player-card ${compact ? 'barrier-player-card--compact' : ''}`}>
    {player?.photo_url || player?.photoUrl ? <img src={player.photo_url || player.photoUrl} alt="" /> : <span className="barrier-player-card__placeholder">{playerNumber(player)}</span>}
    <div><strong>{playerNumber(player)}</strong><span>{getPlayerDisplayName(player) || 'Jugador'}</span></div>
    {priority ? <b className="barrier-player-card__priority">{priority}</b> : null}
  </div>;
}

export default function BarrierPrintSheet({ match, players = [], configuration, scenario = 'general' }) {
  const playerMap = new Map(players.map((player) => [String(player.id), player]));
  const selected = configuration?.mode === 'custom' && scenario !== 'general'
    ? configuration.custom?.[scenario] : configuration?.general;
  const data = selected || { priorities: [], alternatives: [], responsibilities: [], instructions: '', compositions: {} };
  const rows = buildBarrierPlayerRows(data, playerMap);
  const priorityPlayers = data.priorities.map((id) => playerMap.get(id)).filter(Boolean);
  const alternatives = data.alternatives.map((id) => playerMap.get(id)).filter(Boolean);
  return <article className="barrier-print-sheet print-sheet-a4" data-barrier-scenario={scenario}>
    <header className="barrier-print-sheet__header">
      <div><p className="barrier-print-sheet__eyebrow">NEXO CLUB · PLAN DE PARTIDO</p><h1>BARRERA DEFENSIVA</h1><p>{match?.team_name || match?.teamName || 'Equipo'} · {match?.category || match?.competition || ''}</p></div>
      <div className="barrier-print-sheet__meta"><strong>{match?.opponent || 'Rival'}</strong><span>{dateLabel(match?.date)}</span><span>{match?.competition || 'Partido'}</span></div>
    </header>
    <section><h2>Orden de prioridad</h2><div className="barrier-print-sheet__priorities">{priorityPlayers.map((player, index) => <PlayerCard key={player.id} player={player} priority={index + 1} />)}</div>{!priorityPlayers.length ? <p className="barrier-print-sheet__empty">Sin jugadores principales configurados.</p> : null}</section>
    <section><h2>Composiciones de barrera</h2><div className="barrier-print-sheet__compositions">{rows.map((row) => <div key={row.size} className="barrier-composition"><b>{row.size} jugador{row.size === 1 ? '' : 'es'}</b><div>{row.players.map((player) => <PlayerCard key={player.id} player={player} compact />)}</div></div>)}</div></section>
    {alternatives.length ? <section><h2>Alternativas</h2><div className="barrier-print-sheet__alternatives">{alternatives.map((player, index) => <PlayerCard key={player.id} player={player} priority={index + 1} compact />)}</div></section> : null}
    {data.responsibilities?.length ? <section><h2>Responsabilidades</h2><div className="barrier-print-sheet__responsibilities">{data.responsibilities.map((row, index) => <div key={`${row.label}-${index}`}><strong>{row.label}</strong><span>{playerMap.get(row.playerId) ? getPlayerDisplayName(playerMap.get(row.playerId)) : 'Sin asignar'}</span>{row.notes ? <small>{row.notes}</small> : null}</div>)}</div></section> : null}
    {data.instructions ? <section className="barrier-print-sheet__instructions"><h2>Indicaciones</h2><p>{data.instructions}</p></section> : null}
  </article>;
}
