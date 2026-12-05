import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./SeasonMemoryNavigation.jsx', import.meta.url), 'utf8');
assert.match(source, /function LegacySeasonMemoryHeader/);
assert.match(source, /customExportDisabled = true/);
assert.match(source, /export function SeasonMemoryHeader/);
assert.match(source, /Exportaci[\u00f3\u00c3]n personalizada/);
console.log('seasonMemoryNavigation: custom export guard is defined and render path is present');
