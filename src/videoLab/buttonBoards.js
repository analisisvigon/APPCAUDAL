const clean = (value) => String(value || '').trim();
const uid = () => globalThis.crypto?.randomUUID?.() || `button-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const DEFAULT_BUTTON_BOARDS = [{
  id: 'board-default', name: 'Botonera táctica', groups: [{ id: 'group-main', name: 'Fases', buttonIds: ['btn-start', 'btn-create', 'btn-finish', 'btn-press'] }],
  buttons: [
    { id: 'btn-start', name: 'Inicio', color: '#38bdf8', shortcut: '', behavior: 'label' },
    { id: 'btn-create', name: 'Creación', color: '#4ade80', shortcut: '', behavior: 'label' },
    { id: 'btn-finish', name: 'Finalización', color: '#facc15', shortcut: '', behavior: 'label' },
    { id: 'btn-press', name: 'Presión', color: '#fb7185', shortcut: '', behavior: 'label' },
  ],
}];

export function normalizeButtonBoards(value) {
  const boards = Array.isArray(value) && value.length ? value : DEFAULT_BUTTON_BOARDS;
  return boards.map((board) => ({
    id: clean(board.id) || uid(), name: clean(board.name) || 'Botonera',
    buttons: (Array.isArray(board.buttons) ? board.buttons : []).map((button) => ({
      id: clean(button.id) || uid(), name: clean(button.name) || 'Etiqueta', color: button.color || '#38bdf8',
      shortcut: clean(button.shortcut).slice(0, 1), behavior: button.behavior === 'auto' ? 'auto' : 'label',
    })),
    groups: (Array.isArray(board.groups) ? board.groups : []).map((group) => ({
      id: clean(group.id) || uid(), name: clean(group.name) || 'Grupo', buttonIds: Array.isArray(group.buttonIds) ? group.buttonIds : [],
    })),
  }));
}

export const createBoardButton = (overrides = {}) => ({ id: uid(), name: 'Nuevo botón', color: '#38bdf8', shortcut: '', behavior: 'label', ...overrides });
export const createBoardGroup = (overrides = {}) => ({ id: uid(), name: 'Nuevo grupo', buttonIds: [], ...overrides });
