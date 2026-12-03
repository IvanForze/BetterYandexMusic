import { beforeEach, describe, expect, it } from 'vitest';
import { findPlayerLyricsButton } from './selectors.ts';

describe('findPlayerLyricsButton', () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it('ignores "Контекстное меню" buttons and returns the real lyrics toggle button', () => {
    const bar = document.createElement('div');
    bar.className = 'PlayerBarDesktop_root__abc';

    const contextMenuBtn = document.createElement('button');
    contextMenuBtn.type = 'button';
    contextMenuBtn.setAttribute('aria-label', 'Контекстное меню');
    bar.appendChild(contextMenuBtn);

    const lyricsBtn = document.createElement('button');
    lyricsBtn.type = 'button';
    lyricsBtn.setAttribute('aria-label', 'Включить текстомузыку');
    bar.appendChild(lyricsBtn);

    document.body.appendChild(bar);

    expect(findPlayerLyricsButton()).toBe(lyricsBtn);
  });
});
