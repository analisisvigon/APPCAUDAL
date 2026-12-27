import QRCode from 'qrcode';
import SetPieceDiagramCanvas from '../print/SetPieceDiagramCanvas';
import { OWN_CLUB_IDENTITY } from '../../constants/clubIdentity';
import { buildSetPiecePrintPlayModel } from '../../utils/setPiecePrintModel';
import { getSetPieceLabType, getSetPieceLaboratoryMeta } from '../../utils/setPieceLaboratory';
import { getDrawableSetPieceElements } from '../../utils/setPieceProfessional';
import { abpVideoLink, abpVideoThumbnail } from '../../utils/abpVideos';
import { getAbpDorsalLayers } from '../../utils/abpDorsalMode';

export function AbpVideoQr({ url }) {
  try {
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'L' });
    const size = modules.size;
    const cells = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules.get(y, x)) cells.push(`M${x+4} ${y+4}h1v1h-1z`);
    return <svg role="img" aria-label="Código QR del vídeo" viewBox={`0 0 ${size+8} ${size+8}`} shapeRendering="crispEdges"><rect width={size+8} height={size+8} fill="white"/><path d={cells.join('')} fill="black"/></svg>;
  } catch { return <span>Enlace disponible</span>; }
}

function Detail({ label, value, className = '' }) {
  return value ? <section className={`abp-library-print-detail ${className}`}><h3>{label}</h3><p>{value}</p></section> : null;
}

const getPlayerRows = (elements = [], dorsalMode = 'numbers') => getDrawableSetPieceElements(elements)
  .filter((element) => element.type === 'player')
  .map((element) => ({
    id: element.id,
    side: 'own',
    dorsal: String(element.label || '').trim(),
    roles: [...new Set((Array.isArray(element.roles) ? element.roles : []).map((role) => String(role || '').trim()).filter(Boolean))],
    instruction: String(element.note || '').trim(),
  }))
  .filter((row) => row.roles.length || row.instruction)
  .map((row) => ({ ...row, manualDorsal: row.side === 'own' && dorsalMode === 'manual', hiddenIdentity: row.side === 'own' && dorsalMode === 'structure' }));

function PlayerResponsibilities({ rows }) {
  if (!rows.length) return null;
  return <section className="abp-print-responsibilities">
    <h2>Responsabilidades individuales</h2>
    <table><thead><tr><th>Dorsal</th><th>Función</th><th>Consigna individual</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} data-participant-id={row.id} data-side={row.side}>
        <td className="abp-print-responsibility-dorsal">{row.hiddenIdentity ? '' : row.manualDorsal ? <span className="abp-print-handwrite-box" aria-label="Espacio para escribir dorsal" /> : row.dorsal}</td>
        <td>{row.hiddenIdentity ? '' : row.roles.join(' · ')}</td>
        <td>{row.instruction}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}

function VideoReferences({ references, baseUrl }) {
  if (!references?.length) return null;
  return <section className="abp-library-print-videos"><h2>Referencias audiovisuales</h2><div className="abp-library-print-video-list">{references.map((reference) => {
    const url = abpVideoLink(reference, baseUrl);
    const thumbnail = abpVideoThumbnail(reference);
    return <div className="abp-library-print-video" key={reference.id} data-has-thumbnail={thumbnail ? 'true' : 'false'}>
      <div className="abp-library-print-qr"><AbpVideoQr url={url}/></div>
      {thumbnail ? <img src={thumbnail} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
      <div className="abp-library-print-video-copy"><strong>{reference.title}</strong>
        {reference.description ? <p>{reference.description}</p> : null}
        {reference.startSeconds != null ? <p>Inicio {reference.startSeconds} s</p> : null}
        <a href={url}>{reference.source === 'upload' ? 'Ver vídeo en NEXO CLUB (acceso privado)' : 'Abrir vídeo de referencia'}</a>
      </div>
    </div>;
  })}</div></section>;
}

function ObservationSpace() {
  return <section className="abp-print-observation"><h2>Observaciones y ajustes</h2><div aria-hidden="true" /></section>;
}

function PrintAction({ item, index, dorsalMode, printFormat, includeVideos, includeObservations, baseUrl }) {
  const meta = getSetPieceLaboratoryMeta(item);
  const play = buildSetPiecePrintPlayModel({ ...item, titulo: item.nombre, consigna: meta.generalInstruction }, [], index + 1, { totalPlayCount: 1, dorsalMode });
  const layers = getAbpDorsalLayers(play.displayLayers, dorsalMode, true);
  const rows = getPlayerRows(item.elements, dorsalMode);
  const classification = [...new Set([...(meta.tags || []), meta.libraryMarking].map((value) => String(value || '').trim()).filter(Boolean))].join(' · ');
  const category = OWN_CLUB_IDENTITY.shortName && OWN_CLUB_IDENTITY.shortName !== OWN_CLUB_IDENTITY.name
    ? OWN_CLUB_IDENTITY.shortName.replace(OWN_CLUB_IDENTITY.name, '').trim()
    : '';
  const isLocker = printFormat === 'locker';
  const videos = includeVideos ? item.videoReferences || [] : [];
  const tactical = <>
    <Detail label="Objetivo" value={play.objective}/>
    {!isLocker ? <Detail label="Consigna general" value={play.instruction}/> : null}
    {isLocker ? null : <Detail label="Cuándo utilizarla" value={play.whenToUse}/>}
    <Detail label="Tipo de saque" value={play.deliveryTypeLabel}/>
  </>;
  return <article className={`abp-library-print-action abp-library-print-action--${printFormat}`} data-print-format={printFormat} data-dorsal-mode={dorsalMode}>
    <header className="abp-library-print-heading">
      <img className="abp-library-print-crest" src={OWN_CLUB_IDENTITY.crest} alt={`Escudo de ${OWN_CLUB_IDENTITY.name}`} />
      <div className="abp-library-print-heading-copy">
        <strong>{OWN_CLUB_IDENTITY.name}{category ? ` · ${category.replace(/^[-–—\s]+/, '')}` : ''}</strong>
        <span className="abp-library-print-type">{play.defensive ? 'Defensiva' : 'Ofensiva'} · {getSetPieceLabType(item.tipo).typeLabel}{classification ? ` · ${classification}` : ''}</span>
        <h1>{item.nombre || play.typeLabel}</h1>
      </div>
      {meta.signal ? <div className="abp-library-print-signal"><strong>Señal</strong><p>{meta.signal}</p></div> : null}
    </header>

    <div className={`abp-library-print-diagram ${isLocker ? 'abp-library-print-diagram--locker' : ''}`}>
      <SetPieceDiagramCanvas elements={play.elements} players={[]} fullField={play.fullField} readOnly printOptimized preparedForPrint visibleLayers={layers} manualOwnDorsals={dorsalMode === 'manual'} />
    </div>

    <div className="abp-library-print-content">
      <div className="abp-library-print-tactical">{tactical}</div>
      <PlayerResponsibilities rows={rows}/>
    </div>
    {videos.length ? <VideoReferences references={videos} baseUrl={baseUrl}/> : null}
    {includeObservations ? <ObservationSpace /> : null}
  </article>;
}

export default function AbpLaboratoryPrintSheet({ items = [], includeVideos = true, includeObservations = true, baseUrl, dorsalMode = 'numbers', printFormat = 'technical' }) {
  return <div className="abp-library-print-document" data-document-format={printFormat}>
    {items.map((item, index) => <PrintAction key={item.id || `play-${index}`} item={item} index={index} dorsalMode={dorsalMode} printFormat={printFormat} includeVideos={includeVideos} includeObservations={includeObservations} baseUrl={baseUrl} />)}
  </div>;
}
