import {
  TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_TEAMS,
  createTrainingTaskPlayerDistribution,
  formatTrainingTaskPlayerDistribution,
  getTrainingTaskParticipantTotal,
  parseLegacyTrainingTaskPlayerDistribution,
} from '../../utils/trainingTaskPlayerDistribution';

export default function TrainingTaskPlayerDistributionEditor({ distribution, legacySpec, onChange, onLegacyChange, inputClass }) {
  const convertible = !distribution ? parseLegacyTrainingTaskPlayerDistribution(legacySpec) : null;
  if (!distribution) return <div className="sm:col-span-2 xl:col-span-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-3">
    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-200">Formato histórico</p>
    <p className="mt-1 text-xs text-slate-400">Se conserva sin reinterpretarlo. Solo conviértelo si la distribución propuesta es correcta.</p>
    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
      <input aria-label="Número de jugadores histórico" className={inputClass} value={legacySpec} onChange={(event) => onLegacyChange(event.target.value)} placeholder="Formato original" />
      {convertible ? <button type="button" onClick={() => onChange(convertible)} className="min-h-10 shrink-0 rounded-xl bg-amber-200 px-4 text-xs font-black text-slate-950">Convertir explícitamente</button> : null}
      <button type="button" onClick={() => onChange(createTrainingTaskPlayerDistribution())} className="min-h-10 shrink-0 rounded-xl border border-white/15 px-4 text-xs font-black text-white">Introducir distribución nueva</button>
    </div>
    {!convertible && legacySpec ? <p className="mt-2 text-[11px] text-slate-500">Este formato es ambiguo y permanecerá como texto hasta que introduzcas una distribución nueva.</p> : null}
  </div>;

  const updateTeam = (index, value) => onChange({
    ...distribution,
    teams: distribution.teams.map((count, teamIndex) => teamIndex === index ? value : count),
  });
  const total = getTrainingTaskParticipantTotal(distribution);
  const formatted = formatTrainingTaskPlayerDistribution(distribution);
  return <fieldset className="sm:col-span-2 xl:col-span-4 rounded-2xl border border-caudal-electric/20 bg-caudal-electric/[0.04] p-3">
    <legend className="px-1 text-[10px] font-black uppercase tracking-[0.14em] text-caudal-electric">Distribución de jugadores</legend>
    <div className="mt-1 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {distribution.teams.map((count, index) => <label key={`team-${index}`} className="grid gap-1.5">
        <span className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">Equipo {index + 1}
          {distribution.teams.length > 1 ? <button type="button" onClick={() => onChange({ ...distribution, teams: distribution.teams.filter((_, teamIndex) => teamIndex !== index) })} className="normal-case tracking-normal text-red-200">Retirar</button> : null}
        </span>
        <input type="number" min="1" max="99" step="1" inputMode="numeric" aria-label={`Jugadores de campo del equipo ${index + 1}`} className={inputClass} value={count} onChange={(event) => updateTeam(index, event.target.value)} />
      </label>)}
      <label className="grid gap-1.5"><span className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">Comodines</span><input type="number" min="0" max="99" step="1" inputMode="numeric" className={inputClass} value={distribution.jokers} onChange={(event) => onChange({ ...distribution, jokers: event.target.value })} /></label>
      <label className="grid gap-1.5"><span className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">Porteros</span><input type="number" min="0" max="99" step="1" inputMode="numeric" className={inputClass} value={distribution.goalkeepers} onChange={(event) => onChange({ ...distribution, goalkeepers: event.target.value })} /></label>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
      <button type="button" disabled={distribution.teams.length >= TRAINING_TASK_PLAYER_DISTRIBUTION_MAX_TEAMS} onClick={() => onChange({ ...distribution, teams: [...distribution.teams, ''] })} className="min-h-9 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-xs font-black text-slate-200 disabled:opacity-40">+ Añadir equipo</button>
      <p className="text-xs text-slate-400"><span className="font-black text-white">{formatted || 'Completa los equipos'}</span>{total !== null ? ` · ${total} participantes` : ''}</p>
    </div>
    <p className="mt-2 text-[10px] text-slate-500">Los jugadores de campo y los porteros se contabilizan por separado.</p>
  </fieldset>;
}
