import { useMemo, useState } from 'react';
import { buildAutomaticBarrierCompositions, createDefaultBarrierDiagram, normalizeBarrierConfiguration } from '../../utils/barrierPrintModel';
import { getPlayerDisplayName } from '../../utils/playerDisplayName';
import SetPieceDiagramEditor from './SetPieceDiagramEditor';

const playerLabel = (player) => `${player?.shirt_number ?? player?.dorsal ?? player?.number ?? '—'} · ${getPlayerDisplayName(player) || 'Jugador'}`;

export default function BarrierEditor({ players = [], match, value, onChange, onSave, saving = false, status = '', error = '', onLoadPrevious, onScenarioChange, onPrintScenario, dorsalMode = 'numbers', onDorsalModeChange }) {
  const [scenario, setScenario] = useState('general');
  const configuration = normalizeBarrierConfiguration(value);
  const data = scenario === 'general' ? configuration.general : configuration.custom[scenario];
  const playerMap = useMemo(() => new Map(players.map((player) => [String(player.id), player])), [players]);
  const unavailable = data.priorities.filter((id) => !playerMap.has(id));
  const updateScenario = (patch) => onChange({ ...configuration, [scenario === 'general' ? 'general' : 'custom']: scenario === 'general' ? { ...data, ...patch } : { ...configuration.custom, [scenario]: { ...data, ...patch } } });
  const togglePlayer = (id) => {
    const priorities = data.priorities.includes(id) ? data.priorities.filter((item) => item !== id) : [...data.priorities, id].slice(0, 5);
    updateScenario({ priorities, compositions: buildAutomaticBarrierCompositions(priorities) });
  };
  const movePriority = (index, direction) => {
    const next = [...data.priorities]; const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    updateScenario({ priorities: next, compositions: buildAutomaticBarrierCompositions(next) });
  };
  const toggleComposition = (size) => updateScenario({ compositions: { ...data.compositions, [size]: { ...data.compositions[size], enabled: !data.compositions[size].enabled } } });
  const toggleCompositionPlayer = (size, id) => {
    const current = data.compositions[size] || { enabled: true, playerIds: [], order: [] };
    const ids = current.playerIds.includes(id) ? current.playerIds.filter((item) => item !== id) : [...current.playerIds, id].slice(0, size);
    updateScenario({ compositions: { ...data.compositions, [size]: { ...current, playerIds: ids, order: ids } } });
  };
  const moveCompositionPlayer = (size, index, direction) => {
    const current = data.compositions[size] || { enabled: true, playerIds: [], order: [] };
    const ids = [...(current.order.length ? current.order : current.playerIds)]; const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    updateScenario({ compositions: { ...data.compositions, [size]: { ...current, playerIds: ids, order: ids } } });
  };
  const updateText = (field, next) => updateScenario({ [field]: next });
  const addAlternative = (event) => { const id = event.target.value; if (id) updateScenario({ alternatives: [...new Set([...data.alternatives, id])] }); event.target.value = ''; };
  const resetScenarioTemplate = () => updateScenario({ diagram: createDefaultBarrierDiagram(scenario) });
  const addResponsibilityLabel = (label) => {
    const existing = (data.diagram?.elements || []).filter((element) => element.type === 'text_box').length;
    const element = { id: `barrier-label-${Date.now()}-${existing}`, type: 'text_box', x: 8 + (existing % 3) * 28, y: 8 + Math.floor(existing / 3) * 8, width: 24, height: 7, label };
    updateScenario({ diagram: { ...data.diagram, elements: [...(data.diagram?.elements || []), element] } });
  };
  return <section className="space-y-4 rounded-3xl border border-white/10 bg-[#091428]/90 p-4" aria-label="Editor de barrera defensiva">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-caudal-electric">Barrera defensiva</p><p className="mt-1 text-xs text-slate-400">La prioridad indica quién acude; el orden físico se puede ajustar después en cada composición.</p></div><div className="flex gap-2"><button type="button" onClick={onLoadPrevious} className="min-h-10 rounded-xl bg-white/10 px-3 text-xs font-black text-white">Cargar barrera del partido anterior</button><button type="button" onClick={onSave} disabled={saving} className="min-h-10 rounded-xl bg-caudal-electric px-3 text-xs font-black text-slate-950">{saving ? 'Guardando…' : 'Guardar barrera'}</button></div></div>
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Escenario de falta"><button type="button" onClick={() => { setScenario('general'); onScenarioChange?.('general'); }} aria-pressed={scenario === 'general'} className="rounded-full bg-white/10 px-3 py-2 text-xs font-bold text-white">General</button>{[['left','Falta desde la izquierda'],['center','Falta central'],['right','Falta desde la derecha']].map(([id,label]) => <button key={id} type="button" onClick={() => { setScenario(id); onScenarioChange?.(id); }} aria-pressed={scenario === id} className="rounded-full bg-white/10 px-3 py-2 text-xs font-bold text-white">{label}</button>)}{onPrintScenario ? <button type="button" onClick={() => onPrintScenario(scenario)} className="ml-auto rounded-full bg-caudal-electric px-3 py-2 text-xs font-black text-slate-950">Imprimir escenario</button> : null}</div>
    <div className="flex justify-end"><button type="button" onClick={resetScenarioTemplate} className="rounded-full bg-white/10 px-3 py-2 text-xs font-bold text-white">Restablecer plantilla corregida</button></div>
    <div className="rounded-2xl border border-white/10 bg-black/20 p-2" data-barrier-graphic-editor="true">
      <SetPieceDiagramEditor
        diagram={data.diagram}
        players={players}
        match={match}
        editorContext="barrier"
        suggestions={[]}
        printDiagrams={[data.diagram]}
        totalPrintPlayCount={1}
        dorsalMode={dorsalMode}
        onDorsalModeChange={onDorsalModeChange}
        onChange={(diagram) => updateScenario({ diagram })}
      />
    </div>
    <div><p className="mb-2 text-[10px] font-black uppercase text-slate-400">Jugadores convocados · selecciona hasta 5</p><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{players.map((player) => { const id = String(player.id); const active = data.priorities.includes(id); return <button key={id} type="button" onClick={() => togglePlayer(id)} aria-pressed={active} className={`rounded-xl border px-3 py-2 text-left text-xs font-bold ${active ? 'border-caudal-electric bg-caudal-electric/15 text-white' : 'border-white/10 bg-white/[.03] text-slate-400'}`}>{active ? `${data.priorities.indexOf(id) + 1}. ` : ''}{playerLabel(player)} <small className="ml-1 text-slate-500">{player.isStarter ? 'Titular' : 'Suplente'}</small></button>; })}</div></div>
    <div><p className="mb-2 text-[10px] font-black uppercase text-slate-400">Orden de prioridad</p><div className="flex flex-wrap gap-2">{data.priorities.map((id, index) => <div key={id} className="flex items-center gap-1 rounded-xl bg-white/10 px-2 py-1 text-xs text-white"><span>{index + 1}. {playerMap.get(id) ? getPlayerDisplayName(playerMap.get(id)) : 'No disponible'}</span><button type="button" aria-label="Subir prioridad" onClick={() => movePriority(index, -1)}>↑</button><button type="button" aria-label="Bajar prioridad" onClick={() => movePriority(index, 1)}>↓</button></div>)}</div></div>
    {unavailable.length ? <p className="rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-xs font-bold text-amber-100">Hay {unavailable.length} jugador(es) de la barrera anterior que ya no están convocados. Sustitúyelos antes de guardar.</p> : null}
    <div><p className="mb-2 text-[10px] font-black uppercase text-slate-400">Composiciones a imprimir · orden físico</p><div className="grid gap-2 lg:grid-cols-2">{[1,2,3,4,5].map((size) => { const composition = data.compositions[size] || { enabled: true, playerIds: [], order: [] }; const ids = composition.order.length ? composition.order : composition.playerIds; return <div key={size} className="rounded-xl bg-white/[.04] p-3"><label className="flex items-center gap-2 text-xs font-bold text-white"><input type="checkbox" checked={composition.enabled !== false} onChange={() => toggleComposition(size)} />Barrera de {size}</label><div className="mt-2 flex flex-wrap gap-1">{ids.map((id, index) => <span key={id} className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] text-white"><span>{index + 1}. {playerMap.get(id) ? getPlayerDisplayName(playerMap.get(id)) : 'No disponible'}</span><button type="button" aria-label="Subir jugador en la barrera" onClick={() => moveCompositionPlayer(size, index, -1)}>↑</button><button type="button" aria-label="Bajar jugador en la barrera" onClick={() => moveCompositionPlayer(size, index, 1)}>↓</button></span>)}</div><select value="" onChange={(event) => { if (event.target.value) toggleCompositionPlayer(size, event.target.value); }} className="mt-2 min-h-9 w-full rounded-lg bg-white px-2 text-xs text-slate-950"><option value="">Añadir o cambiar integrante…</option>{players.filter((player) => !ids.includes(String(player.id))).map((player) => <option key={player.id} value={player.id}>{playerLabel(player)}</option>)}</select></div>; })}</div></div>
    <label className="grid gap-1 text-xs font-bold text-slate-300">Jugadores alternativos<select defaultValue="" onChange={addAlternative} className="min-h-10 rounded-xl bg-white px-3 text-slate-950"><option value="">Añadir alternativa…</option>{players.filter((player) => !data.priorities.includes(String(player.id)) && !data.alternatives.includes(String(player.id))).map((player) => <option key={player.id} value={player.id}>{playerLabel(player)}</option>)}</select></label>
    <label className="grid gap-1 text-xs font-bold text-slate-300">Indicaciones generales<textarea rows={3} value={data.instructions} onChange={(event) => updateText('instructions', event.target.value)} className="rounded-xl bg-white px-3 py-2 text-slate-950" /></label>
    {error ? <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-100">{error}</p> : null}{status ? <p role="status" className="rounded-xl bg-emerald-400/10 px-3 py-2 text-xs text-emerald-100">{status}</p> : null}
  </section>;
}
