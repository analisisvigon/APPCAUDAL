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

assert.equal(
  getPlayerAvatarSource({
    name: 'HAMMAM',
    image: 'https://storage.example/hammam-new.jpg',
    originalImage: 'https://storage.example/hammam-2026-11-14-old.jpg',
  }),
  'https://storage.example/hammam-new.jpg',
  'Plantilla muestra image vigente aunque originalImage conserve una fotografía antigua',
);

assert.equal(
  getPlayerAvatarSource({ originalImage: 'https://storage.example/historical-only.jpg' }),
  'https://storage.example/historical-only.jpg',
  'originalImage permanece como fallback para fichas y snapshots antiguos',
);

console.log('player avatar presentation tests passed');
