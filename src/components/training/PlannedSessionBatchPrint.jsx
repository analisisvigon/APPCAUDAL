import { createPortal } from 'react-dom';
import { PlannedSessionPrintPages } from './PlannedSessionPrint';
import SeasonMemoryTrainingIndex from '../../seasonMemory/SeasonMemoryTrainingIndex.jsx';

export function PlannedSessionBatchPrintPages({ sessions, selected, leagueLogoUrl, pitchAppearance = 'green', indexData = null }) {
  return <>
    {indexData ? <SeasonMemoryTrainingIndex data={indexData} /> : null}
    {sessions.map((session) => <PlannedSessionPrintPages key={session.id}
      editor={session.editor} selected={session.selected || selected} external={session.external} pitchAppearance={pitchAppearance}
      roster={session.roster} guests={session.guests} availability={session.availability}
      distribution={session.distribution} playerDistribution={session.distribution}
      positionById={session.positionById} leagueLogoUrl={leagueLogoUrl}
      sessionValue={session.sessionValue} fieldDimensions={session.fieldDimensions}
      exerciseDimensions={session.exerciseDimensions} mcNumber={session.mcNumber}
      activityImages={session.activityImages || {}}
      libraryTaskImages={session.libraryTaskImages || {}} />)}
  </>;
}

export default function PlannedSessionBatchPrint({ sessions, selected, leagueLogoUrl, printRef, pitchAppearance = 'green', indexData = null }) {
  if (!sessions.length || typeof document === 'undefined') return null;
  return createPortal(<div className="planned-print-portal planned-print-batch-portal" ref={printRef}>
    <PlannedSessionBatchPrintPages sessions={sessions} selected={selected} leagueLogoUrl={leagueLogoUrl} pitchAppearance={pitchAppearance} indexData={indexData} />
  </div>, document.body);
}
