import assert from 'node:assert/strict';
import { DEFAULT_BUTTON_BOARDS, normalizeButtonBoards } from './buttonBoards.js';

const boards = normalizeButtonBoards(DEFAULT_BUTTON_BOARDS);
assert.equal(boards.length, 1);
assert.equal(boards[0].buttons.find((button) => button.name === 'Inicio').behavior, 'label');
assert.ok(boards[0].groups[0].buttonIds.length >= 4);
assert.equal(normalizeButtonBoards([])[0].id, 'board-default');
console.log('buttonBoards.test.js: ok');
