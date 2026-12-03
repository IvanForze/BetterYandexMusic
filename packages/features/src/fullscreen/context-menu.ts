import { toggleNativeFullscreen } from '@bym/ym-bridge';

const CONTEXT_MENU_PATCHED_ATTR = 'data-bym-context-menu-patched';
const SVG_NS = 'http://www.w3.org/2000/svg';

function createExpandIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.style.marginRight = '12px';
  svg.style.flexShrink = '0';

  const paths = ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'];
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }

  return svg;
}

function dismissContextMenu(contextMenu: Element): void {
  const escOpts: KeyboardEventInit = {
    key: 'Escape',
    code: 'Escape',
    bubbles: true,
    cancelable: true,
  };
  document.dispatchEvent(new KeyboardEvent('keydown', escOpts));
  document.dispatchEvent(new KeyboardEvent('keyup', escOpts));
  window.dispatchEvent(new KeyboardEvent('keydown', escOpts));

  window.setTimeout(() => {
    if (document.body) document.body.style.pointerEvents = '';
    const root = document.getElementById('root');
    if (root) root.style.pointerEvents = '';
    for (const el of document.querySelectorAll('[inert]')) {
      el.removeAttribute('inert');
    }
    for (const el of document.querySelectorAll('[data-floating-ui-inert]')) {
      el.removeAttribute('data-floating-ui-inert');
    }
    const portal = contextMenu.closest(
      '[data-floating-ui-portal], [class*="Popover_root"], [class*="Portal_root"]',
    );
    if (portal && portal !== document.body && portal !== root) {
      portal.remove();
    } else if (contextMenu.isConnected) {
      contextMenu.remove();
    }
  }, 50);
}

/**
 * Adds a "Развернуть на весь экран" option to Yandex Music's track context menu.
 * Idempotent per menu instance; builds DOM safely without `innerHTML`.
 */
export function patchTrackContextMenu(contextMenu: Element): boolean {
  if (contextMenu.getAttribute(CONTEXT_MENU_PATCHED_ATTR) === 'true') {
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

  contextMenu.setAttribute(CONTEXT_MENU_PATCHED_ATTR, 'true');

  const container =
    contextMenu.querySelector('[class*="ContextMenu_menu"], [class*="ContextMenu_list"]') ??
    contextMenu;
  const siblingButton = container.querySelector('button');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('role', 'menuitem');
  btn.setAttribute('tabindex', '-1');
  btn.setAttribute('data-bym-fullscreen-menu-item', 'true');
  if (siblingButton) {
    btn.className = siblingButton.className;
  }

  const span = document.createElement('span');
  const siblingSpan = siblingButton?.querySelector('span');
  if (siblingSpan) {
    span.className = siblingSpan.className;
  } else {
    span.style.display = 'inline-flex';
    span.style.alignItems = 'center';
  }
  span.appendChild(createExpandIcon());
  span.appendChild(document.createTextNode('Развернуть на весь экран'));
  btn.appendChild(span);

  btn.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleNativeFullscreen();
    dismissContextMenu(contextMenu);
  });

  const vibeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
    (b.textContent ?? '').toLowerCase().replace(/\s+/g, ' ').includes('моя волна по треку'),
  );

  if (vibeBtn?.parentNode) {
    vibeBtn.parentNode.insertBefore(btn, vibeBtn.nextSibling);
  } else {
    container.insertBefore(btn, container.firstChild);
  }

  return true;
}
