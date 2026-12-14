import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { PlannedSessionPrintPages } from '../components/training/PlannedSessionPrint.jsx';
import { planPlannedSessionPrintSheets } from '../utils/plannedSessionSheetPages.js';
import { assertPlannedSessionPrintFits } from '../utils/plannedSessionPrintLayout.js';

const LANDSCAPE_WIDTH_MM = 297;
const LANDSCAPE_HEIGHT_MM = 210;
const GLOBAL_FOOTER_MM = 4;

const frame = () => new Promise((resolve) => {
  if (typeof window !== 'undefined' && window.requestAnimationFrame) window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
  else setTimeout(resolve, 0);
});

export const seasonMemoryTrainingSelectedContext = (context) => ({
  team_id: context?.teamId,
  team_name: context?.teamName || context?.displayName,
  label: context?.seasonLabel || '',
});

export function seasonMemoryTrainingCardPageCount(session) {
  return Math.max(1, planPlannedSessionPrintSheets(session?.editor?.slots || []).length);
}

export function seasonMemoryTrainingCards(sessions = []) {
  return sessions.map((session) => ({ id: session.id, pageCount: seasonMemoryTrainingCardPageCount(session) }));
}

async function waitForImages(container) {
  if (document.fonts?.ready) await document.fonts.ready;
  const images = [...container.querySelectorAll('img')];
  await Promise.all(images.map((image) => image.decode?.().catch(() => undefined) || Promise.resolve()));
  const broken = images.filter((image) => image.src && image.complete && image.naturalWidth === 0);
  if (broken.length) throw new Error('No se pudieron cargar todos los recursos gráficos de una ficha de Sesiones.');
}

// Check snapshot references in the same CORS mode used by the PDF rasterizer.
// A failed original is rendered through the shared card's unavailable state.
export async function loadMemoryLibraryArtwork(libraryTaskImages, canCapture) {
  return Object.fromEntries(await Promise.all(Object.entries(libraryTaskImages || {}).map(async ([itemId, images]) =>
    [itemId, await Promise.all(images.map(async image => {
      if (!image.signedUrl || await canCapture(image.signedUrl)) return image;
      return { ...image, signedUrl: '', unavailable: true };
    }))])));
}

async function canCaptureLibraryImage(url) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  try { await image.decode(); return image.naturalWidth > 0; }
  catch { return false; }
}

function addLinks(pdf, sheet, renderBox) {
  const bounds = sheet.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  sheet.querySelectorAll('a[href]').forEach((anchor) => {
    const rect = anchor.getBoundingClientRect();
    const x = renderBox.x + (rect.left - bounds.left) / bounds.width * renderBox.width;
    const y = renderBox.y + (rect.top - bounds.top) / bounds.height * renderBox.height;
    const width = rect.width / bounds.width * renderBox.width;
    const height = rect.height / bounds.height * renderBox.height;
    if (width > 0 && height > 0 && /^https:\/\//i.test(anchor.href)) pdf.link(x, y, width, height, { url: anchor.href });
  });
}

function assertRenderedSessionIdentity(documentNode, session) {
  const expectedId = session.editor?.id || session.id;
  const expectedDate = session.editor?.session_date || session.memoryMeta?.session_date || '';
  const expectedNumber = session.editor?.session_number ?? session.memoryMeta?.session_number;
  if (!documentNode || documentNode.dataset.sessionId !== String(expectedId || '')
    || documentNode.dataset.sessionDate !== String(expectedDate || '')
    || (expectedNumber != null && documentNode.dataset.sessionNumber !== String(expectedNumber))) {
    throw new Error(`La ficha renderizada no corresponde a la sesión ${session.id} (identidad, fecha o número discrepantes).`);
  }
  const visibleText = documentNode.textContent || '';
  if (expectedDate && !visibleText.includes(expectedDate)) {
    throw new Error(`La ficha renderizada de la sesión ${session.id} no contiene su fecha esperada.`);
  }
  const expectedMinutes = session.memoryMeta?.minutes;
  if (expectedMinutes != null && !visibleText.includes(`${expectedMinutes} min`)) {
    throw new Error(`La ficha renderizada de la sesión ${session.id} no contiene su duración esperada.`);
  }
}

/**
 * Fills the landscape pages reserved by seasonMemoryComposer with the same
 * React print cards used by Sesiones. The DOM is temporary and is never used
 * as a second persistence or rendering model.
 */
export async function fillSeasonMemoryTrainingPages({ pdf, sessions = [], context, pageMap, leagueLogoUrl = '', signal, beforeDownload, onProgress }) {
  if (!sessions.length) { if (beforeDownload) await beforeDownload(); return pdf; }
  if (typeof document === 'undefined') throw new Error('La exportación de fichas requiere un navegador.');
  if (!pageMap?.get) throw new Error('No se pudo determinar la paginación real de las sesiones.');
  const html2canvasModule = await import('html2canvas');
  const html2canvas = html2canvasModule.default || html2canvasModule;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:297mm;background:#fff;visibility:visible;pointer-events:none;z-index:-1;';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    for (let sessionIndex = 0; sessionIndex < sessions.length; sessionIndex += 1) {
      const session = sessions[sessionIndex];
      onProgress?.({ phase: 'training', label: `Generando sesión ${sessionIndex + 1} de ${sessions.length}`, current: sessionIndex, total: sessions.length });
      if (signal?.aborted) throw new Error('La exportación de sesiones se canceló.');
      const libraryTaskImages = await loadMemoryLibraryArtwork(session.libraryTaskImages, canCaptureLibraryImage);
      if (signal?.aborted) throw new Error('La exportación de sesiones se canceló.');
      const pages = planPlannedSessionPrintSheets(session.editor?.slots || []);
      flushSync(() => root.render(createElement(PlannedSessionPrintPages, {
        ...session,
        libraryTaskImages,
        key: session.id,
        selected: seasonMemoryTrainingSelectedContext(context),
        leagueLogoUrl,
        pages,
        pitchAppearance: 'green',
      })));
      await frame();
      await waitForImages(host);
      // Apply the same compact fallback and hard overflow guard used by the
      // ordinary Sesiones exporter. A memory export must never hide content.
      assertPlannedSessionPrintFits(host);
      const documents = [...host.querySelectorAll('.planned-print-pages')];
      if (documents.length !== 1) throw new Error(`La captura de la sesión ${session.id} dejó nodos de otra sesión en pantalla.`);
      assertRenderedSessionIdentity(documents[0], session);
      const sheets = [...documents[0].querySelectorAll(':scope > .planned-print-sheet')];
      if (sheets.length !== pages.length) throw new Error(`La ficha de la sesión ${session.id} no pudo representar todas sus páginas.`);
      const firstPage = pageMap.get(session.id);
      if (!Number.isInteger(firstPage)) throw new Error(`No se pudo localizar la sesión ${session.id} dentro del PDF.`);
      for (let index = 0; index < sheets.length; index += 1) {
        if (signal?.aborted) throw new Error('La exportación de sesiones se canceló.');
        const sheet = sheets[index];
        const canvas = await html2canvas(sheet, { scale: 1.5, backgroundColor: '#ffffff', useCORS: true, logging: false, foreignObjectRendering: false });
        pdf.setPage(firstPage + index);
        // Reserve a physical footer strip for the global page number. The
        // complete card is scaled uniformly into the remaining A4 area so
        // its proportions and link coordinates remain exact.
        const renderHeight = LANDSCAPE_HEIGHT_MM - GLOBAL_FOOTER_MM;
        const renderWidth = LANDSCAPE_WIDTH_MM * renderHeight / LANDSCAPE_HEIGHT_MM;
        const renderBox = { x: (LANDSCAPE_WIDTH_MM - renderWidth) / 2, y: 0, width: renderWidth, height: renderHeight };
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', renderBox.x, renderBox.y, renderBox.width, renderBox.height, undefined, 'FAST');
        addLinks(pdf, sheet, renderBox);
      }
      onProgress?.({ phase: 'training', label: `Generando sesión ${sessionIndex + 1} de ${sessions.length}`, current: sessionIndex + 1, total: sessions.length });
    }
  } finally {
    root.unmount();
    host.remove();
  }
  if (beforeDownload) await beforeDownload();
  return pdf;
}

