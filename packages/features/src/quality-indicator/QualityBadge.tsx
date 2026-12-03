import { currentTrack } from '@bym/ym-bridge';
import { useState } from 'preact/hooks';
import { formatTrackQuality } from './format.ts';

interface TooltipCoords {
  left: number;
  top: number;
}

export function QualityBadge() {
  const quality = formatTrackQuality(currentTrack.value);
  const [tooltipPos, setTooltipPos] = useState<TooltipCoords | null>(null);

  if (!quality) return null;

  const isLossless = quality.tier === 'lossless';

  const onMouseEnter = (event: MouseEvent) => {
    const el = event.currentTarget as HTMLElement | null;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estWidth = 165;
    const estHeight = 88;

    let left = rect.left + rect.width / 2 - estWidth / 2;
    let top = rect.top - estHeight - 8;
    if (left < 10) left = 10;
    if (left + estWidth > window.innerWidth - 10) {
      left = window.innerWidth - estWidth - 10;
    }
    if (top < 10) {
      top = rect.bottom + 8;
    }
    setTooltipPos({ left, top });
  };

  const onMouseLeave = () => {
    setTooltipPos(null);
  };

  return (
    <>
      <span
        class={`bym-quality-badge bym-quality-badge--${quality.tier}`}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        {quality.codecLabel}
      </span>

      {tooltipPos && (
        <div
          class="bym-quality-tooltip"
          style={{ left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }}
          role="tooltip"
        >
          <div
            class={
              isLossless
                ? 'bym-quality-tooltip-title bym-quality-tooltip-title--lossless'
                : 'bym-quality-tooltip-title'
            }
          >
            Качество звука
          </div>
          <div class="bym-quality-tooltip-row">
            <span class="bym-quality-tooltip-key">Кодек:</span>
            <span class="bym-quality-tooltip-val">{quality.codecLabel}</span>
          </div>
          <div class="bym-quality-tooltip-row">
            <span class="bym-quality-tooltip-key">Битрейт:</span>
            <span class="bym-quality-tooltip-val">{quality.bitrateLabel}</span>
          </div>
          <div class="bym-quality-tooltip-row">
            <span class="bym-quality-tooltip-key">Качество:</span>
            <span
              class={
                isLossless
                  ? 'bym-quality-tooltip-val bym-quality-tooltip-val--lossless'
                  : 'bym-quality-tooltip-val'
              }
            >
              {quality.tierLabel}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
