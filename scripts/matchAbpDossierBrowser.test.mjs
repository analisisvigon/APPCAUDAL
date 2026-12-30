import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolve } from 'node:path';
import { createServer as createViteServer } from 'vite';

const browser = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(browser, 'Se necesita Chrome o Edge para validar el PDF real');
const output = await mkdtemp(join(tmpdir(), 'nexo-match-abp-dossier-'));
const artifactDirectory = resolve('local-exports/match-abp-dossier-qa');
await mkdir(artifactDirectory, { recursive: true });
const vite = await createViteServer({ configFile: false, esbuild: { jsx: 'automatic' }, appType: 'custom', server: { middlewareMode: true }, plugins: [{
  name: 'synthetic-supabase', enforce: 'pre',
  resolveId(source) { if (source.endsWith('/lib/supabase')) return '\0synthetic-supabase'; },
  load(id) { if (id === '\0synthetic-supabase') return `export const supabase = { from(table) { const query = { filters: [], select() { return this }, eq(key, value) { this.filters.push(row => row[key] === value); return this }, in(key, values) { this.filters.push(row => values.includes(row[key])); return this }, order() { return this }, maybeSingle() { return Promise.resolve({ data: null, error: null }) }, single() { return Promise.resolve({ data: null, error: null }) }, then(resolve) { const rows = (window.__fixtureRows?.[table] || []).filter(row => this.filters.every(check => check(row))); return Promise.resolve({ data: rows, error: null }).then(resolve) } }; return query } };`; },
}] });
const server = createHttpServer((req, res) => {
  if (req.url === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="/scripts/matchAbpDossierFixture.jsx"></script>'); return; }
  vite.middlewares(req, res, () => { res.statusCode = 404; res.end('Not found'); });
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const chrome = spawn(browser, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + output, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let ws;
try {
  let port;
  for (let i = 0; i < 100; i++) { try { port = (await readFile(join(output, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); } }
  assert.ok(port, 'El navegador debe arrancar');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  ws = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  let id = 0; const pending = new Map();
  const browserErrors = [];
  ws.addEventListener('message', event => { const message = JSON.parse(event.data); if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); } });
  ws.addEventListener('message', event => { const message = JSON.parse(event.data); if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') browserErrors.push(message.params.args.map(arg => arg.value || arg.description).join(' ')); });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const key = ++id; pending.set(key, message => message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result)); ws.send(JSON.stringify({ id: key, method, params })); });
  const evaluate = async expression => { const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; i < 150 && !await evaluate('document.querySelectorAll("[draggable=true]").length >= 8'); i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(await evaluate('document.querySelectorAll("[draggable=true]").length >= 8'), true, 'La interfaz del dossier se monta');
  await evaluate(`(() => { for (const card of document.querySelectorAll('[draggable=true]')) { const label = card.querySelector('p.truncate')?.textContent?.trim(); const input = card.querySelector('input[type=checkbox]'); if (input && input.checked && !['Lanzadores','ABP ofensiva','ABP defensiva'].includes(label)) input.click(); } })()`);
  await new Promise(resolve => setTimeout(resolve, 100));
  const run = async (label, expectedIds, expectedPages) => {
    await evaluate(`(() => { window.__printCalled = false; [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Imprimir PDF').click(); })()`);
    for (let i = 0; i < 50 && !await evaluate('window.__printCalled'); i++) await new Promise(resolve => setTimeout(resolve, 100));
    const printed = await evaluate('window.__printCalled');
    if (!printed) console.log('DIAGNOSTIC', { errors: browserErrors, dom: await evaluate(`(() => ({ text: document.body.textContent.slice(-1300), portal: !!document.querySelector('.print-dossier-portal'), cards: [...document.querySelectorAll('[draggable=true]')].map(card => [card.querySelector('p.truncate')?.textContent, card.querySelector('input[type=checkbox]')?.checked]), pages: document.querySelectorAll('.lineup-print-sheet').length }))()`) });
    assert.equal(printed, true, `${label}: el botón general llega a window.print`);
    const state = await evaluate(`(() => ({ count: document.querySelector('.print-hidden')?.textContent.match(/3 bloques activos · (\\d+) hojas/)?.[1], ids: [...document.querySelectorAll('body > .print-dossier-portal [data-play-id]')].map(node => node.dataset.playId), sheets: document.querySelectorAll('body > .print-dossier-portal .lineup-print-sheet').length, takers: Boolean(document.querySelector('body > .print-dossier-portal .set-piece-print-sheet')) }))()`);
    assert.deepEqual(state.ids.sort(), expectedIds.sort(), `${label}: las jugadas están realmente montadas en el documento`);
    assert.equal(state.sheets, expectedPages, `${label}: contador y hojas renderizadas coinciden`);
    assert.equal(Number(state.count), expectedPages, `${label}: el contador visible coincide`);
    assert.equal(state.takers, true, `${label}: los lanzadores se incluyen`);
    const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false });
    const bytes = Buffer.from(pdf.data, 'base64');
    assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
    const pages = (bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
    assert.equal(pages, expectedPages, `${label}: número real de páginas PDF`);
    await writeFile(join(artifactDirectory, `${label}.pdf`), bytes);
    return { label, pages, state };
  };
  const compact = await run('compact', ['off-left','off-right','def-left','def-right'], 3);
  await evaluate(`(() => { const card = [...document.querySelectorAll('[draggable=true]')].find(card => card.querySelector('p.truncate')?.textContent === 'ABP ofensiva'); card.querySelector('button').click(); })()`);
  for (let i = 0; i < 50 && !await evaluate("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Seleccionadas')"); i++) await new Promise(resolve => setTimeout(resolve, 100));
  await evaluate(`(() => { [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Seleccionadas').click(); })()`);
  await new Promise(resolve => setTimeout(resolve, 100));
  await evaluate(`(() => { [...document.querySelectorAll('label')].find(label => label.textContent.includes('OFENSIVA DERECHA') && label.querySelector('input[type=checkbox]')).querySelector('input').click(); })()`);
  await new Promise(resolve => setTimeout(resolve, 100));
  const custom = await run('selected', ['off-left','def-left','def-right'], 4);
  await evaluate(`(() => { [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Una jugada por hoja').click(); })()`);
  await new Promise(resolve => setTimeout(resolve, 100));
  const individual = await run('one-per-page', ['off-left','off-right','def-left','def-right'], 5);
  console.log(JSON.stringify({ output: artifactDirectory, compact, custom, individual }));
} finally {
  ws?.close(); chrome.kill(); await new Promise(resolve => server.close(resolve)); await vite.close();
}
