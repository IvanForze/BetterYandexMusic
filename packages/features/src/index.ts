export { FeatureRegistry, type BymFeature, type BymFeatureContext } from './registry.ts';
export { bootstrapBymPage, type BootstrapHandle } from './bootstrap.ts';
export { settingsFeature } from './settings/index.tsx';
export { scaleChangerFeature } from './scale-changer/index.tsx';
export { themesFeature } from './themes/index.tsx';
export { sleepTimerFeature } from './sleep-timer/index.tsx';
export { qualityIndicatorFeature } from './quality-indicator/index.tsx';
export { releaseNotesFeature } from './release-notes/index.tsx';
export { scrobblerFeature } from './scrobbler/index.tsx';
export { discordRpcSettingsFeature } from './discord-rpc/index.tsx';
export { lyricsFeature } from './lyrics/index.tsx';
export { fullscreenFeature } from './fullscreen/index.tsx';
export {
  fullscreenCustomLyricsVisibleSignal,
  fullscreenOpenSignal,
  fullscreenRootSignal,
} from './fullscreen/state.ts';
export {
  lyricsModeSignal,
  lyricsStateSignal,
  activeLyricIndexSignal,
  lyricsPopoverOpenSignal,
  type CustomLyricsMode,
  type LyricsLoadStatus,
  type LyricsState,
} from './lyrics/state.ts';
export type { LyricLine } from './lyrics/lrc.ts';
export type { LyricsResult } from './lyrics/client.ts';
export { SettingsStore, type ResolvedSettingsGroup } from './settings/store.ts';
export { SettingsPanel, type SettingsPanelProps } from './settings/SettingsPanel.tsx';
