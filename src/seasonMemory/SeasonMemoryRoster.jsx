import React, { useMemo } from 'react';
import PlayerAvatar from '../components/player/PlayerAvatar.jsx';

const lineOrder = ['goalkeeper', 'defender', 'midfielder', 'forward', ''];
const lineLabel = { goalkeeper: 'Porteros', defender: 'Defensas', midfielder: 'Centrocampistas', forward: 'Delanteros', '': 'Sin posición' };

function card(player) {
  return <article key={player.globalPlayerId} className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-white">
    <div className="flex items-center gap-2.5"><PlayerAvatar player={player} className="h-12 w-12 shrink-0 rounded-xl" alt={player.name} /><div className="min-w-0"><h4 className="truncate text-sm font-black">{player.shirtName || player.name}</h4><p className="text-[11px] text-slate-400">{player.number ? `Dorsal ${player.number}` : 'Dorsal no indicado'}</p></div></div>
    <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px]"><div><dt className="text-slate-500">Edad</dt><dd className="font-bold text-slate-200">{player.ageYears == null ? 'No indicada' : `${player.ageYears} años`}</dd></div><div><dt className="text-slate-500">Pie</dt><dd className="font-bold text-slate-200">{player.foot || 'No indicado'}</dd></div><div className="col-span-2"><dt className="text-slate-500">Posición</dt><dd className="font-bold text-slate-200">{player.specificPositionLabel || player.positionLabel || 'Posición no indicada'}</dd></div></dl>
    {player.secondarySpecificPositions?.length ? <p className="mt-1 truncate text-[10px] text-slate-400" title={player.secondarySpecificPositions.join(', ')}>También: {player.secondarySpecificPositions.join(', ')}</p> : null}
  </article>;
}

export default function SeasonMemoryRoster({ players = [], loading = false, error = '' }) {
  const grouped = useMemo(() => lineOrder.map((key) => ({ key, label: lineLabel[key], rows: players.filter((player) => player.primaryNaturalPosition === key).sort((a, b) => String(a.specificPositionLabel || '').localeCompare(String(b.specificPositionLabel || ''), 'es') || Number(a.number || 999) - Number(b.number || 999) || a.name.localeCompare(b.name, 'es')) }))
    .filter((group) => group.rows.length), [players]);
  if (loading) return <p role="status" className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">Cargando plantilla del CTS…</p>;
  if (error) return <p role="alert" className="rounded-xl border border-red-300/20 bg-red-300/[0.06] p-4 text-sm text-red-100">No se pudo cargar la plantilla: {error}</p>;
  if (!players.length) return <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">No hay jugadores activos en este CTS.</p>;
  return <section className="season-memory-print-roster space-y-4 rounded-2xl border border-white/10 bg-[#0b1220] p-4 text-white"><div><p className="text-xs font-black uppercase tracking-[0.18em] text-caudal-electric">01 · Plantilla</p><h3 className="mt-1 text-2xl font-black">Jugadores activos · {players.length}</h3><p className="mt-1 text-xs text-slate-400">Identidad, dorsal y posición del CTS seleccionado. Sin estadísticas ni rendimiento.</p></div>{grouped.map((group) => <section key={group.key}><h4 className="mb-2 border-b border-white/10 pb-1 text-xs font-black uppercase tracking-[0.14em] text-slate-400">{group.label} · {group.rows.length}</h4><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{group.rows.map(card)}</div></section>)}</section>;
}
