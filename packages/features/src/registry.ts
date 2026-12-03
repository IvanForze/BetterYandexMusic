import type { PlatformBridge } from '@bym/platform';
import type {
  CleanupFn,
  FeatureModule,
  FeatureRuntimeHost,
  NavbarItemDefinition,
  SettingsGroupDefinition,
  SettingsHeaderActionDefinition,
  SettingsItemDefinition,
} from '@bym/types';
import type { DomObserver } from '@bym/ym-bridge';
import { SettingsStore } from './settings/store.ts';

export interface BymFeatureContext extends FeatureRuntimeHost {
  readonly platform: PlatformBridge;
  readonly dom: DomObserver;
  readonly settingsStore: SettingsStore;
  getRegisteredFeatures(): ReadonlyArray<{ id: string; name: string; active: boolean }>;
}

export type BymFeature = FeatureModule<BymFeatureContext>;

export class FeatureRegistry {
  readonly settingsStore = new SettingsStore();
  private features = new Map<string, BymFeature>();
  private cleanups = new Map<string, CleanupFn>();

  register(feature: BymFeature): void {
    if (this.features.has(feature.id)) {
      throw new Error(`Feature "${feature.id}" is already registered`);
    }
    this.features.set(feature.id, feature);
  }

  getSnapshot(): ReadonlyArray<{ id: string; name: string; active: boolean }> {
    return [...this.features.values()].map((f) => ({
      id: f.id,
      name: f.name,
      active: this.cleanups.has(f.id),
    }));
  }

  async startAll(
    platform: PlatformBridge,
    dom: DomObserver,
    registerNavbarItem: (item: NavbarItemDefinition) => CleanupFn,
  ): Promise<void> {
    const ctx: BymFeatureContext = {
      platform,
      platformKind: platform.kind,
      dom,
      settingsStore: this.settingsStore,
      registerNavbarItem,
      registerSettingsGroup: (group: SettingsGroupDefinition) =>
        this.settingsStore.registerGroup(group),
      registerSettingsItem: (item: SettingsItemDefinition) => this.settingsStore.registerItem(item),
      registerSettingsHeaderAction: (action: SettingsHeaderActionDefinition) =>
        this.settingsStore.registerHeaderAction(action),
      getRegisteredFeatures: () => this.getSnapshot(),
    };

    for (const feature of this.features.values()) {
      if (feature.defaultEnabled === false) continue;
      try {
        const cleanup = await feature.init(ctx);
        this.cleanups.set(feature.id, cleanup ?? (() => {}));
      } catch (err) {
        console.error(`[BYM] Failed to initialize feature "${feature.id}":`, err);
      }
    }
  }

  stopAll(): void {
    for (const [id, cleanup] of this.cleanups) {
      try {
        cleanup();
      } catch (err) {
        console.error(`[BYM] Failed to stop feature "${id}":`, err);
      }
    }
    this.cleanups.clear();
  }
}
