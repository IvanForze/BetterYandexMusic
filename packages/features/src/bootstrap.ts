import type { PlatformBridge } from '@bym/platform';
import type { CleanupFn } from '@bym/types';
import { NavbarManager, injectBaseTokens } from '@bym/ui';
import { DomObserver, playerSnapshot, startPlayerTracking } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { discordRpcSettingsFeature } from './discord-rpc/index.tsx';
import { fullscreenFeature } from './fullscreen/index.tsx';
import { geniusFeature } from './genius/index.tsx';
import { lyricsFeature } from './lyrics/index.tsx';
import { qualityIndicatorFeature } from './quality-indicator/index.tsx';
import { type BymFeature, FeatureRegistry } from './registry.ts';
import { releaseNotesFeature } from './release-notes/index.tsx';
import { rztFeature } from './rzt/index.tsx';
import { scaleChangerFeature } from './scale-changer/index.tsx';
import { scrobblerFeature } from './scrobbler/index.tsx';
import { settingsFeature } from './settings/index.tsx';
import { sleepTimerFeature } from './sleep-timer/index.tsx';
import { soundcloudFeature } from './soundcloud/index.tsx';
import { themesFeature } from './themes/index.tsx';
import { trackDownloaderFeature } from './track-downloader/index.tsx';
import { translationFeature } from './translation/index.tsx';
import { vibeFeature } from './vibe/index.tsx';
import { wrappedFeature } from './wrapped/index.tsx';

export interface BootstrapHandle {
  registry: FeatureRegistry;
  dispose: CleanupFn;
}

const DEFAULT_FEATURES: BymFeature[] = [
  settingsFeature,
  scaleChangerFeature,
  themesFeature,
  sleepTimerFeature,
  qualityIndicatorFeature,
  releaseNotesFeature,
  scrobblerFeature,
  discordRpcSettingsFeature,
  lyricsFeature,
  fullscreenFeature,
  translationFeature,
  rztFeature,
  geniusFeature,
  wrappedFeature,
  trackDownloaderFeature,
  vibeFeature,
  soundcloudFeature,
];

/**
 * Single shared page-world bootstrap used by BOTH:
 * - apps/extension/src/main.ts (Chrome MV3 MAIN world)
 * - apps/electron/src/page.ts  (Electron Desktop page world)
 */
export async function bootstrapBymPage(
  platform: PlatformBridge,
  features: BymFeature[] = DEFAULT_FEATURES,
): Promise<BootstrapHandle> {
  const removeTokens = injectBaseTokens();
  const dom = new DomObserver();
  dom.start();

  const navbar = new NavbarManager(dom);
  navbar.start();

  const stopPlayer = startPlayerTracking(250);
  let lastForwardedKey = '';
  const stopForwarding = effect(() => {
    const snap = playerSnapshot.value;
    const key = `${snap.ready}:${snap.isPlaying}:${Math.floor(snap.positionSec)}:${Math.floor(snap.durationSec)}:${snap.track?.id ?? ''}:${snap.track?.quality ?? ''}:${snap.track?.bitrate ?? 0}`;
    if (key === lastForwardedKey) return;
    lastForwardedKey = key;
    platform.emit('PLAYER_STATE_CHANGED', snap);
  });

  const registry = new FeatureRegistry();
  for (const feature of features) {
    registry.register(feature);
  }

  await registry.startAll(platform, dom, (item) => navbar.register(item));

  console.info(`[BYM] Initialized (${platform.kind}) with ${features.length} feature(s).`);

  return {
    registry,
    dispose() {
      registry.stopAll();
      stopForwarding();
      stopPlayer();
      navbar.stop();
      dom.stop();
      removeTokens();
      platform.dispose();
    },
  };
}
