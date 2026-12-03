import { useEffect, useRef } from 'preact/hooks';
import { acquireFullscreenControlsKeepAlive } from '../fullscreen/keep-alive.ts';
import { rztStateSignal } from './state.ts';

export function RztRatingsBar() {
  const state = rztStateSignal.value;
  const hoverReleaseRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      hoverReleaseRef.current?.();
      hoverReleaseRef.current = null;
    };
  }, []);

  if (state.status === 'idle' || state.status === 'empty' || state.status === 'error') {
    return null;
  }

  const onEnter = () => {
    if (!hoverReleaseRef.current) {
      hoverReleaseRef.current = acquireFullscreenControlsKeepAlive();
    }
  };
  const onLeave = () => {
    hoverReleaseRef.current?.();
    hoverReleaseRef.current = null;
  };

  if (state.status === 'loading') {
    return (
      <div class="ym-fullscreen-rzt-ratings" onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <div
          class="ym-rzt-rating-circle rzt-blue-solid ym-rzt-rating-circle--loading"
          data-tooltip="Сайт (Народ с рецензиями): Загрузка..."
        >
          —
        </div>
        <div
          class="ym-rzt-rating-circle rzt-blue-outline ym-rzt-rating-circle--loading"
          data-tooltip="Сайт (Народ без рецензий): Загрузка..."
        >
          —
        </div>
        <div
          class="ym-rzt-rating-circle rzt-grey-solid ym-rzt-rating-circle--loading"
          data-tooltip="Фломастер (РЗТ): Загрузка..."
        >
          —
        </div>
      </div>
    );
  }

  const ratings = state.ratings;
  if (!ratings) return null;
  const hasAny =
    ratings.withReviews !== null || ratings.withoutReviews !== null || ratings.flomaster !== null;
  if (!hasAny) return null;

  const s1 = ratings.withReviews !== null ? String(ratings.withReviews) : '—';
  const s2 = ratings.withoutReviews !== null ? String(ratings.withoutReviews) : '—';
  const s3 = ratings.flomaster !== null ? String(ratings.flomaster) : '—';

  return (
    <div class="ym-fullscreen-rzt-ratings" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div
        class="ym-rzt-rating-circle rzt-blue-solid"
        data-tooltip={`Сайт (Народ с рецензиями): ${s1}`}
      >
        {s1}
      </div>
      <div
        class="ym-rzt-rating-circle rzt-blue-outline"
        data-tooltip={`Сайт (Народ без рецензий): ${s2}`}
      >
        {s2}
      </div>
      <div class="ym-rzt-rating-circle rzt-grey-solid" data-tooltip={`Фломастер (РЗТ): ${s3}`}>
        {s3}
      </div>
    </div>
  );
}
