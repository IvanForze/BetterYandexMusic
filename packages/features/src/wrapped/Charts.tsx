import { useState } from 'preact/hooks';

export interface AreaLineChartProps {
  labels: readonly string[];
  values: readonly number[];
  strokeColor: string;
  gradientId: string;
  unitLabel?: string;
  xLabelStep?: number;
}

function buildSmoothPath(points: ReadonlyArray<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  const first = points[0];
  if (!first) return '';
  if (points.length === 1) return `M ${first.x} ${first.y}`;

  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)] ?? first;
    const p1 = points[i] ?? first;
    const p2 = points[i + 1] ?? first;
    const p3 = points[Math.min(points.length - 1, i + 2)] ?? p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function AreaLineChart({
  labels,
  values,
  strokeColor,
  gradientId,
  unitLabel = 'тр.',
  xLabelStep = 1,
}: AreaLineChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 560;
  const height = 220;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(1, ...values);
  const count = Math.max(1, values.length);
  const stepX = count > 1 ? plotW / (count - 1) : 0;

  const points = values.map((v, i) => ({
    x: padLeft + i * stepX,
    y: padTop + plotH - (v / maxVal) * plotH,
    v,
    label: labels[i] ?? '',
  }));

  const linePath = buildSmoothPath(points);
  const lastPt = points[points.length - 1];
  const firstPt = points[0];
  const areaPath =
    linePath && firstPt && lastPt
      ? `${linePath} L ${lastPt.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${firstPt.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div class="bym-svg-chart-wrap">
      {hovered && (
        <div class="bym-chart-pill-readout">
          <strong>{hovered.label}</strong>: {hovered.v} {unitLabel}
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        class="bym-svg-chart"
        role="img"
        aria-label="График активности"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color={strokeColor} stop-opacity="0.38" />
            <stop offset="100%" stop-color={strokeColor} stop-opacity="0.0" />
          </linearGradient>
        </defs>

        {yTicks.map((ratio) => {
          const y = padTop + plotH * (1 - ratio);
          const val = Math.round(maxVal * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                stroke-width="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                text-anchor="end"
                fill="rgba(255,255,255,0.45)"
                font-size="10"
              >
                {val}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        )}

        {points.map((pt, i) => {
          const isHovered = hoveredIdx === i;
          return (
            <g key={`${pt.label}-${i}`}>
              {i % xLabelStep === 0 && (
                <text
                  x={pt.x}
                  y={height - 8}
                  text-anchor="middle"
                  fill={isHovered ? '#ffffff' : 'rgba(255,255,255,0.45)'}
                  font-size="10"
                >
                  {pt.label}
                </text>
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 5 : 2.5}
                fill={strokeColor}
                stroke={isHovered ? '#ffffff' : 'none'}
                stroke-width="1.5"
              />
              <rect
                x={pt.x - Math.max(8, stepX / 2)}
                y={padTop}
                width={Math.max(16, stepX)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

export interface DonutChartProps {
  slices: readonly DonutSlice[];
  unitLabel: string;
}

export function DonutChart({ slices, unitLabel }: DonutChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const cx = 110;
  const cy = 110;
  const radius = 78;
  const strokeWidth = 28;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = slices.map((slice, idx) => {
    const ratio = total > 0 ? slice.value / total : 0;
    const dashLen = ratio * circumference;
    const dashOffset = -cumulative * circumference;
    cumulative += ratio;
    return { ...slice, idx, dashLen, dashOffset };
  });

  const active = hoveredIdx !== null ? slices[hoveredIdx] : null;

  return (
    <div class="bym-donut-layout">
      <div class="bym-donut-svg-wrap">
        <svg viewBox="0 0 220 220" class="bym-donut-svg" role="img" aria-label="Круговая диаграмма">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="rgba(255,255,255,0.06)"
            stroke-width={strokeWidth}
          />
          {total > 0 &&
            arcs.map((arc) => (
              <circle
                key={`${arc.label}-${arc.idx}`}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={arc.color}
                stroke-width={hoveredIdx === arc.idx ? strokeWidth + 5 : strokeWidth}
                stroke-dasharray={`${arc.dashLen} ${circumference}`}
                stroke-dashoffset={arc.dashOffset}
                transform={`rotate(-90 ${cx} ${cy})`}
                style={{ transition: 'stroke-width 0.15s ease', cursor: 'pointer' }}
                onMouseEnter={() => setHoveredIdx(arc.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            ))}
        </svg>
        <div class="bym-donut-center">
          <div class="bym-donut-center-value">{active ? active.value : total}</div>
          <div class="bym-donut-center-label">{active ? active.label : unitLabel}</div>
        </div>
      </div>

      <div class="bym-donut-legend">
        {slices.map((slice, idx) => (
          <div
            key={`${slice.label}-${idx}`}
            class={hoveredIdx === idx ? 'bym-donut-legend-item active' : 'bym-donut-legend-item'}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <span class="bym-donut-swatch" style={{ backgroundColor: slice.color }} />
            <span class="bym-donut-legend-name">{slice.label}</span>
            <span class="bym-donut-legend-val">
              {slice.value} {unitLabel}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface BarItem {
  label: string;
  value: number;
}

export interface BarChartProps {
  items: readonly BarItem[];
  barColor: string;
  horizontal?: boolean;
  unitLabel?: string;
}

export function BarChart({ items, barColor, horizontal = false, unitLabel = '' }: BarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...items.map((item) => item.value));

  if (horizontal) {
    return (
      <div class="bym-hbar-list">
        {items.map((item, idx) => {
          const pct = Math.round((item.value / maxVal) * 100);
          return (
            <div key={`${item.label}-${idx}`} class="bym-hbar-row">
              <div class="bym-hbar-label" title={item.label}>
                {item.label}
              </div>
              <div class="bym-hbar-track">
                <div
                  class="bym-hbar-fill"
                  style={{ width: `${Math.max(4, pct)}%`, background: barColor }}
                />
              </div>
              <div class="bym-hbar-val">
                {item.value}
                {unitLabel ? ` ${unitLabel}` : ''}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  const hovered = hoveredIdx !== null ? items[hoveredIdx] : null;
  return (
    <div class="bym-vbar-wrap">
      {hovered && (
        <div class="bym-chart-pill-readout">
          <strong>{hovered.label}</strong>: {hovered.value} {unitLabel}
        </div>
      )}
      <div class="bym-vbar-grid">
        {items.map((item, idx) => {
          const pct = Math.round((item.value / maxVal) * 100);
          return (
            <div
              key={`${item.label}-${idx}`}
              class="bym-vbar-col"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div class="bym-vbar-count">{item.value > 0 ? item.value : ''}</div>
              <div class="bym-vbar-track">
                <div
                  class="bym-vbar-fill"
                  style={{
                    height: `${item.value > 0 ? Math.max(6, pct) : 0}%`,
                    background: barColor,
                    opacity: hoveredIdx === null || hoveredIdx === idx ? 1 : 0.45,
                  }}
                />
              </div>
              <div class="bym-vbar-label" title={item.label}>
                {item.label}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
