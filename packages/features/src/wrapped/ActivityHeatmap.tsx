import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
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
  monthIndex: number;
  durationMin: number;
  tracksCount: number;
  topTrackLine: string | null;
  bgColor: string;
}

interface HeatmapRow {
  id: number;
  weeks: HeatmapDay[][];
  monthLabels: Array<{ name: string; colIndex: number }>;
}

interface TooltipState {
  x: number;
  y: number;
  day: HeatmapDay;
}

const HEATMAP_SWATCHES = [
  'rgba(255, 255, 255, 0.05)',
  'rgba(255, 219, 77, 0.22)',
  'rgba(255, 219, 77, 0.46)',
  'rgba(255, 196, 54, 0.74)',
  '#ffdb4d',
] as const;

function colorForMinutes(
  minutes: number,
  swatches: readonly [string, string, string, string, string],
): string {
  if (minutes <= 0) return swatches[0];
  if (minutes <= 10) return swatches[1];
  if (minutes <= 30) return swatches[2];
  if (minutes <= 60) return swatches[3];
  return swatches[4];
}

function chooseRowCount(width: number): number {
  if (width >= 680) return 1;
  if (width >= 380) return 2;
  return 4;
}

export interface ActivityHeatmapProps {
  stats: WrappedStats;
  swatches?: readonly [string, string, string, string, string];
}

export function ActivityHeatmap({ stats, swatches = HEATMAP_SWATCHES }: ActivityHeatmapProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(760);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;

    const measure = (w: number) => {
      const next = Math.round(w);
      if (next > 0) setContainerWidth(next);
    };
    measure(el.clientWidth);

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      measure(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const weeks = useMemo(() => {
    const today = new Date();
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + (6 - endDate.getDay()));

    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - 370);

    const builtWeeks: HeatmapDay[][] = [];
    let currentWeek: HeatmapDay[] = [];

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
        monthIndex: m,
        durationMin,
        tracksCount,
        topTrackLine: topTrack ? `${topTrack.title} — ${topTrack.artist}` : null,
        bgColor: colorForMinutes(durationMin, swatches),
      });

      if (currentWeek.length === 7) {
        builtWeeks.push(currentWeek);
        currentWeek = [];
      }

      curr.setDate(curr.getDate() + 1);
    }

    return builtWeeks;
  }, [stats.dailyListensDuration, stats.dailyListens, stats.dailyTopTrack, swatches]);

  const rowCount = chooseRowCount(containerWidth);
  const colsPerRow = Math.max(1, Math.ceil(weeks.length / rowCount));

  const rows = useMemo<HeatmapRow[]>(() => {
    const builtRows: HeatmapRow[] = [];
    for (let r = 0; r < rowCount; r++) {
      const start = r * colsPerRow;
      const slice = weeks.slice(start, start + colsPerRow);
      if (slice.length === 0) continue;

      const monthLabels: Array<{ name: string; colIndex: number }> = [];
      let lastMonth = -1;
      let lastLabelCol = -3;

      slice.forEach((week, colIdx) => {
        const refDay = week[week.length - 1] ?? week[0];
        if (!refDay) return;
        const m = refDay.monthIndex;
        if (m !== lastMonth) {
          if (colIdx - lastLabelCol >= 2) {
            monthLabels.push({ name: MONTHS_SHORT_RU[m] ?? '', colIndex: colIdx });
            lastLabelCol = colIdx;
          }
          lastMonth = m;
        }
      });

      builtRows.push({ id: r, weeks: slice, monthLabels });
    }
    return builtRows;
  }, [weeks, rowCount, colsPerRow]);

  const tooltipLeft = tooltip ? Math.max(12, Math.min(tooltip.x + 14, window.innerWidth - 256)) : 0;
  const tooltipTop = tooltip
    ? tooltip.y < 120
      ? tooltip.y + 18
      : Math.max(12, tooltip.y - 96)
    : 0;

  return (
    <div class="ym-glass-card bym-heatmap-card">
      <div class="bym-heatmap-header">
        <h3 class="bym-wrapped-card-title">Карта активности (минут прослушивания)</h3>
        <div class="bym-heatmap-legend">
          <span>Меньше</span>
          <div class="bym-heatmap-legend-swatches">
            {swatches.map((color) => (
              <span key={color} style={{ background: color }} />
            ))}
          </div>
          <span>Больше</span>
        </div>
      </div>

      <div ref={bodyRef} class="bym-heatmap-rows">
        {rows.map((row) => (
          <div
            key={row.id}
            class="bym-heatmap-grid"
            style={{ gridTemplateColumns: `24px repeat(${colsPerRow}, minmax(0, 1fr))` }}
          >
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

            {row.monthLabels.map((ml) => (
              <div
                key={`${row.id}-${ml.name}-${ml.colIndex}`}
                class="bym-heatmap-month-label"
                style={{ gridColumn: ml.colIndex + 2, gridRow: 1 }}
              >
                {ml.name}
              </div>
            ))}

            {row.weeks.map((week, colIdx) =>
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
        ))}
      </div>

      {tooltip && (
        <div
          class="bym-heatmap-tooltip"
          style={{
            left: `${tooltipLeft}px`,
            top: `${tooltipTop}px`,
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
