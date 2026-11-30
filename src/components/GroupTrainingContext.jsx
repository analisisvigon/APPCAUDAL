import React, { useEffect, useState } from 'react';
import { loadPlannedContexts } from '../data/plannedSessionsStore.js';
import GroupTrainingAnalysis from './GroupTrainingAnalysis.jsx';

export function chooseTrainingContext(rows, preferred, stored) {
  return rows.find(row => row.id === preferred) || rows.find(row => row.id === stored)
    || rows.find(row => row.is_active) || rows[0] || null;
}

export default function GroupTrainingContext({ client, membership, userId, preferredContextId = '' }) {
  const [state, setState] = useState({ status: 'loading', rows: [], selected: '' });
  const clubId = membership?.club_id || '';
  const storageKey = clubId && userId ? `appcaudal-planned-cts:${clubId}:${userId}` : '';
  const scope = `${clubId}:${userId}:${preferredContextId}`;
  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', rows: [], selected: '' });
    loadPlannedContexts(client, clubId).then(rows => {
      if (cancelled) return;
      let stored = '';
      try { stored = storageKey ? window.localStorage.getItem(storageKey) || '' : ''; } catch { /* Optional preference. */ }
      setState({ status: 'ready', rows, selected: chooseTrainingContext(rows, preferredContextId, stored)?.id || '', scope });
    }).catch(error => {
      if (!cancelled) setState({ status: 'error', rows: [], selected: '', scope, message: error.message || 'No se pudo cargar el contexto autorizado.' });
    });
    return () => { cancelled = true; };
  }, [client, clubId, preferredContextId, storageKey, scope]);
  if (state.scope !== scope || state.status === 'loading') return <p role="status">Cargando equipo y temporada…</p>;
  if (state.status === 'error') return <p role="alert" className="text-red-200">{state.message}</p>;
  const selected = state.rows.find(row => row.id === state.selected);
  if (!selected) return <p>No hay equipos y temporadas autorizados para consultar entrenamientos.</p>;
  return <div className="space-y-5">
    <label className="grid gap-2 text-sm">Equipo y temporada
      <select className="min-h-11 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-white" value={selected.id} onChange={event => {
        const id = event.target.value;
        if (!state.rows.some(row => row.id === id)) return;
        setState(current => ({ ...current, selected: id }));
        try { if (storageKey) window.localStorage.setItem(storageKey, id); } catch { /* Optional preference. */ }
      }}>
        {state.rows.map(row => <option key={row.id} value={row.id}>{row.team_name} · {row.label}{row.status === 'closed' ? ' · Cerrada' : ''}</option>)}
      </select>
    </label>
    <GroupTrainingAnalysis key={selected.id} client={client} context={{ id: selected.id, teamName: selected.team_name, seasonLabel: selected.label }} />
  </div>;
}
