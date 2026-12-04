import {
  type DownloaderApiDeps,
  downloadAndDecryptTrack,
  downloadSingleTrack,
  resolveTrackDownloadInfo,
} from './api.ts';
import { sanitizeFileNameSegment } from './decrypt.ts';
import { batchQueueSignal, showDownloadToast, updateFloatingPositionState } from './state.ts';
import type { TrackDownloadMeta } from './types.ts';
import { type ZipEntryInput, createZipBlob, triggerBlobDownload } from './zip.ts';

export const BATCH_ZIP_CHUNK_SIZE = 50;

let autoDismissTimer: ReturnType<typeof setTimeout> | null = null;

function clearAutoDismissTimer(): void {
  if (autoDismissTimer) {
    clearTimeout(autoDismissTimer);
    autoDismissTimer = null;
  }
}

export function cancelBatchDownload(): void {
  const current = batchQueueSignal.value;
  if (!current || !current.active) return;
  batchQueueSignal.value = {
    ...current,
    cancelled: true,
    currentLabel: 'Останавливаем загрузку...',
  };
}

export function setBatchWidgetMinimized(minimized: boolean): void {
  const current = batchQueueSignal.value;
  if (!current) return;
  batchQueueSignal.value = { ...current, minimized };
}

export function disposeBatchQueue(): void {
  clearAutoDismissTimer();
  const current = batchQueueSignal.value;
  if (current?.active) {
    batchQueueSignal.value = { ...current, cancelled: true, active: false };
  }
  batchQueueSignal.value = null;
}

export interface BatchDownloadOptions {
  chunkSize?: number;
  interTrackDelayMs?: number;
  chunkFlushDelayMs?: number;
  autoDismissMs?: number;
  onTriggerZipDownload?: (blob: Blob, fileName: string) => void;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Downloads an entire playlist or album:
 * - On Electron Desktop: saves every track into a dedicated subfolder with ID3 tags & cover art.
 * - On Chrome Extension: decrypts tracks into memory in chunks of 50 and saves UTF-8 PKZIP volumes.
 */
export async function startBatchDownload(
  title: string,
  trackList: ReadonlyArray<TrackDownloadMeta>,
  deps: DownloaderApiDeps,
  options: BatchDownloadOptions = {},
): Promise<void> {
  if (!Array.isArray(trackList) || trackList.length === 0) {
    showDownloadToast('В плейлисте не найдено треков для скачивания', 'error');
    return;
  }

  if (batchQueueSignal.value?.active) {
    showDownloadToast('Уже идет скачивание другой очереди треков', 'error');
    return;
  }

  clearAutoDismissTimer();
  updateFloatingPositionState();

  const isDesktop = deps.platform.kind === 'electron';
  const chunkSize = options.chunkSize ?? BATCH_ZIP_CHUNK_SIZE;
  const interTrackDelayMs = options.interTrackDelayMs ?? 200;
  const chunkFlushDelayMs = options.chunkFlushDelayMs ?? 600;
  const autoDismissMs = options.autoDismissMs ?? 6_000;
  const triggerZip = options.onTriggerZipDownload ?? triggerBlobDownload;

  const totalTracks = trackList.length;
  const totalChunks = isDesktop ? 1 : Math.ceil(totalTracks / chunkSize);
  const safeTitle = sanitizeFileNameSegment(title, 'Альбом', 90);
  const displayTitle = title || 'Загрузка';

  batchQueueSignal.value = {
    active: true,
    cancelled: false,
    finished: false,
    title: displayTitle,
    total: totalTracks,
    processed: 0,
    completed: 0,
    failed: 0,
    currentLabel: 'Подготовка к скачиванию...',
    minimized: false,
  };

  const startMsg = isDesktop
    ? `Старт скачивания: "${displayTitle}" (${totalTracks} треков в папку)`
    : totalChunks > 1
      ? `Старт скачивания: "${displayTitle}" (${totalTracks} треков, ${totalChunks} томов ZIP по ${chunkSize} шт.)`
      : `Старт скачивания: "${displayTitle}" (${totalTracks} треков в ZIP)`;
  showDownloadToast(startMsg, 'info');

  let currentChunkIndex = 0;
  let zipFiles: ZipEntryInput[] = [];
  let completed = 0;
  let failed = 0;

  for (let i = 0; i < totalTracks; i++) {
    if (batchQueueSignal.value?.cancelled) {
      showDownloadToast('Скачивание отменено пользователем', 'info');
      if (!isDesktop && zipFiles.length > 0) {
        currentChunkIndex++;
        const partName =
          totalChunks > 1
            ? `${safeTitle} (Часть ${currentChunkIndex} - прервано).zip`
            : `${safeTitle} (прервано).zip`;
        try {
          triggerZip(createZipBlob(zipFiles), partName);
          zipFiles = [];
        } catch {
          // Ignore partial zip creation failure
        }
      }
      break;
    }

    const trk = trackList[i];
    if (!trk) continue;
    const trackName = trk.artist ? `${trk.artist} - ${trk.title}` : trk.title || trk.trackId;
    const chunkLabel = totalChunks > 1 ? `[Том ${currentChunkIndex + 1}/${totalChunks}] ` : '';

    if (batchQueueSignal.value) {
      batchQueueSignal.value = {
        ...batchQueueSignal.value,
        currentLabel: `${chunkLabel}[${i + 1}/${totalTracks}] ${trackName}`,
      };
    }

    try {
      if (isDesktop) {
        await downloadSingleTrack(trk, deps, {
          isBatch: true,
          subFolder: safeTitle,
          trackIndex: i + 1,
          totalTracks,
        });
      } else {
        const streamInfo = await resolveTrackDownloadInfo(trk, deps);
        const fileData = await downloadAndDecryptTrack(
          streamInfo,
          trk,
          deps.fetchFn ?? window.fetch.bind(window),
          i + 1,
        );
        zipFiles.push({
          name: fileData.fileName,
          data: fileData.buffer,
        });
      }
      completed++;
    } catch {
      failed++;
    }

    const processed = i + 1;
    if (batchQueueSignal.value) {
      batchQueueSignal.value = {
        ...batchQueueSignal.value,
        processed,
        completed,
        failed,
      };
    }

    const isChunkFull = zipFiles.length >= chunkSize;
    const isLastTrack = i === totalTracks - 1;

    if (!isDesktop && (isChunkFull || isLastTrack) && zipFiles.length > 0) {
      currentChunkIndex++;
      const zipFileName =
        totalChunks > 1
          ? `${safeTitle} (Часть ${currentChunkIndex} из ${totalChunks}).zip`
          : `${safeTitle}.zip`;

      if (batchQueueSignal.value) {
        batchQueueSignal.value = {
          ...batchQueueSignal.value,
          currentLabel: `Упаковка "${zipFileName}"...`,
        };
      }

      try {
        triggerZip(createZipBlob(zipFiles), zipFileName);
        if (totalChunks > 1) {
          showDownloadToast(`Том ${currentChunkIndex} из ${totalChunks} сохранен!`, 'success');
        }
      } catch (zipErr) {
        const msg = zipErr instanceof Error ? zipErr.message : String(zipErr);
        showDownloadToast(`Ошибка создания ZIP: ${msg}`, 'error');
      }

      // Release chunk buffers immediately for garbage collection
      zipFiles = [];
      await sleep(chunkFlushDelayMs);
    } else {
      await sleep(interTrackDelayMs);
    }
  }

  const wasCancelled = Boolean(batchQueueSignal.value?.cancelled);
  const finishedLabel = wasCancelled ? 'Отменено' : 'Завершено';

  if (batchQueueSignal.value) {
    batchQueueSignal.value = {
      ...batchQueueSignal.value,
      active: false,
      finished: true,
      completed,
      failed,
      currentLabel: `${finishedLabel}: Скачано ${completed}, ошибок: ${failed}`,
    };
  }

  const finishToast = isDesktop
    ? `Скачивание "${displayTitle}" завершено! Сохранено: ${completed} треков в папку "${safeTitle}"`
    : totalChunks > 1
      ? `Скачивание "${displayTitle}" завершено! Сохранено: ${completed} треков в ${currentChunkIndex} томах ZIP`
      : `Скачивание "${displayTitle}" завершено! Сохранено: ${completed} треков в ZIP`;
  showDownloadToast(finishToast, 'success');

  if (autoDismissMs > 0) {
    autoDismissTimer = setTimeout(() => {
      if (batchQueueSignal.value && !batchQueueSignal.value.active) {
        batchQueueSignal.value = null;
      }
      autoDismissTimer = null;
    }, autoDismissMs);
  }
}
