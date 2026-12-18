import { createPortal } from 'react-dom';
import { getPlannedDuration, getPlannedLibrarySource, getPlannedLibraryValue, PLANNED_PHASES, plannedMicrocycleDisplay } from '../../utils/plannedSessions';
import { needsPlannedPrintContinuation, planPlannedSessionPrintSheets } from '../../utils/plannedSessionSheetPages';
import { getPlannedSessionBoardTeams } from '../../utils/plannedSessionBoardTeams';
import { TRAINING_TASK_TYPES, TRAINING_TASK_PHASES, getTrainingTaskMomentLabel } from '../../utils/trainingTasks.js';
import { externalItemObjectives } from '../../utils/externalSessions.js';
import { plannedSessionArtwork } from '../../utils/plannedSessionArtwork.js';
import TrainingTaskBoardPreview from './TrainingTaskBoardPreview';
import PlannedSessionRoster from './PlannedSessionRoster';
import PlannedSessionActivityImageGrid from './PlannedSessionActivityImageGrid';
import { SessionPlayerDistribution, SessionSpaceDistribution } from './PlannedSessionDistributionBoards';
import { sessionPlayerCounts } from '../../utils/plannedSessionPlayers';
import { getPlannedSessionPrintLinks } from '../../utils/plannedSessionPrintLinks.js';
import { trainingObjectiveNames } from '../../utils/trainingObjectiveText.js';
import { OWN_CLUB_IDENTITY, getOwnClubDisplayName } from '../../constants/clubIdentity';
import './plannedSessionPrint.css';

const CAUDAL_TEAM_ID = '85a16f33-9fe5-44d4-b85d-37d73651ebf6';
const phaseName = (key) => PLANNED_PHASES.find((phase) => phase.key === key)?.label || key;
const value = (input) => String(input ?? '').trim();

function PrintField({ label, children }) {
  return <div className="planned-print-field"><strong>{label}</strong><span>{children === '' || children == null ? '\u00a0' : children}</span></div>;
}

function PrintIdentity({ selected, page, leagueLogoUrl, cancelled }) {
  return <header className={`planned-print-identity${selected?.external ? ' planned-print-external-identity' : ''}`}>
    {(!selected?.external && (selected?.team_id === CAUDAL_TEAM_ID || [OWN_CLUB_IDENTITY.name, OWN_CLUB_IDENTITY.shortName].includes(selected?.team_name)))
      && OWN_CLUB_IDENTITY.crest
      ? <img src={OWN_CLUB_IDENTITY.crest} alt={`Escudo de ${OWN_CLUB_IDENTITY.shortName}`} onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
      : <div className="planned-print-crest-space" />}
    <div><strong>{selected?.team_id === CAUDAL_TEAM_ID ? getOwnClubDisplayName(selected?.team_name) : selected?.team_name || ''}</strong><span>{selected?.label || ''} · Hoja {page}</span>
      {cancelled ? <span className="planned-print-cancelled">ANULADA</span> : null}</div>
    <div className={`planned-print-crest-space${leagueLogoUrl ? ' planned-print-league-crest' : ''}`} aria-label="Escudo de Liga">
      {leagueLogoUrl ? <img src={leagueLogoUrl} alt="Escudo de Liga" referrerPolicy="no-referrer" /> : null}
    </div>
  </header>;
}

function PrintTask({ item, index, hasExerciseDimensions, pitchAppearance, activityImages, libraryTaskImages }) {
  const library = item.kind === 'library_task';
  const name = library ? getPlannedLibraryValue(item, 'name') : item.title;
  const description = library ? getPlannedLibraryValue(item, 'description') : item.description;
  const extraContent = library ? [
    ['Reglas del ejercicio', 'exercise_rules'],
    ['Contenido táctico general', 'tactical_content'],
    ['Contenido táctico ofensivo', 'tactical_content_offensive'],
    ['Contenido táctico defensivo', 'tactical_content_defensive'],
  ].map(([label, field]) => ({ label, text: getPlannedLibraryValue(item, field) }))
    .filter((entry) => value(entry.text)) : [];
  const { payload, hasBoard, boardKind, images, unavailableImages } = plannedSessionArtwork(item, activityImages, libraryTaskImages);
  const teams = library || item.externalObjectives ? getPlannedSessionBoardTeams(payload) : [];
  const source = library ? getPlannedLibrarySource(item) : {};
  const seriesCount = getPlannedLibraryValue(item, 'series_count');
  const minutesPerSeries = getPlannedLibraryValue(item, 'minutes_per_series');
  const imageClass = library && !activityImages?.length ? 'planned-print-library-images planned-print-activity-images' : 'planned-print-activity-images';
  const links = getPlannedSessionPrintLinks(item);
  const classification = item.statisticalClassification || {};
  const classificationLabel = item.externalObjectives ? [
    TRAINING_TASK_TYPES.find(type => type.key === classification.task_type)?.label,
    TRAINING_TASK_PHASES.find(phase => phase.value === classification.game_phase)?.label,
    getTrainingTaskMomentLabel(classification.game_phase, classification.game_moment),
  ].filter(Boolean).join(' · ') : '';
  const objectives = item.printObjectiveNames ?? (item.externalObjectives ? externalItemObjectives(item).map(name => name.trim()).filter(Boolean) : trainingObjectiveNames(item.objectiveEntries));
  return <div className="planned-print-task" data-print-task-id={item.id}>
    <div className="planned-print-task-name"><b>Tarea {String.fromCharCode(65 + index)}</b>
      {objectives.length ? <div className="planned-print-task-identity"><strong>{value(name)}</strong>
        <p className="planned-print-task-objectives"><span>Objetivos:</span> {objectives.join(' · ')}</p>
      </div> : <strong>{value(name)}</strong>}
    </div>
    <div className="planned-print-task-content">
      <div className="planned-print-development"><b>DESARROLLO</b>{classificationLabel && <p className="planned-print-content-line"><b>{classificationLabel}</b></p>}<p>{value(description)}</p>
        {item.externalObjectives && <>{item.comments && <p><b>Observaciones</b> {item.comments}</p>}{getPlannedLibraryValue(item, 'observations') && <p><b>Observaciones</b> {getPlannedLibraryValue(item, 'observations')}</p>}{getPlannedLibraryValue(item, 'material') && <p><b>Material</b> {getPlannedLibraryValue(item, 'material')}</p>}</>}
        {extraContent.map((entry) => <p className="planned-print-content-line" key={entry.label}>
          <b>{entry.label}:</b> {entry.text}</p>)}
      </div>
      <div className="planned-print-graphic"><b>REPRESENTACIÓN GRÁFICA</b>
        {hasBoard && images.length ? <div className="planned-print-board-with-images">
            <div className="planned-print-board"><TrainingTaskBoardPreview payload={payload} pitchAppearance={pitchAppearance} /></div>
            <PlannedSessionActivityImageGrid images={images} className={imageClass} />
          </div>
          : hasBoard ? <div className="planned-print-board"><TrainingTaskBoardPreview payload={payload} pitchAppearance={pitchAppearance} /></div>
          : images.length ? <PlannedSessionActivityImageGrid images={images} className={imageClass} />
          : <div className="planned-print-board-empty" aria-label="Pizarra sin contenido">
            {['invalid', 'unsupported'].includes(boardKind) ? <small>Pizarra de la copia no disponible.</small> : null}
          </div>}
        {unavailableImages > 0
          ? <small className="planned-print-library-image-unavailable">Imagen original no disponible.</small> : null}
        {teams.length ? <div className="planned-print-teams">{teams.map((team) =>
          <div key={team.key} style={{ borderLeftColor: team.colorValue || '#333' }}>
            <b>{team.colorName.toLocaleUpperCase('es')}</b> · {team.teamName}: {team.players.join(', ')}
          </div>)}</div> : null}
        {links.length ? <div className="planned-print-video-links">{links.map((link, linkIndex) => <span key={link.url}>
          {linkIndex ? ' · ' : null}<a href={link.url} target="_blank" rel="noopener noreferrer"
            aria-label={`${link.kind === 'video' ? 'Ver vídeo' : 'Ver recurso'} del ejercicio${links.length > 1 ? ` ${linkIndex + 1}` : ''}`}>
            {link.kind === 'video' ? 'Ver vídeo del ejercicio' : 'Ver recurso del ejercicio'}{links.length > 1 ? ` ${linkIndex + 1}` : ''}
          </a></span>)}</div> : null}
      </div>
    </div>
    {seriesCount != null && minutesPerSeries != null ?
      <div className="planned-print-task-space">{seriesCount} series × {minutesPerSeries} min = {value(item.minutes)} min</div> : null}
    {library && !hasExerciseDimensions && (source.space_width_m != null || source.space_length_m != null) ?
      <div className="planned-print-task-space">Espacio · {source.space_width_m ?? '—'} × {source.space_length_m ?? '—'} m</div> : null}
  </div>;
}

function PrintExercise({ slot, number, dimensions, pitchAppearance, activityImages, libraryTaskImages }) {
  if (!slot) return <div className="planned-print-empty-activation">ACTIVACIÓN</div>;
  const longContent = needsPlannedPrintContinuation(slot);
  return <section className={`planned-print-exercise ${slot.items.length > 1 ? 'planned-print-dual' : ''} ${longContent ? 'planned-print-exercise-overflow' : ''}`}
    data-print-slot-id={slot.id}>
    <div className="planned-print-exercise-head"><strong>{phaseName(slot.phase).toLocaleUpperCase('es')} · Ejercicio {number}</strong>
      <span>{value(slot.duration)} min</span></div>
    <div className="planned-print-tasks">{slot.items.map((item, index) =>
      <PrintTask key={item.id} item={item} index={index} pitchAppearance={pitchAppearance}
        activityImages={activityImages[item.id] || []}
        libraryTaskImages={libraryTaskImages}
        hasExerciseDimensions={Boolean(dimensions?.length_m && dimensions?.width_m)} />)}</div>
    <div className="planned-print-exercise-foot"><span>Tiempo total: <b>{value(slot.duration)} min</b></span>
      <span>{dimensions?.length_m && dimensions?.width_m
        ? `Espacio de trabajo: ${dimensions.length_m} × ${dimensions.width_m} m`
        : 'Espacio de trabajo'}</span></div>
  </section>;
}

export function PlannedSessionPrintPages({ editor, selected, roster = [], guests = [], availability = {},
  distribution = { formation_key: null, player_layout: [], space_zones: [] }, positionById = new Map(),
  playerDistribution = distribution, leagueLogoUrl = '', sessionValue = '', fieldDimensions = null,
  exerciseDimensions = null, mcNumber = '', pitchAppearance = 'green',
  activityImages = {},
  libraryTaskImages = {},
  external = null, pages = planPlannedSessionPrintSheets(editor.slots) }) {
  const ordered = ['activation', 'main', 'cooldown'].flatMap((phase) => editor.slots.filter((slot) => slot.phase === phase));
  const numberOf = (id) => ordered.findIndex((slot) => slot.id === id) + 1;
  const counts = sessionPlayerCounts(roster, availability, guests);
  const layoutOf = (slots) => {
    if (slots.length === 1) return 'one';
    if (slots.length === 2) return 'two';
    if (slots.length === 3 && slots.every((slot) => slot.items.length === 1)) return 'three';
    return 'grid';
  };
  return <div className="planned-print-pages" data-planned-print-pages data-pitch-appearance={pitchAppearance}
    data-session-id={editor.id || ''} data-session-date={editor.session_date || ''}
    data-session-number={editor.session_number ?? ''} data-session-title={external?.title}>
    {pages.map((page, index) => <article className={`planned-print-sheet ${page.kind === 'cover' ? '' : 'planned-print-sheet-exercises'}`} key={index} data-print-page={index + 1}>
      <PrintIdentity selected={selected} page={index + 1} leagueLogoUrl={external ? '' : leagueLogoUrl}
        cancelled={Boolean(editor.cancelled_at)} />
      {page.kind === 'cover' ? <>
        {external ? <div className="planned-print-meta">
          <PrintField label="Día">{editor.session_date}</PrintField><PrintField label="Hora">{editor.header.starts_at}</PrintField>
          <PrintField label="Lugar">{editor.header.location}</PrintField><PrintField label="Entrenador">{external.coach}</PrintField>
          <PrintField label="Categoría">{external.category}</PrintField><PrintField label="Jugadores">{external.player_count ?? ''}</PrintField>
          <PrintField label="Porteros">{external.goalkeeper_count ?? ''}</PrintField><PrintField label="Total">{external.player_count !== '' && external.player_count != null && external.goalkeeper_count !== '' && external.goalkeeper_count != null ? Number(external.player_count) + Number(external.goalkeeper_count) : ''}</PrintField>
        </div> : <div className="planned-print-meta">
          <PrintField label="Día">{editor.session_date}</PrintField>
          <PrintField label="Hora">{editor.header.starts_at}</PrintField>
          <PrintField label="Lugar">{editor.header.location}</PrintField>
          <PrintField label="Participantes">{roster.length || guests.length ? counts.participants : '—'}</PrintField>
          <PrintField label="Periodo">{editor.header.period_label}</PrintField>
          <div className="planned-print-field planned-print-microcycle-pair">
            <div><strong>Microciclo</strong><span>{mcNumber ? `MC ${mcNumber}` : 'Sin asignar'}</span></div>
            <div><strong>Día respecto al partido</strong><span>{plannedMicrocycleDisplay(editor.header.morphology_pattern)}</span></div>
          </div>
          <PrintField label="Rival">{editor.header.next_opponent_label}</PrintField>
          <PrintField label="Lesionados">{roster.length ? counts.injured : '—'}</PrintField>
        </div>}
        <div className="planned-print-cover-details">
          <div className="planned-print-session-numbers">{!external && <span>Nº sesión <b>{editor.session_number ?? 'Pendiente'}</b></span>}
            <span>Tº sesión <b>{getPlannedDuration(editor.slots)} min</b></span></div>
          <div className="planned-print-cover-notes">
            <PrintField label="Objetivos">{editor.header.objectives}</PrintField>
            <PrintField label="Material">{editor.header.material}</PrintField>
            <PrintField label="Observaciones">{editor.header.notes}</PrintField>
            <PrintField label="Observaciones post">{editor.header.staff_observations}</PrintField>
          </div>
          <div className="planned-print-session-numbers planned-print-value-metric">{!external && <span>VALOR (0–10)<b>{sessionValue === '' || sessionValue == null ? '—' : sessionValue}</b></span>}</div>
        </div>
        {external ? <div className="planned-print-cover-notes planned-print-external-roster"><PrintField label="Jugadores observados">{roster.map(row => row.player_name_snapshot).join(' · ')}</PrintField><PrintField label="Grupos y organización">{external.document.groups}</PrintField></div> : <PlannedSessionRoster roster={roster} guests={guests} frozen availability={availability}
          positionById={positionById} print />}
        <div className="planned-print-cover-lower">
          <SessionPlayerDistribution external={Boolean(external)} distribution={playerDistribution} roster={roster}
            availability={availability} positionById={positionById} />
          <SessionSpaceDistribution external={Boolean(external)} zones={distribution.space_zones} slots={editor.slots}
            exerciseDimensions={exerciseDimensions} fieldDimensions={fieldDimensions} />
          <div className="planned-print-cover-activation">{page.activation
            ? <PrintExercise slot={page.activation} number={numberOf(page.activation.id)}
              pitchAppearance={pitchAppearance} dimensions={exerciseDimensions?.[page.activation.id]}
              activityImages={activityImages} libraryTaskImages={libraryTaskImages} />
            : <div className="planned-print-empty-activation">ACTIVACIÓN · ejercicio en la hoja siguiente o sin planificar</div>}</div>
        </div>
      </> : <>
        <h2 className="planned-print-page-title">{index === 1 ? 'PARTE PRINCIPAL · VUELTA A LA CALMA' : 'EJERCICIOS · CONTINUACIÓN'}</h2>
        <div className="planned-print-exercise-grid" data-layout={layoutOf(page.slots)}>{page.slots.map((slot) =>
          <PrintExercise key={slot.id} slot={slot} number={numberOf(slot.id)}
            pitchAppearance={pitchAppearance} dimensions={exerciseDimensions?.[slot.id]} activityImages={activityImages}
            libraryTaskImages={libraryTaskImages} />)}</div>
      </>}
    </article>)}
  </div>;
}

export default function PlannedSessionPrint({ editor, selected, pages, printRef, roster, guests = [], availability,
  distribution, playerDistribution, positionById, leagueLogoUrl, sessionValue, fieldDimensions,
  exerciseDimensions, mcNumber, pitchAppearance = 'green', activityImages = {}, libraryTaskImages = {}, external = null }) {
  if (typeof document === 'undefined') return null;
  return createPortal(<div className="planned-print-portal" ref={printRef}>
    <PlannedSessionPrintPages external={external} editor={editor} selected={selected} pages={pages}
      roster={roster} guests={guests} availability={availability} distribution={distribution}
      playerDistribution={playerDistribution}
      positionById={positionById} leagueLogoUrl={leagueLogoUrl} sessionValue={sessionValue}
      fieldDimensions={fieldDimensions} exerciseDimensions={exerciseDimensions} mcNumber={mcNumber} pitchAppearance={pitchAppearance}
      activityImages={activityImages} libraryTaskImages={libraryTaskImages} />
  </div>, document.body);
}
