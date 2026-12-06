import type { PlatformKind } from '@bym/types';
import {
  buildYmAlbumUrl,
  buildYmArtistUrl,
  isTrackCurrentlyPlaying,
  openTrackInfoModal,
  playPlaylistTrackContext,
  playerSnapshot,
  spaNavigate,
  toggleCurrentPlayback,
} from '@bym/ym-bridge';
import { useEffect, useRef, useState } from 'preact/hooks';
import { activeThemeSignal, customColorsSignal } from '../themes/state.ts';
import { ActivityHeatmap } from './ActivityHeatmap.tsx';
import {
  ArtistBubblePack,
  CollaborationGraph,
  TasteEvolutionChart,
  TasteRadarChart,
} from './AdvancedCharts.tsx';
import { AreaLineChart, BarChart, DonutChart, type DonutSlice } from './Charts.tsx';
import { ShareCardModal } from './ShareCardModal.tsx';
import { WrappedStories } from './WrappedStories.tsx';
import { DEFAULT_WRAPPED_COVER } from './analytics.ts';
import { saveWrappedLastBackupAt } from './auto-backup.ts';
import type { WrappedDatabase } from './db.ts';
import { wrappedDataVersionSignal, wrappedOpenSignal } from './state.ts';
import { resolveWrappedTheme } from './theme.ts';
import { playTrackInSonata } from './tracker.ts';
import type { WrappedPeriod, WrappedStats } from './types.ts';

type WrappedTabId =
  | 'overview'
  | 'artists'
  | 'tracks'
  | 'genres'
  | 'calendar'
  | 'activity'
  | 'settings';

const TABS: ReadonlyArray<{ id: WrappedTabId; label: string }> = [
  { id: 'overview', label: 'Обзор' },
  { id: 'artists', label: 'Топ Артистов' },
  { id: 'tracks', label: 'Топ Треков' },
  { id: 'genres', label: 'Жанры и Эпохи' },
  { id: 'calendar', label: 'Календарь' },
  { id: 'activity', label: 'Активность' },
  { id: 'settings', label: 'Данные и Настройки' },
];

const PERIODS: ReadonlyArray<{ id: WrappedPeriod; label: string }> = [
  { id: 'all', label: 'Всё время' },
  { id: 'year', label: 'Год' },
  { id: '30d', label: '30 дней' },
  { id: '7d', label: '7 дней' },
];

const MONTH_SHORT_LABELS = [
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

const MONTH_FULL_LABELS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const HOUR_LABELS = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);

const trackAlbumCache = new Map<string, string | null>();

async function resolveTrackAlbumId(
  trackId: string,
  knownAlbumId?: string | null,
): Promise<string | null> {
  if (knownAlbumId) {
    trackAlbumCache.set(trackId, String(knownAlbumId));
    return String(knownAlbumId);
  }
  if (trackAlbumCache.has(trackId)) {
    return trackAlbumCache.get(trackId) ?? null;
  }
  try {
    const resp = await fetch(
      `https://api.music.yandex.ru/tracks/${encodeURIComponent(String(trackId))}`,
      { credentials: 'include' },
    );
    if (resp.ok) {
      const json = (await resp.json()) as {
        result?: Array<{ albums?: Array<{ id?: string | number }>; albumId?: string | number }>;
      };
      const item = json.result?.[0];
      const rawAlbum = item?.albums?.[0]?.id ?? item?.albumId ?? null;
      const resolved = rawAlbum !== null && rawAlbum !== undefined ? String(rawAlbum) : null;
      trackAlbumCache.set(trackId, resolved);
      return resolved;
    }
  } catch {
    // Fall through to native modal fallback
  }
  return null;
}

function formatDurationMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} мин`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
}

function DeltaBadge({ delta }: { delta: number | null | undefined }) {
  if (delta === null || delta === undefined) return null;
  const isPos = delta > 0;
  const isNeg = delta < 0;
  const sign = isPos ? '+' : '';
  return (
    <span
      class={
        isPos
          ? 'bym-delta-badge bym-delta-badge--up'
          : isNeg
            ? 'bym-delta-badge bym-delta-badge--down'
            : 'bym-delta-badge'
      }
      title="Изменение относительно предыдущего аналогичного периода"
    >
      {sign}
      {delta}%
    </span>
  );
}

export interface WrappedModalProps {
  db: WrappedDatabase;
  platformKind: PlatformKind;
}

export function WrappedModal({ db, platformKind }: WrappedModalProps) {
  const isOpen = wrappedOpenSignal.value;
  const dataVersion = wrappedDataVersionSignal.value;
  const activeTheme = activeThemeSignal.value;
  const customColors = customColorsSignal.value;
  // Subscribe to live Sonata playback state so Play/Pause indicators update in real time
  void playerSnapshot.value;

  const palette = resolveWrappedTheme(activeTheme, customColors);

  const [activeTab, setActiveTab] = useState<WrappedTabId>('overview');
  const [period, setPeriod] = useState<WrappedPeriod>('all');
  const [artistView, setArtistView] = useState<'bubble' | 'donut'>('bubble');
  const [, setPlaySyncTick] = useState(0);
  const [stats, setStats] = useState<WrappedStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [exporting, setExporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Load stats whenever modal opens, period changes, or a new listen/import happens
  useEffect(() => {
    if (!isOpen || dataVersion < 0) return;
    let cancelled = false;
    setLoading(true);
    void db
      .getStats(period)
      .then((next) => {
        if (!cancelled) {
          setStats(next);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, dataVersion, period, db]);

  // Lock body scroll & bind Escape while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !storiesOpen && !shareOpen) {
        wrappedOpenSignal.value = false;
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, storiesOpen, shareOpen]);

  if (!isOpen) return null;

  const handleOpenArtist = (artistId: string) => {
    if (!artistId) return;
    const url = buildYmArtistUrl(artistId);
    wrappedOpenSignal.value = false;
    spaNavigate(url);
  };

  const handleOpenTrack = async (trackId: string, albumId?: string | null) => {
    if (!trackId) return;
    const resolvedAlbumId = await resolveTrackAlbumId(trackId, albumId);
    wrappedOpenSignal.value = false;
    if (resolvedAlbumId) {
      spaNavigate(buildYmAlbumUrl(resolvedAlbumId, trackId));
      return;
    }
    openTrackInfoModal(trackId, null);
  };

  const bumpPlaySync = () => {
    setPlaySyncTick((n) => n + 1);
    window.setTimeout(() => setPlaySyncTick((n) => n + 1), 220);
  };

  const handlePlayTrack = async (trackId: string, albumId?: string | null, title?: string) => {
    if (!trackId) return;
    const status = isTrackCurrentlyPlaying(trackId);
    if (status.isMatch) {
      toggleCurrentPlayback();
      bumpPlaySync();
      return;
    }
    const played = await playPlaylistTrackContext(
      {},
      trackId,
      albumId ? { albums: [{ id: albumId }] } : undefined,
    );
    if (played || playTrackInSonata(trackId)) {
      bumpPlaySync();
      showToast(title ? `Включили «${title}»` : 'Трек запущен в плеере');
      return;
    }
    await handleOpenTrack(trackId, albumId);
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const source = platformKind === 'electron' ? 'desktop' : 'web';
      const jsonStr = await db.exportData(source);
      const filename = `betteryandexmusic_wrapped_data_${new Date().toISOString().split('T')[0]}.json`;

      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      saveWrappedLastBackupAt(Date.now());
      setStatusMsg({ text: `Экспортировано: ${filename}`, tone: 'ok' });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Ошибка экспорта данных.',
        tone: 'err',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await db.importData(String(reader.result ?? ''));
        const sourceLabel =
          res.source === 'web'
            ? 'веб-версии'
            : res.source === 'desktop'
              ? 'десктоп-приложения'
              : 'файла';
        setStatusMsg({
          text: `Импорт из ${sourceLabel} завершён! Добавлено записей: ${res.addedCount}.`,
          tone: 'ok',
        });
        wrappedDataVersionSignal.value++;
      } catch (err) {
        setStatusMsg({
          text: `Ошибка импорта: ${err instanceof Error ? err.message : String(err)}`,
          tone: 'err',
        });
      } finally {
        input.value = '';
      }
    };
    reader.onerror = () => {
      setStatusMsg({ text: 'Ошибка чтения файла.', tone: 'err' });
      input.value = '';
    };
    reader.readAsText(file);
  };

  const handleClearConfirmed = async () => {
    try {
      await db.clearAllData();
      setConfirmClear(false);
      setStatusMsg({ text: 'Локальная статистика полностью очищена.', tone: 'err' });
      wrappedDataVersionSignal.value++;
    } catch (err) {
      setStatusMsg({
        text: `Ошибка очистки: ${err instanceof Error ? err.message : String(err)}`,
        tone: 'err',
      });
    }
  };

  const isEmpty = !stats || stats.totalListens === 0;

  // Build artist donut slices
  const artistSlices: DonutSlice[] = [];
  if (stats && stats.topArtists.length > 0) {
    const main = stats.topArtists.slice(0, 6);
    const rest = stats.topArtists.slice(6);
    main.forEach((a, idx) => {
      artistSlices.push({
        label: a.artist?.name ?? 'Неизвестный',
        value: Math.round(a.duration / 60),
        color: palette.seriesColors[idx % palette.seriesColors.length] ?? palette.accent,
      });
    });
    if (rest.length > 0) {
      artistSlices.push({
        label: 'Другие',
        value: rest.reduce((s, a) => s + Math.round(a.duration / 60), 0),
        color: palette.isLight ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.18)',
      });
    }
  }

  // Build era donut slices
  const eraSlices: DonutSlice[] = stats
    ? (
        [
          ['2020-е', stats.eraCounts['2020s'], palette.seriesColors[0]],
          ['2010-е', stats.eraCounts['2010s'], palette.seriesColors[1]],
          ['2000-е', stats.eraCounts['2000s'], palette.seriesColors[2]],
          ['90-е', stats.eraCounts['90s'], palette.seriesColors[3]],
          ['Ранее', stats.eraCounts.Earlier, palette.seriesColors[4]],
        ] as const
      )
        .filter(([, val]) => val > 0)
        .map(([label, value, color]) => ({ label, value, color: color ?? palette.accent }))
    : [];

  const renderPageHeader = (title: string) => (
    <div class="bym-wrapped-top-header">
      <h2 class="bym-wrapped-page-title">{title}</h2>
      <div class="bym-wrapped-header-controls">
        <div class="bym-segmented" role="tablist" aria-label="Период статистики">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              class={period === p.id ? 'bym-seg-btn active' : 'bym-seg-btn'}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {!isEmpty && (
          <button
            type="button"
            class="bym-wrapped-share-trigger"
            title="Создать PNG-постер"
            onClick={() => setShareOpen(true)}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              stroke-width="2.1"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <path d="m21 15-5-5L5 21" />
            </svg>
            Постер PNG
          </button>
        )}
      </div>
    </div>
  );

  const renderCompletionCard = (currentStats: WrappedStats) => (
    <div class="ym-glass-card bym-completion-card">
      <div class="bym-completion-head">
        <div>
          <h3 class="bym-wrapped-card-title" style={{ marginBottom: '2px' }}>
            Индекс дослушиваемости
          </h3>
          <div class="bym-wrapped-muted-note" style={{ fontSize: '12px' }}>
            Треки, дослушанные минимум на 85% от длительности
          </div>
        </div>
        <div class="bym-completion-pct">{currentStats.completion.completionRate}%</div>
      </div>

      <div class="bym-completion-bar" aria-label="Соотношение дослушиваний и скипов">
        <div
          class="bym-completion-bar-fill"
          style={{ width: `${currentStats.completion.completionRate}%` }}
        />
      </div>

      <div class="bym-completion-legend">
        <span>
          <i class="bym-dot bym-dot--accent" /> До конца:{' '}
          <strong>{currentStats.completion.completionRate}%</strong>
        </span>
        <span>
          <i class="bym-dot bym-dot--muted" /> Скипы:{' '}
          <strong>{currentStats.completion.skipRate}%</strong>
        </span>
      </div>

      {currentStats.completion.unskippableTrack && (
        <button
          type="button"
          class="bym-unskippable-row"
          onClick={() => {
            const t = currentStats.completion.unskippableTrack?.track;
            if (t) void handleOpenTrack(t.id, t.albumId);
          }}
        >
          <img
            src={currentStats.completion.unskippableTrack.track.cover || DEFAULT_WRAPPED_COVER}
            alt={currentStats.completion.unskippableTrack.track.title}
            class="bym-wrapped-cover"
          />
          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
            <div class="bym-wrapped-kicker">Трек без скипов</div>
            <div class="bym-wrapped-item-title">
              {currentStats.completion.unskippableTrack.track.title}
            </div>
            <div class="bym-wrapped-item-sub">
              {currentStats.completion.unskippableTrack.track.artists.map((a) => a.name).join(', ')}
            </div>
          </div>
          <div class="bym-unskippable-meta">
            <strong>{currentStats.completion.unskippableTrack.avgRatioPct}%</strong>
            <span>{currentStats.completion.unskippableTrack.count} раз</span>
          </div>
        </button>
      )}
    </div>
  );

  return (
    <>
      <dialog
        open
        class="bym-wrapped-overlay"
        data-bym-wrapped-mode={palette.isLight ? 'light' : 'dark'}
        aria-label="Локальная статистика Wrapped"
        style={{
          ...palette.cssVars,
          ...(storiesOpen ? { visibility: 'hidden' } : {}),
        }}
      >
        <button
          type="button"
          class="bym-wrapped-close"
          aria-label="Закрыть статистику"
          onClick={() => {
            wrappedOpenSignal.value = false;
          }}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" aria-hidden="true">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>

        <aside class="bym-wrapped-aside">
          <div class="bym-wrapped-aside-brand">
            <h2>Статистика</h2>
          </div>

          <nav class="bym-wrapped-nav" aria-label="Разделы статистики">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                class={activeTab === tab.id ? 'bym-wrapped-tab-btn active' : 'bym-wrapped-tab-btn'}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            class="bym-wrapped-stories-cta"
            disabled={isEmpty}
            onClick={() => {
              if (!isEmpty) setStoriesOpen(true);
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            Итоги в Историях
          </button>
        </aside>

        <main class="bym-wrapped-main">
          {loading && !stats ? (
            <div class="bym-wrapped-empty">
              <h2>Загрузка статистики...</h2>
            </div>
          ) : activeTab === 'settings' ? (
            <div class="bym-wrapped-page" style={{ maxWidth: '640px' }}>
              <h2 class="bym-wrapped-page-title">Данные и Экспорт</h2>
              <div
                class="ym-glass-card"
                style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
              >
                <p style={{ margin: 0, color: 'var(--bym-w-text-muted)', lineHeight: 1.5 }}>
                  Вы можете выгрузить всю локальную историю прослушиваний в JSON-файл, чтобы
                  перенести её между браузером и десктоп-приложением или сохранить резервную копию.
                </p>

                <div class="bym-wrapped-actions">
                  <button
                    type="button"
                    class="bym-wrapped-btn-primary"
                    disabled={exporting}
                    onClick={() => void handleExport()}
                  >
                    {exporting ? 'Подготовка...' : 'Экспорт в JSON'}
                  </button>
                  <button
                    type="button"
                    class="bym-wrapped-btn-secondary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Импорт JSON
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  style={{ display: 'none' }}
                  onChange={handleImportFile}
                />

                {statusMsg && (
                  <output
                    style={{
                      color: statusMsg.tone === 'ok' ? '#4CAF50' : '#ff6b6b',
                      fontWeight: 600,
                      fontSize: '14px',
                    }}
                  >
                    {statusMsg.text}
                  </output>
                )}

                <div style={{ borderTop: '1px solid var(--bym-w-border)', paddingTop: '18px' }}>
                  {!confirmClear ? (
                    <button
                      type="button"
                      class="bym-wrapped-btn-danger"
                      onClick={() => setConfirmClear(true)}
                    >
                      Очистить всю статистику
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ fontSize: '13px', color: '#ff8a8a' }}>
                        Все локальные прослушивания будут безвозвратно удалены. Продолжить?
                      </div>
                      <div class="bym-wrapped-actions">
                        <button
                          type="button"
                          class="bym-wrapped-btn-danger-solid"
                          onClick={() => void handleClearConfirmed()}
                        >
                          Да, очистить
                        </button>
                        <button
                          type="button"
                          class="bym-wrapped-btn-secondary"
                          onClick={() => setConfirmClear(false)}
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : isEmpty ? (
            <div class="bym-wrapped-page">
              {renderPageHeader(TABS.find((t) => t.id === activeTab)?.label ?? 'Статистика')}
              <div class="bym-wrapped-empty">
                <h2>{period === 'all' ? 'Пока нет данных' : 'Нет прослушиваний за этот период'}</h2>
                <p>
                  {period === 'all'
                    ? 'Послушайте несколько треков (от 30 секунд), чтобы статистика начала собираться!'
                    : 'Попробуйте выбрать более широкий период вверху справа.'}
                </p>
              </div>
            </div>
          ) : (
            <div class="bym-wrapped-page">
              {activeTab === 'overview' && (
                <>
                  {renderPageHeader('Обзор')}

                  <div class="bym-wrapped-row">
                    <div class="ym-glass-card bym-wrapped-hero-card">
                      <h3 class="bym-wrapped-hero-title">Твои Музыкальные Итоги</h3>
                      <div class="bym-wrapped-hero-actions">
                        <button
                          type="button"
                          class="bym-wrapped-stories-cta"
                          onClick={() => setStoriesOpen(true)}
                        >
                          Посмотреть Истории
                        </button>
                        <button
                          type="button"
                          class="bym-wrapped-ghost-btn"
                          onClick={() => setShareOpen(true)}
                        >
                          Постер PNG
                        </button>
                      </div>
                    </div>
                    <div class="ym-glass-card bym-wrapped-stat-card">
                      <div class="bym-wrapped-stat-top">
                        <div class="bym-wrapped-stat-num bym-wrapped-stat-num--accent">
                          {stats.totalListens}
                        </div>
                        <DeltaBadge delta={stats.periodComparison?.listensDeltaPct} />
                      </div>
                      <div class="bym-wrapped-stat-label">Треков прослушано</div>
                    </div>
                    <div class="ym-glass-card bym-wrapped-stat-card">
                      <div class="bym-wrapped-stat-top">
                        <div class="bym-wrapped-stat-num bym-wrapped-stat-num--warm">
                          {stats.totalHours}
                        </div>
                        <DeltaBadge delta={stats.periodComparison?.hoursDeltaPct} />
                      </div>
                      <div class="bym-wrapped-stat-label">Часов музыки</div>
                    </div>
                  </div>

                  {/* Obsession / Binge Detection Strip */}
                  <div class="bym-obsession-grid">
                    <div class="ym-glass-card bym-obsession-card">
                      <div class="bym-wrapped-kicker">На репите</div>
                      {stats.obsession.maxTrackStreak ? (
                        <button
                          type="button"
                          class="bym-obsession-track-btn"
                          onClick={() => {
                            const t = stats.obsession.maxTrackStreak?.track;
                            if (t) void handleOpenTrack(t.id, t.albumId);
                          }}
                        >
                          <div class="bym-obsession-value">
                            {stats.obsession.maxTrackStreak.count} раз подряд
                          </div>
                          <div
                            class="bym-obsession-sub"
                            title={stats.obsession.maxTrackStreak.track.title}
                          >
                            {stats.obsession.maxTrackStreak.track.title} •{' '}
                            {stats.obsession.maxTrackStreak.dateLabel}
                          </div>
                        </button>
                      ) : (
                        <>
                          <div class="bym-obsession-value">—</div>
                          <div class="bym-obsession-sub">Повторите трек подряд для рекорда</div>
                        </>
                      )}
                    </div>

                    <div class="ym-glass-card bym-obsession-card">
                      <div class="bym-wrapped-kicker">Музыкальный марафон</div>
                      {stats.obsession.longestMarathon ? (
                        <>
                          <div class="bym-obsession-value">
                            {formatDurationMinutes(stats.obsession.longestMarathon.durationMin)}
                          </div>
                          <div class="bym-obsession-sub">
                            {stats.obsession.longestMarathon.tracksCount} треков подряд •{' '}
                            {stats.obsession.longestMarathon.dateLabel}
                          </div>
                        </>
                      ) : (
                        <>
                          <div class="bym-obsession-value">—</div>
                          <div class="bym-obsession-sub">Сессия без пауз дольше 15 минут</div>
                        </>
                      )}
                    </div>

                    <div class="ym-glass-card bym-obsession-card">
                      <div class="bym-wrapped-kicker">Серия дней подряд</div>
                      <div class="bym-obsession-value">
                        {stats.obsession.listeningStreak.longestDays}{' '}
                        <span class="bym-obsession-unit">дн.</span>
                      </div>
                      <div class="bym-obsession-sub">
                        {stats.obsession.listeningStreak.currentDays > 0
                          ? `Текущая серия: ${stats.obsession.listeningStreak.currentDays} дн.`
                          : 'Максимальный стрик с музыкой'}
                      </div>
                    </div>
                  </div>

                  <div class="bym-wrapped-columns bym-wrapped-columns--overview">
                    <div class="bym-wrapped-stack">
                      <div class="ym-glass-card bym-wrapped-persona-card">
                        <div class="bym-wrapped-persona-icon" aria-hidden="true">
                          <svg
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            aria-hidden="true"
                          >
                            <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275Z" />
                          </svg>
                        </div>
                        <div class="bym-wrapped-persona-body">
                          <div class="bym-wrapped-kicker">Музыкальный психотип</div>
                          <div class="bym-wrapped-persona-name">{stats.listeningPersona.name}</div>
                          <div class="bym-wrapped-persona-desc">
                            {stats.listeningPersona.description}
                          </div>
                        </div>
                      </div>

                      <div class="ym-glass-card bym-wrapped-records-card">
                        <h3 class="bym-wrapped-kicker bym-wrapped-kicker--spaced">
                          Личные Рекорды
                        </h3>
                        <div class="bym-wrapped-record-row">
                          <span class="bym-wrapped-record-key">Самый активный день</span>
                          <span class="bym-wrapped-record-val">
                            {stats.personalRecords.peakDay}{' '}
                            <strong class="bym-wrapped-accent">
                              ({stats.personalRecords.peakDayCount} тр.)
                            </strong>
                          </span>
                        </div>
                        <div class="bym-wrapped-record-row">
                          <span class="bym-wrapped-record-key">Любимое время</span>
                          <span class="bym-wrapped-record-val bym-wrapped-warm">
                            {stats.personalRecords.favSlot}
                          </span>
                        </div>
                        <div class="bym-wrapped-record-row">
                          <span class="bym-wrapped-record-key">Будни / Выходные</span>
                          <span class="bym-wrapped-record-val">
                            {stats.personalRecords.weekdayPercent}% /{' '}
                            {stats.personalRecords.weekendPercent}%
                          </span>
                        </div>
                        <div class="bym-wrapped-record-row">
                          <span class="bym-wrapped-record-key">Средняя длина трека</span>
                          <span class="bym-wrapped-record-val">
                            {stats.personalRecords.avgTrackDurationMin} мин.
                          </span>
                        </div>
                      </div>
                    </div>

                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <h3 class="bym-wrapped-card-title">Активность по месяцам</h3>
                      <AreaLineChart
                        labels={MONTH_SHORT_LABELS}
                        values={stats.listensByMonth}
                        strokeColor={palette.accent}
                        gradientId="bym-months-grad"
                        unitLabel="тр."
                        axisColor={palette.axisText}
                        gridColor={palette.gridLine}
                        baselineColor={palette.gridBaseline}
                        crosshairColor={palette.crosshair}
                        dotCenterColor={palette.cardBg}
                        activeTextColor={palette.cssVars['--bym-w-text']}
                      />
                    </div>
                  </div>

                  {/* Taste Radar + Completion Rate */}
                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <h3 class="bym-wrapped-card-title">Радар вкуса</h3>
                      <TasteRadarChart axes={stats.tasteRadar} accentColor={palette.accent} />
                    </div>
                    {renderCompletionCard(stats)}
                  </div>
                </>
              )}

              {activeTab === 'artists' && (
                <>
                  {renderPageHeader('Топ Артистов')}
                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <div class="bym-card-header-row">
                        <h3 class="bym-wrapped-card-title" style={{ margin: 0 }}>
                          {artistView === 'bubble' ? 'Облако артистов' : 'Доля прослушиваний'}
                        </h3>
                        <div class="bym-segmented" role="tablist" aria-label="Вид артистов">
                          <button
                            type="button"
                            class={artistView === 'bubble' ? 'bym-seg-btn active' : 'bym-seg-btn'}
                            onClick={() => setArtistView('bubble')}
                          >
                            Облако
                          </button>
                          <button
                            type="button"
                            class={artistView === 'donut' ? 'bym-seg-btn active' : 'bym-seg-btn'}
                            onClick={() => setArtistView('donut')}
                          >
                            Диаграмма
                          </button>
                        </div>
                      </div>
                      {artistView === 'bubble' ? (
                        <ArtistBubblePack
                          artists={stats.topArtistsBubble}
                          onOpenArtist={handleOpenArtist}
                        />
                      ) : (
                        <DonutChart slices={artistSlices} unitLabel="мин." />
                      )}
                    </div>
                    <div class="ym-glass-card bym-wrapped-list-card">
                      <h3 class="bym-wrapped-card-title">Лидеры по времени</h3>
                      <div class="bym-wrapped-list">
                        {stats.topArtists.map((item, idx) => (
                          <button
                            key={item.artist?.id ?? idx}
                            type="button"
                            class="bym-wrapped-list-item bym-wrapped-list-item--clickable"
                            onClick={() => {
                              if (item.artist?.id) handleOpenArtist(item.artist.id);
                            }}
                          >
                            <div class="bym-wrapped-list-left">
                              <span class="bym-wrapped-rank">{idx + 1}</span>
                              <img
                                src={item.artist?.cover || DEFAULT_WRAPPED_COVER}
                                alt={item.artist?.name ?? 'Артист'}
                                class="bym-wrapped-avatar"
                              />
                              <div class="bym-wrapped-item-title">
                                {item.artist?.name ?? 'Неизвестный'}
                              </div>
                            </div>
                            <strong class="bym-wrapped-list-metric">
                              {Math.round(item.duration / 60)} мин.
                            </strong>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div class="ym-glass-card">
                    <h3 class="bym-wrapped-card-title">Коллаборации и дуэты</h3>
                    <CollaborationGraph
                      stats={stats.collaborations}
                      onOpenArtist={handleOpenArtist}
                    />
                  </div>
                </>
              )}

              {activeTab === 'tracks' && (
                <>
                  {renderPageHeader('Топ Треков')}
                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card bym-wrapped-list-card">
                      <div class="bym-wrapped-list">
                        {stats.topTracks.map((item, idx) => {
                          const playState = item.track?.id
                            ? isTrackCurrentlyPlaying(item.track.id)
                            : { isMatch: false, isPlaying: false };
                          return (
                            <div
                              key={item.track?.id ?? idx}
                              class={
                                playState.isMatch
                                  ? 'bym-wrapped-list-item bym-wrapped-list-item--clickable bym-wrapped-list-item--playing'
                                  : 'bym-wrapped-list-item bym-wrapped-list-item--clickable'
                              }
                            >
                              <div class="bym-wrapped-list-left">
                                <span class="bym-wrapped-rank">{idx + 1}</span>
                                <button
                                  type="button"
                                  class="bym-cover-play-btn"
                                  aria-label={
                                    playState.isPlaying
                                      ? `Пауза ${item.track?.title ?? 'трека'}`
                                      : `Включить ${item.track?.title ?? 'трек'}`
                                  }
                                  onClick={() => {
                                    if (item.track?.id) {
                                      void handlePlayTrack(
                                        item.track.id,
                                        item.track.albumId,
                                        item.track.title,
                                      );
                                    }
                                  }}
                                >
                                  <img
                                    src={item.track?.cover || DEFAULT_WRAPPED_COVER}
                                    alt={item.track?.title ?? 'Трек'}
                                    class="bym-wrapped-cover"
                                  />
                                  <span
                                    class={
                                      playState.isMatch
                                        ? 'bym-cover-play-badge bym-cover-play-badge--active'
                                        : 'bym-cover-play-badge'
                                    }
                                    aria-hidden="true"
                                  >
                                    {playState.isPlaying ? (
                                      <svg
                                        viewBox="0 0 24 24"
                                        width="16"
                                        height="16"
                                        fill="currentColor"
                                        aria-hidden="true"
                                      >
                                        <rect x="6" y="5" width="4" height="14" rx="1" />
                                        <rect x="14" y="5" width="4" height="14" rx="1" />
                                      </svg>
                                    ) : (
                                      <svg
                                        viewBox="0 0 24 24"
                                        width="16"
                                        height="16"
                                        fill="currentColor"
                                        aria-hidden="true"
                                      >
                                        <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
                                      </svg>
                                    )}
                                  </span>
                                </button>
                                <div style={{ minWidth: 0 }}>
                                  <button
                                    type="button"
                                    class={
                                      playState.isMatch
                                        ? 'bym-wrapped-track-title-btn bym-wrapped-track-title-btn--active'
                                        : 'bym-wrapped-track-title-btn'
                                    }
                                    onClick={() => {
                                      if (item.track?.id) {
                                        void handleOpenTrack(item.track.id, item.track.albumId);
                                      }
                                    }}
                                  >
                                    {item.track?.title ?? 'Неизвестно'}
                                  </button>
                                  <div class="bym-wrapped-item-sub">
                                    {item.track?.artists.map((artist, aIdx) => (
                                      <span key={`${artist.id}-${aIdx}`}>
                                        {aIdx > 0 ? ', ' : ''}
                                        <button
                                          type="button"
                                          class="bym-wrapped-inline-artist"
                                          onClick={() => handleOpenArtist(artist.id)}
                                        >
                                          {artist.name}
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </div>
                              <strong class="bym-wrapped-list-metric">
                                {item.count} <span class="bym-wrapped-list-unit">раз</span>
                              </strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <h3 class="bym-wrapped-card-title">Частота прослушиваний</h3>
                      <BarChart
                        items={stats.topTracks.slice(0, 5).map((t) => ({
                          label: t.track?.title ?? 'Трек',
                          value: t.count,
                        }))}
                        barColor={palette.accent}
                        unitLabel="раз"
                      />
                    </div>
                  </div>

                  {renderCompletionCard(stats)}
                </>
              )}

              {activeTab === 'genres' && (
                <>
                  {renderPageHeader('Жанры и Эпохи')}
                  <div class="bym-wrapped-columns bym-wrapped-columns--genres">
                    <div class="ym-glass-card">
                      <h3 class="bym-wrapped-card-title">Популярные Жанры</h3>
                      {stats.topGenres.length > 0 ? (
                        <BarChart
                          items={stats.topGenres.map((g) => ({ label: g.name, value: g.count }))}
                          barColor={palette.accent}
                          horizontal
                          unitLabel="тр."
                        />
                      ) : (
                        <div class="bym-wrapped-muted-note">Жанры не определены.</div>
                      )}
                    </div>
                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <h3 class="bym-wrapped-card-title">Распределение по Эпохам</h3>
                      <DonutChart slices={eraSlices} unitLabel="тр." />
                    </div>
                  </div>

                  <div class="ym-glass-card">
                    <h3 class="bym-wrapped-card-title">Эволюция вкусов по месяцам</h3>
                    <TasteEvolutionChart
                      data={stats.evolutionByMonth}
                      seriesColors={palette.seriesColors}
                    />
                  </div>

                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card">
                      <div class="bym-wrapped-explicit-row">
                        <div class="bym-wrapped-explicit-info">
                          <h3 class="bym-wrapped-explicit-title">Индекс Explicit</h3>
                          <p class="bym-wrapped-explicit-sub">Доля треков с нецензурной лексикой</p>
                        </div>
                        <div class="bym-wrapped-explicit-meter">
                          <div class="bym-hbar-track" style={{ flex: 1 }}>
                            <div
                              class="bym-hbar-fill"
                              style={{
                                width: `${stats.explicitPercentage}%`,
                                background: palette.danger,
                              }}
                            />
                          </div>
                          <strong class="bym-wrapped-explicit-pct">
                            {stats.explicitPercentage}%
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div
                      class="ym-glass-card bym-wrapped-palette-card"
                      style={{ backgroundImage: stats.paletteGradient }}
                    >
                      <div class="bym-wrapped-kicker">Жанровая палитра</div>
                      <div class="bym-wrapped-palette-genres">
                        {stats.top3Genres.map((g) => g.name).join(' • ') || 'Не определено'}
                      </div>
                      <div class="bym-wrapped-palette-sub">Смесь ваших любимых стилей</div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'calendar' && (
                <>
                  {renderPageHeader('Музыкальный Календарь')}
                  <ActivityHeatmap stats={stats} swatches={palette.heatmapSwatches} />

                  <h3 class="bym-wrapped-section-heading">Главные треки по месяцам</h3>
                  <div class="bym-monthly-grid">
                    {MONTH_FULL_LABELS.map((monthName, idx) => {
                      const info = stats.monthlyTopTracks[idx];
                      if (!info) {
                        return (
                          <div
                            key={monthName}
                            class="ym-glass-card bym-monthly-card bym-monthly-card--empty"
                          >
                            <div class="bym-monthly-placeholder">?</div>
                            <div style={{ minWidth: 0 }}>
                              <div class="bym-monthly-month">{monthName}</div>
                              <div class="bym-monthly-empty-label">Нет данных</div>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <button
                          key={monthName}
                          type="button"
                          class="ym-glass-card bym-monthly-card bym-monthly-card--clickable"
                          onClick={() => void handleOpenTrack(info.trackId, info.albumId)}
                        >
                          <img src={info.cover} alt={info.title} class="bym-wrapped-cover" />
                          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
                            <div class="bym-monthly-month">{monthName}</div>
                            <div class="bym-wrapped-item-title" title={info.title}>
                              {info.title}
                            </div>
                            <div class="bym-wrapped-item-sub" title={info.artist}>
                              {info.artist}
                            </div>
                          </div>
                          <div class="bym-monthly-count">
                            {info.count}
                            <span>прослуш.</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {activeTab === 'activity' && (
                <>
                  {renderPageHeader('Активность')}
                  <div class="bym-wrapped-activity-stack">
                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <h3 class="bym-wrapped-card-title">Прослушивания по времени суток</h3>
                      <AreaLineChart
                        labels={HOUR_LABELS}
                        values={stats.hourlyListens}
                        strokeColor={palette.accent}
                        gradientId="bym-hours-grad"
                        unitLabel="тр."
                        xLabelStep={3}
                        axisColor={palette.axisText}
                        gridColor={palette.gridLine}
                        baselineColor={palette.gridBaseline}
                        crosshairColor={palette.crosshair}
                        dotCenterColor={palette.cardBg}
                        activeTextColor={palette.cssVars['--bym-w-text']}
                      />
                    </div>
                    <div class="ym-glass-card bym-wrapped-chart-card">
                      <h3 class="bym-wrapped-card-title">Активность по дням недели</h3>
                      <BarChart
                        items={[
                          { label: 'Пн', value: stats.weeklyListens[1] ?? 0 },
                          { label: 'Вт', value: stats.weeklyListens[2] ?? 0 },
                          { label: 'Ср', value: stats.weeklyListens[3] ?? 0 },
                          { label: 'Чт', value: stats.weeklyListens[4] ?? 0 },
                          { label: 'Пт', value: stats.weeklyListens[5] ?? 0 },
                          { label: 'Сб', value: stats.weeklyListens[6] ?? 0 },
                          { label: 'Вс', value: stats.weeklyListens[0] ?? 0 },
                        ]}
                        barColor={palette.secondary}
                        unitLabel="тр."
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {toastMsg && <div class="bym-wrapped-inline-toast">{toastMsg}</div>}
        </main>
      </dialog>

      {storiesOpen && stats && (
        <WrappedStories stats={stats} onClose={() => setStoriesOpen(false)} />
      )}

      {shareOpen && stats && (
        <ShareCardModal
          stats={stats}
          period={period}
          accentColor={palette.accent}
          onClose={() => setShareOpen(false)}
        />
      )}
    </>
  );
}
