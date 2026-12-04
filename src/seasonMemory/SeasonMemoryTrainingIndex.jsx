import { formatTrainingDuration } from './seasonMemoryTrainingUtils.js';

const dateLabel = (value) => value ? new Date(`${value}T12:00:00`).toLocaleDateString('es-ES') : 'Sin fecha';

export default function SeasonMemoryTrainingIndex({ data }) {
  if (!data) return null;
  const rows = (data.groups || []).flatMap((group) => group.sessions.map((session) => ({ group, session })));
  const chunks = [];
  for (let index = 0; index < rows.length; index += 18) chunks.push(rows.slice(index, index + 18));
  if (!chunks.length) chunks.push([]);
  return chunks.map((chunk, pageIndex) => <section className="planned-print-sheet season-memory-training-index" key={pageIndex}>
    <div className="season-memory-training-index-heading">
      {data.context?.crest ? <img src={data.context.crest} alt="" /> : null}
      <div><div className="season-memory-training-index-brand">NEXO CLUB</div><p className="season-memory-training-index-context">{data.context?.displayName || ''} · {data.context?.seasonLabel || ''}</p></div>
    </div>
    <h1>Índice de sesiones</h1>
    {[...new Map(chunk.map(({ group }) => [group.key, group])).values()].map((group) => <div className="season-memory-training-index-group" key={group.key}>
      <h2>{group.mcNumber == null ? 'Sesiones sin microciclo' : `Microciclo ${group.mcNumber}`}</h2>
      <p>{dateLabel(group.from)} – {dateLabel(group.to)} · {group.sessions.length} sesiones · {formatTrainingDuration(group.minutes)}</p>
      <table><tbody>{chunk.filter((entry) => entry.group.key === group.key).map(({ session }) => <tr key={session.id}><td>{session.session_number ? `Sesión nº ${session.session_number}` : 'Sesión sin número'}</td><td>{dateLabel(session.session_date)}</td><td>{formatTrainingDuration(session.minutes)}</td></tr>)}</tbody></table>
    </div>)}
    {pageIndex === chunks.length - 1 ? <div className="season-memory-training-index-total"><strong>Totales de la selección</strong><span>{data.sessions?.length || 0} sesiones · {formatTrainingDuration(data.minutes)}</span></div> : null}
  </section>);
}
