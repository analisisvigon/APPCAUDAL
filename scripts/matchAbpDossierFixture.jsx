import React from 'react';
import { createRoot } from 'react-dom/client';
import MatchPrintTab from '../src/components/print/MatchPrintTab.jsx';
import '../src/index.css';
import '../src/styles/print.css';

window.__fixtureRows = {
  match_set_piece_takers: [{ tipo: 'faltas_laterales', orden: 1, nombre_manual: 'Lanzador sintético' }],
  match_set_piece_diagrams: [
    { id: 'off-left', tipo: 'falta_lateral_ofensiva', orden: 1, titulo: 'OFENSIVA IZQUIERDA', elements: [{ id: 'own-1', type: 'player', x: 25, y: 32, label: '7', roles: ['Lanzador'], note: 'Centro al segundo palo' }, { id: 'ball-1', type: 'ball', x: 7, y: 50 }] },
    { id: 'off-right', tipo: 'falta_lateral_ofensiva', orden: 2, titulo: 'OFENSIVA DERECHA', elements: [{ id: 'own-2', type: 'player', x: 75, y: 32, label: '9', roles: ['Rematador'], note: 'Atacar área' }, { id: 'ball-2', type: 'ball', x: 93, y: 50 }] },
    { id: 'def-left', tipo: 'falta_lateral_defensiva', orden: 1, titulo: 'DEFENSIVA IZQUIERDA', elements: [{ id: 'own-3', type: 'player', x: 25, y: 32, label: '5', roles: ['Marca individual'], note: 'Vigilar rival' }, { id: 'ball-3', type: 'ball', x: 7, y: 50 }] },
    { id: 'def-right', tipo: 'falta_lateral_defensiva', orden: 2, titulo: 'DEFENSIVA DERECHA', elements: [{ id: 'own-4', type: 'player', x: 75, y: 32, label: '4', roles: ['Zona 1'], note: 'Cerrar segundo palo' }, { id: 'ball-4', type: 'ball', x: 93, y: 50 }] },
  ],
};
for (const table of ['match_set_piece_takers', 'match_set_piece_diagrams']) {
  window.__fixtureRows[table] = window.__fixtureRows[table].map((row) => ({ ...row, partido_id: 'synthetic-match' }));
}
window.__printCalled = false;
window.print = () => { window.__printCalled = true; };
createRoot(document.getElementById('root')).render(<MatchPrintTab match={{ id: 'synthetic-match', isHome: true, opponent: 'Rival sintético', date: '2026-12-30' }} />);
