import { injectStyle, mountPreact } from '@bym/ui';
import type { BymFeature } from '../registry.ts';
import { ThemePopover } from './ThemePopover.tsx';
import {
  CUSTOM_COLORS_STORAGE_KEY,
  THEME_STORAGE_KEY,
  THEME_STYLE_ID,
  activeThemeSignal,
  applyThemeToDom,
  customColorsSignal,
  normalizeCustomColors,
  readLocalTheme,
  themePopoverAnchor,
} from './state.ts';
import popoverCss from './theme-popover.css?inline';
import { type CustomThemeColors, type ThemeId, isThemeId } from './types.ts';

const POPOVER_STYLE_ID = 'bym-theme-popover-styles';
const POPOVER_ROOT_ID = 'bym-theme-popover-root';

function PaletteIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 14.7255 3.09032 17.1962 4.85857 19C5.35249 19.5 5.21553 20.3546 4.73752 20.803C4.26943 21.2421 3.59374 21.464 3.01828 21.2801C2.5188 21.1205 2.08722 20.8122 1.83401 20.3551" />
      <circle cx="7.5" cy="10.5" r="1.5" fill="currentColor" />
      <circle cx="11.5" cy="7.5" r="1.5" fill="currentColor" />
      <circle cx="16.5" cy="9.5" r="1.5" fill="currentColor" />
      <circle cx="15.5" cy="14.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

/**
 * Custom themes (OLED, Cyberpunk, Nord, Sakura, Custom RGB) + navbar button & Preact popover.
 * Reads/writes legacy `ymActiveTheme` and `ymCustomThemeColors` keys across both
 * `localStorage` (instant paint) and `ctx.platform.storage` (`chrome.storage.local` in extension).
 */
export const themesFeature: BymFeature = {
  id: 'themes',
  name: 'Темы оформления',
  description: 'Пресеты тем (OLED, Cyberpunk, Nord, Sakura) и кастомная палитра цветов',
  init(ctx) {
    const removePopoverCss = injectStyle(POPOVER_STYLE_ID, popoverCss);

    const applyAndPersist = (theme: ThemeId, colors: CustomThemeColors) => {
      activeThemeSignal.value = theme;
      customColorsSignal.value = colors;
      applyThemeToDom(theme, colors);

      const serializedColors = JSON.stringify(colors);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
        localStorage.setItem(CUSTOM_COLORS_STORAGE_KEY, serializedColors);
      } catch {
        // Ignore storage write errors
      }
      void ctx.platform.storage.set(THEME_STORAGE_KEY, theme).catch(() => {});
      void ctx.platform.storage.set(CUSTOM_COLORS_STORAGE_KEY, serializedColors).catch(() => {});
    };

    const handleSelectTheme = (theme: ThemeId) => {
      applyAndPersist(theme, customColorsSignal.value);
    };

    const handleUpdateCustomColor = (key: keyof CustomThemeColors, value: string) => {
      const nextColors: CustomThemeColors = { ...customColorsSignal.value, [key]: value };
      applyAndPersist('custom', nextColors);
    };

    // 1. Instant FOUC-free application from synchronous localStorage
    const local = readLocalTheme();
    activeThemeSignal.value = local.theme;
    customColorsSignal.value = local.colors;
    applyThemeToDom(local.theme, local.colors);

    // 2. Async hydration from platform storage (chrome.storage.local for extension users)
    let disposed = false;
    void Promise.all([
      ctx.platform.storage.get<unknown>(THEME_STORAGE_KEY, undefined),
      ctx.platform.storage.get<unknown>(CUSTOM_COLORS_STORAGE_KEY, undefined),
    ])
      .then(([storedTheme, storedColors]) => {
        if (disposed) return;
        const resolvedTheme = isThemeId(storedTheme) ? storedTheme : activeThemeSignal.value;
        const resolvedColors = storedColors
          ? normalizeCustomColors(storedColors)
          : customColorsSignal.value;
        activeThemeSignal.value = resolvedTheme;
        customColorsSignal.value = resolvedColors;
        applyThemeToDom(resolvedTheme, resolvedColors);
      })
      .catch(() => {});

    const unmountPopover = mountPreact(
      POPOVER_ROOT_ID,
      <ThemePopover
        onSelectTheme={handleSelectTheme}
        onUpdateCustomColor={handleUpdateCustomColor}
      />,
    );

    const unregisterNavbar = ctx.registerNavbarItem({
      id: 'themes',
      label: 'Темы',
      title: 'Темы оформления',
      order: 20,
      renderIcon: () => <PaletteIcon />,
      onClick: (anchor) => {
        themePopoverAnchor.value = themePopoverAnchor.value === anchor ? null : anchor;
      },
    });

    return () => {
      disposed = true;
      themePopoverAnchor.value = null;
      unregisterNavbar();
      unmountPopover();
      removePopoverCss();
      document.documentElement?.removeAttribute('data-bym-theme');
      document.getElementById(THEME_STYLE_ID)?.remove();
    };
  },
};
