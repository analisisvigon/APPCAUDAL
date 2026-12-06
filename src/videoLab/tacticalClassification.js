const PHASE_LABELS = { defensive: 'Fase defensiva', offensive: 'Fase ofensiva', transition: 'Transiciones', set_piece: 'ABP' };
const clean = (value) => typeof value === 'string' ? value.trim() : '';
const safeObject = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const safeArray = (value) => Array.isArray(value) ? value : [];
const situationOf = (play) => clean(play?.defensiveSituation || play?.offensiveSituation || play?.transitionType || play?.setPieceType);

export const EMPTY_CLIP_CLASSIFICATION = Object.freeze({ phase: '', situation: '', systemOwn: '', systemRival: '', playId: '', playNameSnapshot: '', playDescriptionSnapshot: '' });

export function normalizeClipClassification(value) {
  const source = safeObject(value);
  return Object.fromEntries(Object.keys(EMPTY_CLIP_CLASSIFICATION).map((key) => [key, clean(source[key])]));
}

export function buildTacticalClassificationContext(match) {
  const analysis = safeObject(match?.preAiAnalysis || match?.pre_ai_analysis);
  const definitions = [['defensive', analysis.defensivePhaseV1], ['offensive', analysis.offensivePhaseV1], ['transition', analysis.transitionPhaseV1], ['set_piece', analysis.setPiecePhaseV1]];
  const plays = definitions.flatMap(([phase, workspace]) => safeArray(safeObject(workspace).plays)
    .filter((play) => clean(play?.id)).map((play) => ({
      id: clean(play.id), name: clean(play.name) || 'Jugada sin nombre', description: clean(play.description),
      phase: clean(play.phase || phase), situation: situationOf(play), systemOwn: clean(play.caudalSystem), systemRival: clean(play.rivalSystem), raw: play,
    })));
  const unique = (values) => [...new Set(values.map(clean).filter(Boolean))];
  const systemsOwn = unique([match?.preCaudalSystem, match?.statsSystem, ...plays.map((play) => play.systemOwn)]);
  const systemsRival = unique([match?.preRivalSystem, ...plays.map((play) => play.systemRival)]);
  const phases = unique(plays.map((play) => play.phase)).map((value) => ({ value, label: PHASE_LABELS[value] || value }));
  return { phases, systemsOwn, systemsRival, plays, situations: unique(plays.map((play) => play.situation)).map((value) => ({ value, label: value })) };
}

export function updateClipClassification(clip, patch) {
  if (!clip) return null;
  return { ...clip, tacticalLink: { ...normalizeClipClassification(clip.tacticalLink), ...patch } };
}

export function playsForClassification(context, classification) {
  const selected = normalizeClipClassification(classification);
  return safeArray(context?.plays).filter((play) => (!selected.phase || play.phase === selected.phase) && (!selected.situation || play.situation === selected.situation));
}
