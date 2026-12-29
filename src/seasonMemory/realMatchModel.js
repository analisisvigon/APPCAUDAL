import { getFormationSlotsForSavedLineup, hasFormationSlotsForSavedLineup } from '../utils/formationSlotCoordinates.js';
import { SEASON_MEMORY_METRICS } from './realModelMetrics.js';
import { persistentVideoUrl, videoAtSeconds } from './realMatchLinks.js';
import { getMatchIncidents, parseIncidentMinute } from '../utils/matchIncidents.js';
import { getStatsMatchDurationMinutes } from '../utils/statsWorkingMinutes.js';

const clean = (value) => String(value ?? '').trim();
const uuid = (value) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(clean(value));
const unique = (rows) => [...new Map((rows || []).filter((row) => row?.id).map((row) => [row.id, row])).values()];
const minute = (value) => {
  const parts = clean(value).match(/^(\d+)(?:\+(\d+))?$/);
  return parts ? Number(parts[1]) + Number(parts[2] || 0) : null;
};
const ownMetric = (value, max) => {
  const text = clean(value).replace(',', '.').replace(/%$/, '');
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && (max === null ? Number.isInteger(n) : n <= max) ? n : null;
};
const forMatch = (rows, id) => unique(rows).filter((row) => row.partido_id === id);

export function buildRealMatchCards({ context, matches = [], individual, source = {}, videoSelections = [] }) {
  const players = new Map(unique(source.players).filter((row) => uuid(row.id)
    && row.stage?.id === row.membership_id && row.stage.team_id === context.teamId
    && row.stage.player_id === row.global_player_id)
    .map((row) => [row.id, { id: row.id, name: clean(row.name) || 'Jugador sin nombre',
      number: row.number, photoUrl: clean(row.photo_url), shirtName: clean(row.shirt_name),
      position: clean(row.position), globalPlayerId: row.global_player_id }]));
  return matches.map((match) => {
    const raw = match.raw || {};
    const valid = (id) => players.get(id) || null;
    const played = Boolean(match.result);
    const duration = getStatsMatchDurationMinutes(raw);
    const parsedMinute = (value) => parseIncidentMinute(value, duration);
    const minuteValue = (value) => parsedMinute(value)?.order ?? null;
    const minuteText = (value) => parsedMinute(value)?.label ?? null;
    const slots = forMatch(source.slots, match.id).filter((row) => row.scope === 'stats');
    const lineup = (played ? slots : []).filter((row) => Number.isInteger(row.slot) && row.slot >= 0 && row.slot < 11
      && valid(row.jugador_id)).map((row) => ({ slot: row.slot, player: valid(row.jugador_id) }))
      .sort((a, b) => a.slot - b.slot);
    const distinct = new Set(lineup.map((row) => row.slot)).size === lineup.length
      && new Set(lineup.map((row) => row.player.id)).size === lineup.length;
    const formation = clean(raw.stats_system);
    // El sistema de la ficha solo se atribuye a un encuentro disputado y con
    // XI inicial íntegro. El 4-4-2 persistido es un sistema válido del partido.
    const positioned = played && distinct && lineup.length === 11
      && hasFormationSlotsForSavedLineup(formation);
    const formationSlots = positioned ? getFormationSlotsForSavedLineup(formation) : [];
    const substitutions = forMatch(source.substitutions, match.id).flatMap((row) => {
      const outgoing = valid(row.outgoing_jugador_id), incoming = valid(row.incoming_jugador_id);
      return outgoing && incoming ? [{ id: row.id, minute: minuteValue(row.minute),
        minuteText: minuteText(row.minute),
        outgoing: outgoing.name, incoming: incoming.name,
        outgoingId: outgoing.id, incomingId: incoming.id }] : [];
    });
    const goals = forMatch(source.goals, match.id).filter((row) =>
      ['Gol a favor', 'Gol en contra'].includes(row.type)).map((row) => {
      const scorer = valid(row.scorer_id), assistant = valid(row.assistant_id);
      return { id: row.id, minute: minuteValue(row.minute),
        minuteText: minuteText(row.minute),
        team: row.type === 'Gol a favor' ? 'own' : 'rival',
        scorer: scorer?.name || null, scorerId: scorer?.id || null,
        assistant: assistant?.name || null, assistantId: assistant?.id || null,
        ownGoal: row.is_own_goal === true,
        video: persistentVideoUrl(row.video_url) };
    });
    const quick = forMatch(source.quickEvents, match.id).filter((row) => row.reviewed === true
      && ['caudal', 'rival'].includes(row.equipo)
      && row.tipo_evento !== 'gol' && row.tipo_evento !== 'corner'
      && row.tipo_evento !== 'corner_rival').map((row) => ({ id: row.id,
      minute: Number(row.minuto) > 0 ? minuteValue(row.minuto) : null,
      team: row.equipo === 'rival' ? 'rival' : 'own',
      type: clean(row.tipo_evento).replaceAll('_', ' '), player: valid(row.jugador_id)?.name || null }));
    const quickTotals = [...quick.reduce((counts, row) => {
      const key = `${row.team}|${row.type}`;
      counts.set(key, { team: row.team, type: row.type,
        count: (counts.get(key)?.count || 0) + 1 });
      return counts;
    }, new Map()).values()].sort((a, b) => b.count - a.count
      || a.type.localeCompare(b.type, 'es'));
    const stats = (individual?.rows || []).flatMap((row) => {
      const detail = row.contributions.find((item) => item.matchId === match.id);
      return detail ? [{ player: row.name, number: row.number, ...detail }] : [];
    }).sort((a, b) => (b.knownGoals + b.knownAssists) - (a.knownGoals + a.knownAssists)
      || (b.minutes ?? -1) - (a.minutes ?? -1) || a.player.localeCompare(b.player, 'es'));
    const incidents = forMatch(source.stats, match.id).flatMap((row) => {
      const player = valid(row.jugador_id);
      if (!player) return [];
      const saved = getMatchIncidents(row);
      return Object.entries(saved).flatMap(([incident, value]) => {
        const info = parseIncidentMinute(value, duration);
        const kinds = { yellow1: ['card', 'Primera amarilla', 'yellow'],
          yellow2: ['dismissal', 'Segunda amarilla · expulsión', 'red'],
          red: ['dismissal', 'Roja directa', 'red'],
          injury: ['injury', 'Lesión', 'amber'] };
        const [kind, label, tone] = kinds[incident] || [];
        return kind ? [{ id: `${row.id}-${incident}`, kind, incident, label,
          card: incident.startsWith('yellow') ? 'yellow' : incident === 'red' ? 'red' : null,
          tone, minute: info?.order ?? null, minuteText: info?.label ?? null,
          player: player.name, playerId: player.id, team: 'own' }] : [];
      });
    });
    const systemChanges = forMatch(source.systemEvents, match.id).map((row) => ({
      id: row.id, kind: clean(row.from_system) && clean(row.from_system) === clean(row.to_system)
        ? 'disposition' : 'system',
      minute: minuteValue(row.minute), minuteText: minuteText(row.minute),
      label: clean(row.from_system) && clean(row.from_system) === clean(row.to_system)
        ? `Disposición táctica · ${clean(row.to_system)}`
        : `Cambio de sistema${row.from_system ? ` · ${clean(row.from_system)} →` : ''} ${clean(row.to_system)}`,
      detail: clean(row.note) }));
    const dispositions = forMatch(source.tacticalSnapshots, match.id).map((row) => ({
      id: `disposition-${row.id}`, kind: 'disposition',
      minute: minuteValue(row.minute), minuteText: minuteText(row.minute),
      label: `Disposición táctica${clean(row.system || row.formation) ? ` · ${clean(row.system || row.formation)}` : ''}`,
      signature: row.slots?.length && row.slots.every((slot) => (slot.slot != null || slot.position != null || slot.slot_index != null)
        && (slot.jugador_id || slot.player_id))
        ? row.slots.map((slot) => `${slot.slot ?? slot.position ?? slot.slot_index}:${slot.jugador_id ?? slot.player_id}`).sort().join('|') : '' }));
    const seenDispositions = new Set();
    const distinctDispositions = dispositions.filter((event) => {
      if (!event.signature) return true;
      const key = `${event.minuteText}|${event.label}|${event.signature}`;
      if (seenDispositions.has(key)) return false;
      seenDispositions.add(key); return true;
    });
    const calls = [
      ...(source.callups || []).filter((row) => row.partido_id === match.id),
      ...forMatch(source.stats, match.id).filter((row) => row.role === 'Suplente')
        .map((row) => ({ partido_id: match.id, jugador_id: row.jugador_id })),
    ];
    const starterIds = new Set(lineup.map((row) => row.player.id));
    const bench = played ? [...new Map(calls.map((row) => {
      const player = valid(row.jugador_id);
      if (!player || starterIds.has(player.id)) return null;
      const stat = forMatch(source.stats, match.id).find((item) => item.jugador_id === player.id);
      const parsedMinutes = stat?.minutes == null || stat.minutes === '' ? null : Number(stat.minutes);
      return [player.id, { ...player, minutes: Number.isFinite(parsedMinutes) && parsedMinutes >= 0 ? parsedMinutes : null }];
    }).filter(Boolean)).values()] : [];
    const playerEvents = new Map();
    const attachPlayerEvent = (id, event) => { if (!id) return; playerEvents.set(id, [...(playerEvents.get(id) || []), event]); };
    goals.forEach((event) => {
      attachPlayerEvent(event.scorerId, { kind: 'goal', minuteText: event.minuteText });
      attachPlayerEvent(event.assistantId, { kind: 'assist', minuteText: event.minuteText });
    });
    substitutions.forEach((event) => {
      attachPlayerEvent(event.outgoingId, { kind: 'out', minuteText: event.minuteText });
      attachPlayerEvent(event.incomingId, { kind: 'in', minuteText: event.minuteText });
    });
    incidents.forEach((event) => attachPlayerEvent(event.playerId, { kind: event.kind, minuteText: event.minuteText }));
    const finalLineup = lineup.map((row) => ({ ...row,
      player: { ...row.player, events: playerEvents.get(row.player.id) || [] } }));
    const finalBench = bench.map((player) => ({ ...player, events: playerEvents.get(player.id) || [] }));
    const timeline = [
      ...goals.map((row) => ({ ...row, kind: 'goal' })),
      ...substitutions.map((row) => ({ ...row, kind: 'substitution' })),
      ...incidents, ...systemChanges, ...distinctDispositions,
    ].sort((a, b) => (a.minute ?? Infinity) - (b.minute ?? Infinity)
      || (a.minuteText || '').localeCompare(b.minuteText || '') || a.id.localeCompare(b.id));
    const metrics = SEASON_MEMORY_METRICS.flatMap(([key, label, unit, max]) => {
      const value = ownMetric(raw[key], max);
      return value === null ? [] : [{ label, value: `${value}${unit}` }];
    });
    const notes = [raw.post_notes, raw.post_reality, raw.post_fulfilled, raw.post_not_fulfilled,
      raw.post_why, raw.post_next_adjustment, raw.post_repeat, raw.post_improve,
      raw.post_train_week].map(clean).filter(Boolean);
    const baseVideos = goals.filter((row) => row.video).map((row) => ({ url: row.video,
      label: row.scorer ? `Gol ${row.scorer}` : row.team === 'own' ? 'Gol a favor' : 'Gol del rival',
      minute: row.minuteText || row.minute }));
    const videos = baseVideos;
    const postVideo = persistentVideoUrl(raw.post_video_link);
    if (postVideo) {
      videos.push({ url: postVideo, label: 'Vídeo del partido (POST)', minute: null });
      for (const event of forMatch(source.postEvents, match.id)) {
        const seconds = Number.isFinite(Number(event.video_seconds)) ? Number(event.video_seconds) : null;
        if (seconds === null || !clean(event.type)) continue;
        videos.push({ url: videoAtSeconds(postVideo, seconds),
          label: `Acción POST: ${clean(event.type)} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
            + `${valid(event.jugador_id) ? ` · ${valid(event.jugador_id).name}` : ''}`,
          minute: null });
      }
    }
    const selections = videoSelections.filter((row) => row.partido_id === match.id && persistentVideoUrl(row.reference_url));
    const selectionByUrl = new Map(selections.map((row) => [persistentVideoUrl(row.reference_url), row]));
    const selectedVideos = videos.map((video, index) => {
      const selection = selectionByUrl.get(video.url);
      return { ...video, label: selection?.title || video.label, selectionId: selection?.id || null, included: selection ? selection.included !== false : true, sortOrder: selection?.sort_order ?? index };
    }).filter((video) => video.included);
    selections.filter((row) => row.included !== false && !videos.some((video) => video.url === persistentVideoUrl(row.reference_url))).forEach((row) => {
      selectedVideos.push({ url: persistentVideoUrl(row.reference_url), label: row.title, minute: row.event_minute || null, selectionId: row.id, sortOrder: row.sort_order });
    });
    selectedVideos.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    return { id: match.id, match, context, lineup: distinct ? finalLineup : [],
      bench: finalBench, captainPlayerId: clean(raw.captain_player_id) || null,
      lineupCoverage: distinct ? lineup.length : 0, formation: positioned ? formation : null,
      positions: positioned ? finalLineup.map((row) => ({ ...row, ...formationSlots[row.slot] })) : [],
      substitutions, goals, timeline: played ? timeline : [], quickTotals: played ? quickTotals : [], stats: played ? stats : [], metrics: played ? metrics : [], notes: played ? notes : [], videos: played ? selectedVideos : [],
      rejectedVideos: forMatch(source.goals, match.id).filter((row) => clean(row.video_url)
        && !persistentVideoUrl(row.video_url)).length
        + Number(Boolean(clean(raw.post_video_link) && !postVideo)),
      opponentCrest: clean(raw.opponent_crest) };
  });
}
