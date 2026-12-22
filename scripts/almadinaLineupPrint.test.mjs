import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { getFormationCoordinatesForSavedLineup } from '../src/utils/formationSlotCoordinates.js';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(chrome);
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { disabled: true }, server: { middlewareMode: true }, logLevel: 'error' });
let markup;
try {
  const { default: Sheet } = await vite.ssrLoadModule('/src/components/print/LineupPrintSheet.jsx');
  const starters = Array.from({ length: 11 }, (_, i) => ({ id: String(i + 1), number: i === 9 ? 19 : i + 1, name: 'Jugador ' + (i + 1), position: i === 0 ? 'Portero' : '', isCaptain: i === 9 }));
  const props = { starters, bench: [{ id: '12', number: 12, name: 'Suplente' }], coordinates: getFormationCoordinatesForSavedLineup('4-4-2'),
    match: { isHome: true, homeTeam: 'Al-Madina SC Sub-23', opponent: 'Equipo demo', date: '2026-12-22' } };
  const render = overrides => renderToStaticMarkup(React.createElement(Sheet, { ...props, ...overrides }));
  markup = render({});
  assert.match(markup, /Primera \/ blanquinegra/);
  assert.equal((markup.match(/data-shirt-design="almadina-home"/g) || []).length, 10);
  assert.equal((markup.match(/class="shirt-sleeve-panel"/g) || []).length, 1, 'el portero conserva el diseño anterior');
  assert.match(markup, /print-captain-badge/);
  assert.match(markup, /print-shirt-number">19</);
  assert.doesNotMatch(render({ kit: 'away' }), /data-shirt-design="almadina-home"/);
  assert.doesNotMatch(render({ match: { ...props.match, homeTeam: 'Otro club' } }), /data-shirt-design="almadina-home"/);
} finally { await vite.close(); }
const dir = mkdtempSync(path.join(tmpdir(), 'almadina-print-'));
const artifacts = path.resolve('artifacts/almadina-lineup-print');
mkdirSync(artifacts, { recursive: true });
const css = readFileSync('src/styles/print.css', 'utf8');
for (const [mode, filter] of [['color','none'],['blanco-negro','grayscale(1)']]) {
  const html = path.join(dir, mode + '.html');
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>${css}\n*{box-sizing:border-box}body{margin:0;filter:${filter}}@page{size:A4;margin:0}</style>${markup}`);
  const args = ['--headless=new','--disable-gpu','--no-sandbox','--disable-extensions','--no-pdf-header-footer'];
  const run = extra => execFileSync(chrome, [...args,...extra,pathToFileURL(html).href], { windowsHide:true, timeout:40000,stdio:'ignore' });
  const png = path.join(artifacts, mode+'.png'), pdf = path.join(artifacts,mode+'.pdf');
  run(['--window-size=850,1180',`--screenshot=${png}`]);
  run([`--print-to-pdf=${pdf}`]);
  assert.equal(readFileSync(pdf).subarray(0,4).toString(),'%PDF');
}
console.log('Al-Madina lineup: 10 striped outfield shirts, goalkeeper/other club/away unchanged; color and grayscale preview and PDF.');
