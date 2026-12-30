import SetPieceDiagramCanvas from './SetPieceDiagramCanvas';
import { OWN_CLUB_IDENTITY } from '../../constants/clubIdentity';
import {
  buildSetPiecePrintPages,
  isDefensiveCornerSetPieceType,
} from '../../utils/setPiecePrintModel';

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).trim();
  return new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
};

const getMatchLabel = (match) => {
  const opponent = String(match?.opponent || '').trim();
  if (!opponent) return '';
  return match?.isHome ? `${OWN_CLUB_IDENTITY.shortName} - ${opponent}` : `${opponent} - ${OWN_CLUB_IDENTITY.shortName}`;
};

function PrintDetail({ label, value, className = '' }) {
  if (!value) return null;
  return <section className={className}><h3>{label}</h3><p>{value}</p></section>;
}

function RivalCornerReferences({ plays }) {
  if (!plays.length) return null;
  const showPlayNames = plays.length > 1;
  return (
    <section className="set-piece-rival-references" aria-label="Referencias rival">
      <h2>Referencias rival</h2>
      <div className="set-piece-rival-reference-plays" data-count={plays.length}>
        {plays.map((play) => (
          <div key={play.id} data-source-play-id={play.id}>
            {showPlayNames ? <h3>{play.name}</h3> : null}
            <dl>
              {play.roles.map((role) => (
                <div key={role.id}>
                  <dt>{role.printLabel}</dt>
                  <dd>{role.players.length ? role.players.join(' · ') : '—'}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </section>
  );
}

function PrintPlay({ play, rivalCornerReferences = [] }) {
  // manualOwnDorsals={play.dorsalMode === 'manual'} remains the compatibility contract; names-manual extends it.
  const hasChronology = play.chronology.length > 0;
  const indications = play.individualInstructions;
  const hasIndications = indications.length > 0;
  const indicationDensity = indications.length <= 4 ? 'roomy' : indications.length <= 8 ? 'balanced' : 'dense';
  const movesObjectiveToHeader = indicationDensity !== 'roomy' && Boolean(play.objective);
  const headerFacts = movesObjectiveToHeader ? [...play.headerFacts, { id: 'key', label: 'Clave', value: play.objective }] : play.headerFacts;
  const hasOperationalDetails = Boolean((!movesObjectiveToHeader && play.objective) || play.whenToUse || play.risk || play.alternative || play.observations);
  const hasRivalReferences = isDefensiveCornerSetPieceType(play.typeId) && rivalCornerReferences.length > 0;
  const hasCopy = Boolean(play.instruction || hasChronology || hasIndications || hasOperationalDetails || hasRivalReferences);
  const bodyClassName = [
    'set-piece-print-play-body',
    !play.instruction && !hasChronology ? 'set-piece-print-play-body--field-forward' : '',
    indicationDensity === 'balanced' ? 'set-piece-print-play-body--balanced-indications' : '',
    indicationDensity === 'dense' ? 'set-piece-print-play-body--dense-indications' : '',
    !hasCopy ? 'set-piece-print-play-body--field-only' : '',
  ].filter(Boolean).join(' ');
  return (
    <section className="set-piece-print-play" data-play-order={play.order} data-play-id={play.id || ''} data-set-piece-type={play.typeId} data-has-chronology={hasChronology ? 'true' : 'false'} data-has-title={play.displayTitle ? 'true' : 'false'} data-density={indicationDensity}>
      <header className="set-piece-print-play-header" data-has-signal={play.signal ? 'true' : 'false'}>
        <div className="set-piece-print-play-heading">
          <div className="set-piece-print-play-kicker"><strong>{play.typeLabel}{play.defenseTypeLabel ? ` · Defensa ${play.defenseTypeLabel}` : ''}</strong>{play.showPlayNumber ? <span>Jugada {play.order}</span> : null}</div>
          {play.displayTitle ? <h2>{play.displayTitle}</h2> : null}
          {headerFacts.length ? <div className="set-piece-print-header-facts">{headerFacts.map((fact) => <span key={fact.id}><b>{fact.label}{fact.id === 'structure' ? ' ·' : ':'}</b><strong>{fact.value}</strong></span>)}</div> : null}
        </div>
        {play.signal ? <section className="set-piece-print-signal" aria-label={`Señal de la jugada: ${play.signal}`}><span>Señal</span><strong>{play.signal}</strong></section> : null}
      </header>

      <div className={bodyClassName}>
        <div className="set-piece-print-pitch" aria-label={`Geometría táctica de la jugada ${play.order}`}>
          <SetPieceDiagramCanvas
            elements={play.elements}
            players={[]}
            fullField={play.fullField}
            readOnly
            printOptimized
            preparedForPrint
            visibleLayers={play.displayLayers}
            manualOwnDorsals={['manual', 'manual-names'].includes(play.dorsalMode)}
            manualNameMode={play.dorsalMode === 'manual-names'}
          />
        </div>

        {hasCopy ? <aside className="set-piece-print-copy" aria-label={`Información operativa de la jugada ${play.order}`}>
          {play.instruction ? <section className="set-piece-print-consigna"><h3>Consigna</h3><p>{play.instruction}</p></section> : null}

          {play.chronology.length ? (
            <section className="set-piece-print-chronology">
              <h3>Secuencia</h3>
              <ol>
                {play.chronology.map((step) => (
                  <li key={step.id}>
                    <b>{step.order}</b>
                    <div>
                      <p className="set-piece-print-step-identity">{step.manualOwnIdentity ? <span className="abp-manual-dorsal-line" aria-label="Dorsal para completar a mano" /> : step.identity ? <strong>{step.identity}</strong> : null}{step.role ? <span>{step.identity || step.manualOwnIdentity ? ' · ' : ''}{step.role}</span> : null}{step.instruction ? <span className="set-piece-print-step-instruction">{step.identity || step.manualOwnIdentity || step.role ? ' — ' : ''}{step.instruction}</span> : null}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {hasIndications ? (
            <section className="set-piece-print-indications" data-density={indicationDensity} data-count={indications.length} data-many-groups={play.instructionGroups.length > 4 ? 'true' : 'false'}>
              <h3>Indicaciones</h3>
              <div className="set-piece-print-indication-groups">
                {play.instructionGroups.map((group) => (
                  <section key={group.id} className="set-piece-print-indication-group">
                    <h4>{group.label}</h4>
                    <ul>
                      {group.items.map((item) => (
                        <li key={item.id} data-primary-finisher={item.primaryFinisher ? 'true' : 'false'}>
                          <div className="set-piece-print-indication-identity">
                            {item.manualOwnIdentity ? <span className="abp-manual-dorsal-line" aria-label="Dorsal para completar a mano" /> : item.dorsal ? <b>{item.dorsal}</b> : null}
                            <span className="set-piece-print-indication-person">
                              {!item.manualOwnIdentity && item.playerName && item.playerName !== item.dorsal ? <strong>{item.playerName}</strong> : null}
                              {item.roleLabel ? <em>{item.roleLabel}</em> : null}
                            </span>
                          </div>
                          {item.instruction ? <p className="set-piece-print-indication-text">{item.instruction}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </section>
          ) : null}

          {hasOperationalDetails ? <div className="set-piece-print-operational-details">
            <PrintDetail label="Clave" value={movesObjectiveToHeader ? '' : play.objective} />
            <PrintDetail label="Cuándo" value={play.whenToUse} />
            <PrintDetail label="Riesgo" value={play.risk} className="set-piece-print-risk" />
            <PrintDetail label="Alternativa" value={play.alternative} />
            <PrintDetail label="Observaciones" value={play.observations} />
          </div> : null}

          {hasRivalReferences ? <RivalCornerReferences plays={rivalCornerReferences} /> : null}
        </aside> : null}
      </div>
    </section>
  );
}

export default function SetPieceDiagramPrintSheet({ match, title = 'ABP', diagrams = [], players = [], preview = false, totalPlayCount = diagrams.length, startOrder = 1, rivalCornerReferences = [], dorsalMode = 'numbers', singlePage = false }) {
  // Keep the shared print-model contract explicit: preview and PDF both derive
  // from buildSetPiecePrintPages(diagrams, players, { totalPlayCount, startOrder, dorsalMode }).
  const pages = buildSetPiecePrintPages(diagrams, players, { totalPlayCount, startOrder, dorsalMode, singlePage });
  if (!pages.length) return null;
  const matchLabel = getMatchLabel(match);
  const matchDate = formatDate(match?.date);
  const printableRivalReferences = Array.isArray(rivalCornerReferences) ? rivalCornerReferences : [];

  return (
    <>
      {pages.map((page) => {
        const pageKey = `${title}-${page.pageNumber}-${page.plays.map((play) => play.id || `${play.typeLabel}-${play.order}`).join('-')}`;
        const pageHasRivalReferences = printableRivalReferences.length > 0
          && page.plays.some((play) => isDefensiveCornerSetPieceType(play.typeId));
        return (
          <article key={pageKey} data-render-model="set-piece-print" data-page-format="A4-landscape" data-layout={singlePage ? 'single' : 'compact'} data-has-rival-references={pageHasRivalReferences ? 'true' : 'false'} className={`lineup-print-sheet print-sheet-a4 diagram-print-sheet diagram-print-landscape set-piece-pro-sheet abp-print-page ${preview ? 'set-piece-preview-sheet set-piece-is-preview' : ''}`}>
            <header className="set-piece-print-sheet-header">
              <p>{OWN_CLUB_IDENTITY.shortName} · Dossier ABP</p>
              {(matchLabel || matchDate) ? <div>{matchLabel ? <strong>{matchLabel}</strong> : null}{matchDate ? <span>{matchDate}</span> : null}</div> : null}
            </header>

            <div className="set-piece-pro-plays" data-count={page.plays.length} data-page-number={page.pageNumber}>
              {page.plays.map((play) => <PrintPlay key={play.id || `${play.typeLabel}-${play.order}`} play={play} rivalCornerReferences={printableRivalReferences} />)}
            </div>
          </article>
        );
      })}
    </>
  );
}
