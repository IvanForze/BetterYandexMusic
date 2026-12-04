import { YM_SELECTORS } from '@bym/ym-bridge';
import { signal } from '@preact/signals';
import type {
  BatchQueueState,
  DownloadQuality,
  DownloadToastState,
  ToastType,
  TrackDownloadStatus,
} from './types.ts';

// Exact legacy localStorage keys preserved 1-to-1 for seamless migration
export const DOWNLOAD_QUALITY_STORAGE_KEY = 'ymDownloadPreferredQuality';
export const DOWNLOAD_QUALITY_LEGACY_KEY = 'ymDownloadQuality';
export const DOWNLOAD_DIRECTORY_STORAGE_KEY = 'ymDownloadDirectory';
export const DOWNLOAD_AUTO_OPEN_STORAGE_KEY = 'ymDownloadAutoOpenFolder';

export function isDownloadQuality(val: unknown): val is DownloadQuality {
  return val === 'lossless' || val === 'nq';
}

export function readPreferredQuality(): DownloadQuality {
  try {
    const raw =
      localStorage.getItem(DOWNLOAD_QUALITY_STORAGE_KEY) ??
      localStorage.getItem(DOWNLOAD_QUALITY_LEGACY_KEY);
    if (isDownloadQuality(raw)) return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'lossless';
}

export function savePreferredQuality(quality: DownloadQuality): void {
  preferredQualitySignal.value = quality;
  try {
    localStorage.setItem(DOWNLOAD_QUALITY_STORAGE_KEY, quality);
    localStorage.setItem(DOWNLOAD_QUALITY_LEGACY_KEY, quality);
  } catch {
    // Ignore storage errors
  }
}

export function readDownloadDirectory(): string {
  try {
    return localStorage.getItem(DOWNLOAD_DIRECTORY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDownloadDirectory(dir: string): void {
  const trimmed = dir.trim();
  downloadDirectorySignal.value = trimmed;
  try {
    if (trimmed) {
      localStorage.setItem(DOWNLOAD_DIRECTORY_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(DOWNLOAD_DIRECTORY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readAutoOpenFolder(): boolean {
  try {
    return localStorage.getItem(DOWNLOAD_AUTO_OPEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveAutoOpenFolder(autoOpen: boolean): void {
  autoOpenFolderSignal.value = autoOpen;
  try {
    localStorage.setItem(DOWNLOAD_AUTO_OPEN_STORAGE_KEY, autoOpen ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export const preferredQualitySignal = signal<DownloadQuality>(readPreferredQuality());
export const downloadDirectorySignal = signal<string>(readDownloadDirectory());
export const defaultDownloadDirectorySignal = signal<string>('');
export const autoOpenFolderSignal = signal<boolean>(readAutoOpenFolder());

export const currentTrackDownloadStatusSignal = signal<TrackDownloadStatus>('idle');
export const streamCacheRevisionSignal = signal<number>(0);

export const batchQueueSignal = signal<BatchQueueState | null>(null);
export const toastSignal = signal<DownloadToastState>({
  visible: false,
  text: '',
  type: 'info',
});
export const isBottomLowSignal = signal<boolean>(false);

export interface AuthPromptPending {
  resolve: (token: string | null) => void;
}

export const authPromptPendingSignal = signal<AuthPromptPending | null>(null);

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function showDownloadToast(text: string, type: ToastType = 'info', durationMs = 3500): void {
  updateFloatingPositionState();
  toastSignal.value = { visible: true, text, type };

  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastTimer = setTimeout(() => {
    toastSignal.value = { ...toastSignal.value, visible: false };
    toastTimer = null;
  }, durationMs);
}

export function clearDownloadToast(): void {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastSignal.value = { visible: false, text: '', type: 'info' };
}

export function isYmMainPage(pathname = window.location.pathname): boolean {
  const normalized = (pathname || '').replace(/\/+$/, '');
  return normalized === '' || normalized === '/home';
}

export function updateFloatingPositionState(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const isMain = isYmMainPage(window.location.pathname);
  const hasBottomPlayer = Boolean(document.querySelector(YM_SELECTORS.playerBar));
  isBottomLowSignal.value = isMain || !hasBottomPlayer;
}

export function resetDownloaderUiState(): void {
  clearDownloadToast();
  currentTrackDownloadStatusSignal.value = 'idle';
  batchQueueSignal.value = null;
  const pending = authPromptPendingSignal.value;
  if (pending) {
    authPromptPendingSignal.value = null;
    pending.resolve(null);
  }
}
