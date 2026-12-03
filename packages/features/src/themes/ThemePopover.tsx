import { Popover } from '@bym/ui';
import { activeThemeSignal, customColorsSignal, themePopoverAnchor } from './state.ts';
import { type CustomThemeColors, THEME_OPTIONS, type ThemeId } from './types.ts';

export interface ThemePopoverProps {
  onSelectTheme: (theme: ThemeId) => void;
  onUpdateCustomColor: (key: keyof CustomThemeColors, value: string) => void;
}

const CUSTOM_COLOR_FIELDS: ReadonlyArray<{
  key: keyof CustomThemeColors;
  label: string;
}> = [
  { key: 'bg', label: 'Цвет фона' },
  { key: 'accent', label: 'Цвет акцента' },
  { key: 'text', label: 'Цвет текста' },
];

export function ThemePopover({ onSelectTheme, onUpdateCustomColor }: ThemePopoverProps) {
  const anchor = themePopoverAnchor.value;
  if (!anchor) return null;

  const currentTheme = activeThemeSignal.value;
  const colors = customColorsSignal.value;

  const close = () => {
    themePopoverAnchor.value = null;
  };

  return (
    <Popover anchor={anchor} onClose={close} className="bym-theme-popover">
      <div class="bym-theme-popover-header">
        <h3 class="bym-theme-popover-title">Темы оформления</h3>
        <button type="button" class="bym-theme-close-btn" aria-label="Закрыть" onClick={close}>
          ×
        </button>
      </div>

      <div class="bym-theme-list">
        {THEME_OPTIONS.map((option) => {
          const isActive = option.id === currentTheme;
          return (
            <button
              key={option.id}
              type="button"
              class={isActive ? 'bym-theme-option bym-theme-option--active' : 'bym-theme-option'}
              onClick={() => onSelectTheme(option.id)}
            >
              <span class={`bym-theme-preview bym-theme-preview--${option.id}`} />
              <span>{option.name}</span>
            </button>
          );
        })}
      </div>

      {currentTheme === 'custom' && (
        <div class="bym-custom-theme-settings">
          {CUSTOM_COLOR_FIELDS.map((field) => (
            <label class="bym-custom-color-row" key={field.key}>
              <span>{field.label}</span>
              <input
                type="color"
                class="bym-custom-color-input"
                value={colors[field.key]}
                onInput={(e) => onUpdateCustomColor(field.key, e.currentTarget.value)}
              />
            </label>
          ))}
        </div>
      )}
    </Popover>
  );
}
