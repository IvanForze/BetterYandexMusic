import { DomObserver } from '@bym/ym-bridge';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NavbarManager } from './navbar.tsx';

describe('NavbarManager', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('clones native navbar classes without triggering an infinite MutationObserver loop', async () => {
    const ol = document.createElement('ol');
    ol.className = 'NavbarDesktop_navigationGroup__abc';
    const nativeLi = document.createElement('li');
    nativeLi.className = 'native-li';
    const nativeLink = document.createElement('a');
    nativeLink.className = 'native-link';
    const iconDiv = document.createElement('div');
    iconDiv.className = 'native-icon';
    const textDiv = document.createElement('div');
    textDiv.className = 'native-text-wrap';
    const textSpan = document.createElement('span');
    textSpan.className = 'native-span';
    textSpan.textContent = 'Коллекция';
    textDiv.appendChild(textSpan);
    nativeLink.append(iconDiv, textDiv);
    nativeLi.appendChild(nativeLink);
    ol.appendChild(nativeLi);
    document.body.appendChild(ol);

    const dom = new DomObserver();
    dom.start();
    const navbar = new NavbarManager(dom);
    navbar.start();

    let renderCount = 0;
    navbar.register({
      id: 'themes',
      label: 'Темы',
      renderIcon: () => {
        renderCount++;
        return <svg aria-hidden="true" />;
      },
      onClick: () => {},
    });

    await new Promise((r) => setTimeout(r, 80));

    const injected = document.getElementById('bym-nav-slot-themes');
    expect(injected).not.toBeNull();
    expect(injected?.className).toContain('native-li');
    expect(injected?.className).toContain('bym-navbar-item-injected');
    expect(renderCount).toBe(1);

    navbar.stop();
    dom.stop();
  });
});
