import { cancelBatchDownload, setBatchWidgetMinimized } from '../queue.ts';
import { batchQueueSignal, isBottomLowSignal } from '../state.ts';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons.tsx';

export function BatchProgressWidget() {
  const queue = batchQueueSignal.value;
  const isLow = isBottomLowSignal.value;

  if (!queue) return null;

  const percent =
    queue.total > 0 ? Math.min(100, Math.round((queue.processed / queue.total) * 100)) : 0;

  const widgetClasses = [isLow ? 'ym-bottom-low' : '', queue.minimized ? 'ym-batch-minimized' : '']
    .filter(Boolean)
    .join(' ');

  const miniTitle = `Скачивание "${queue.title}": [${queue.processed}/${queue.total}] ${percent}% • Нажмите, чтобы открыть`;

  return (
    <div id="ym-batch-download-widget" class={widgetClasses}>
      <div class="ym-batch-full-content">
        <div class="ym-batch-header">
          <div class="ym-batch-title" title={queue.title}>
            {queue.title}
          </div>
          <div class="ym-batch-header-right">
            <span class="ym-batch-count">
              <span>{queue.processed}</span> / {queue.total}
            </span>
            <button
              type="button"
              class="ym-batch-minimize-btn"
              title="Спрятать в бок"
              aria-label="Свернуть прогресс скачивания"
              onClick={(e) => {
                e.stopPropagation();
                setBatchWidgetMinimized(true);
              }}
            >
              <ChevronRightIcon size={14} />
            </button>
          </div>
        </div>

        <div class="ym-batch-current">{queue.currentLabel}</div>

        <div class="ym-batch-bar-bg">
          <div class="ym-batch-bar-fill" style={{ width: `${percent}%` }} />
        </div>

        <div class="ym-batch-actions">
          <button
            type="button"
            class="ym-batch-cancel-btn"
            disabled={!queue.active || queue.cancelled}
            onClick={(e) => {
              e.stopPropagation();
              cancelBatchDownload();
            }}
          >
            {queue.cancelled ? 'Отмена...' : 'Отмена'}
          </button>
        </div>
      </div>

      <button
        type="button"
        class="ym-batch-mini-content"
        title={miniTitle}
        aria-label="Развернуть прогресс скачивания"
        onClick={(e) => {
          e.stopPropagation();
          setBatchWidgetMinimized(false);
        }}
      >
        <span class="ym-batch-edge-progress-bar" aria-hidden="true">
          <span class="ym-batch-edge-progress-fill" style={{ height: `${percent}%` }} />
        </span>
        <span class="ym-batch-edge-arrow" aria-hidden="true">
          {queue.finished ? (
            queue.cancelled ? (
              <span class="ym-batch-edge-status--cancelled">✕</span>
            ) : (
              <span class="ym-batch-edge-status--done">✓</span>
            )
          ) : (
            <ChevronLeftIcon size={12} />
          )}
        </span>
      </button>
    </div>
  );
}
