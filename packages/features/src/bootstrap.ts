import type { PlatformBridge } from '@bym/platform';
import type { CleanupFn } from '@bym/types';
import { NavbarManager, injectBaseTokens } from '@bym/ui';
import { DomObserver, playerSnapshot, startPlayerTracking } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import { discordRpcSettingsFeature } from './discord-rpc/index.tsx';
import { qualityIndicatorFeature } from './quality-indicator/index.tsx';
import { type BymFeature, FeatureRegistry } from './registry.ts';
import { releaseNotesFeature } from './release-notes/index.tsx';
import { scaleChangerFeature } from './scale-changer/index.tsx';
import { scrobblerFeature } from './scrobbler/index.tsx';
import { settingsFeature } from './settings/index.tsx';
import { sleepTimerFeature } from './sleep-timer/index.tsx';
import { themesFeature } from './themes/index.tsx';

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

  const stopPlayer = startPlayerTracking(500);
  const stopForwarding = effect(() => {
    platform.emit('PLAYER_STATE_CHANGED', playerSnapshot.value);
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
