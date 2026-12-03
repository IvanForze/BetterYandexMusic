import { render } from 'preact';
import { describe, expect, it } from 'vitest';
import { SettingsPanel } from './SettingsPanel.tsx';
import { SettingsStore } from './store.ts';

describe('SettingsStore & SettingsPanel', () => {
  it('filters items by platform and sorts by order', () => {
    const store = new SettingsStore();

    store.registerItem({
      id: 'b',
      title: 'Second',
      order: 20,
      render: () => <span>B</span>,
    });
    store.registerItem({
      id: 'a',
      title: 'First',
      order: 10,
      render: () => <span>A</span>,
    });
    store.registerItem({
      id: 'desktop-only',
      title: 'Desktop Folder',
      order: 15,
      platforms: ['electron'],
      render: () => <span>Dir</span>,
    });

    const extGroups = store.resolveForPlatform('extension');
    expect(extGroups).toHaveLength(1);
    expect(extGroups[0]?.items.map((i) => i.id)).toEqual(['a', 'b']);

    const electronGroups = store.resolveForPlatform('electron');
    expect(electronGroups[0]?.items.map((i) => i.id)).toEqual(['a', 'desktop-only', 'b']);
  });

  it('reactively updates rendered Preact panel when items are added and removed', async () => {
    const store = new SettingsStore();
    const host = document.createElement('div');
    document.body.appendChild(host);

    render(<SettingsPanel store={store} platformKind="electron" />, host);
    expect(host.textContent).toBe('');

    const removeItem = store.registerItem({
      id: 'scale',
      title: 'Масштаб интерфейса',
      description: 'Увеличение или уменьшение размера',
      render: () => <button type="button">100%</button>,
    });

    await Promise.resolve();
    expect(host.textContent).toContain('BetterYandexMusic');
    expect(host.textContent).toContain('Масштаб интерфейса');

    removeItem();
    await Promise.resolve();
    expect(host.textContent).toBe('');

    render(null, host);
    host.remove();
  });
});
