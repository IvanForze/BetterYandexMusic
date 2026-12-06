import { SettingsSelect } from '@bym/ui';
import { saveVibeDesignMode, vibeDesignModeSignal } from '../state.ts';
import type { VibeDesignMode } from '../types.ts';

const VIBE_MODE_OPTIONS: ReadonlyArray<{ value: VibeDesignMode; label: string }> = [
  { value: 'default', label: 'По умолчанию (с колесом волны)' },
  { value: 'no_wheel', label: 'Без карусели (компактный вид)' },
  { value: 'vibe_with_landing', label: 'Моя волна с лентой рекомендаций' },
  { value: 'classic', label: 'Старый дизайн (в разработке)' },
];

export function VibeDesignModeSetting() {
  return (
    <SettingsSelect
      ariaLabel="Интерфейс Главной («Моя волна»)"
      value={vibeDesignModeSignal.value}
      options={VIBE_MODE_OPTIONS}
      onChange={(next) => saveVibeDesignMode(next)}
    />
  );
}
