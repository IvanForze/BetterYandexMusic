import { adjustColorBrightness, isLightHexColor, isValidHexColor } from './colors.ts';
import { type CustomThemeColors, DEFAULT_CUSTOM_COLORS, type ThemeId } from './types.ts';

const SELECT_ARROW_LIGHT =
  'url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBvbHlsaW5lIHBvaW50cz0iNiA5IDEyIDE1IDE4IDkiPjwvcG9seWxpbmU+PC9zdmc+")';
const SELECT_ARROW_DARK =
  'url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDAwMDAwIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBvbHlsaW5lIHBvaW50cz0iNiA5IDEyIDE1IDE4IDkiPjwvcG9seWxpbmU+PC9zdmc+")';

function buildVibeGradientStops(bg: string): string {
  return Array.from(
    { length: 16 },
    (_, idx) => `  --vibe-gradient-stop-${idx}: ${bg} !important;`,
  ).join('\n');
}

function buildFullscreenAndLayoutBlock(bg: string): string {
  return `
    [class*="FullscreenPlayerDesktop_root"],
    [class*="FullscreenPlayerDesktop_modalContent"],
    [class*="FullscreenPlayerDesktopContent_root"],
    [class*="FullscreenPlayerDesktopContent_fullscreenContent"],
    [class*="FullscreenPlayerDesktopContent_additionalContent"] {
      background-color: ${bg} !important;
      background: ${bg} !important;
    }
    [class*="CommonLayout_root"], [class*="DefaultLayout_root"],
    [class^="Content_root"], [class*=" Content_root"], [class^="Content_main"], [class*=" Content_main"], [class*="VibePage_root"] {
${buildVibeGradientStops(bg)}
      background-color: ${bg} !important;
      background: ${bg} !important;
    }
  `;
}

function buildLogoColorBlock(color: string): string {
  return `
    [class*="NavbarDesktop_logo__"] div:first-child svg {
      color: ${color} !important;
      fill: ${color} !important;
      --ym-logo-text-color: ${color} !important;
      --ym-logo-color-primary-text: ${color} !important;
      --ym-logo-color-primary-enabled: ${color} !important;
    }
  `;
}

const SHARED_THEME_FOOTER_CSS = `
  [class*="VibePlayerBar_root"],
  [class*="VibePlayerbarTimecodeContent_root"],
  [data-test-id="VIBE_PLAYERBAR_TIMECODE_SLIDER"] {
    background-color: revert !important;
    background: revert !important;
    border-color: revert !important;
    box-shadow: revert !important;
  }

  /* Vibe No Wheel / Vibe With Landing: ensure navbar stays transparent regardless of active theme */
  body.ym-vibe-no-wheel aside,
  body.ym-vibe-no-wheel [class*="Navbar_root"],
  body.ym-vibe-no-wheel [class*="DefaultLayout_navbar"],
  body.ym-vibe-no-wheel [class*="NavbarDesktop_root"],
  body.ym-vibe-no-wheel [class*="NavbarDesktop_logoWrapper"],
  body.ym-vibe-no-wheel [class*="NavbarDesktop_scrollableContainer"],
  body.ym-vibe-no-wheel [class*="NavbarDesktop_scrollableContent"],
  body.ym-vibe-no-wheel [class*="NavbarDesktop_navigation"],
  body.ym-vibe-no-wheel [class*="NavbarDesktop_navigationGroup"],
  body.ym-vibe-no-wheel [class*="SidebarDesktop"],
  body.ym-vibe-with-landing aside,
  body.ym-vibe-with-landing [class*="Navbar_root"],
  body.ym-vibe-with-landing [class*="DefaultLayout_navbar"],
  body.ym-vibe-with-landing [class*="NavbarDesktop_root"],
  body.ym-vibe-with-landing [class*="NavbarDesktop_logoWrapper"],
  body.ym-vibe-with-landing [class*="NavbarDesktop_scrollableContainer"],
  body.ym-vibe-with-landing [class*="NavbarDesktop_scrollableContent"],
  body.ym-vibe-with-landing [class*="NavbarDesktop_navigation"],
  body.ym-vibe-with-landing [class*="NavbarDesktop_navigationGroup"],
  body.ym-vibe-with-landing [class*="SidebarDesktop"] {
    background: transparent !important;
    background-color: transparent !important;
    border: none !important;
    border-right: none !important;
    box-shadow: none !important;
  }

  /* SyncLyrics gradient fade matches active theme background */
  [class*="SyncLyrics_content"] {
    position: relative;
  }
  [class*="SyncLyrics_content"]::before,
  [class*="SyncLyrics_content"]::after {
    background: none !important;
  }
  [class*="SyncLyrics_content"]::before {
    content: "" !important;
    display: block !important;
    position: absolute !important;
    left: 0; right: 0; top: 0;
    height: 120px !important;
    background: linear-gradient(to bottom, var(--yp-color-bg-primary) 0%, transparent 100%) !important;
    pointer-events: none !important;
    z-index: 10 !important;
  }
  [class*="SyncLyrics_content"]::after {
    content: "" !important;
    display: block !important;
    position: absolute !important;
    left: 0; right: 0; bottom: 0;
    height: 120px !important;
    background: linear-gradient(to top, var(--yp-color-bg-primary) 0%, transparent 100%) !important;
    pointer-events: none !important;
    z-index: 10 !important;
  }

  .ym-playlist-download-btn {
    background: var(--color-bg-secondary, var(--yp-color-bg-secondary, rgba(255, 255, 255, 0.08))) !important;
    color: var(--color-text-primary, var(--yp-color-text-primary, #ffffff)) !important;
    border: 1px solid var(--yp-color-border-primary, rgba(255, 255, 255, 0.1)) !important;
  }
  .ym-playlist-download-btn:hover {
    background: var(--color-bg-tertiary, var(--yp-color-bg-tertiary, rgba(255, 255, 255, 0.15))) !important;
    border-color: var(--yp-color-brand, var(--yp-color-border-primary, transparent)) !important;
  }
  .ym-playlist-download-btn:active {
    background: var(--color-bg-primary, rgba(255, 255, 255, 0.2)) !important;
  }
  .ym-playlist-download-btn svg {
    stroke: currentColor !important;
    color: inherit !important;
  }
  .ym-playlist-download-btn span {
    color: inherit !important;
  }
`;

const PRESET_THEME_CSS: Record<Exclude<ThemeId, 'default' | 'custom'>, string> = {
  oled: `
    html, body, .ym-dark-theme, .ym-light-theme, .ym-black-theme, [class*="CommonLayout_root"] {
      --color-bg-primary: #000000 !important;
      --color-bg-secondary: #0a0a0a !important;
      --color-bg-tertiary: #111111 !important;
      --yp-color-bg-primary: #000000 !important;
      --yp-color-bg-secondary: #0a0a0a !important;
      --yp-color-bg-tertiary: #111111 !important;
      --background-primary: #000000 !important;
      --background-secondary: #0a0a0a !important;
      --color-border-primary: #151515 !important;
      --yp-color-border-primary: #151515 !important;
      --color-text-primary: #ffffff !important;
      --yp-color-text-primary: #ffffff !important;
      --yp-color-text-secondary: rgba(255, 255, 255, 0.65) !important;
      --yp-color-text-tertiary: rgba(255, 255, 255, 0.45) !important;
      --bym-text-primary: #ffffff !important;
      --bym-text-secondary: rgba(255, 255, 255, 0.65) !important;
      --bym-text-tertiary: rgba(255, 255, 255, 0.45) !important;
      --bym-bg-secondary: rgba(255, 255, 255, 0.08) !important;
      --bym-bg-tertiary: rgba(255, 255, 255, 0.14) !important;
      --bym-border-primary: rgba(255, 255, 255, 0.12) !important;
      --bym-accent: #ffdb4d !important;
      --bym-option-bg: #141414 !important;
      --bym-option-text: #ffffff !important;
      --bym-select-arrow: ${SELECT_ARROW_LIGHT} !important;
      --player-average-color-background: #000000 !important;
      --ym-background-color-primary-enabled-basic: #000000 !important;
      --ym-background-color-primary-enabled-content: #000000 !important;
      --ym-background-color-primary-enabled-player: #000000 !important;
      --ym-background-color-primary-enabled-popover: #0a0a0a !important;
      --ym-controls-color-primary-text-enabled_variant: #ffffff !important;
      --ym-controls-color-primary-text-enabled: rgba(255, 255, 255, 0.65) !important;
      --ym-controls-color-secondary-on_default-enabled: #e6e6e6 !important;
      --ym-controls-color-secondary-default-enabled: rgba(255, 255, 255, 0.08) !important;
      --ym-controls-color-secondary-default-hovered: rgba(255, 255, 255, 0.14) !important;
      --ym-outline-color-primary-disabled: rgba(255, 255, 255, 0.08) !important;
    }
    body, html, #root, #__next,
    .deco-pane, .deco-pane-left, .deco-player-bg,
    [class*="page-root"], [class*="sidebar"], [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      background-color: #000000 !important;
      background: #000000 !important;
    }
    [class*="NavbarDesktop_navigationGroup"],
    [class*="SidebarDesktop"] {
      background-color: #000000 !important;
    }
    ${buildFullscreenAndLayoutBlock('#000000')}
    ${buildLogoColorBlock('#ffffff')}
  `,
  cyberpunk: `
    html, body, .ym-dark-theme, .ym-light-theme, .ym-black-theme, [class*="CommonLayout_root"] {
      --color-bg-primary: #0f081d !important;
      --color-bg-secondary: #180d2b !important;
      --color-bg-tertiary: #24143f !important;
      --yp-color-bg-primary: #0f081d !important;
      --yp-color-bg-secondary: #180d2b !important;
      --yp-color-bg-tertiary: #24143f !important;
      --yp-color-brand: #ff007f !important;
      --yp-color-brand-hover: #ff3399 !important;
      --color-text-primary: #00ffff !important;
      --yp-color-text-primary: #00ffff !important;
      --yp-color-text-secondary: #ff007f !important;
      --yp-color-text-tertiary: rgba(0, 255, 255, 0.55) !important;
      --yp-color-border-primary: #ff007f33 !important;
      --bym-text-primary: #00ffff !important;
      --bym-text-secondary: #ff007f !important;
      --bym-text-tertiary: rgba(0, 255, 255, 0.6) !important;
      --bym-bg-secondary: #180d2b !important;
      --bym-bg-tertiary: #24143f !important;
      --bym-border-primary: rgba(255, 0, 127, 0.3) !important;
      --bym-accent: #ff007f !important;
      --bym-option-bg: #180d2b !important;
      --bym-option-text: #00ffff !important;
      --bym-select-arrow: ${SELECT_ARROW_LIGHT} !important;
      --player-average-color-background: #0f081d !important;
      --ym-background-color-primary-enabled-basic: #0f081d !important;
      --ym-background-color-primary-enabled-content: #0f081d !important;
      --ym-background-color-primary-enabled-player: #0f081d !important;
      --ym-background-color-primary-enabled-popover: #180d2b !important;
      --ym-controls-color-primary-text-enabled_variant: #00ffff !important;
      --ym-controls-color-primary-text-enabled: rgba(0, 255, 255, 0.65) !important;
      --ym-controls-color-secondary-on_default-enabled: #00ffff !important;
      --ym-controls-color-secondary-default-enabled: #180d2b !important;
      --ym-controls-color-secondary-default-hovered: #24143f !important;
      --ym-outline-color-primary-disabled: rgba(255, 0, 127, 0.25) !important;
      --ym-slider-color-primary-enabled: #ff007f !important;
      --ym-slider-color-primary-hovered: #ff3399 !important;
      --ym-slider-color-primary-pressed: #ff66b2 !important;
      --ym-controls-color-primary-default-enabled: #ff007f !important;
      --ym-controls-color-primary-default-hovered: #ff3399 !important;
      --ym-controls-color-primary-default-pressed: #ff66b2 !important;
    }
    body, html, #root, #__next,
    .deco-pane, .deco-pane-left, .deco-player-bg,
    [class*="page-root"], [class*="sidebar"], [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      background-color: #0f081d !important;
      color: #00ffff !important;
    }
    span, a, p, h1, h2, h3 {
      color: #00ffff !important;
    }
    svg, [class*="UwnL5AJBMMAp6NwMDdZk"], ._YzsXZGNK8KeaUFC4Ja1 svg {
      color: #ff007f !important;
    }
    [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      border-color: rgba(255, 0, 127, 0.4) !important;
      box-shadow: 0 0 15px rgba(255, 0, 127, 0.2) !important;
    }
    .bym-popover {
      border-color: #ff007f !important;
      box-shadow: 0 0 20px rgba(255, 0, 127, 0.3) !important;
    }
    ${buildFullscreenAndLayoutBlock('#0f081d')}
    ${buildLogoColorBlock('#00ffff')}
  `,
  nord: `
    html, body, .ym-dark-theme, .ym-light-theme, .ym-black-theme, [class*="CommonLayout_root"] {
      --color-bg-primary: #2e3440 !important;
      --color-bg-secondary: #3b4252 !important;
      --color-bg-tertiary: #434c5e !important;
      --yp-color-bg-primary: #2e3440 !important;
      --yp-color-bg-secondary: #3b4252 !important;
      --yp-color-bg-tertiary: #434c5e !important;
      --yp-color-brand: #88c0d0 !important;
      --yp-color-brand-hover: #8fbcbb !important;
      --color-text-primary: #d8dee9 !important;
      --yp-color-text-primary: #d8dee9 !important;
      --yp-color-text-secondary: #e5e9f0 !important;
      --yp-color-text-tertiary: rgba(216, 222, 233, 0.65) !important;
      --yp-color-border-primary: #4c566a !important;
      --bym-text-primary: #d8dee9 !important;
      --bym-text-secondary: rgba(229, 233, 240, 0.78) !important;
      --bym-text-tertiary: rgba(216, 222, 233, 0.65) !important;
      --bym-bg-secondary: #3b4252 !important;
      --bym-bg-tertiary: #434c5e !important;
      --bym-border-primary: #4c566a !important;
      --bym-accent: #88c0d0 !important;
      --bym-option-bg: #3b4252 !important;
      --bym-option-text: #d8dee9 !important;
      --bym-select-arrow: ${SELECT_ARROW_LIGHT} !important;
      --player-average-color-background: #2e3440 !important;
      --ym-background-color-primary-enabled-basic: #2e3440 !important;
      --ym-background-color-primary-enabled-content: #2e3440 !important;
      --ym-background-color-primary-enabled-player: #2e3440 !important;
      --ym-background-color-primary-enabled-popover: #3b4252 !important;
      --ym-controls-color-primary-text-enabled_variant: #d8dee9 !important;
      --ym-controls-color-primary-text-enabled: rgba(216, 222, 233, 0.7) !important;
      --ym-controls-color-secondary-on_default-enabled: #d8dee9 !important;
      --ym-controls-color-secondary-default-enabled: #3b4252 !important;
      --ym-controls-color-secondary-default-hovered: #434c5e !important;
      --ym-outline-color-primary-disabled: #4c566a !important;
      --ym-slider-color-primary-enabled: #88c0d0 !important;
      --ym-slider-color-primary-hovered: #8fbcbb !important;
      --ym-slider-color-primary-pressed: #81a1c1 !important;
      --ym-controls-color-primary-default-enabled: #88c0d0 !important;
      --ym-controls-color-primary-default-hovered: #8fbcbb !important;
      --ym-controls-color-primary-default-pressed: #81a1c1 !important;
    }
    body, html, #root, #__next,
    .deco-pane, .deco-pane-left, .deco-player-bg,
    [class*="page-root"], [class*="sidebar"], [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      background-color: #2e3440 !important;
      color: #d8dee9 !important;
    }
    span, a, p, h1, h2, h3 {
      color: #d8dee9 !important;
    }
    svg, [class*="UwnL5AJBMMAp6NwMDdZk"], ._YzsXZGNK8KeaUFC4Ja1 svg {
      color: #88c0d0 !important;
    }
    ${buildFullscreenAndLayoutBlock('#2e3440')}
    ${buildLogoColorBlock('#d8dee9')}
  `,
  sakura: `
    html, body, .ym-dark-theme, .ym-light-theme, .ym-black-theme, [class*="CommonLayout_root"] {
      --color-bg-primary: #fff0f5 !important;
      --color-bg-secondary: #ffe4e1 !important;
      --color-bg-tertiary: #ffdbdb !important;
      --yp-color-bg-primary: #fff0f5 !important;
      --yp-color-bg-secondary: #ffe4e1 !important;
      --yp-color-bg-tertiary: #ffdbdb !important;
      --yp-color-brand: #ff69b4 !important;
      --yp-color-brand-hover: #ff1493 !important;
      --color-text-primary: #4a3b3c !important;
      --yp-color-text-primary: #4a3b3c !important;
      --yp-color-text-secondary: #6e5c5d !important;
      --yp-color-text-tertiary: rgba(74, 59, 60, 0.65) !important;
      --yp-color-border-primary: #ffd1d1 !important;
      --bym-text-primary: #4a3b3c !important;
      --bym-text-secondary: #6e5c5d !important;
      --bym-text-tertiary: rgba(74, 59, 60, 0.65) !important;
      --bym-bg-secondary: #ffe4e1 !important;
      --bym-bg-tertiary: #ffdbdb !important;
      --bym-border-primary: #f5b8c6 !important;
      --bym-accent: #ff1493 !important;
      --bym-option-bg: #fff0f5 !important;
      --bym-option-text: #4a3b3c !important;
      --bym-select-arrow: ${SELECT_ARROW_DARK} !important;
      --player-average-color-background: #fff0f5 !important;
      --ym-background-color-primary-enabled-basic: #fff0f5 !important;
      --ym-background-color-primary-enabled-content: #fff0f5 !important;
      --ym-background-color-primary-enabled-player: #fff0f5 !important;
      --ym-background-color-primary-enabled-popover: #ffe4e1 !important;
      --ym-controls-color-primary-text-enabled_variant: #4a3b3c !important;
      --ym-controls-color-primary-text-enabled: #6e5c5d !important;
      --ym-controls-color-secondary-on_default-enabled: #4a3b3c !important;
      --ym-controls-color-secondary-default-enabled: #ffe4e1 !important;
      --ym-controls-color-secondary-default-hovered: #ffdbdb !important;
      --ym-outline-color-primary-disabled: #f5b8c6 !important;
      --ym-slider-color-primary-enabled: #ff69b4 !important;
      --ym-slider-color-primary-hovered: #ff1493 !important;
      --ym-slider-color-primary-pressed: #db2777 !important;
      --ym-controls-color-primary-default-enabled: #ff69b4 !important;
      --ym-controls-color-primary-default-hovered: #ff1493 !important;
      --ym-controls-color-primary-default-pressed: #db2777 !important;
    }
    body, html, #root, #__next,
    .deco-pane, .deco-pane-left, .deco-player-bg,
    [class*="page-root"], [class*="sidebar"], [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      background-color: #fff0f5 !important;
      color: #4a3b3c !important;
    }
    span, a, p, h1, h2, h3 {
      color: #4a3b3c !important;
    }
    svg, [class*="UwnL5AJBMMAp6NwMDdZk"], ._YzsXZGNK8KeaUFC4Ja1 svg {
      color: #4a3b3c !important;
    }
    ${buildFullscreenAndLayoutBlock('#fff0f5')}
    ${buildLogoColorBlock('#4a3b3c')}
  `,
};

export function generateCustomThemeCss(colors: Partial<CustomThemeColors>): string {
  const bg = isValidHexColor(colors.bg) ? colors.bg : DEFAULT_CUSTOM_COLORS.bg;
  const accent = isValidHexColor(colors.accent) ? colors.accent : DEFAULT_CUSTOM_COLORS.accent;
  const text = isValidHexColor(colors.text) ? colors.text : DEFAULT_CUSTOM_COLORS.text;

  const bgIsLight = isLightHexColor(bg);
  const bgDarker = adjustColorBrightness(bg, -20);
  const borderCol = adjustColorBrightness(bg, 15);
  const surfaceBg = bgIsLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)';
  const surfaceHover = bgIsLight ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.14)';
  const surfaceBorder = bgIsLight ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.14)';
  const selectArrow = bgIsLight ? SELECT_ARROW_DARK : SELECT_ARROW_LIGHT;

  return `
    html, body, .ym-dark-theme, .ym-light-theme, .ym-black-theme, [class*="CommonLayout_root"] {
      --color-bg-primary: ${bg} !important;
      --color-bg-secondary: ${bgDarker} !important;
      --color-bg-tertiary: ${bgDarker} !important;
      --yp-color-bg-primary: ${bg} !important;
      --yp-color-bg-secondary: ${bgDarker} !important;
      --yp-color-bg-tertiary: ${bgDarker} !important;
      --yp-color-brand: ${accent} !important;
      --yp-color-brand-hover: ${accent} !important;
      --color-text-primary: ${text} !important;
      --yp-color-text-primary: ${text} !important;
      --yp-color-text-secondary: ${text}b3 !important;
      --yp-color-text-tertiary: ${text}80 !important;
      --yp-color-border-primary: ${borderCol} !important;
      --bym-text-primary: ${text} !important;
      --bym-text-secondary: ${text}b3 !important;
      --bym-text-tertiary: ${text}99 !important;
      --bym-bg-secondary: ${surfaceBg} !important;
      --bym-bg-tertiary: ${surfaceHover} !important;
      --bym-border-primary: ${surfaceBorder} !important;
      --bym-accent: ${accent} !important;
      --bym-option-bg: ${bg} !important;
      --bym-option-text: ${text} !important;
      --bym-select-arrow: ${selectArrow} !important;
      --player-average-color-background: ${bg} !important;
      --ym-background-color-primary-enabled-basic: ${bg} !important;
      --ym-background-color-primary-enabled-content: ${bg} !important;
      --ym-background-color-primary-enabled-player: ${bg} !important;
      --ym-background-color-primary-enabled-popover: ${bgDarker} !important;
      --ym-controls-color-primary-text-enabled_variant: ${text} !important;
      --ym-controls-color-primary-text-enabled: ${text}b3 !important;
      --ym-controls-color-secondary-on_default-enabled: ${text} !important;
      --ym-controls-color-secondary-default-enabled: ${surfaceBg} !important;
      --ym-controls-color-secondary-default-hovered: ${surfaceHover} !important;
      --ym-outline-color-primary-disabled: ${surfaceBorder} !important;
      --ym-slider-color-primary-enabled: ${accent} !important;
      --ym-slider-color-primary-hovered: ${accent} !important;
      --ym-slider-color-primary-pressed: ${accent} !important;
      --ym-controls-color-primary-default-enabled: ${accent} !important;
      --ym-controls-color-primary-default-hovered: ${accent} !important;
      --ym-controls-color-primary-default-pressed: ${accent} !important;
    }
    body, html, #root, #__next,
    .deco-pane, .deco-pane-left, .deco-player-bg,
    [class*="page-root"], [class*="sidebar"], [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      background-color: ${bg} !important;
      color: ${text} !important;
    }
    [class*="player-bar"]:not([class*="VibePlayerBar"]), [class*="Navbar_root__"], [class*="PlayerBar_root__"]:not([class*="VibePlayerBar"]) {
      border-color: ${borderCol} !important;
    }
    ${buildFullscreenAndLayoutBlock(bg)}
    span, a, p, h1, h2, h3, div {
      color: ${text};
    }
    svg, [class*="UwnL5AJBMMAp6NwMDdZk"], ._YzsXZGNK8KeaUFC4Ja1 svg {
      color: ${text} !important;
    }
    ${buildLogoColorBlock(text)}
  `;
}

export function buildThemeCss(themeId: ThemeId, customColors?: CustomThemeColors): string {
  if (themeId === 'default') return '';
  const body =
    themeId === 'custom'
      ? generateCustomThemeCss(customColors ?? DEFAULT_CUSTOM_COLORS)
      : PRESET_THEME_CSS[themeId];
  return `${body}\n${SHARED_THEME_FOOTER_CSS}`;
}
