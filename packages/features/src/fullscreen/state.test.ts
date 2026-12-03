import { beforeEach, describe, expect, it } from 'vitest';
import { patchTrackContextMenu } from './context-menu.ts';
import {
  CUSTOM_LYRICS_VISIBLE_KEY,
  readCustomLyricsVisible,
  saveCustomLyricsVisible,
} from './state.ts';

describe('fullscreen custom lyrics visibility storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to visible and persists toggle using legacy key', () => {
    expect(readCustomLyricsVisible()).toBe(true);
    saveCustomLyricsVisible(false);
    expect(localStorage.getItem(CUSTOM_LYRICS_VISIBLE_KEY)).toBe('false');
    expect(readCustomLyricsVisible()).toBe(false);
    saveCustomLyricsVisible(true);
    expect(localStorage.getItem(CUSTOM_LYRICS_VISIBLE_KEY)).toBe('true');
    expect(readCustomLyricsVisible()).toBe(true);
  });
});

describe('patchTrackContextMenu', () => {
  it('injects fullscreen menu item after "Моя волна по треку" once and ignores other menus', () => {
    const nonTrackMenu = document.createElement('div');
    nonTrackMenu.setAttribute('role', 'menu');
    nonTrackMenu.textContent = 'Настройки аккаунта';
    expect(patchTrackContextMenu(nonTrackMenu)).toBe(false);

    const trackMenu = document.createElement('div');
    trackMenu.setAttribute('role', 'menu');
    const list = document.createElement('div');
    list.className = 'ContextMenu_list__abc';

    const vibeBtn = document.createElement('button');
    vibeBtn.className = 'native-item-btn';
    vibeBtn.textContent = 'Моя волна по треку';
    list.appendChild(vibeBtn);

    const shareBtn = document.createElement('button');
    shareBtn.className = 'native-item-btn';
    shareBtn.textContent = 'Поделиться';
    list.appendChild(shareBtn);

    trackMenu.appendChild(list);

    expect(patchTrackContextMenu(trackMenu)).toBe(true);
    // Idempotent on second call
    expect(patchTrackContextMenu(trackMenu)).toBe(false);

    const buttons = Array.from(list.querySelectorAll('button'));
    expect(buttons).toHaveLength(3);
    expect(buttons[1]?.textContent).toContain('Развернуть на весь экран');
    expect(buttons[1]?.className).toBe('native-item-btn');
  });
});
