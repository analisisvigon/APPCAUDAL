import QRCode from 'qrcode';
import SetPieceDiagramCanvas from '../print/SetPieceDiagramCanvas';
import { buildSetPiecePrintPlayModel } from '../../utils/setPiecePrintModel';
import { getSetPieceClassificationLabel, getSetPieceLaboratoryMeta } from '../../utils/setPieceLaboratory';
import { getSetPieceChronology, getDrawableSetPieceElements } from '../../utils/setPieceProfessional';
import { abpVideoLink, abpVideoThumbnail } from '../../utils/abpVideos';

export function AbpVideoQr({ url }) {
  try {
    const { modules } = QRCode.create(url, { errorCorrectionLevel: 'L' });
    const size = modules.size;
    const cells = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules.get(y,x)) cells.push(`M${x+4} ${y+4}h1v1h-1z`);
    return <svg role="img" aria-label="Código QR del vídeo" viewBox={`0 0 ${size+8} ${size+8}`} shapeRendering="crispEdges"><rect width={size+8} height={size+8} fill="white"/><path d={cells.join('')} fill="black"/></svg>;
  } catch { return <span>Enlace disponible</span>; }
}

function Detail({ label, value }) {
  return value ? <section className="abp-library-print-detail"><h3>{label}</h3><p>{value}</p></section> : null;
}

export default function AbpLaboratoryPrintSheet({ items, includeVideos = true, baseUrl, dorsalMode = 'numbers' }) {
  return <div className="abp-library-print-document">{items.map((item,index) => {
    const meta = getSetPieceLaboratoryMeta(item);
    const play = buildSetPiecePrintPlayModel({ ...item, titulo: item.nombre, consigna: meta.generalInstruction }, [], index+1, { totalPlayCount: items.length });
    const chronology = getSetPieceChronology(item.elements, []);
    const ownIds = new Set(getDrawableSetPieceElements(item.elements).filter(element => element.type === 'player').map(element => element.id));
    const layers = dorsalMode === 'structure' ? { ...play.displayLayers, dorsals: false, abbreviations: false, roles: false, chronology: false, zones: false, texts: false }
      : dorsalMode === 'numbers' ? { ...play.displayLayers, dorsals: true } : play.displayLayers;
    const ownIdentity = (row, value) => ownIds.has(row.id) && dorsalMode !== 'numbers'
      ? dorsalMode === 'manual' ? <span className="abp-manual-dorsal-line" aria-label="Dorsal para completar a mano" /> : null
      : value;
    const roleNotes = getDrawableSetPieceElements(item.elements).filter(element => ['player','opponent'].includes(element.type) && !element.player_id && !element.sequenceOrder && String(element.note || '').trim());
    const tags = [meta.libraryZone,meta.libraryMechanism,meta.libraryMarking,play.deliveryTypeLabel,...meta.tags].filter(Boolean);
    return <article className="abp-library-print-action" key={item.id}>
      <header className="abp-library-print-heading"><div><strong>NEXO CLUB · Laboratorio ABP</strong><h1>{item.nombre || play.typeLabel}</h1><p>{getSetPieceClassificationLabel(item)}{tags.length ? ` · ${tags.join(' · ')}` : ''}</p></div>{meta.signal && <div className="abp-library-print-signal"><strong>Señal</strong><p>{meta.signal}</p></div>}</header>
      <div className="abp-library-print-diagram"><SetPieceDiagramCanvas elements={play.elements} players={[]} fullField={play.fullField} readOnly printOptimized preparedForPrint visibleLayers={layers} manualOwnDorsals={dorsalMode === 'manual'} /></div>
      <div className="abp-library-print-details">
        <Detail label="Objetivo" value={play.objective}/><Detail label="Descripción y consignas" value={play.instruction}/><Detail label="Estructura" value={play.defensiveStructure}/><Detail label="Cuándo utilizarla" value={play.whenToUse}/><Detail label="Riesgo" value={play.risk}/><Detail label="Alternativa" value={play.alternative}/><Detail label="Observaciones" value={play.observations}/>
        {chronology.length > 0 && <section className="abp-library-print-detail"><h3>Movimientos</h3><ol>{chronology.map(step => <li key={step.id} value={step.order}>{dorsalMode === 'numbers' || !ownIds.has(step.id) ? [...new Set([step.playerName,step.role,step.instruction].filter(Boolean))].join(' · ') : <>{ownIdentity(step, step.playerName)}{[step.role,step.instruction].filter(Boolean).join(' · ')}</>}</li>)}</ol></section>}
        {play.individualInstructions.filter(row => row.instruction).length > 0 && <section className="abp-library-print-detail"><h3>Indicaciones individuales</h3><ul>{play.individualInstructions.filter(row => row.instruction).map(row => <li key={row.id}>{dorsalMode === 'numbers' || !ownIds.has(row.id) ? [row.identity,row.roleLabel,row.instruction].filter(Boolean).join(' · ') : <>{ownIdentity(row,row.identity)}{[row.roleLabel || row.roles.join(', '),row.instruction].filter(Boolean).join(' · ')}</>}</li>)}</ul></section>}
        {roleNotes.length > 0 && <section className="abp-library-print-detail"><h3>Indicaciones por rol</h3><ul>{roleNotes.map(row => <li key={row.id}>{dorsalMode === 'numbers' || !ownIds.has(row.id) ? [row.roles?.join(', ') || row.label,row.note].filter(Boolean).join(' · ') : <>{ownIdentity(row,row.label)}{[row.roles?.join(', '),row.note].filter(Boolean).join(' · ')}</>}</li>)}</ul></section>}
        {meta.collectiveInstructions.length > 0 && <section className="abp-library-print-detail"><h3>Consignas colectivas</h3><ul>{meta.collectiveInstructions.map(row => <li key={row.id}>{row.text}</li>)}</ul></section>}
      </div>
      {includeVideos && item.videoReferences?.length > 0 && <section className="abp-library-print-videos"><h2>Referencias audiovisuales</h2>{item.videoReferences.map(reference => {
        const url = abpVideoLink(reference,baseUrl);
        const thumbnail = abpVideoThumbnail(reference);
        return <div className="abp-library-print-video" key={reference.id}><div className="abp-library-print-qr"><AbpVideoQr url={url}/></div>{thumbnail && <img src={thumbnail} alt="" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />}<div><strong>{reference.title}</strong>{reference.description && <p>{reference.description}</p>}{reference.startSeconds != null && <p>Inicio {reference.startSeconds} s</p>}<a href={url}>{reference.source === 'upload' ? 'Ver vídeo en NEXO CLUB (acceso privado)' : 'Abrir vídeo de referencia'}</a></div></div>;
      })}</section>}
    </article>;
  })}</div>;
}
