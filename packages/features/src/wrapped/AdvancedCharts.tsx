import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DEFAULT_WRAPPED_COVER } from './analytics.ts';
import type {
  CollaborationStats,
  TasteEvolutionData,
  TasteRadarAxis,
  TopArtistItem,
} from './types.ts';

const MONTH_SHORT = [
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

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0] ?? '?').slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
}

/* ==========================================
   1. TASTE RADAR (SPIDER) CHART
   ========================================== */
export interface TasteRadarChartProps {
  axes: readonly TasteRadarAxis[];
  accentColor?: string;
}

export function TasteRadarChart({
  axes,
  accentColor = 'var(--bym-w-accent, #ffdb4d)',
}: TasteRadarChartProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const count = axes.length;
  if (count < 3) return null;

  const cx = 175;
  const cy = 142;
  const maxR = 94;
  const rings = [0.25, 0.5, 0.75, 1];

  const pointAt = (index: number, ratio: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
      angle,
    };
  };

  const dataPoints = axes.map((axis, i) => ({
    ...axis,
    ...pointAt(i, clamp(axis.value, 4, 100) / 100),
    labelPos: pointAt(i, 1.24),
  }));

  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const activeAxis = activeIdx !== null ? axes[activeIdx] : null;

  return (
    <div class="bym-radar-wrap">
      <div class="bym-radar-svg-box">
        <svg viewBox="0 0 350 284" class="bym-radar-svg" role="img" aria-label="Радар вкуса">
          {rings.map((r) => {
            const ringPts = axes
              .map((_, i) => {
                const p = pointAt(i, r);
                return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={r}
                points={ringPts}
                fill="none"
                stroke={
                  r === 1
                    ? 'var(--bym-w-border-strong, rgba(255,255,255,0.14))'
                    : 'var(--bym-w-border, rgba(255,255,255,0.07))'
                }
                stroke-width="1"
              />
            );
          })}

          {axes.map((axis, i) => {
            const outer = pointAt(i, 1);
            return (
              <line
                key={axis.key}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke="var(--bym-w-border, rgba(255,255,255,0.08))"
                stroke-width="1"
              />
            );
          })}

          <polygon
            points={polygonPoints}
            fill={accentColor}
            fill-opacity="0.2"
            stroke={accentColor}
            stroke-width="2"
            stroke-linejoin="round"
          />

          {dataPoints.map((pt, i) => {
            const isActive = activeIdx === i;
            const cos = Math.cos(pt.angle);
            const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
            return (
              <g
                key={pt.key}
                tabIndex={0}
                style={{ cursor: 'pointer', outline: 'none' }}
                onMouseEnter={() => setActiveIdx(i)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(isActive ? null : i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveIdx(isActive ? null : i);
                  }
                }}
              >
                {isActive && (
                  <circle cx={pt.x} cy={pt.y} r="10" fill={accentColor} fill-opacity="0.22" />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isActive ? 5 : 3.5}
                  fill={isActive ? 'var(--bym-w-card, #16161b)' : accentColor}
                  stroke={accentColor}
                  stroke-width="2"
                />
                <text
                  x={pt.labelPos.x}
                  y={pt.labelPos.y + 3}
                  text-anchor={anchor}
                  fill={
                    isActive
                      ? 'var(--bym-w-text, #ffffff)'
                      : 'var(--bym-w-text-muted, rgba(255,255,255,0.68))'
                  }
                  font-size="11.5"
                  font-weight={isActive ? 700 : 500}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div class="bym-radar-footer">
        {activeAxis ? (
          <div class="bym-radar-detail">
            <span class="bym-radar-detail-title">
              {activeAxis.label}: <strong>{activeAxis.value}/100</strong>
            </span>
            <span class="bym-radar-detail-sub">{activeAxis.detail}</span>
          </div>
        ) : (
          <div class="bym-radar-pills">
            {axes.map((axis, idx) => (
              <button
                key={axis.key}
                type="button"
                class="bym-radar-pill"
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(idx)}
              >
                <span>{axis.label}</span>
                <strong>{axis.value}</strong>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==========================================
   2. STREAMGRAPH / BUMP CHART (EVOLUTION)
   ========================================== */
function smoothPolylinePath(points: ReadonlyArray<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  const first = points[0];
  if (!first) return '';
  if (points.length === 1) return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    if (!p1 || !p2) continue;
    const midX = (p1.x + p2.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${midX.toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function buildStreamPolygon(
  topPts: ReadonlyArray<{ x: number; y: number }>,
  bottomPts: ReadonlyArray<{ x: number; y: number }>,
): string {
  if (topPts.length === 0 || bottomPts.length === 0) return '';
  const topPath = smoothPolylinePath(topPts);
  const revBottom = [...bottomPts].reverse();
  const firstBot = revBottom[0];
  if (!firstBot) return '';
  let botPath = ` L ${firstBot.x.toFixed(1)} ${firstBot.y.toFixed(1)}`;
  for (let i = 0; i < revBottom.length - 1; i++) {
    const p1 = revBottom[i];
    const p2 = revBottom[i + 1];
    if (!p1 || !p2) continue;
    const midX = (p1.x + p2.x) / 2;
    botPath += ` C ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${midX.toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return `${topPath}${botPath} Z`;
}

export interface TasteEvolutionChartProps {
  data: TasteEvolutionData;
  seriesColors?: readonly string[];
}

export function TasteEvolutionChart({ data, seriesColors }: TasteEvolutionChartProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [source, setSource] = useState<'genres' | 'artists'>('genres');
  const [mode, setMode] = useState<'stream' | 'bump'>('stream');
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = (w: number) => {
      const next = Math.round(w);
      if (next > 0) setWidth(next);
    };
    update(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) update(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const rawSeries = source === 'genres' ? data.genres : data.artists;
  const series = useMemo(
    () =>
      seriesColors && seriesColors.length > 0
        ? rawSeries.map((s, idx) => ({
            ...s,
            color: seriesColors[idx % seriesColors.length] ?? s.color,
          }))
        : rawSeries,
    [rawSeries, seriesColors],
  );
  const hasData = series.some((s) => s.values.some((v) => v > 0));

  const svgW = Math.max(280, width);
  const svgH = svgW < 440 ? 210 : 244;
  const padLeft = mode === 'bump' ? 28 : 14;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 28;
  const plotW = Math.max(100, svgW - padLeft - padRight);
  const plotH = svgH - padTop - padBottom;
  const stepX = plotW / 11;

  const labelStep = svgW < 420 ? 2 : 1;

  // Streamgraph layers (centered silhouette)
  const streamLayers = useMemo(() => {
    if (!hasData || mode !== 'stream') return [];
    const monthTotals = new Array<number>(12).fill(0);
    for (let m = 0; m < 12; m++) {
      let sum = 0;
      for (const s of series) sum += s.values[m] ?? 0;
      monthTotals[m] = sum;
    }
    const maxTotal = Math.max(1, ...monthTotals);
    const baselines = monthTotals.map((tot) => (maxTotal - tot) / 2);
    const running = [...baselines];

    return series.map((s) => {
      const topPts: Array<{ x: number; y: number }> = [];
      const botPts: Array<{ x: number; y: number }> = [];
      for (let m = 0; m < 12; m++) {
        const x = padLeft + m * stepX;
        const y0Val = running[m] ?? 0;
        const y1Val = y0Val + (s.values[m] ?? 0);
        running[m] = y1Val;
        const yBottom = padTop + plotH - (y0Val / maxTotal) * plotH;
        const yTop = padTop + plotH - (y1Val / maxTotal) * plotH;
        topPts.push({ x, y: yTop });
        botPts.push({ x, y: yBottom });
      }
      return {
        series: s,
        path: buildStreamPolygon(topPts, botPts),
      };
    });
  }, [series, hasData, mode, padLeft, stepX, plotH]);

  // Bump chart tracks (rank 1..N)
  const rankCount = Math.max(2, series.length);
  const rankToY = (rank: number) =>
    padTop + ((rank - 1) / Math.max(1, rankCount - 1)) * (plotH - 12) + 6;

  const handlePointer = (event: PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * svgW;
    const idx = clamp(Math.round((svgX - padLeft) / stepX), 0, 11);
    setHoveredMonth(idx);
  };

  const monthBreakdown =
    hoveredMonth !== null
      ? series
          .map((s) => ({
            id: s.id,
            label: s.label,
            color: s.color,
            val: s.values[hoveredMonth] ?? 0,
            rank: s.ranks[hoveredMonth] ?? null,
          }))
          .filter((item) => item.val > 0)
          .sort((a, b) => b.val - a.val)
      : [];

  return (
    <div class="bym-evo-wrap">
      <div class="bym-evo-toolbar">
        <div class="bym-segmented" role="tablist" aria-label="Источник эволюции">
          <button
            type="button"
            class={source === 'genres' ? 'bym-seg-btn active' : 'bym-seg-btn'}
            onClick={() => setSource('genres')}
          >
            Жанры
          </button>
          <button
            type="button"
            class={source === 'artists' ? 'bym-seg-btn active' : 'bym-seg-btn'}
            onClick={() => setSource('artists')}
          >
            Артисты
          </button>
        </div>

        <div class="bym-segmented" role="tablist" aria-label="Вид графика">
          <button
            type="button"
            class={mode === 'stream' ? 'bym-seg-btn active' : 'bym-seg-btn'}
            onClick={() => setMode('stream')}
          >
            Потоки
          </button>
          <button
            type="button"
            class={mode === 'bump' ? 'bym-seg-btn active' : 'bym-seg-btn'}
            onClick={() => setMode('bump')}
          >
            Рейтинг
          </button>
        </div>
      </div>

      {!hasData ? (
        <div class="bym-wrapped-muted-note" style={{ padding: '24px 0' }}>
          Недостаточно данных по месяцам для построения эволюции.
        </div>
      ) : (
        <>
          <div class="bym-evo-readout" aria-live="polite">
            {hoveredMonth !== null ? (
              <div class="bym-evo-readout-row">
                <strong class="bym-evo-readout-month">{MONTH_SHORT[hoveredMonth]}</strong>
                {monthBreakdown.length > 0 ? (
                  <div class="bym-evo-readout-items">
                    {monthBreakdown.map((item) => (
                      <span key={item.id} class="bym-evo-readout-chip">
                        <span class="bym-donut-swatch" style={{ backgroundColor: item.color }} />
                        <span>{item.label}</span>
                        <strong>{mode === 'bump' && item.rank ? `#${item.rank}` : item.val}</strong>
                      </span>
                    ))}
                  </div>
                ) : (
                  <span class="bym-chart-pill-hint">Нет прослушиваний</span>
                )}
              </div>
            ) : (
              <span class="bym-chart-pill-hint">Наведите на месяц, чтобы сравнить фазы</span>
            )}
          </div>

          <div ref={stageRef} class="bym-evo-stage">
            <svg
              ref={svgRef}
              width={svgW}
              height={svgH}
              viewBox={`0 0 ${svgW} ${svgH}`}
              class="bym-evo-svg"
              role="img"
              aria-label="Эволюция вкусов по месяцам"
              onPointerMove={handlePointer}
              onPointerDown={handlePointer}
              onPointerLeave={() => setHoveredMonth(null)}
            >
              {mode === 'bump' &&
                Array.from({ length: rankCount }, (_, idx) => {
                  const rank = idx + 1;
                  const y = rankToY(rank);
                  return (
                    <g key={rank}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={svgW - padRight}
                        y2={y}
                        stroke="var(--bym-w-border, rgba(255,255,255,0.06))"
                        stroke-dasharray="3 4"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3.5}
                        text-anchor="end"
                        fill="var(--bym-w-text-dim, rgba(255,255,255,0.44))"
                        font-size="10.5"
                      >
                        #{rank}
                      </text>
                    </g>
                  );
                })}

              {mode === 'stream' &&
                streamLayers.map((layer) => {
                  const isDimmed = focusedId !== null && focusedId !== layer.series.id;
                  return (
                    <path
                      key={layer.series.id}
                      d={layer.path}
                      fill={layer.series.color}
                      fill-opacity={isDimmed ? 0.16 : 0.72}
                      stroke={layer.series.color}
                      stroke-opacity={isDimmed ? 0.25 : 0.95}
                      stroke-width="1.2"
                      style={{ transition: 'fill-opacity 0.16s ease' }}
                    />
                  );
                })}

              {mode === 'bump' &&
                series.map((s) => {
                  const isDimmed = focusedId !== null && focusedId !== s.id;
                  // Build contiguous segments where rank !== null
                  const segments: Array<Array<{ x: number; y: number; m: number; rank: number }>> =
                    [];
                  let currentSeg: Array<{ x: number; y: number; m: number; rank: number }> = [];
                  for (let m = 0; m < 12; m++) {
                    const rank = s.ranks[m];
                    if (rank !== null && rank !== undefined) {
                      currentSeg.push({ x: padLeft + m * stepX, y: rankToY(rank), m, rank });
                    } else if (currentSeg.length > 0) {
                      segments.push(currentSeg);
                      currentSeg = [];
                    }
                  }
                  if (currentSeg.length > 0) segments.push(currentSeg);

                  return (
                    <g
                      key={s.id}
                      style={{ opacity: isDimmed ? 0.22 : 1, transition: 'opacity 0.16s ease' }}
                    >
                      {segments.map((seg, segIdx) => (
                        <path
                          key={`${s.id}-${segIdx}`}
                          d={smoothPolylinePath(seg)}
                          fill="none"
                          stroke={s.color}
                          stroke-width="3"
                          stroke-linecap="round"
                        />
                      ))}
                      {segments.flat().map((pt) => (
                        <circle
                          key={`${s.id}-pt-${pt.m}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={hoveredMonth === pt.m ? 6 : 4}
                          fill="var(--bym-w-card, #16161b)"
                          stroke={s.color}
                          stroke-width="2.5"
                        />
                      ))}
                    </g>
                  );
                })}

              {hoveredMonth !== null && (
                <line
                  x1={padLeft + hoveredMonth * stepX}
                  y1={padTop}
                  x2={padLeft + hoveredMonth * stepX}
                  y2={padTop + plotH}
                  stroke="var(--bym-w-border-strong, rgba(255,255,255,0.24))"
                  stroke-dasharray="3 3"
                />
              )}

              {MONTH_SHORT.map((label, m) => {
                if (m % labelStep !== 0) return null;
                const x = padLeft + m * stepX;
                const anchor = m === 0 ? 'start' : m === 11 ? 'end' : 'middle';
                const isHov = hoveredMonth === m;
                return (
                  <text
                    key={label}
                    x={x}
                    y={svgH - 8}
                    text-anchor={anchor}
                    fill={
                      isHov
                        ? 'var(--bym-w-text, #ffffff)'
                        : 'var(--bym-w-text-dim, rgba(255,255,255,0.44))'
                    }
                    font-weight={isHov ? 600 : 400}
                    font-size="10.5"
                  >
                    {label}
                  </text>
                );
              })}
            </svg>
          </div>

          <div class="bym-evo-legend">
            {series.map((s) => (
              <button
                key={s.id}
                type="button"
                class={focusedId === s.id ? 'bym-evo-legend-pill active' : 'bym-evo-legend-pill'}
                onMouseEnter={() => setFocusedId(s.id)}
                onMouseLeave={() => setFocusedId(null)}
                onClick={() => setFocusedId(focusedId === s.id ? null : s.id)}
              >
                <span class="bym-donut-swatch" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ==========================================
   3. ARTIST BUBBLE PACK (SPIRAL COLLAGE)
   ========================================== */
interface PackedBubble {
  x: number;
  y: number;
  r: number;
  item: TopArtistItem;
  id: string;
  name: string;
  cover: string;
  minutes: number;
}

function packArtistBubbles(items: readonly TopArtistItem[]): {
  bubbles: PackedBubble[];
  viewBox: string;
} {
  if (items.length === 0) return { bubbles: [], viewBox: '0 0 400 300' };

  const maxDur = Math.max(1, ...items.map((a) => a.duration));
  const minDur = Math.min(...items.map((a) => a.duration));
  const span = Math.max(1, maxDur - minDur);

  const placed: PackedBubble[] = [];
  const padding = 5;

  items.forEach((item, idx) => {
    const norm = items.length === 1 ? 1 : (item.duration - minDur) / span;
    const r = 24 + Math.sqrt(Math.max(0, norm)) * 34;

    let bx = 0;
    let by = 0;

    if (idx > 0) {
      let angle = idx * 2.39996;
      let dist = 10;
      for (let step = 0; step < 650; step++) {
        const cx = Math.cos(angle) * dist;
        const cy = Math.sin(angle) * dist * 0.88;
        let overlaps = false;
        for (const other of placed) {
          const dx = cx - other.x;
          const dy = cy - other.y;
          const minDist = r + other.r + padding;
          if (dx * dx + dy * dy < minDist * minDist) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          bx = cx;
          by = cy;
          break;
        }
        angle += 0.32;
        dist += 0.68;
      }
    }

    placed.push({
      x: bx,
      y: by,
      r,
      item,
      id: item.artist?.id ?? `artist-${idx}`,
      name: item.artist?.name ?? 'Неизвестный',
      cover: item.artist?.cover || DEFAULT_WRAPPED_COVER,
      minutes: Math.round(item.duration / 60),
    });
  });

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const b of placed) {
    minX = Math.min(minX, b.x - b.r);
    maxX = Math.max(maxX, b.x + b.r);
    minY = Math.min(minY, b.y - b.r);
    maxY = Math.max(maxY, b.y + b.r);
  }
  const margin = 12;
  const vbX = minX - margin;
  const vbY = minY - margin;
  const vbW = Math.max(160, maxX - minX + margin * 2);
  const vbH = Math.max(140, maxY - minY + margin * 2);

  return {
    bubbles: placed,
    viewBox: `${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`,
  };
}

export interface ArtistBubblePackProps {
  artists: readonly TopArtistItem[];
  onOpenArtist: (artistId: string) => void;
}

export function ArtistBubblePack({ artists, onOpenArtist }: ArtistBubblePackProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { bubbles, viewBox } = useMemo(() => packArtistBubbles(artists), [artists]);
  const hovered = hoveredId ? bubbles.find((b) => b.id === hoveredId) : null;

  if (bubbles.length === 0) {
    return <div class="bym-wrapped-muted-note">Пока недостаточно данных по артистам.</div>;
  }

  return (
    <div class="bym-bubble-wrap">
      <div class="bym-chart-readout-bar" aria-live="polite">
        {hovered ? (
          <div class="bym-chart-pill-readout">
            <span class="bym-chart-pill-label">{hovered.name}</span>
            <strong class="bym-chart-pill-val">{hovered.minutes} мин.</strong>
          </div>
        ) : (
          <div class="bym-chart-pill-hint">Нажмите на артиста, чтобы открыть страницу</div>
        )}
      </div>

      <div class="bym-bubble-stage">
        <svg viewBox={viewBox} class="bym-bubble-svg" role="img" aria-label="Облако топ-артистов">
          <defs>
            {bubbles.map((b, idx) => (
              <clipPath key={`clip-${b.id}-${idx}`} id={`bym-bubble-clip-${idx}`}>
                <circle cx={b.x} cy={b.y} r={Math.max(1, b.r - 1.5)} />
              </clipPath>
            ))}
          </defs>

          {bubbles.map((b, idx) => {
            const isHovered = hoveredId === b.id;
            const isDimmed = hoveredId !== null && !isHovered;
            return (
              <g
                key={`${b.id}-${idx}`}
                tabIndex={b.item.artist?.id ? 0 : undefined}
                style={{
                  cursor: b.item.artist?.id ? 'pointer' : 'default',
                  opacity: isDimmed ? 0.45 : 1,
                  transition: 'opacity 0.16s ease',
                  outline: 'none',
                }}
                onMouseEnter={() => setHoveredId(b.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => {
                  if (b.item.artist?.id) onOpenArtist(b.item.artist.id);
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && b.item.artist?.id) {
                    e.preventDefault();
                    onOpenArtist(b.item.artist.id);
                  }
                }}
              >
                <circle cx={b.x} cy={b.y} r={b.r} fill="var(--bym-w-surface, #23232b)" />
                <text
                  x={b.x}
                  y={b.y + 4}
                  text-anchor="middle"
                  fill="var(--bym-w-text-dim, rgba(255,255,255,0.45))"
                  font-size={Math.max(10, Math.round(b.r * 0.38))}
                  font-weight="700"
                >
                  {initialsOf(b.name)}
                </text>
                <image
                  href={b.cover}
                  x={b.x - b.r}
                  y={b.y - b.r}
                  width={b.r * 2}
                  height={b.r * 2}
                  preserveAspectRatio="xMidYMid slice"
                  clip-path={`url(#bym-bubble-clip-${idx})`}
                />
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={b.r}
                  fill="none"
                  stroke={
                    isHovered || idx === 0
                      ? 'var(--bym-w-accent, #ffdb4d)'
                      : 'var(--bym-w-border-strong, rgba(255,255,255,0.16))'
                  }
                  stroke-width={isHovered ? 3 : idx === 0 ? 2.2 : 1.2}
                />
                {b.r >= 38 && (
                  <g pointer-events="none">
                    <rect
                      x={b.x - b.r * 0.78}
                      y={b.y + b.r * 0.28}
                      width={b.r * 1.56}
                      height={16}
                      rx={8}
                      fill="rgba(12, 12, 16, 0.78)"
                    />
                    <text
                      x={b.x}
                      y={b.y + b.r * 0.28 + 11.5}
                      text-anchor="middle"
                      fill="#ffffff"
                      font-size="9.5"
                      font-weight="600"
                    >
                      {b.name.length > 14 ? `${b.name.slice(0, 13)}…` : b.name}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/* ==========================================
   4. COLLABORATIONS & ARTIST NETWORK GRAPH
   ========================================== */
export interface CollaborationGraphProps {
  stats: CollaborationStats;
  onOpenArtist: (artistId: string) => void;
}

export function CollaborationGraph({ stats, onOpenArtist }: CollaborationGraphProps) {
  const [hoveredArtistId, setHoveredArtistId] = useState<string | null>(null);

  if (stats.pairs.length === 0) {
    return (
      <div class="bym-wrapped-muted-note">
        Совместные треки появятся здесь, когда в истории накопятся фиты двух и более артистов.
      </div>
    );
  }

  const nodes = stats.nodes;
  const cx = 190;
  const cy = 140;
  const orbitR = nodes.length <= 3 ? 74 : 96;
  const maxWeight = Math.max(1, ...nodes.map((n) => n.weight));
  const maxEdge = Math.max(1, ...stats.pairs.map((p) => p.listens));

  const positioned = new Map<
    string,
    { x: number; y: number; r: number; name: string; cover: string; id: string }
  >();
  nodes.forEach((node, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / Math.max(1, nodes.length);
    const r = 16 + (node.weight / maxWeight) * 10;
    positioned.set(node.artist.id, {
      id: node.artist.id,
      name: node.artist.name,
      cover: node.artist.cover || DEFAULT_WRAPPED_COVER,
      x: cx + Math.cos(angle) * orbitR,
      y: cy + Math.sin(angle) * orbitR,
      r,
    });
  });

  const visibleEdges = stats.pairs.filter(
    (p) => positioned.has(p.artistA.id) && positioned.has(p.artistB.id),
  );

  return (
    <div class="bym-collab-layout">
      {nodes.length >= 2 && (
        <div class="bym-collab-graph-box">
          <svg
            viewBox="0 0 380 280"
            class="bym-collab-svg"
            role="img"
            aria-label="Граф коллабораций артистов"
          >
            <defs>
              {nodes.map((n, idx) => {
                const pos = positioned.get(n.artist.id);
                if (!pos) return null;
                return (
                  <clipPath key={`collab-clip-${n.artist.id}`} id={`bym-collab-clip-${idx}`}>
                    <circle cx={pos.x} cy={pos.y} r={pos.r - 1} />
                  </clipPath>
                );
              })}
            </defs>

            {visibleEdges.map((pair) => {
              const a = positioned.get(pair.artistA.id);
              const b = positioned.get(pair.artistB.id);
              if (!a || !b) return null;
              const isConnected =
                hoveredArtistId === pair.artistA.id || hoveredArtistId === pair.artistB.id;
              const strokeW = 1.4 + (pair.listens / maxEdge) * 3.2;
              return (
                <line
                  key={`${pair.artistA.id}-${pair.artistB.id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="var(--bym-w-accent, #ffdb4d)"
                  stroke-width={strokeW}
                  stroke-opacity={isConnected ? 0.92 : hoveredArtistId ? 0.14 : 0.36}
                />
              );
            })}

            {nodes.map((n, idx) => {
              const pos = positioned.get(n.artist.id);
              if (!pos) return null;
              const isHov = hoveredArtistId === pos.id;
              return (
                <g
                  key={pos.id}
                  tabIndex={0}
                  style={{ cursor: 'pointer', outline: 'none' }}
                  onMouseEnter={() => setHoveredArtistId(pos.id)}
                  onMouseLeave={() => setHoveredArtistId(null)}
                  onClick={() => onOpenArtist(pos.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenArtist(pos.id);
                    }
                  }}
                >
                  <circle cx={pos.x} cy={pos.y} r={pos.r} fill="var(--bym-w-surface, #23232b)" />
                  <image
                    href={pos.cover}
                    x={pos.x - pos.r}
                    y={pos.y - pos.r}
                    width={pos.r * 2}
                    height={pos.r * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clip-path={`url(#bym-collab-clip-${idx})`}
                  />
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={pos.r}
                    fill="none"
                    stroke={
                      isHov
                        ? 'var(--bym-w-accent, #ffdb4d)'
                        : 'var(--bym-w-border-strong, rgba(255,255,255,0.22))'
                    }
                    stroke-width={isHov ? 2.5 : 1.4}
                  />
                  <text
                    x={pos.x}
                    y={pos.y + pos.r + 13}
                    text-anchor="middle"
                    fill={
                      isHov
                        ? 'var(--bym-w-text, #ffffff)'
                        : 'var(--bym-w-text-muted, rgba(255,255,255,0.68))'
                    }
                    font-size="10.5"
                    font-weight={isHov ? 700 : 500}
                  >
                    {pos.name.length > 14 ? `${pos.name.slice(0, 13)}…` : pos.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <div class="bym-collab-list">
        {stats.pairs.map((pair) => (
          <div
            key={`${pair.artistA.id}-${pair.artistB.id}`}
            class="bym-collab-row"
            onMouseEnter={() => setHoveredArtistId(pair.artistA.id)}
            onMouseLeave={() => setHoveredArtistId(null)}
          >
            <div class="bym-collab-avatars">
              <img
                src={pair.artistA.cover || DEFAULT_WRAPPED_COVER}
                alt={pair.artistA.name}
                class="bym-collab-avatar"
              />
              <img
                src={pair.artistB.cover || DEFAULT_WRAPPED_COVER}
                alt={pair.artistB.name}
                class="bym-collab-avatar bym-collab-avatar--second"
              />
            </div>
            <div class="bym-collab-names">
              <button
                type="button"
                class="bym-wrapped-link-btn"
                onClick={() => onOpenArtist(pair.artistA.id)}
              >
                {pair.artistA.name}
              </button>
              <span class="bym-collab-sep">×</span>
              <button
                type="button"
                class="bym-wrapped-link-btn"
                onClick={() => onOpenArtist(pair.artistB.id)}
              >
                {pair.artistB.name}
              </button>
              <div class="bym-collab-sub">
                {pair.sharedTracks}{' '}
                {pair.sharedTracks === 1
                  ? 'совм. трек'
                  : pair.sharedTracks < 5
                    ? 'совм. трека'
                    : 'совм. треков'}
              </div>
            </div>
            <strong class="bym-wrapped-list-metric">
              {pair.listens} <span class="bym-wrapped-list-unit">раз</span>
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}
