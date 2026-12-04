import GroupTrainingAnalysis from '../components/GroupTrainingAnalysis.jsx';

const metric = (label, value) => <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-slate-500">{label}</p><p className="mt-1 text-2xl font-black">{value}</p></div>;

export default function SeasonMemoryGroupAnalysis({ client, context, model }) {
  const competitions = model?.competitions || [];
  const totals = competitions.reduce((acc, competition) => {
    const row = competition.totals || {};
    acc.played += Number(row.played) || 0; acc.wins += Number(row.wins) || 0;
    acc.draws += Number(row.draws) || 0; acc.losses += Number(row.losses) || 0;
    acc.goalsFor += Number(row.goalsFor) || 0; acc.goalsAgainst += Number(row.goalsAgainst) || 0;
    return acc;
  }, { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0 });
  return <section className="space-y-5"><header className="rounded-2xl border border-white/10 bg-[#0b1220] p-5 text-white"><p className="text-xs font-black uppercase tracking-[0.2em] text-caudal-electric">05 · Análisis grupal</p><h3 className="mt-1 text-2xl font-black">Análisis colectivo de la temporada</h3><p className="mt-1 text-sm text-slate-400">Resultados históricos del CTS seleccionado. Las correcciones se realizan en los módulos originales.</p></header>
    <section><h4 className="mb-3 text-lg font-black text-white">A. Entrenamiento</h4><GroupTrainingAnalysis client={client} context={context} /></section>
    <section className="rounded-2xl border border-white/10 bg-[#0b1220] p-5 text-white"><h4 className="text-lg font-black">B. Competición</h4><p className="mt-1 text-xs text-slate-400">Balance calculado a partir de los partidos acreditados por el CTS seleccionado.</p>{!competitions.length ? <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">No hay partidos registrados para este equipo y temporada. El bloque se actualizará cuando existan encuentros reales.</div> : <><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{metric('Jugados', totals.played)}{metric('Victorias', totals.wins)}{metric('Empates', totals.draws)}{metric('Derrotas', totals.losses)}{metric('Goles a favor', totals.goalsFor)}{metric('Goles en contra', totals.goalsAgainst)}</div><div className="mt-4 space-y-2">{competitions.map((competition) => <div key={competition.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 p-3 text-sm"><span className="font-bold">{competition.name}</span><span className="text-slate-400">{competition.totals.played} partidos · {competition.totals.wins}V · {competition.totals.draws}E · {competition.totals.losses}D</span></div>)}</div></>}</section>
  </section>;
}
