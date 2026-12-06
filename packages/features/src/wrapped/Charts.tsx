import { useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface AreaLineChartProps {
  labels: readonly string[];
  values: readonly number[];
  strokeColor: string;
  gradientId: string;
  unitLabel?: string;
  xLabelStep?: number;
  axisColor?: string;
  gridColor?: string;
  baselineColor?: string;
  crosshairColor?: string;
  dotCenterColor?: string;
  activeTextColor?: string;
}

interface PlotPoint {
  x: number;
  y: number;
  v: number;
  label: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Monotone cubic interpolation (Fritsch-Carlson) so curves stay smooth
 * without overshooting peaks or dipping below the zero baseline.
 */
function buildMonotonePath(points: readonly PlotPoint[], minY: number, maxY: number): string {
  const n = points.length;
  if (n === 0) return '';
  const first = points[0];
  if (!first) return '';
  if (n === 1) return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;

  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (!p1 || !p2) continue;
    const dx = p2.x - p1.x;
    slopes.push(dx !== 0 ? (p2.y - p1.y) / dx : 0);
  }

  const tangents = new Array<number>(n).fill(0);
  tangents[0] = slopes[0] ?? 0;
  tangents[n - 1] = slopes[n - 2] ?? 0;

  for (let i = 1; i < n - 1; i++) {
    const prev = slopes[i - 1] ?? 0;
    const next = slopes[i] ?? 0;
    if (prev * next <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (prev + next) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const d = slopes[i] ?? 0;
    if (d === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = (tangents[i] ?? 0) / d;
    const b = (tangents[i + 1] ?? 0) / d;
    const magSq = a * a + b * b;
    if (magSq > 9) {
      const tau = 3 / Math.sqrt(magSq);
      tangents[i] = tau * a * d;
      tangents[i + 1] = tau * b * d;
    }
  }

  let path = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (!p1 || !p2) continue;
    const dx = (p2.x - p1.x) / 3;
    const cp1x = p1.x + dx;
    const cp1y = clamp(p1.y + (tangents[i] ?? 0) * dx, minY, maxY);
    const cp2x = p2.x - dx;
    const cp2y = clamp(p2.y - (tangents[i + 1] ?? 0) * dx, minY, maxY);
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return path;
}

function buildYTicks(maxVal: number): number[] {
  if (maxVal <= 4) {
    const ticks: number[] = [];
    for (let v = 0; v <= maxVal; v++) {
      ticks.push(v);
    }
    return ticks;
  }
  const seen = new Set<number>();
  for (const ratio of [0, 0.25, 0.5, 0.75, 1]) {
    seen.add(Math.round(maxVal * ratio));
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function AreaLineChart({
  labels,
  values,
  strokeColor,
  gradientId,
  unitLabel = 'тр.',
  xLabelStep = 1,
  axisColor = 'var(--bym-w-text-dim, rgba(255,255,255,0.44))',
  gridColor = 'var(--bym-w-border, rgba(255,255,255,0.06))',
  baselineColor = 'var(--bym-w-border-strong, rgba(255,255,255,0.12))',
  crosshairColor = 'var(--bym-w-border-strong, rgba(255,255,255,0.22))',
  dotCenterColor = 'var(--bym-w-card, #16161b)',
  activeTextColor = 'var(--bym-w-text, #ffffff)',
}: AreaLineChartProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [boxSize, setBoxSize] = useState({ width: 520, height: 226 });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = (rawW: number, rawH: number) => {
      const nextW = Math.round(rawW);
      const nextH = Math.round(rawH);
      if (nextW <= 0) return;
      setBoxSize((prev) => {
        const resolvedH = nextH >= 150 ? nextH : nextW < 400 ? 196 : 226;
        if (prev.width === nextW && prev.height === resolvedH) return prev;
        return { width: nextW, height: resolvedH };
      });
    };

    update(el.clientWidth, el.clientHeight);

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      update(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = Math.max(240, boxSize.width);
  const isCompact = width < 400;
  const height = clamp(boxSize.height, isCompact ? 186 : 206, 460);

  const maxVal = Math.max(1, ...values);
  const yTickValues = buildYTicks(maxVal);
  const maxLabelChars = Math.max(2, String(Math.round(maxVal)).length);
  const padLeft = Math.max(28, maxLabelChars * 7 + 14);
  const padRight = 14;
  const padTop = 16;
  const padBottom = 28;
  const plotW = Math.max(80, width - padLeft - padRight);
  const plotH = Math.max(80, height - padTop - padBottom);

  const count = Math.max(1, values.length);
  const stepX = count > 1 ? plotW / (count - 1) : 0;

  const points: PlotPoint[] = values.map((v, i) => ({
    x: count > 1 ? padLeft + i * stepX : padLeft + plotW / 2,
    y: padTop + plotH - (v / maxVal) * plotH,
    v,
    label: labels[i] ?? '',
  }));

  const linePath = buildMonotonePath(points, padTop, padTop + plotH);
  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const baselineY = padTop + plotH;
  const areaPath =
    linePath && firstPt && lastPt
      ? `${linePath} L ${lastPt.x.toFixed(1)} ${baselineY.toFixed(1)} L ${firstPt.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : '';

  // Adapt X-axis label stride to actual container width so labels never collide
  const longestXLabel = labels.reduce((max, l) => Math.max(max, l.length), 3);
  const minLabelPx = Math.max(36, longestXLabel * 7.5 + 14);
  const maxVisibleLabels = Math.max(2, Math.floor(plotW / minLabelPx));
  const autoStep = Math.max(1, Math.ceil(count / maxVisibleLabels));
  const effectiveStep = Math.max(xLabelStep, autoStep);

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const showAllDots = count <= 14 && !isCompact;

  const handlePointer = (event: PointerEvent) => {
    const svg = svgRef.current;
    if (!svg || points.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * width;
    if (count === 1) {
      setHoveredIdx(0);
      return;
    }
    const idx = clamp(Math.round((svgX - padLeft) / stepX), 0, count - 1);
    setHoveredIdx(idx);
  };

  return (
    <div class="bym-svg-chart-wrap">
      <div class="bym-chart-readout-bar" aria-live="polite">
        {hovered ? (
          <div class="bym-chart-pill-readout">
            <span class="bym-chart-pill-label">{hovered.label}</span>
            <strong class="bym-chart-pill-val">
              {hovered.v} {unitLabel}
            </strong>
          </div>
        ) : (
          <div class="bym-chart-pill-hint">Наведите на график</div>
        )}
      </div>

      <div ref={stageRef} class="bym-svg-chart-stage">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          class="bym-svg-chart"
          role="img"
          aria-label="График активности"
          onPointerMove={handlePointer}
          onPointerDown={handlePointer}
          onPointerLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color={strokeColor} stop-opacity="0.32" />
              <stop offset="85%" stop-color={strokeColor} stop-opacity="0.04" />
              <stop offset="100%" stop-color={strokeColor} stop-opacity="0.0" />
            </linearGradient>
          </defs>

          {yTickValues.map((val) => {
            const ratio = maxVal > 0 ? val / maxVal : 0;
            const y = padTop + plotH * (1 - ratio);
            return (
              <g key={val}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke={val === 0 ? baselineColor : gridColor}
                  stroke-width="1"
                  stroke-dasharray={val === 0 ? undefined : '3 4'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  text-anchor="end"
                  fill={axisColor}
                  font-size="10.5"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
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
              stroke-width="2.25"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          )}

          {hovered && (
            <line
              x1={hovered.x}
              y1={padTop}
              x2={hovered.x}
              y2={baselineY}
              stroke={crosshairColor}
              stroke-width="1"
              stroke-dasharray="3 3"
            />
          )}

          {points.map((pt, i) => {
            const isHovered = hoveredIdx === i;
            const showXLabel = i % effectiveStep === 0;
            const textAnchor = i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle';
            const labelX =
              i === 0
                ? Math.max(padLeft, pt.x)
                : i === count - 1
                  ? Math.min(width - padRight, pt.x)
                  : pt.x;

            return (
              <g key={`${pt.label}-${i}`}>
                {showXLabel && (
                  <text
                    x={labelX}
                    y={height - 8}
                    text-anchor={textAnchor}
                    fill={isHovered ? activeTextColor : axisColor}
                    font-weight={isHovered ? 600 : 400}
                    font-size="10.5"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {pt.label}
                  </text>
                )}
                {isHovered && (
                  <circle cx={pt.x} cy={pt.y} r="9" fill={strokeColor} fill-opacity="0.2" />
                )}
                {(showAllDots || isHovered) && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 4.5 : 2.5}
                    fill={isHovered ? dotCenterColor : strokeColor}
                    stroke={isHovered ? strokeColor : 'none'}
                    stroke-width={isHovered ? 2.5 : 0}
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>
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
  const radius = 82;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const arcs = slices.map((slice, idx) => {
    const ratio = total > 0 ? slice.value / total : 0;
    const pct = Math.round(ratio * 100);
    const gap = slices.length > 1 && ratio > 0.025 ? 2.5 : 0;
    const dashLen = Math.max(0, ratio * circumference - gap);
    const dashOffset = -cumulative * circumference;
    cumulative += ratio;
    return { ...slice, idx, pct, dashLen, dashOffset };
  });

  const active = hoveredIdx !== null ? arcs[hoveredIdx] : null;

  return (
    <div class="bym-donut-layout">
      <div class="bym-donut-svg-wrap">
        <svg viewBox="0 0 220 220" class="bym-donut-svg" role="img" aria-label="Круговая диаграмма">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="var(--bym-w-track-bg, rgba(255,255,255,0.06))"
            stroke-width={strokeWidth}
          />
          {total > 0 &&
            arcs.map((arc) => {
              const isActive = hoveredIdx === arc.idx;
              const isDimmed = hoveredIdx !== null && !isActive;
              return (
                <circle
                  key={`${arc.label}-${arc.idx}`}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  stroke-width={isActive ? strokeWidth + 5 : strokeWidth}
                  stroke-dasharray={`${arc.dashLen} ${circumference}`}
                  stroke-dashoffset={arc.dashOffset}
                  stroke-linecap="butt"
                  transform={`rotate(-90 ${cx} ${cy})`}
                  style={{
                    transition: 'stroke-width 0.16s ease, opacity 0.16s ease',
                    opacity: isDimmed ? 0.35 : 1,
                    cursor: 'pointer',
                  }}
                  onMouseEnter={() => setHoveredIdx(arc.idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            })}
        </svg>
        <div class="bym-donut-center">
          <div class="bym-donut-center-value">{active ? active.value : total}</div>
          <div class="bym-donut-center-label" title={active ? active.label : unitLabel}>
            {active ? active.label : unitLabel}
          </div>
          {active && <div class="bym-donut-center-pct">{active.pct}%</div>}
        </div>
      </div>

      <div class="bym-donut-legend">
        {arcs.map((arc) => (
          <div
            key={`${arc.label}-${arc.idx}`}
            class={
              hoveredIdx === arc.idx ? 'bym-donut-legend-item active' : 'bym-donut-legend-item'
            }
            onMouseEnter={() => setHoveredIdx(arc.idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <span class="bym-donut-swatch" style={{ backgroundColor: arc.color }} />
            <span class="bym-donut-legend-name" title={arc.label}>
              {arc.label}
            </span>
            <span class="bym-donut-legend-val">
              {arc.value} {unitLabel}
            </span>
            <span class="bym-donut-legend-pct">{arc.pct}%</span>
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
          const isDimmed = hoveredIdx !== null && hoveredIdx !== idx;
          return (
            <div
              key={`${item.label}-${idx}`}
              class="bym-hbar-item"
              style={{ opacity: isDimmed ? 0.52 : 1 }}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div class="bym-hbar-header">
                <span class="bym-hbar-label" title={item.label}>
                  {item.label}
                </span>
                <span class="bym-hbar-val">
                  {item.value}
                  {unitLabel ? ` ${unitLabel}` : ''}
                </span>
              </div>
              <div class="bym-hbar-track">
                <div
                  class="bym-hbar-fill"
                  style={{
                    width: `${item.value > 0 ? Math.max(3, pct) : 0}%`,
                    background: barColor,
                  }}
                />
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
      <div class="bym-chart-readout-bar" aria-live="polite">
        {hovered ? (
          <div class="bym-chart-pill-readout">
            <span class="bym-chart-pill-label">{hovered.label}</span>
            <strong class="bym-chart-pill-val">
              {hovered.value} {unitLabel}
            </strong>
          </div>
        ) : (
          <div class="bym-chart-pill-hint">Наведите на столбец</div>
        )}
      </div>

      <div class="bym-vbar-grid">
        {items.map((item, idx) => {
          const pct = Math.round((item.value / maxVal) * 100);
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={`${item.label}-${idx}`}
              class={isHovered ? 'bym-vbar-col active' : 'bym-vbar-col'}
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
                    opacity: hoveredIdx === null || isHovered ? 1 : 0.36,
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
