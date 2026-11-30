import assert from 'node:assert/strict';
import { getPlayerAvatarSource } from './playerAvatarPresentation.js';

assert.equal(
  getPlayerAvatarSource({
    photoUrl: 'https://storage.example/new-photo.jpg',
    image: 'https://storage.example/old-photo.jpg',
  }),
  'https://storage.example/new-photo.jpg',
  'la fotografía global actualizada tiene prioridad sobre el alias antiguo de imagen',
);

assert.equal(
  getPlayerAvatarSource({ image: 'https://storage.example/legacy.jpg' }),
  'https://storage.example/legacy.jpg',
  'las fichas antiguas siguen mostrando su fotografía disponible',
);

console.log('player avatar presentation tests passed');
