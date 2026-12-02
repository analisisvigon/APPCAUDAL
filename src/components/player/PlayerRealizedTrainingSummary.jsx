import { PLAYER_REALIZED_TRAINING_COLORS } from '../../utils/playerRealizedTrainingStats.js';

const formatPercentage = (value) => `${Math.round(value)}%`;

const DISPLAY_STATES = [
  { key: 'available', label: 'Entrenamiento normal' },
  { key: 'adapted', label: 'Trabajo adaptado' },
  { key: 'absent', label: 'Ausencias' },
  { key: 'injured', label: 'Lesiones' },
  { key: 'first_team', label: 'Convocado con el primer equipo' },
];

export default function PlayerRealizedTrainingSummary({
  summary,
  ready = false,
  loading = false,
  error = '',
  contextAvailable = true,
}) {
  const total = Number(summary?.total) || 0;
  const states = DISPLAY_STATES.map(({ key, label }) => {
    const source = summary?.states?.find((state) => state.key === key);
    return {
      key,
      label,
      count: Number(source?.count) || 0,
      percentage: total > 0 ? Number(source?.percentage) || 0 : 0,
      color: PLAYER_REALIZED_TRAINING_COLORS[key],
    };
  });

  return (
    <section className="rounded-[1.35rem] border border-white/10 bg-[#091428]/70 p-3 shadow-[0_14px_45px_rgba(0,0,0,0.14)] sm:p-4">
      <header>
        <h3 className="text-sm font-black uppercase tracking-[0.16em] text-white">Participación en entrenamientos</h3>
        <p className="mt-1 text-xs text-slate-400">Balance de la temporada seleccionada · Sesiones realizadas y registradas</p>
      </header>

      {loading ? <p className="mt-3 text-sm text-slate-400">Cargando entrenamientos realizados...</p> : null}
      {error ? <p role="alert" className="mt-3 text-sm text-red-200">{error}</p> : null}
      {!loading && !error && !contextAvailable ? (
        <p className="mt-3 text-sm text-slate-400">Selecciona un equipo y una temporada para consultar los entrenamientos.</p>
      ) : null}
      {!loading && !error && contextAvailable && !ready ? (
        <p role="status" className="mt-3 text-sm text-amber-200">
          Este resumen requiere instalar el backend de realización y la estructura de ciclo de vida.
        </p>
      ) : null}
      {!loading && !error && contextAvailable && ready && summary ? (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2" aria-label="Indicadores de participación">
            {[
              ['Sesiones registradas', total],
              ['Sesiones participadas', Number(summary.completed) || 0],
              ['Participación', formatPercentage(Number(summary.participationPercentage) || 0)],
            ].map(([label, value]) => (
              <div key={label} className="flex min-h-[72px] min-w-0 flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.035] px-1.5 py-2 text-center">
                <p className="text-[9px] font-black uppercase leading-3 tracking-[0.08em] text-slate-500">{label}</p>
                <p className="mt-1 text-lg font-black leading-5 text-white sm:text-xl">{value}</p>
              </div>
            ))}
          </div>

          <div
            role="img"
            aria-label={states.map(({ label, percentage }) => `${label}: ${formatPercentage(percentage)}`).join(', ')}
            className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-white/10"
          >
            {states.filter(({ count }) => count > 0).map((state) => (
              <span
                key={state.key}
                style={{ backgroundColor: state.color, width: `${state.percentage}%` }}
                title={`${state.label}: ${formatPercentage(state.percentage)} (${state.count})`}
              />
            ))}
          </div>

          <table className="mt-2.5 w-full table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.07] text-[9px] font-black uppercase tracking-[0.1em] text-slate-600">
                <th scope="col" className="py-1.5 pr-2 font-black">Estado</th>
                <th scope="col" className="w-14 py-1.5 text-right font-black sm:w-20">Sesiones</th>
                <th scope="col" className="w-[4.25rem] py-1.5 text-right font-black sm:w-24">Porcentaje</th>
              </tr>
            </thead>
            <tbody>
              {states.map((state) => (
                <tr key={state.key} className="border-b border-white/[0.045] last:border-0">
                  <th scope="row" className="py-1.5 pr-2 text-[11px] font-semibold leading-4 text-slate-300">
                    <span className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: state.color }} />
                      <span>{state.label}</span>
                    </span>
                  </th>
                  <td className="py-1.5 text-right text-[11px] font-bold tabular-nums text-slate-300">{state.count}</td>
                  <td className="py-1.5 text-right text-[11px] font-bold tabular-nums text-slate-300">{formatPercentage(state.percentage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[10px] leading-4 text-slate-500">La participación incluye el entrenamiento normal y el trabajo adaptado.</p>
        </>
      ) : null}
    </section>
  );
}
