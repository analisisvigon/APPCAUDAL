import SetPieceDiagramPrintSheet from './SetPieceDiagramPrintSheet';
import { getBarrierScenario, normalizeBarrierConfiguration } from '../../utils/barrierPrintModel';

export default function BarrierPrintSheet({ match, players = [], configuration, scenario = 'general', dorsalMode = 'numbers' }) {
  const normalized = normalizeBarrierConfiguration(configuration);
  const data = getBarrierScenario(normalized, scenario);
  const diagram = {
    ...(data.diagram || {}),
    id: `barrier-${scenario}`,
    tipo: 'falta_lateral_defensiva',
    titulo: data.diagram?.titulo || (scenario === 'general' ? 'Falta frontal' : `Falta ${scenario}`),
    elements: Array.isArray(data.diagram?.elements) ? data.diagram.elements : [],
  };
  return (
    <SetPieceDiagramPrintSheet
      match={match}
      title="Barrera defensiva"
      diagrams={[diagram]}
      players={players}
      totalPlayCount={1}
      startOrder={1}
      dorsalMode={dorsalMode}
      singlePage
    />
  );
}
