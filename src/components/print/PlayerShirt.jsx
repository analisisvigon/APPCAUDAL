import { buildPrintPlayerShirtModel } from '../../utils/printPlayerShirt';

export default function PlayerShirt({ player, teamType = 'own', kit = 'home', stripedHome = false, assigned, goalkeeper = false, compact = false, captain = false, protocolPrimary = false }) {
  const model = buildPrintPlayerShirtModel({ player, teamType, kit, assigned });
  const striped = stripedHome && model.kit === 'home' && teamType === 'own' && !goalkeeper;

  return (
    <div
      className={`print-player-shirt ${model.teamType} ${model.kit} ${model.assigned ? 'assigned' : 'unassigned'} ${goalkeeper ? 'goalkeeper' : ''} ${compact ? 'compact' : ''}`}
      data-team-type={model.teamType}
      data-assigned={model.assigned ? 'true' : 'false'}
      role="img"
      aria-label={`${model.teamType === 'opponent' ? 'Rival' : 'Jugador propio'} · ${model.number} · ${model.identity}`}
    >
      <svg className="print-shirt-shape" viewBox="0 0 100 88" aria-hidden="true">
        {striped ? <g data-shirt-design="almadina-home">
          <path
            d="M32 8 19 14 7 34 24 43 30 33V80H70V33L76 43 93 34 81 14 68 8 50 19Z"
            fill="#fff" stroke="#000" strokeWidth="1.6" strokeLinejoin="round"
          />
          <path fill="#000" d="M30 9 32 8 38 12V80H30ZM46 16.5 50 19 54 16.5V80H46ZM62 12 68 8 70 9V80H62Z" />
          <path fill="#000" d="M32 8 50 19 68 8V14L50 26 32 14Z" />
          <path d="M9 31 25.5 39.5M7.8 33.6 24.2 42.1M91 31 74.5 39.5M92.2 33.6 75.8 42.1"
            fill="none" stroke="#000" strokeWidth="1.6" />
          <rect x="37" y="33" width="26" height="20" rx="1.5" fill="#fff" stroke="#000" strokeWidth=".7" />
        </g> : <>
        <path
          className="shirt-body"
          d="M32 8 19 14 7 34l17 9 6-10v47h40V33l6 10 17-9-12-20-13-6-8 11H40L32 8Z"
        />
        <path className="shirt-sleeve-panel" d="M19 14 7 34l17 9 6-10-5-10ZM81 14l12 20-17 9-6-10 5-10Z" />
        <path className="shirt-opponent-mark" d="M31 18 39 13 70 63v17h-6L30 24Z" />
        <path className="shirt-neck" d="M40 19h20l-5 7H45l-5-7Z" />
        </>}
      </svg>
      <span className="print-shirt-number">{model.number}</span>
      <span className="print-shirt-name">{model.identity}</span>
      {captain ? <span className="print-captain-badge">C</span> : null}
      {protocolPrimary ? <span className="print-protocol-badge">1'</span> : null}
    </div>
  );
}
