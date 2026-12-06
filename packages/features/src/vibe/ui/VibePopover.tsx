import { useEffect, useRef } from 'preact/hooks';
import { vibePopoverAnchorSignal, vibePopoverCategorySignal, wheelItemsSignal } from '../state.ts';
import type { WheelCategory } from '../types.ts';
import { activateVibeItem, getAllVibeWheelItems } from '../wheel.ts';

const CATEGORIES: ReadonlyArray<{ id: WheelCategory; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'mood', label: 'Настроение' },
  { id: 'genre', label: 'Жанры' },
  { id: 'artist', label: 'Артисты' },
  { id: 'character', label: 'Характер' },
];

function computePopoverCoords(anchor: HTMLElement): { top: number; left: number } {
  const rect = anchor.getBoundingClientRect();
  const popoverWidth = 360;
  const padding = 16;

  let top = rect.bottom + 10;
  let left = rect.left + rect.width / 2 - popoverWidth / 2;

  if (left < padding) left = padding;
  if (left + popoverWidth > window.innerWidth - padding) {
    left = window.innerWidth - popoverWidth - padding;
  }
  if (top + 480 > window.innerHeight && rect.top > 480) {
    top = rect.top - 490;
  }

  return {
    top: Math.max(10, Math.round(top)),
    left: Math.max(10, Math.round(left)),
  };
}

export function VibePopover() {
  const anchor = vibePopoverAnchorSignal.value;
  const activeCategory = vibePopoverCategorySignal.value;
  // Subscribe to wheel items signal updates
  void wheelItemsSignal.value;

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const catBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!anchor) return;

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        popoverRef.current &&
        target &&
        !popoverRef.current.contains(target) &&
        !anchor.contains(target)
      ) {
        vibePopoverAnchorSignal.value = null;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        vibePopoverAnchorSignal.value = null;
      }
    };

    const timer = window.setTimeout(() => {
      document.addEventListener('click', onDocClick);
      document.addEventListener('keydown', onKeyDown);
    }, 10);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchor]);

  useEffect(() => {
    if (!anchor) return;
    const bar = catBarRef.current;
    if (!bar) return;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY !== 0) {
        e.preventDefault();
        bar.scrollLeft += e.deltaY;
      }
    };
    bar.addEventListener('wheel', onWheel, { passive: false });
    return () => bar.removeEventListener('wheel', onWheel);
  }, [anchor]);

  if (!anchor) return null;

  const { top, left } = computePopoverCoords(anchor);
  const allItems = getAllVibeWheelItems();
  const filtered = allItems.filter(
    (item) => activeCategory === 'all' || item.category === activeCategory,
  );

  return (
    <div
      id="ym-vibe-popover"
      ref={popoverRef}
      class="ym-vibe-popover"
      style={{ top: `${top}px`, left: `${left}px` }}
    >
      <div class="ym-vibe-popover-header">
        <div class="ym-vibe-popover-title-row">
          <div class="ym-vibe-popover-title">
            <span>Настройка волны</span>
          </div>
          <button
            type="button"
            class="ym-vibe-popover-close-btn"
            aria-label="Закрыть"
            onClick={() => {
              vibePopoverAnchorSignal.value = null;
            }}
          >
            ✕
          </button>
        </div>

        <div ref={catBarRef} class="ym-vibe-categories-bar">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              class={`ym-vibe-cat-chip ${activeCategory === cat.id ? 'active' : ''}`}
              onClick={() => {
                vibePopoverCategorySignal.value = cat.id;
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div id="ym-vibe-popover-list" class="ym-vibe-popover-list">
        {allItems.length === 0 ? (
          <div class="ym-vibe-empty">
            Список волн загружается... Включите трек на главной странице.
          </div>
        ) : filtered.length === 0 ? (
          <div class="ym-vibe-empty">В этой категории пока нет вариантов.</div>
        ) : (
          filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              class="ym-vibe-item-card"
              style={{ '--vibe-color': item.color || '#ffdb4d' } as Record<string, string>}
              onClick={(e) => {
                e.stopPropagation();
                activateVibeItem(item);
              }}
            >
              <div class="ym-vibe-item-left">
                {item.coverUrl ? (
                  <img
                    src={item.coverUrl}
                    alt={item.name}
                    class="ym-vibe-item-cover"
                    loading="lazy"
                  />
                ) : (
                  <div
                    class="ym-vibe-item-cover-placeholder"
                    style={{ background: item.color || '#333' }}
                  >
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#fff"
                      stroke-width="2"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="3" />
                      <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
                    </svg>
                  </div>
                )}
                <div class="ym-vibe-item-info">
                  <div class="ym-vibe-item-name" title={item.name}>
                    {item.name}
                  </div>
                  <div class="ym-vibe-item-desc">{item.description}</div>
                </div>
              </div>
              <div class="ym-vibe-item-play-btn" title="Включить" aria-hidden="true">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <polygon points="6 3 20 12 6 21 6 3" />
                </svg>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
