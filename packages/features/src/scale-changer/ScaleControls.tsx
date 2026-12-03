import {
  MAX_SCALE,
  MIN_SCALE,
  SCALE_PRESETS,
  SCALE_STEP,
  scaleSignal,
  scaleToastVisible,
} from './state.ts';

export interface ScaleSettingsControlProps {
  onSetScale: (scale: number, showToast: boolean) => void;
}

export function ScaleSettingsControl({ onSetScale }: ScaleSettingsControlProps) {
  const current = scaleSignal.value;
  const percent = Math.round(current * 100);

  return (
    <div>
      <div class="bym-scale-controls">
        <button
          type="button"
          class="bym-scale-step-btn"
          aria-label="Уменьшить масштаб"
          onClick={() => onSetScale(current - SCALE_STEP, true)}
        >
          −
        </button>

        <input
          type="range"
          class="bym-scale-slider"
          aria-label="Масштаб интерфейса"
          min={MIN_SCALE}
          max={MAX_SCALE}
          step={SCALE_STEP}
          value={current}
          onInput={(e) => {
            const parsed = Number.parseFloat(e.currentTarget.value);
            if (Number.isFinite(parsed)) {
              onSetScale(parsed, false);
            }
          }}
        />

        <button
          type="button"
          class="bym-scale-step-btn"
          aria-label="Увеличить масштаб"
          onClick={() => onSetScale(current + SCALE_STEP, true)}
        >
          +
        </button>

        <span class="bym-scale-value">{percent}%</span>

        <button type="button" class="bym-scale-reset-btn" onClick={() => onSetScale(1.0, true)}>
          100%
        </button>
      </div>

      <div class="bym-scale-presets">
        {SCALE_PRESETS.map((preset) => {
          const isActive = Math.abs(current - preset) < 0.005;
          return (
            <button
              key={preset}
              type="button"
              class={
                isActive
                  ? 'bym-scale-preset-btn bym-scale-preset-btn--active'
                  : 'bym-scale-preset-btn'
              }
              onClick={() => onSetScale(preset, true)}
            >
              {Math.round(preset * 100)}%
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ScaleToastHud() {
  const visible = scaleToastVisible.value;
  const percent = Math.round(scaleSignal.value * 100);

  return (
    <output
      class={visible ? 'bym-scale-toast bym-scale-toast--visible' : 'bym-scale-toast'}
      aria-live="polite"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#fc0"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
        <line x1="11" y1="8" x2="11" y2="14" />
        <line x1="8" y1="11" x2="14" y2="11" />
      </svg>
      <span>
        Масштаб: <strong class="bym-scale-toast-percent">{percent}%</strong>
      </span>
    </output>
  );
}
