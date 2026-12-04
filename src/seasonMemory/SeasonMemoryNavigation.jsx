import React from 'react';

const chapters = [
  ['cover', 'Portada'],
  ['summary', 'Resumen'],
  ['roster', '01. Plantilla'],
  ['players', '02. Jugadores'],
  ['competitions', '03. Competiciones'],
  ['sessions', '04. Sesiones de entrenamiento'],
  ['group', '05. Análisis grupal'],
];

export const SEASON_MEMORY_CHAPTERS = chapters;

export function SeasonMemoryHeader({ context, updatedAt, onExport, exportDisabled, exportLabel = 'Exportar informe de partidos' }) {
  return <header className="rounded-2xl border border-white/10 bg-[#0b1220] p-4 text-white shadow-[0_16px_48px_rgba(0,0,0,0.2)]">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {context?.crest ? <img src={context.crest} alt="" className="h-12 w-12 rounded-xl object-contain" /> : <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10 text-xs font-black text-slate-400">NEXO</div>}
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-caudal-electric">Memoria de temporada</p>
          <h2 className="truncate text-xl font-black">{context?.displayName || 'Equipo'}</h2>
          <p className="text-xs text-slate-400">{context?.seasonLabel || 'Selecciona un CTS'}{updatedAt ? ` · Actualizada ${new Date(updatedAt).toLocaleString('es-ES')}` : ''}</p>
        </div>
      </div>
      <button type="button" disabled={exportDisabled} onClick={onExport}
        className="rounded-xl border border-caudal-electric/40 bg-caudal-electric/10 px-4 py-2 text-xs font-bold text-caudal-electric disabled:cursor-not-allowed disabled:opacity-40">
        {exportLabel}
      </button>
    </div>
  </header>;
}

export function SeasonMemoryTabs({ active, onChange }) {
  return <nav aria-label="Capítulos de Memoria de temporada" className="flex gap-2 overflow-x-auto pb-1">
    {chapters.map(([key, label]) => <button key={key} type="button" aria-current={active === key ? 'page' : undefined}
      onClick={() => onChange(key)} className={`shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition ${active === key
        ? 'border-caudal-electric/50 bg-caudal-electric text-slate-950' : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'}`}>
      {label}
    </button>)}
  </nav>;
}

export function SeasonMemoryCover({ context, updatedAt }) {
  return <section className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0b1220] p-8 text-center text-white">
    {context?.crest ? <img src={context.crest} alt={`Escudo de ${context.displayName || 'equipo'}`} className="mb-6 h-28 w-28 object-contain" /> : <div className="mb-6 flex h-28 w-28 items-center justify-center rounded-3xl bg-white/10 text-sm font-black text-slate-400">NEXO CLUB</div>}
    <p className="text-xs font-black uppercase tracking-[0.3em] text-caudal-electric">Memoria de temporada</p>
    <h1 className="mt-3 text-3xl font-black sm:text-4xl">{context?.displayName || 'Equipo'}</h1>
    <p className="mt-2 text-lg text-slate-300">{context?.seasonLabel || 'Temporada no seleccionada'}</p>
    <p className="mt-6 text-xs text-slate-500">Lectura actualizada {updatedAt ? new Date(updatedAt).toLocaleString('es-ES') : 'al seleccionar el contexto'}</p>
  </section>;
}

export function SeasonMemoryChapterCover({ number, title, description }) {
  return <section className="flex min-h-[260px] flex-col justify-end rounded-2xl border border-white/10 bg-gradient-to-br from-[#101d32] to-[#0b1220] p-6 text-white">
    <p className="text-sm font-black tracking-[0.22em] text-caudal-electric">{number}</p>
    <h2 className="mt-2 text-2xl font-black">{title}</h2>
    {description ? <p className="mt-2 max-w-2xl text-sm text-slate-400">{description}</p> : null}
    <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Capítulo preparado para la memoria completa</p>
  </section>;
}

export function unavailableLabel(status) {
  if (status === 'error') return 'Error de carga';
  if (status === 'partial') return 'Datos parciales';
  if (status === 'ready') return 'Datos disponibles';
  return 'Sin registros';
}
