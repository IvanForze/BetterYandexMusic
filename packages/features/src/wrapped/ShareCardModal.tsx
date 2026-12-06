import { useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_WRAPPED_COVER } from './analytics.ts';
import type { WrappedPeriod, WrappedStats } from './types.ts';

const PERIOD_BADGE_LABELS: Record<WrappedPeriod, string> = {
  all: 'Всё время',
  year: `${new Date().getFullYear()} год`,
  '30d': 'Последние 30 дней',
  '7d': 'Последние 7 дней',
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function loadSafeImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url || url === DEFAULT_WRAPPED_COVER) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function renderPosterCanvas(
  canvas: HTMLCanvasElement,
  stats: WrappedStats,
  period: WrappedPeriod,
  themeAccent = '#ffdb4d',
): Promise<void> {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fontStack =
    '"Yandex Sans Text", "YS Text", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

  // Background
  ctx.fillStyle = '#0c0c10';
  ctx.fillRect(0, 0, W, H);

  // Subtle warm Yandex Yellow glow at top-left & palette tint at bottom-right
  const topGlow = ctx.createRadialGradient(140, 120, 20, 140, 120, 560);
  topGlow.addColorStop(0, 'rgba(255, 219, 77, 0.14)');
  topGlow.addColorStop(1, 'rgba(255, 219, 77, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, H);

  const accentColor = stats.top3Genres[0]?.color ?? '#ff9f43';
  const botGlow = ctx.createRadialGradient(W - 120, H - 140, 20, W - 120, H - 140, 520);
  botGlow.addColorStop(0, `${accentColor}26`);
  botGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = botGlow;
  ctx.fillRect(0, 0, W, H);

  const pad = 64;
  const contentW = W - pad * 2;

  // Header
  ctx.fillStyle = themeAccent;
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillText('BETTERYANDEXMUSIC • WRAPPED', pad, 96);

  // Period pill on top right
  const periodLabel = PERIOD_BADGE_LABELS[period];
  ctx.font = `600 20px ${fontStack}`;
  const pillTextW = ctx.measureText(periodLabel).width;
  const pillW = pillTextW + 36;
  const pillX = W - pad - pillW;
  drawRoundRect(ctx, pillX, 66, pillW, 42, 21);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(periodLabel, pillX + 18, 94);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 56px ${fontStack}`;
  ctx.fillText('Мои музыкальные итоги', pad, 174);

  // Bento KPI Row (3 cards)
  const kpiY = 216;
  const kpiH = 148;
  const kpiGap = 22;
  const kpiW = (contentW - kpiGap * 2) / 3;

  const kpis = [
    { value: String(stats.totalListens), label: 'ТРЕКОВ', color: themeAccent },
    { value: `${stats.totalHours} ч`, label: 'ВРЕМЯ МУЗЫКИ', color: '#ff9f43' },
    {
      value:
        stats.obsession.listeningStreak.longestDays > 0
          ? `${stats.obsession.listeningStreak.longestDays} дн.`
          : `${stats.completion.completionRate}%`,
      label: stats.obsession.listeningStreak.longestDays > 0 ? 'МАКС. СТРИК' : 'ДОСЛУШАНО',
      color: '#ffffff',
    },
  ];

  kpis.forEach((kpi, i) => {
    const x = pad + i * (kpiW + kpiGap);
    drawRoundRect(ctx, x, kpiY, kpiW, kpiH, 24);
    ctx.fillStyle = '#16161c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = kpi.color;
    ctx.font = `800 50px ${fontStack}`;
    ctx.fillText(kpi.value, x + 28, kpiY + 78);

    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = `600 17px ${fontStack}`;
    ctx.fillText(kpi.label, x + 28, kpiY + 116);
  });

  // Persona Card
  const personaY = 388;
  const personaH = 114;
  drawRoundRect(ctx, pad, personaY, contentW, personaH, 24);
  ctx.fillStyle = 'rgba(255, 219, 77, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 219, 77, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = themeAccent;
  ctx.font = `700 16px ${fontStack}`;
  ctx.fillText('МУЗЫКАЛЬНЫЙ ПСИХОТИП', pad + 30, personaY + 40);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 32px ${fontStack}`;
  ctx.fillText(
    truncateText(ctx, stats.listeningPersona.name, contentW - 60),
    pad + 30,
    personaY + 84,
  );

  // Preload top-5 track covers & top-5 artist covers safely
  const top5Tracks = stats.topTracks.slice(0, 5);
  const top5Artists = stats.topArtists.slice(0, 5);

  const [trackImages, artistImages] = await Promise.all([
    Promise.all(top5Tracks.map((t) => loadSafeImage(t.track?.cover ?? ''))),
    Promise.all(top5Artists.map((a) => loadSafeImage(a.artist?.cover ?? ''))),
  ]);

  // Two Columns: Top-5 Tracks & Top-5 Artists
  const colsY = 528;
  const colsH = 626;
  const colGap = 24;
  const colW = (contentW - colGap) / 2;

  // Left card: Top 5 Tracks
  drawRoundRect(ctx, pad, colsY, colW, colsH, 24);
  ctx.fillStyle = '#16161c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = `700 18px ${fontStack}`;
  ctx.fillText('ТОП-5 ТРЕКОВ', pad + 28, colsY + 48);

  top5Tracks.forEach((item, idx) => {
    const rowY = colsY + 76 + idx * 106;
    const imgX = pad + 28;
    const imgSize = 68;
    const img = trackImages[idx];

    ctx.save();
    drawRoundRect(ctx, imgX, rowY, imgSize, imgSize, 14);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, imgX, rowY, imgSize, imgSize);
    } else {
      ctx.fillStyle = '#252530';
      ctx.fillRect(imgX, rowY, imgSize, imgSize);
      ctx.fillStyle = '#ffdb4d';
      ctx.font = `700 26px ${fontStack}`;
      ctx.fillText(String(idx + 1), imgX + 26, rowY + 44);
    }
    ctx.restore();

    const textX = imgX + imgSize + 18;
    const textMaxW = colW - (imgSize + 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${fontStack}`;
    ctx.fillText(truncateText(ctx, item.track?.title ?? 'Неизвестно', textMaxW), textX, rowY + 29);

    const artistLine = item.track?.artists.map((a) => a.name).join(', ') ?? '';
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.font = `500 18px ${fontStack}`;
    ctx.fillText(
      truncateText(ctx, `${artistLine} • ${item.count} раз`, textMaxW),
      textX,
      rowY + 56,
    );
  });

  // Right card: Top 5 Artists
  const rightX = pad + colW + colGap;
  drawRoundRect(ctx, rightX, colsY, colW, colsH, 24);
  ctx.fillStyle = '#16161c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.font = `700 18px ${fontStack}`;
  ctx.fillText('ТОП-5 АРТИСТОВ', rightX + 28, colsY + 48);

  top5Artists.forEach((item, idx) => {
    const rowY = colsY + 76 + idx * 106;
    const imgX = rightX + 28;
    const imgSize = 68;
    const img = artistImages[idx];

    ctx.save();
    ctx.beginPath();
    ctx.arc(imgX + imgSize / 2, rowY + imgSize / 2, imgSize / 2, 0, Math.PI * 2);
    ctx.clip();
    if (img) {
      ctx.drawImage(img, imgX, rowY, imgSize, imgSize);
    } else {
      ctx.fillStyle = '#252530';
      ctx.fillRect(imgX, rowY, imgSize, imgSize);
      ctx.fillStyle = '#ff9f43';
      ctx.font = `700 24px ${fontStack}`;
      ctx.fillText(String(idx + 1), imgX + 26, rowY + 44);
    }
    ctx.restore();

    const textX = imgX + imgSize + 18;
    const textMaxW = colW - (imgSize + 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${fontStack}`;
    ctx.fillText(truncateText(ctx, item.artist?.name ?? 'Неизвестный', textMaxW), textX, rowY + 29);

    ctx.fillStyle = '#ffdb4d';
    ctx.font = `600 18px ${fontStack}`;
    ctx.fillText(`${Math.round(item.duration / 60)} мин.`, textX, rowY + 56);
  });

  // Footer Genre Palette Bar
  const footY = 1184;
  drawRoundRect(ctx, pad, footY, contentW, 102, 22);
  ctx.fillStyle = '#16161c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText('ЖАНРОВАЯ ПАЛИТРА', pad + 28, footY + 38);

  const genresLine =
    stats.top3Genres.map((g) => g.name).join('  •  ') || 'Разнообразный музыкальный вкус';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 24px ${fontStack}`;
  ctx.fillText(truncateText(ctx, genresLine, contentW - 220), pad + 28, footY + 76);

  // Palette color dots on footer right
  stats.top3Genres.forEach((g, idx) => {
    const cx = W - pad - 34 - idx * 30;
    ctx.beginPath();
    ctx.arc(cx, footY + 51, 10, 0, Math.PI * 2);
    ctx.fillStyle = g.color;
    ctx.fill();
  });
}

export interface ShareCardModalProps {
  stats: WrappedStats;
  period: WrappedPeriod;
  accentColor?: string;
  onClose: () => void;
}

export function ShareCardModal({ stats, period, accentColor, onClose }: ShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRendering(true);
    void renderPosterCanvas(canvas, stats, period, accentColor).finally(() => {
      if (!cancelled) setRendering(false);
    });
    return () => {
      cancelled = true;
    };
  }, [stats, period, accentColor]);

  const toPngBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        resolve(null);
        return;
      }
      try {
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      } catch {
        resolve(null);
      }
    });

  const handleDownload = async () => {
    const blob = await toPngBlob();
    if (!blob) {
      setFeedback('Не удалось создать PNG.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bym-wrapped-${period}-${new Date().toISOString().split('T')[0]}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback('Постер сохранён в Загрузки');
  };

  const handleCopy = async () => {
    const blob = await toPngBlob();
    if (!blob) {
      setFeedback('Не удалось создать PNG.');
      return;
    }
    try {
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        await handleDownload();
        setFeedback('Буфер обмена недоступен — скачали PNG');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setFeedback('Картинка скопирована в буфер обмена');
    } catch {
      await handleDownload();
      setFeedback('Копирование заблокировано — скачали PNG');
    }
  };

  return (
    <dialog
      open
      class="bym-share-backdrop"
      aria-label="Карточка-постер Wrapped"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div class="bym-share-modal">
        <div class="bym-share-header">
          <div>
            <h3>Карточка-постер</h3>
            <p>Готова для Telegram, VK или сторис</p>
          </div>
          <button
            type="button"
            class="bym-share-close"
            aria-label="Закрыть постер"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div class="bym-share-preview">
          <canvas ref={canvasRef} class="bym-share-canvas" />
          {rendering && <div class="bym-share-loading">Рендерим постер...</div>}
        </div>

        {feedback && <div class="bym-share-feedback">{feedback}</div>}

        <div class="bym-share-actions">
          <button
            type="button"
            class="bym-wrapped-btn-primary"
            disabled={rendering}
            onClick={() => void handleDownload()}
          >
            Скачать PNG
          </button>
          <button
            type="button"
            class="bym-wrapped-btn-secondary"
            disabled={rendering}
            onClick={() => void handleCopy()}
          >
            Копировать картинку
          </button>
        </div>
      </div>
    </dialog>
  );
}
