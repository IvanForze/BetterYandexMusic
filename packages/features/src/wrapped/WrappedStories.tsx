import { pauseNativePlayback } from '@bym/ym-bridge';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_WRAPPED_COVER } from './analytics.ts';
import { playTrackInSonata } from './tracker.ts';
import type { WrappedStats } from './types.ts';

const SLIDES_COUNT = 5;
const SLIDE_DURATION_MS = 15_000;
const PROGRESS_STEP_MS = 50;

const SLIDE_BACKGROUNDS: ReadonlyArray<string> = [
  'linear-gradient(135deg, #1d003c 0%, #0d001f 50%, #030008 100%)',
  'linear-gradient(135deg, #0f002b 0%, #170017 100%)',
  'linear-gradient(135deg, #001f3f 0%, #001220 100%)',
  'linear-gradient(135deg, #1b001b 0%, #030008 100%)',
  'linear-gradient(135deg, #2b1200 0%, #0a0400 100%)',
];

export interface WrappedStoriesProps {
  stats: WrappedStats;
  onClose: () => void;
}

export function WrappedStories({ stats, onClose }: WrappedStoriesProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const pausedRef = useRef(false);
  const lastNavTimeRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 4000);
  }, []);

  const handleClose = () => {
    pauseNativePlayback();
    onClose();
  };

  const goNext = useCallback(() => {
    const now = Date.now();
    if (now - lastNavTimeRef.current < 300) return;
    lastNavTimeRef.current = now;
    setSlideIdx((prev) => {
      if (prev < SLIDES_COUNT - 1) return prev + 1;
      pauseNativePlayback();
      onClose();
      return prev;
    });
  }, [onClose]);

  const goPrev = useCallback(() => {
    const now = Date.now();
    if (now - lastNavTimeRef.current < 300) return;
    lastNavTimeRef.current = now;
    setSlideIdx((prev) => (prev > 0 ? prev - 1 : 0));
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        pauseNativePlayback();
        onClose();
      } else if (event.key === 'ArrowRight') {
        goNext();
      } else if (event.key === 'ArrowLeft') {
        goPrev();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, goNext, goPrev]);

  // Auto-advance progress timer
  useEffect(() => {
    setProgressPct(0);
    let elapsed = 0;

    const timer = window.setInterval(() => {
      if (pausedRef.current) return;
      elapsed += PROGRESS_STEP_MS;
      const pct = Math.min(100, (elapsed / SLIDE_DURATION_MS) * 100);
      setProgressPct(pct);

      if (elapsed >= SLIDE_DURATION_MS) {
        window.clearInterval(timer);
        if (slideIdx < SLIDES_COUNT - 1) {
          setSlideIdx((prev) => prev + 1);
        } else {
          pauseNativePlayback();
          onClose();
        }
      }
    }, PROGRESS_STEP_MS);

    return () => window.clearInterval(timer);
  }, [slideIdx, onClose]);

  // Auto-play background soundtrack on Artist (slide 3) and Track (slide 4)
  useEffect(() => {
    const triggerPlay = (trackId: string) => {
      const ok = playTrackInSonata(trackId);
      if (!ok) {
        showToast('Сначала инициализируйте плеер (включите любой трек на 1 секунду и остановите).');
      }
    };

    if (slideIdx === 3) {
      const topArtistName = stats.topArtists[0]?.artist?.name?.toLowerCase();
      if (topArtistName) {
        const match = stats.topTracks.find((t) =>
          t.track?.artists.some((a) => a.name.toLowerCase() === topArtistName),
        );
        if (match?.track?.id) {
          triggerPlay(match.track.id);
        }
      }
    } else if (slideIdx === 4) {
      const topTrackId = stats.topTracks[0]?.track?.id;
      if (topTrackId) {
        triggerPlay(topTrackId);
      }
    }
  }, [slideIdx, stats.topArtists, stats.topTracks, showToast]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const topGenre = stats.topGenres[0]?.name ?? 'Музыка';
  const topArtist = stats.topArtists[0];
  const topArtistName = topArtist?.artist?.name ?? 'Неизвестный исполнитель';
  const topArtistCover = topArtist?.artist?.cover || DEFAULT_WRAPPED_COVER;
  const topArtistMinutes = topArtist ? Math.round(topArtist.duration / 60) : 0;

  const topTrackItem = stats.topTracks[0];
  const topTrack = topTrackItem?.track ?? null;
  const topTrackId = topTrack?.id ?? null;
  const topTrackTitle = topTrack?.title ?? 'Неизвестный трек';
  const topTrackCover = topTrack?.cover || DEFAULT_WRAPPED_COVER;
  const topTrackArtists = topTrack?.artists.map((a) => a.name).join(', ') || 'Исполнитель';
  const topTrackPlays = topTrackItem?.count ?? 0;

  const totalMinutes = Math.round(stats.totalDurationSec / 60);

  return (
    <dialog open class="bym-stories-overlay" aria-label="Итоги в Историях">
      <div
        class="bym-story-card"
        style={{ background: SLIDE_BACKGROUNDS[slideIdx] ?? SLIDE_BACKGROUNDS[0] }}
        onMouseDown={() => {
          pausedRef.current = true;
        }}
        onMouseUp={() => {
          pausedRef.current = false;
        }}
        onMouseLeave={() => {
          pausedRef.current = false;
        }}
        onTouchStart={() => {
          pausedRef.current = true;
        }}
        onTouchEnd={() => {
          pausedRef.current = false;
        }}
      >
        <div class="bym-stories-progress">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div key={idx} class="bym-story-progress-bg">
              <div
                class="bym-story-progress-fill"
                style={{
                  width: idx < slideIdx ? '100%' : idx === slideIdx ? `${progressPct}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          class="bym-story-close"
          aria-label="Закрыть истории"
          onClick={(e) => {
            e.stopPropagation();
            handleClose();
          }}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" aria-hidden="true">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>

        <button
          type="button"
          class="bym-story-tap-left"
          aria-label="Предыдущий слайд"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
        />
        <button
          type="button"
          class="bym-story-tap-right"
          aria-label="Следующий слайд"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
        />

        <div class="bym-story-content">
          {slideIdx === 0 && (
            <>
              <svg
                viewBox="0 0 24 24"
                width="80"
                height="80"
                fill="none"
                stroke="#ffdb4d"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="bym-anim-float"
                style={{ marginBottom: '24px' }}
                aria-hidden="true"
              >
                <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
              </svg>
              <h1
                style={{
                  fontSize: '32px',
                  fontWeight: 800,
                  margin: 0,
                  lineHeight: 1.2,
                  color: '#ffdb4d',
                }}
              >
                Твоя Музыкальная История
              </h1>
              <p
                style={{
                  fontSize: '16px',
                  color: 'rgba(255,255,255,0.65)',
                  marginTop: '14px',
                  maxWidth: '280px',
                  lineHeight: 1.45,
                }}
              >
                Давай вспомним твои лучшие музыкальные моменты и любимые ритмы за это время.
              </p>
              <div
                style={{
                  fontSize: '11px',
                  color: 'rgba(255,255,255,0.35)',
                  letterSpacing: '1px',
                  marginTop: '48px',
                }}
              >
                НАЖМИ СПРАВА, ЧТОБЫ ИДТИ ДАЛЬШЕ
              </div>
            </>
          )}

          {slideIdx === 1 && (
            <>
              <h2
                style={{
                  fontSize: '20px',
                  color: 'rgba(255,255,255,0.6)',
                  margin: 0,
                  textTransform: 'uppercase',
                  letterSpacing: '2px',
                }}
              >
                Музыкальный забег
              </h2>
              <div style={{ margin: '24px 0' }}>
                <span style={{ fontSize: '70px', fontWeight: 900, color: '#ffdb4d' }}>
                  {totalMinutes}
                </span>
                <span
                  style={{
                    fontSize: '22px',
                    fontWeight: 700,
                    color: 'rgba(255,255,255,0.72)',
                    display: 'block',
                  }}
                >
                  минут прослушивания
                </span>
              </div>
              <p
                style={{
                  fontSize: '16px',
                  color: 'rgba(255,255,255,0.82)',
                  maxWidth: '320px',
                  lineHeight: 1.45,
                }}
              >
                За это время ты успел включить целых{' '}
                <strong style={{ color: '#ff8c00' }}>{stats.totalListens}</strong> треков!
              </p>
            </>
          )}

          {slideIdx === 2 && (
            <>
              <h2
                style={{
                  fontSize: '20px',
                  color: 'rgba(255,255,255,0.6)',
                  margin: 0,
                  textTransform: 'uppercase',
                  letterSpacing: '2px',
                }}
              >
                Твоя звуковая волна
              </h2>
              <div
                style={{
                  margin: '24px 0',
                  background: 'rgba(0, 242, 254, 0.1)',
                  border: '2px solid #00f2fe',
                  padding: '14px 32px',
                  borderRadius: '20px',
                }}
              >
                <span
                  style={{
                    fontSize: '36px',
                    fontWeight: 900,
                    color: '#00f2fe',
                    textTransform: 'capitalize',
                  }}
                >
                  {topGenre}
                </span>
              </div>
              <p
                style={{
                  fontSize: '16px',
                  color: 'rgba(255,255,255,0.82)',
                  maxWidth: '300px',
                  lineHeight: 1.5,
                }}
              >
                Этот жанр звучал в твоих ушах чаще остальных. Твоя душа настроена на его частоту!
              </p>
            </>
          )}

          {slideIdx === 3 && (
            <>
              <h2
                style={{
                  fontSize: '20px',
                  color: 'rgba(255,255,255,0.6)',
                  margin: '0 0 28px',
                  textTransform: 'uppercase',
                  letterSpacing: '2px',
                }}
              >
                Твой артист года
              </h2>
              <img
                src={topArtistCover}
                alt={topArtistName}
                class="bym-anim-float"
                style={{
                  width: '176px',
                  height: '176px',
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '4px solid #cc00ff',
                  boxShadow: '0 0 30px rgba(204, 0, 255, 0.4)',
                  marginBottom: '22px',
                }}
              />
              <span
                style={{
                  fontSize: '30px',
                  fontWeight: 800,
                  color: '#ffffff',
                  marginBottom: '10px',
                }}
              >
                {topArtistName}
              </span>
              <p
                style={{
                  fontSize: '16px',
                  color: 'rgba(255,255,255,0.82)',
                  maxWidth: '300px',
                  lineHeight: 1.5,
                  margin: 0,
                }}
              >
                Ты посвятил его творчеству целых{' '}
                <strong style={{ color: '#cc00ff' }}>{topArtistMinutes}</strong> минут!
              </p>
            </>
          )}

          {slideIdx === 4 && (
            <>
              <h2
                style={{
                  fontSize: '20px',
                  color: 'rgba(255,255,255,0.6)',
                  margin: '0 0 30px',
                  textTransform: 'uppercase',
                  letterSpacing: '2px',
                }}
              >
                Трек года
              </h2>
              <div
                class="bym-anim-spin"
                style={{
                  width: '168px',
                  height: '168px',
                  borderRadius: '50%',
                  background:
                    'repeating-radial-gradient(circle, #000, #000 2px, #1a1a1a 4px, #1a1a1a 5px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '4px solid #ff8c00',
                  boxShadow: '0 0 30px rgba(255, 140, 0, 0.35)',
                  marginBottom: '22px',
                }}
              >
                <img
                  src={topTrackCover}
                  alt={topTrackTitle}
                  style={{
                    width: '88px',
                    height: '88px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: '24px',
                  fontWeight: 800,
                  color: '#ffffff',
                  maxWidth: '320px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {topTrackTitle}
              </span>
              <span
                style={{
                  fontSize: '17px',
                  color: 'rgba(255,255,255,0.72)',
                  margin: '4px 0 14px',
                }}
              >
                {topTrackArtists}
              </span>
              <p
                style={{
                  fontSize: '15px',
                  color: 'rgba(255,255,255,0.82)',
                  maxWidth: '300px',
                  lineHeight: 1.5,
                  margin: 0,
                }}
              >
                Этот трек ты слушал чаще всего — целых{' '}
                <strong style={{ color: '#ff8c00' }}>{topTrackPlays}</strong> раз!
              </p>
              {topTrackId && (
                <button
                  type="button"
                  class="bym-story-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!playTrackInSonata(topTrackId)) {
                      showToast(
                        'Сначала инициализируйте плеер (включите любой трек на 1 секунду).',
                      );
                    }
                  }}
                >
                  ▶ Включить в плеере
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {toastMsg && <output class="bym-stories-toast">{toastMsg}</output>}
    </dialog>
  );
}
