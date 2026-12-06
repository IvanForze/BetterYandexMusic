import type { PlatformKind } from '@bym/types';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ActivityHeatmap } from './ActivityHeatmap.tsx';
import { AreaLineChart, BarChart, DonutChart, type DonutSlice } from './Charts.tsx';
import { WrappedStories } from './WrappedStories.tsx';
import { DEFAULT_WRAPPED_COVER } from './analytics.ts';
import { saveWrappedLastBackupAt } from './auto-backup.ts';
import type { WrappedDatabase } from './db.ts';
import { wrappedDataVersionSignal, wrappedOpenSignal } from './state.ts';
import type { WrappedStats } from './types.ts';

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
const ARTIST_COLORS = ['#ffdb4d', '#ff8c00', '#ff4d4d', '#cc00ff', '#4d4dff', '#00f2fe', '#4facfe'];
const ERA_COLORS = ['#ffdb4d', '#ff8c00', '#ff4d4d', '#cc00ff', '#4d4dff'];

export interface WrappedModalProps {
  db: WrappedDatabase;
  platformKind: PlatformKind;
}

export function WrappedModal({ db, platformKind }: WrappedModalProps) {
  const isOpen = wrappedOpenSignal.value;
  const dataVersion = wrappedDataVersionSignal.value;

  const [activeTab, setActiveTab] = useState<WrappedTabId>('overview');
  const [stats, setStats] = useState<WrappedStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [storiesOpen, setStoriesOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [exporting, setExporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load stats whenever modal opens or a new listen/import happens
  useEffect(() => {
    if (!isOpen || dataVersion < 0) return;
    let cancelled = false;
    setLoading(true);
    void db
      .getStats()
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
  }, [isOpen, dataVersion, db]);

  // Lock body scroll & bind Escape while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !storiesOpen) {
        wrappedOpenSignal.value = false;
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, storiesOpen]);

  if (!isOpen) return null;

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
        color: ARTIST_COLORS[idx % ARTIST_COLORS.length] ?? '#ffdb4d',
      });
    });
    if (rest.length > 0) {
      artistSlices.push({
        label: 'Другие',
        value: rest.reduce((s, a) => s + Math.round(a.duration / 60), 0),
        color: 'rgba(255,255,255,0.18)',
      });
    }
  }

  // Build era donut slices
  const eraSlices: DonutSlice[] = stats
    ? (
        [
          ['2020-е', stats.eraCounts['2020s'], ERA_COLORS[0]],
          ['2010-е', stats.eraCounts['2010s'], ERA_COLORS[1]],
          ['2000-е', stats.eraCounts['2000s'], ERA_COLORS[2]],
          ['90-е', stats.eraCounts['90s'], ERA_COLORS[3]],
          ['Ранее', stats.eraCounts.Earlier, ERA_COLORS[4]],
        ] as const
      )
        .filter(([, val]) => val > 0)
        .map(([label, value, color]) => ({ label, value, color: color ?? '#ffdb4d' }))
    : [];

  return (
    <>
      <dialog
        open
        class="bym-wrapped-overlay"
        aria-label="Локальная статистика Wrapped"
        style={storiesOpen ? { visibility: 'hidden' } : undefined}
      >
        <button
          type="button"
          class="bym-wrapped-close"
          aria-label="Закрыть статистику"
          onClick={() => {
            wrappedOpenSignal.value = false;
          }}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>

        <aside class="bym-wrapped-aside">
          <h2>Статистика</h2>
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
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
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
                <p style={{ margin: 0, color: 'rgba(255,255,255,0.72)', lineHeight: 1.5 }}>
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

                <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '18px' }}>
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
            <div class="bym-wrapped-empty">
              <h2>Пока нет данных</h2>
              <p>Послушайте несколько треков (от 30 секунд), чтобы статистика начала собираться!</p>
            </div>
          ) : (
            <div class="bym-wrapped-page">
              {activeTab === 'overview' && (
                <>
                  <h2 class="bym-wrapped-page-title">Обзор</h2>
                  <div class="bym-wrapped-row">
                    <div class="ym-glass-card bym-wrapped-hero-card">
                      <h3 style={{ margin: 0, fontSize: '18px' }}>Твои Музыкальные Итоги</h3>
                      <button
                        type="button"
                        class="bym-wrapped-stories-cta"
                        onClick={() => setStoriesOpen(true)}
                      >
                        Посмотреть Истории
                      </button>
                    </div>
                    <div class="ym-glass-card bym-wrapped-stat-card">
                      <div class="bym-wrapped-stat-num" style={{ color: '#ffdb4d' }}>
                        {stats.totalListens}
                      </div>
                      <div class="bym-wrapped-stat-label">Треков прослушано</div>
                    </div>
                    <div class="ym-wrapped-stat-card ym-glass-card">
                      <div class="bym-wrapped-stat-num" style={{ color: '#ff8c00' }}>
                        {stats.totalHours}
                      </div>
                      <div class="bym-wrapped-stat-label">Часов музыки</div>
                    </div>
                  </div>

                  <div class="bym-wrapped-columns">
                    <div
                      style={{ flex: 0.9, display: 'flex', flexDirection: 'column', gap: '18px' }}
                    >
                      <div class="ym-glass-card bym-wrapped-persona-card">
                        <div class="bym-wrapped-persona-icon" aria-hidden="true">
                          <svg
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="white"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            aria-hidden="true"
                          >
                            <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275Z" />
                          </svg>
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: '11px',
                              color: 'rgba(255,255,255,0.45)',
                              textTransform: 'uppercase',
                              letterSpacing: '1px',
                            }}
                          >
                            Музыкальный психотип
                          </div>
                          <div
                            style={{
                              fontSize: '16px',
                              fontWeight: 700,
                              color: '#ffdb4d',
                              marginTop: '2px',
                            }}
                          >
                            {stats.listeningPersona.name}
                          </div>
                          <div
                            style={{
                              fontSize: '12px',
                              color: 'rgba(255,255,255,0.62)',
                              marginTop: '4px',
                              lineHeight: 1.35,
                            }}
                          >
                            {stats.listeningPersona.description}
                          </div>
                        </div>
                      </div>

                      <div
                        class="ym-glass-card"
                        style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}
                      >
                        <h3
                          class="bym-wrapped-card-title"
                          style={{
                            fontSize: '12px',
                            textTransform: 'uppercase',
                            letterSpacing: '1px',
                            color: 'rgba(255,255,255,0.5)',
                          }}
                        >
                          Личные Рекорды
                        </h3>
                        <div class="bym-wrapped-record-row">
                          <span style={{ color: 'rgba(255,255,255,0.45)' }}>
                            Самый активный день:
                          </span>
                          <span>
                            {stats.personalRecords.peakDay}{' '}
                            <strong style={{ color: '#ffdb4d' }}>
                              ({stats.personalRecords.peakDayCount} тр.)
                            </strong>
                          </span>
                        </div>
                        <div class="bym-wrapped-record-row">
                          <span style={{ color: 'rgba(255,255,255,0.45)' }}>Любимое время:</span>
                          <span style={{ color: '#ff8c00', fontWeight: 600 }}>
                            {stats.personalRecords.favSlot}
                          </span>
                        </div>
                        <div class="bym-wrapped-record-row">
                          <span style={{ color: 'rgba(255,255,255,0.45)' }}>Будни / Выходные:</span>
                          <span>
                            {stats.personalRecords.weekdayPercent}% /{' '}
                            {stats.personalRecords.weekendPercent}%
                          </span>
                        </div>
                        <div class="bym-wrapped-record-row">
                          <span style={{ color: 'rgba(255,255,255,0.45)' }}>
                            Средняя длина трека:
                          </span>
                          <span>{stats.personalRecords.avgTrackDurationMin} мин.</span>
                        </div>
                      </div>
                    </div>

                    <div class="ym-glass-card" style={{ flex: 1.1 }}>
                      <h3 class="bym-wrapped-card-title">Активность по месяцам</h3>
                      <AreaLineChart
                        labels={MONTH_SHORT_LABELS}
                        values={stats.listensByMonth}
                        strokeColor="#ff8c00"
                        gradientId="bym-months-grad"
                        unitLabel="тр."
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'artists' && (
                <>
                  <h2 class="bym-wrapped-page-title">Топ Артистов</h2>
                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card" style={{ flex: 1.1 }}>
                      <DonutChart slices={artistSlices} unitLabel="мин." />
                    </div>
                    <div class="ym-glass-card" style={{ flex: 0.9 }}>
                      <h3 class="bym-wrapped-card-title">Лидеры по времени</h3>
                      <div class="bym-wrapped-list">
                        {stats.topArtists.map((item, idx) => (
                          <div key={item.artist?.id ?? idx} class="bym-wrapped-list-item">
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
                            <strong style={{ color: '#ffdb4d', flexShrink: 0 }}>
                              {Math.round(item.duration / 60)} мин.
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'tracks' && (
                <>
                  <h2 class="bym-wrapped-page-title">Топ Треков</h2>
                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card" style={{ flex: 1 }}>
                      <div class="bym-wrapped-list">
                        {stats.topTracks.map((item, idx) => (
                          <div key={item.track?.id ?? idx} class="bym-wrapped-list-item">
                            <div class="bym-wrapped-list-left">
                              <span class="bym-wrapped-rank">{idx + 1}</span>
                              <img
                                src={item.track?.cover || DEFAULT_WRAPPED_COVER}
                                alt={item.track?.title ?? 'Трек'}
                                class="bym-wrapped-cover"
                              />
                              <div style={{ minWidth: 0 }}>
                                <div class="bym-wrapped-item-title">
                                  {item.track?.title ?? 'Неизвестно'}
                                </div>
                                <div class="bym-wrapped-item-sub">
                                  {item.track?.artists.map((a) => a.name).join(', ') ?? ''}
                                </div>
                              </div>
                            </div>
                            <strong style={{ color: '#ffdb4d', flexShrink: 0 }}>
                              {item.count}{' '}
                              <span
                                style={{
                                  fontSize: '12px',
                                  fontWeight: 400,
                                  color: 'rgba(255,255,255,0.45)',
                                }}
                              >
                                раз
                              </span>
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div class="ym-glass-card" style={{ flex: 1 }}>
                      <h3 class="bym-wrapped-card-title">Частота прослушиваний</h3>
                      <BarChart
                        items={stats.topTracks.slice(0, 5).map((t) => ({
                          label: t.track?.title ?? 'Трек',
                          value: t.count,
                        }))}
                        barColor="rgba(255, 219, 77, 0.85)"
                        unitLabel="раз"
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'genres' && (
                <>
                  <h2 class="bym-wrapped-page-title">Жанры и Эпохи</h2>
                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card" style={{ flex: 1.2 }}>
                      <h3 class="bym-wrapped-card-title">Популярные Жанры</h3>
                      {stats.topGenres.length > 0 ? (
                        <BarChart
                          items={stats.topGenres.map((g) => ({ label: g.name, value: g.count }))}
                          barColor="rgba(255, 219, 77, 0.85)"
                          horizontal
                          unitLabel="тр."
                        />
                      ) : (
                        <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: '14px' }}>
                          Жанры не определены.
                        </div>
                      )}
                    </div>
                    <div class="ym-glass-card" style={{ flex: 0.8 }}>
                      <h3 class="bym-wrapped-card-title">Распределение по Эпохам</h3>
                      <DonutChart slices={eraSlices} unitLabel="тр." />
                    </div>
                  </div>

                  <div class="bym-wrapped-columns">
                    <div class="ym-glass-card" style={{ flex: 1 }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '16px',
                        }}
                      >
                        <div>
                          <h3 style={{ margin: 0, fontSize: '16px', color: '#ff4d4d' }}>
                            Индекс Explicit
                          </h3>
                          <p
                            style={{
                              margin: '4px 0 0',
                              fontSize: '12px',
                              color: 'rgba(255,255,255,0.5)',
                            }}
                          >
                            Доля треков с нецензурной лексикой
                          </p>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            minWidth: '140px',
                          }}
                        >
                          <div class="bym-hbar-track" style={{ flex: 1 }}>
                            <div
                              class="bym-hbar-fill"
                              style={{
                                width: `${stats.explicitPercentage}%`,
                                background: 'linear-gradient(90deg, #ff4d4d, #ff2222)',
                              }}
                            />
                          </div>
                          <strong style={{ color: '#ff4d4d' }}>{stats.explicitPercentage}%</strong>
                        </div>
                      </div>
                    </div>

                    <div
                      class="ym-glass-card"
                      style={{ flex: 1, background: stats.paletteGradient }}
                    >
                      <div
                        style={{
                          fontSize: '10px',
                          color: 'rgba(255,255,255,0.5)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.6px',
                        }}
                      >
                        Жанровая палитра
                      </div>
                      <div style={{ fontSize: '15px', fontWeight: 700, marginTop: '4px' }}>
                        {stats.top3Genres.map((g) => g.name).join(' • ') || 'Не определено'}
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'rgba(255,255,255,0.55)',
                          marginTop: '3px',
                        }}
                      >
                        Смесь ваших любимых стилей
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'calendar' && (
                <>
                  <h2 class="bym-wrapped-page-title">Музыкальный Календарь</h2>
                  <ActivityHeatmap stats={stats} />

                  <h3 class="bym-wrapped-card-title" style={{ marginBottom: 0 }}>
                    Главные треки по месяцам
                  </h3>
                  <div class="bym-monthly-grid">
                    {MONTH_FULL_LABELS.map((monthName, idx) => {
                      const info = stats.monthlyTopTracks[idx];
                      if (!info) {
                        return (
                          <div
                            key={monthName}
                            class="ym-glass-card bym-monthly-card bym-monthly-card--empty"
                          >
                            <div
                              style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '8px',
                                background: 'rgba(255,255,255,0.04)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              ?
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: '10px',
                                  textTransform: 'uppercase',
                                  color: 'rgba(255,255,255,0.4)',
                                }}
                              >
                                {monthName}
                              </div>
                              <div
                                style={{
                                  fontSize: '13px',
                                  fontStyle: 'italic',
                                  color: 'rgba(255,255,255,0.35)',
                                }}
                              >
                                Нет данных
                              </div>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div key={monthName} class="ym-glass-card bym-monthly-card">
                          <img src={info.cover} alt={info.title} class="bym-wrapped-cover" />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: '10px',
                                textTransform: 'uppercase',
                                color: 'rgba(255,255,255,0.45)',
                              }}
                            >
                              {monthName}
                            </div>
                            <div class="bym-wrapped-item-title" title={info.title}>
                              {info.title}
                            </div>
                            <div class="bym-wrapped-item-sub" title={info.artist}>
                              {info.artist}
                            </div>
                          </div>
                          <div
                            style={{
                              textAlign: 'right',
                              color: '#ffdb4d',
                              fontWeight: 700,
                              fontSize: '12px',
                            }}
                          >
                            {info.count}
                            <span
                              style={{
                                display: 'block',
                                fontSize: '9px',
                                color: 'rgba(255,255,255,0.45)',
                                fontWeight: 400,
                              }}
                            >
                              прослуш.
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {activeTab === 'activity' && (
                <>
                  <h2 class="bym-wrapped-page-title">Активность</h2>
                  <div class="ym-glass-card">
                    <h3 class="bym-wrapped-card-title">Прослушивания по времени суток</h3>
                    <AreaLineChart
                      labels={HOUR_LABELS}
                      values={stats.hourlyListens}
                      strokeColor="#ffdb4d"
                      gradientId="bym-hours-grad"
                      unitLabel="тр."
                      xLabelStep={3}
                    />
                  </div>
                  <div class="ym-glass-card">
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
                      barColor="rgba(255, 140, 0, 0.85)"
                      unitLabel="тр."
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </main>
      </dialog>

      {storiesOpen && stats && (
        <WrappedStories stats={stats} onClose={() => setStoriesOpen(false)} />
      )}
    </>
  );
}
