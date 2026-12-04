import { useMemo, useRef, useState } from 'preact/hooks';
import type { WrappedStats } from './types.ts';

const MONTHS_SHORT_RU = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];

const MONTHS_LOWER_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

interface HeatmapDay {
  dateStr: string;
  dateLabel: string;
  durationMin: number;
  tracksCount: number;
  topTrackLine: string | null;
  bgColor: string;
}

interface TooltipState {
  x: number;
  y: number;
  day: HeatmapDay;
}

function colorForMinutes(minutes: number): string {
  if (minutes <= 0) return 'rgba(255, 255, 255, 0.04)';
  if (minutes <= 10) return 'rgba(204, 0, 255, 0.22)';
  if (minutes <= 30) return 'rgba(204, 0, 255, 0.55)';
  if (minutes <= 60) return 'rgba(255, 140, 0, 0.6)';
  return '#ff8c00';
}

export interface ActivityHeatmapProps {
  stats: WrappedStats;
}

export function ActivityHeatmap({ stats }: ActivityHeatmapProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const { weeks, monthLabels } = useMemo(() => {
    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + (6 - endDate.getDay()));

    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - 370);

    const builtWeeks: HeatmapDay[][] = [];
    const builtMonths: Array<{ name: string; colIndex: number }> = [];
    let currentWeek: HeatmapDay[] = [];
    let lastMonth = -1;
    let colIndex = 0;

    const curr = new Date(startDate);
    while (curr <= endDate) {
      const y = curr.getFullYear();
      const m = curr.getMonth();
      const d = curr.getDate();
      const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const durationSec = stats.dailyListensDuration[dateStr] ?? 0;
      const durationMin = Math.round(durationSec / 60);
      const tracksCount = stats.dailyListens[dateStr] ?? 0;
      const topTrack = stats.dailyTopTrack[dateStr];

      currentWeek.push({
        dateStr,
        dateLabel: `${d} ${MONTHS_LOWER_RU[m] ?? ''} ${y}`,
        durationMin,
        tracksCount,
        topTrackLine: topTrack ? `${topTrack.title} — ${topTrack.artist}` : null,
        bgColor: colorForMinutes(durationMin),
      });

      if (currentWeek.length === 7) {
        builtWeeks.push(currentWeek);
        if (m !== lastMonth) {
          builtMonths.push({ name: MONTHS_SHORT_RU[m] ?? '', colIndex });
          lastMonth = m;
        }
        currentWeek = [];
        colIndex++;
      }

      curr.setDate(curr.getDate() + 1);
    }

    return { weeks: builtWeeks, monthLabels: builtMonths };
  }, [stats.dailyListensDuration, stats.dailyListens, stats.dailyTopTrack]);

  const onWheel = (event: WheelEvent) => {
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    event.preventDefault();
    el.scrollLeft += (event.deltaY || event.deltaX) * 0.9;
  };

  return (
    <div class="ym-glass-card bym-heatmap-card">
      <h3 class="bym-wrapped-card-title">Карта активности (минут прослушивания)</h3>

      <div ref={scrollerRef} class="bym-heatmap-scroller" onWheel={onWheel}>
        <div class="bym-heatmap-grid">
          <div class="bym-heatmap-day-label" style={{ gridColumn: 1, gridRow: 2 }}>
            Вс
          </div>
          <div class="bym-heatmap-day-label" style={{ gridColumn: 1, gridRow: 4 }}>
            Вт
          </div>
          <div class="bym-heatmap-day-label" style={{ gridColumn: 1, gridRow: 6 }}>
            Чт
          </div>
          <div class="bym-heatmap-day-label" style={{ gridColumn: 1, gridRow: 8 }}>
            Сб
          </div>

          {monthLabels.map((ml) => (
            <div
              key={`${ml.name}-${ml.colIndex}`}
              class="bym-heatmap-month-label"
              style={{ gridColumn: ml.colIndex + 2, gridRow: 1 }}
            >
              {ml.name}
            </div>
          ))}

          {weeks.map((week, colIdx) =>
            week.map((day, dayIdx) => (
              <div
                key={day.dateStr}
                class="bym-heatmap-cell"
                style={{
                  gridColumn: colIdx + 2,
                  gridRow: dayIdx + 2,
                  background: day.bgColor,
                }}
                onMouseEnter={(e) => setTooltip({ x: e.clientX, y: e.clientY, day })}
                onMouseMove={(e) => setTooltip({ x: e.clientX, y: e.clientY, day })}
                onMouseLeave={() => setTooltip(null)}
              />
            )),
          )}
        </div>
      </div>

      <div class="bym-heatmap-legend">
        <span>Меньше</span>
        <div class="bym-heatmap-legend-swatches">
          <span style={{ background: 'rgba(255, 255, 255, 0.04)' }} />
          <span style={{ background: 'rgba(204, 0, 255, 0.22)' }} />
          <span style={{ background: 'rgba(204, 0, 255, 0.55)' }} />
          <span style={{ background: 'rgba(255, 140, 0, 0.6)' }} />
          <span style={{ background: '#ff8c00' }} />
        </div>
        <span>Больше</span>
      </div>

      {tooltip && (
        <div
          class="bym-heatmap-tooltip"
          style={{
            left: `${Math.min(tooltip.x + 14, window.innerWidth - 260)}px`,
            top: `${Math.max(12, tooltip.y - 90)}px`,
          }}
        >
          <div class="bym-heatmap-tooltip-date">{tooltip.day.dateLabel}</div>
          <div>• {tooltip.day.durationMin} мин. музыки</div>
          <div>• {tooltip.day.tracksCount} треков</div>
          {tooltip.day.topTrackLine && (
            <div class="bym-heatmap-tooltip-top">• Топ: {tooltip.day.topTrackLine}</div>
          )}
        </div>
      )}
    </div>
  );
}
