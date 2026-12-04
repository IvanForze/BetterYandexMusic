import type { PlatformBridge } from '@bym/platform';
import { SettingsButton, SettingsInput, SettingsSelect } from '@bym/ui';
import {
  autoOpenFolderSignal,
  defaultDownloadDirectorySignal,
  downloadDirectorySignal,
  preferredQualitySignal,
  saveAutoOpenFolder,
  saveDownloadDirectory,
  savePreferredQuality,
} from '../state.ts';
import type { DownloadQuality } from '../types.ts';
import { FolderIcon } from './Icons.tsx';

const QUALITY_OPTIONS: ReadonlyArray<{ value: DownloadQuality; label: string }> = [
  { value: 'lossless', label: 'FLAC Lossless (Максимальное качество звука)' },
  { value: 'nq', label: 'MP3 320 kbps (Высокое качество, экономия места)' },
];

const AUTO_OPEN_OPTIONS: ReadonlyArray<{ value: 'false' | 'true'; label: string }> = [
  { value: 'false', label: 'Не открывать автоматически (Рекомендуется)' },
  { value: 'true', label: 'Открывать папку после сохранения' },
];

export function DownloadQualitySetting() {
  return (
    <SettingsSelect
      ariaLabel="Качество скачиваемых треков"
      value={preferredQualitySignal.value}
      options={QUALITY_OPTIONS}
      onChange={(next) => savePreferredQuality(next)}
    />
  );
}

export function DownloadDirectorySetting({ platform }: { platform: PlatformBridge }) {
  const dir = downloadDirectorySignal.value;
  const placeholder =
    defaultDownloadDirectorySignal.value || 'По умолчанию (Загрузки/BetterYandexMusic)';

  const handleBrowse = async () => {
    try {
      const res = await platform.files.selectDirectory({
        title: 'Выберите папку для сохранения музыки',
        defaultPath: dir || defaultDownloadDirectorySignal.value || undefined,
      });
      if (!res.canceled && res.filePath) {
        saveDownloadDirectory(res.filePath);
      }
    } catch {
      // Ignore dialog errors
    }
  };

  const handleOpen = () => {
    void platform.files.openDirectory(dir || undefined).catch(() => {});
  };

  const handleReset = () => {
    saveDownloadDirectory('');
  };

  return (
    <div class="bym-dl-dir-row">
      <div class="bym-dl-dir-input-wrap">
        <SettingsInput value={dir} placeholder={placeholder} readOnly />
      </div>
      <SettingsButton onClick={() => void handleBrowse()}>Обзор...</SettingsButton>
      <SettingsButton title="Открыть папку" onClick={handleOpen}>
        <FolderIcon size={14} />
      </SettingsButton>
      <SettingsButton title="Сбросить на значение по умолчанию" onClick={handleReset}>
        Сброс
      </SettingsButton>
    </div>
  );
}

export function DownloadAutoOpenSetting() {
  return (
    <SettingsSelect
      ariaLabel="Открывать папку после скачивания"
      value={autoOpenFolderSignal.value ? 'true' : 'false'}
      options={AUTO_OPEN_OPTIONS}
      onChange={(next) => saveAutoOpenFolder(next === 'true')}
    />
  );
}
