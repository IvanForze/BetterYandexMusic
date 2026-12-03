import { Popover } from '@bym/ui';
import { useState } from 'preact/hooks';
import {
  SLEEP_PRESETS,
  formatStatusText,
  sleepPopoverAnchor,
  sleepRemainingMsSignal,
} from './state.ts';

export interface SleepTimerPopoverProps {
  onStart: (minutes: number) => void;
  onStop: () => void;
}

export function SleepTimerPopover({ onStart, onStop }: SleepTimerPopoverProps) {
  const anchor = sleepPopoverAnchor.value;
  const [customMinutes, setCustomMinutes] = useState('');

  if (!anchor) return null;

  const remainingMs = sleepRemainingMsSignal.value;
  const isActive = remainingMs > 0;

  const close = () => {
    sleepPopoverAnchor.value = null;
  };

  const submitCustom = () => {
    const parsed = Number.parseInt(customMinutes, 10);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 720) {
      onStart(parsed);
      setCustomMinutes('');
    }
  };

  return (
    <Popover anchor={anchor} onClose={close} className="bym-sleep-popover">
      <div class="bym-sleep-popover-header">
        <h3 class="bym-sleep-popover-title">Таймер сна</h3>
        <button type="button" class="bym-sleep-close-btn" aria-label="Закрыть" onClick={close}>
          ×
        </button>
      </div>

      <div class="bym-sleep-body">
        <div class="bym-sleep-status">{formatStatusText(remainingMs)}</div>

        <div class="bym-sleep-presets">
          {SLEEP_PRESETS.map((preset) => (
            <button
              key={preset.minutes}
              type="button"
              class="bym-sleep-preset-btn"
              onClick={() => onStart(preset.minutes)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div class="bym-sleep-custom-row">
          <input
            type="number"
            class="bym-sleep-input"
            min={1}
            max={720}
            placeholder="Минуты..."
            aria-label="Количество минут"
            value={customMinutes}
            onInput={(e) => setCustomMinutes(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitCustom();
            }}
          />
          <button type="button" class="bym-sleep-ok-btn" onClick={submitCustom}>
            Ок
          </button>
        </div>

        {isActive && (
          <button type="button" class="bym-sleep-cancel-btn" onClick={onStop}>
            Отключить таймер
          </button>
        )}
      </div>
    </Popover>
  );
}
