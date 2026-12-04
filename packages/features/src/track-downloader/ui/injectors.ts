import { YM_SELECTORS } from '@bym/ym-bridge';
import {
  type DownloaderApiDeps,
  downloadSingleTrack,
  fetchTracksForHeaderContext,
} from '../api.ts';
import {
  extractHeaderTitle,
  extractTrackMetadataFromRow,
  isAlbumHeaderContext,
  isEligiblePlaylistHeader,
  resolveContextTrack,
  syncPlaylistButtonHeight,
} from '../dom-extract.ts';
import { startBatchDownload } from '../queue.ts';
import { showDownloadToast } from '../state.ts';
import type { TrackDownloadMeta } from '../types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CONTEXT_MENU_DL_ATTR = 'data-bym-download-menu-patched';

function createDownloadSvg(size: number, strokeWidth = 2, marginRight?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(strokeWidth));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (marginRight) {
    svg.style.marginRight = marginRight;
    svg.style.flexShrink = '0';
  }

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4');
  svg.appendChild(path);

  const poly = document.createElementNS(SVG_NS, 'polyline');
  poly.setAttribute('points', '7 10 12 15 17 10');
  svg.appendChild(poly);

  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('x1', '12');
  line.setAttribute('y1', '15');
  line.setAttribute('x2', '12');
  line.setAttribute('y2', '3');
  svg.appendChild(line);

  return svg;
}

function createSpinnerSvg(size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ym-download-spinner');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.5');

  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '12');
  circle.setAttribute('r', '10');
  circle.setAttribute('stroke-opacity', '0.25');
  svg.appendChild(circle);

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 2a10 10 0 0 1 10 10');
  path.setAttribute('stroke-linecap', 'round');
  svg.appendChild(path);

  return svg;
}

function createCheckSvg(size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const poly = document.createElementNS(SVG_NS, 'polyline');
  poly.setAttribute('points', '20 6 9 17 4 12');
  svg.appendChild(poly);

  return svg;
}

function createErrorSvg(size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', '#ff4d4d');
  svg.setAttribute('stroke-width', '2.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const l1 = document.createElementNS(SVG_NS, 'line');
  l1.setAttribute('x1', '18');
  l1.setAttribute('y1', '6');
  l1.setAttribute('x2', '6');
  l1.setAttribute('y2', '18');
  svg.appendChild(l1);

  const l2 = document.createElementNS(SVG_NS, 'line');
  l2.setAttribute('x1', '6');
  l2.setAttribute('y1', '6');
  l2.setAttribute('x2', '18');
  l2.setAttribute('y2', '18');
  svg.appendChild(l2);

  return svg;
}

function closeContextMenuSafely(contextMenu: Element): void {
  const escOpts: KeyboardEventInit = {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  };
  if (document.activeElement) {
    try {
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', escOpts));
      document.activeElement.dispatchEvent(new KeyboardEvent('keyup', escOpts));
    } catch {
      // Ignore dispatch errors
    }
  }
  document.dispatchEvent(new KeyboardEvent('keydown', escOpts));
  document.dispatchEvent(new KeyboardEvent('keyup', escOpts));
  window.dispatchEvent(new KeyboardEvent('keydown', escOpts));
  window.dispatchEvent(new KeyboardEvent('keyup', escOpts));

  const expandedBtn = document.querySelector<HTMLElement>('button[aria-expanded="true"]');
  if (expandedBtn) {
    try {
      expandedBtn.click();
    } catch {
      // Ignore toggle error
    }
  }

  window.setTimeout(() => {
    if (document.body) {
      document.body.style.pointerEvents = '';
      document.body.removeAttribute('inert');
      document.body.removeAttribute('data-floating-ui-inert');
    }
    const appRoot =
      document.getElementById('root') ?? document.querySelector<HTMLElement>('[class*="App_root"]');
    if (appRoot) {
      appRoot.style.pointerEvents = '';
      appRoot.removeAttribute('inert');
      appRoot.removeAttribute('data-floating-ui-inert');
    }

    for (const el of document.querySelectorAll(
      '[class*="Popover_backdrop"], [class*="ContextMenu_backdrop"], [class*="Overlay_root"]',
    )) {
      el.remove();
    }

    if (contextMenu.isConnected) {
      const portal = contextMenu.closest(
        '[data-floating-ui-portal], [class*="Popover_root"], [class*="Portal_root"]',
      );
      if (portal && portal !== document.body && portal !== appRoot && portal.parentElement) {
        portal.remove();
      } else {
        contextMenu.remove();
      }
    }

    for (const portal of document.querySelectorAll('[data-floating-ui-portal]')) {
      if (
        !portal.firstElementChild ||
        portal.querySelectorAll('button:not([class*="ym-"]), a:not([class*="ym-"])').length === 0
      ) {
        portal.remove();
      }
    }
  }, 50);
}

/**
 * Injects "Скачать трек" into Yandex Music's track context menu (idempotent, no `innerHTML`).
 */
export function patchTrackContextMenuWithDownload(
  contextMenu: Element,
  getCapturedTrack: () => TrackDownloadMeta | null,
  clearCapturedTrack: () => void,
  onDownloadTrack: (meta: TrackDownloadMeta) => void,
  onDownloadCurrentTrack: () => void,
): boolean {
  if (contextMenu.getAttribute(CONTEXT_MENU_DL_ATTR) === 'true') {
    return false;
  }

  const text = (contextMenu.textContent ?? '').toLowerCase();
  const isTrackMenu = text.includes('моя волна по треку');
  const hasVibeIcon = Boolean(
    contextMenu.querySelector('svg use[href*="vibe"], svg use[xlink\\:href*="vibe"]'),
  );

  if (!isTrackMenu && !hasVibeIcon) {
    return false;
  }

  contextMenu.setAttribute(CONTEXT_MENU_DL_ATTR, 'true');

  const container = contextMenu.querySelector(YM_SELECTORS.contextMenuContainer) ?? contextMenu;
  if (container.querySelector('.ym-context-menu-download-btn')) {
    return false;
  }

  const siblingButton = container.querySelector('button');
  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.setAttribute('role', 'menuitem');
  downloadBtn.setAttribute('tabindex', '-1');
  if (siblingButton) {
    downloadBtn.className = siblingButton.className;
  }
  downloadBtn.classList.add('ym-context-menu-download-btn');

  const span = document.createElement('span');
  const siblingSpan = siblingButton?.querySelector('span');
  if (siblingSpan) {
    span.className = siblingSpan.className;
  } else {
    span.style.display = 'inline-flex';
    span.style.alignItems = 'center';
  }

  span.appendChild(createDownloadSvg(16, 2, '12px'));
  span.appendChild(document.createTextNode('Скачать трек'));
  downloadBtn.appendChild(span);

  downloadBtn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const trk = resolveContextTrack(contextMenu, getCapturedTrack());
    clearCapturedTrack();
    closeContextMenuSafely(contextMenu);

    if (trk && (trk.trackId || trk.title)) {
      onDownloadTrack(trk);
    } else {
      onDownloadCurrentTrack();
    }
  });

  const buttons = Array.from(container.querySelectorAll('button'));
  const fullscreenBtn = buttons.find((b) =>
    (b.textContent ?? '').toLowerCase().includes('развернуть на весь экран'),
  );
  if (fullscreenBtn?.parentNode) {
    fullscreenBtn.parentNode.insertBefore(downloadBtn, fullscreenBtn.nextSibling);
    return true;
  }

  const vibeBtn = buttons.find((b) =>
    (b.textContent ?? '').toLowerCase().includes('моя волна по треку'),
  );
  if (vibeBtn?.parentNode) {
    vibeBtn.parentNode.insertBefore(downloadBtn, vibeBtn.nextSibling);
    return true;
  }

  container.appendChild(downloadBtn);
  return true;
}

/**
 * Injects a download icon button into every rendered track row strictly to the left of the Like button.
 */
export function injectTrackRowDownloadButtons(deps: DownloaderApiDeps): void {
  const rows = document.querySelectorAll(YM_SELECTORS.trackRow);
  if (rows.length === 0) return;

  for (const row of rows) {
    const controls = row.querySelector(YM_SELECTORS.trackRowControls);
    if (!controls) continue;

    let likeTarget: Node | null = null;
    const likeBtn = controls.querySelector(YM_SELECTORS.trackRowLikeButton);
    if (likeBtn) {
      let curr: Node | null = likeBtn;
      while (curr && curr.parentNode !== controls) {
        curr = curr.parentNode;
      }
      likeTarget = curr ?? likeBtn;
    }
    if (!likeTarget) {
      const likeWrapper = controls.querySelector(YM_SELECTORS.trackRowLikeWrapper);
      if (likeWrapper) {
        let curr: Node | null = likeWrapper;
        while (curr && curr.parentNode !== controls) {
          curr = curr.parentNode;
        }
        likeTarget = curr ?? likeWrapper;
      }
    }

    const existing = row.querySelector<HTMLButtonElement>('.ym-track-row-download-btn');
    if (existing) {
      if (likeTarget && existing.nextSibling !== likeTarget && existing !== likeTarget) {
        controls.insertBefore(existing, likeTarget);
      }
      continue;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ym-track-row-download-btn';
    btn.setAttribute('aria-label', 'Скачать трек');
    btn.setAttribute('title', 'Скачать трек');
    btn.appendChild(createDownloadSvg(17, 2.2));

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      event.preventDefault();

      const meta = extractTrackMetadataFromRow(row);
      if (!meta || (!meta.trackId && !meta.title)) {
        showDownloadToast('Не удалось определить ID трека', 'error');
        return;
      }

      btn.classList.remove('ym-row-dl-success', 'ym-row-dl-error');
      btn.classList.add('ym-row-dl-loading');
      btn.replaceChildren(createSpinnerSvg(17));
      showDownloadToast(`Скачивание: ${meta.artist} - ${meta.title}...`, 'info');

      void downloadSingleTrack(meta, deps)
        .then((res) => {
          btn.classList.remove('ym-row-dl-loading');
          btn.classList.add('ym-row-dl-success');
          btn.replaceChildren(createCheckSvg(17));
          showDownloadToast(
            `Сохранено: ${res.fileName || `${meta.artist} - ${meta.title}`}`,
            'success',
          );
          window.setTimeout(() => {
            btn.classList.remove('ym-row-dl-success');
            btn.replaceChildren(createDownloadSvg(17, 2.2));
          }, 3_000);
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          btn.classList.remove('ym-row-dl-loading');
          btn.classList.add('ym-row-dl-error');
          btn.replaceChildren(createErrorSvg(17));
          showDownloadToast(`Ошибка скачивания: ${message}`, 'error');
          window.setTimeout(() => {
            btn.classList.remove('ym-row-dl-error');
            btn.replaceChildren(createDownloadSvg(17, 2.2));
          }, 3_000);
        });
    });

    if (likeTarget) {
      controls.insertBefore(btn, likeTarget);
    } else {
      const contextMenuWrap = controls.querySelector(YM_SELECTORS.trackRowContextMenuWrapper);
      if (contextMenuWrap && contextMenuWrap.parentNode === controls) {
        controls.insertBefore(btn, contextMenuWrap);
      } else {
        controls.insertBefore(btn, controls.firstChild);
      }
    }
  }
}

/**
 * Injects the batch download button ("Скачать альбом / плейлист" or "Скачать в ZIP")
 * into eligible playlist, album, and "Мне нравится" headers.
 */
export function injectPlaylistHeaderDownloadButtons(deps: DownloaderApiDeps): void {
  // Remove stale buttons from headers that are no longer eligible after SPA navigation
  const allExisting = document.querySelectorAll<HTMLElement>('.ym-playlist-download-btn');
  for (const btn of allExisting) {
    const header = btn.closest(YM_SELECTORS.entityHeader) ?? btn.parentElement;
    if (!header || !isEligiblePlaylistHeader(header)) {
      btn.remove();
    }
  }

  const rawHeaders = Array.from(document.querySelectorAll(YM_SELECTORS.entityHeader));
  if (rawHeaders.length === 0) return;

  // Keep only outermost headers so nested header nodes don't receive duplicate buttons
  const headers = rawHeaders.filter(
    (el, idx) => !rawHeaders.some((other, otherIdx) => idx !== otherIdx && other.contains(el)),
  );

  const isDesktop = deps.platform.kind === 'electron';

  for (const header of headers) {
    if (!isEligiblePlaylistHeader(header)) {
      header.querySelector('.ym-playlist-download-btn')?.remove();
      continue;
    }

    const existingBtn = header.querySelector<HTMLElement>('.ym-playlist-download-btn');
    if (existingBtn) {
      syncPlaylistButtonHeight(existingBtn, header);
      continue;
    }

    const isAlbum = isAlbumHeaderContext(header);
    const { title: titleText, contextHref } = extractHeaderTitle(header, isAlbum);

    const buttonLabel = isDesktop
      ? isAlbum
        ? 'Скачать альбом'
        : 'Скачать плейлист'
      : 'Скачать в ZIP';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ym-playlist-download-btn';
    btn.setAttribute(
      'aria-label',
      isDesktop
        ? isAlbum
          ? `Скачать альбом "${titleText}"`
          : `Скачать плейлист "${titleText}"`
        : isAlbum
          ? `Скачать альбом "${titleText}" в ZIP-архиве`
          : `Скачать плейлист "${titleText}" в ZIP-архиве`,
    );
    btn.setAttribute(
      'title',
      isDesktop
        ? isAlbum
          ? `Скачать все треки альбома "${titleText}" в отдельную папку`
          : `Скачать все треки плейлиста "${titleText}" в отдельную папку`
        : isAlbum
          ? `Скачать все треки альбома "${titleText}" в ZIP`
          : `Скачать все треки плейлиста "${titleText}" в ZIP`,
    );

    const labelSpan = document.createElement('span');
    labelSpan.textContent = buttonLabel;
    btn.appendChild(createDownloadSvg(16, 2));
    btn.appendChild(labelSpan);

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      event.preventDefault();

      const resolvedHref = contextHref ?? (window.location.pathname || window.location.href);
      btn.style.opacity = '0.7';
      btn.style.pointerEvents = 'none';

      showDownloadToast(`Получаем список треков для "${titleText}"...`, 'info');
      void fetchTracksForHeaderContext(resolvedHref, header, deps)
        .then((tracks) => {
          if (tracks.length === 0) {
            showDownloadToast(
              `Не удалось загрузить список треков этого ${isAlbum ? 'альбома' : 'плейлиста'}`,
              'error',
            );
            return;
          }
          void startBatchDownload(titleText, tracks, deps);
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          showDownloadToast(`Ошибка получения треков: ${message}`, 'error');
        })
        .finally(() => {
          btn.style.opacity = '1';
          btn.style.pointerEvents = 'auto';
        });
    });

    const playBtn = header.querySelector(YM_SELECTORS.entityHeaderPlayButton);
    let controlsContainer: Element | null = playBtn?.parentElement ?? null;
    if (!controlsContainer) {
      controlsContainer = header.querySelector(YM_SELECTORS.entityHeaderControls);
    }

    const titleContainer = header.querySelector(YM_SELECTORS.entityHeaderTitleContainer);

    if (controlsContainer) {
      if (playBtn && playBtn.parentElement === controlsContainer) {
        controlsContainer.insertBefore(btn, playBtn.nextSibling);
      } else {
        controlsContainer.insertBefore(btn, controlsContainer.firstChild);
      }
    } else if (titleContainer) {
      titleContainer.appendChild(btn);
    } else {
      header.appendChild(btn);
    }

    syncPlaylistButtonHeight(btn, header);
  }
}

export function syncAllPlaylistButtonHeights(): void {
  const buttons = document.querySelectorAll<HTMLElement>('.ym-playlist-download-btn');
  for (const btn of buttons) {
    const header = btn.closest(YM_SELECTORS.entityHeader) ?? btn.parentElement;
    if (header) {
      syncPlaylistButtonHeight(btn, header);
    }
  }
}

export function removeAllInjectedDownloadButtons(): void {
  for (const el of document.querySelectorAll(
    '.ym-track-row-download-btn, .ym-playlist-download-btn, .ym-context-menu-download-btn',
  )) {
    el.remove();
  }
}
