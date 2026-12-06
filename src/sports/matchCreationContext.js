import { SportsContextCoordinator, verifySelectableSportsContext } from './authorizedContext.js';
import { assertCtsCreate } from './ctsSportsData.js';

export function chooseMatchCreateCtsId(contexts, selectedCtsId, calendarCtsId, currentId) {
  const available = Array.isArray(contexts) ? contexts : [];
  const has = (id) => available.some((context) => context.id === id);
  if (selectedCtsId) return has(selectedCtsId) ? selectedCtsId : '';
  if (has(currentId)) return currentId;
  if (calendarCtsId) return has(calendarCtsId) ? calendarCtsId : '';
  return available.length === 1 ? available[0].id : '';
}

export async function authorizeMatchCreation(client, requestedCtsId, clubId, selectedCtsId = '') {
  if (!requestedCtsId || !clubId || (selectedCtsId && selectedCtsId !== requestedCtsId)) {
    throw new Error('Selecciona un equipo y temporada abiertos y autorizados antes de crear el partido.');
  }
  const context = await verifySelectableSportsContext(client, requestedCtsId);
  if (context.clubId !== clubId || context.seasonStatus !== 'open') {
    throw new Error('El equipo o temporada seleccionado ya no permite crear partidos.');
  }
  const coordinator = new SportsContextCoordinator();
  return assertCtsCreate(client, coordinator, coordinator.change(context));
}
