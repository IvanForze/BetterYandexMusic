export interface BymSettings {
  theme: string;
  uiScale: number;
  vibeMode: 'default' | 'no_wheel' | 'vibe_with_landing';
  enabledFeatures: Record<string, boolean>;
}

export const DEFAULT_SETTINGS: BymSettings = {
  theme: 'default',
  uiScale: 1,
  vibeMode: 'default',
  enabledFeatures: {},
};
