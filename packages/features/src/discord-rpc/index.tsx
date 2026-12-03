import { SettingsSwitch } from '@bym/ui';
import { signal } from '@preact/signals';
import type { BymFeature } from '../registry.ts';

const DISCORD_STORAGE_KEY = 'ymDiscordRpcEnabled';
const discordEnabledSignal = signal<boolean>(true);

function readDiscordEnabled(): boolean {
  try {
    return localStorage.getItem(DISCORD_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function DiscordRpcToggle({ onChange }: { onChange: (enabled: boolean) => void }) {
  return (
    <SettingsSwitch
      checked={discordEnabledSignal.value}
      ariaLabel="Включить Discord Rich Presence"
      onChange={onChange}
    />
  );
}

/**
 * Desktop-only settings toggle for Discord Rich Presence (the actual IPC client
 * runs inside Electron's Node preload `apps/electron/src/discord-rpc.ts`).
 */
export const discordRpcSettingsFeature: BymFeature = {
  id: 'discord-rpc',
  name: 'Discord Rich Presence',
  description: 'Отображение текущего трека в статусе Discord (только десктопная версия)',
  init(ctx) {
    if (ctx.platformKind !== 'electron') return;

    const initial = readDiscordEnabled();
    discordEnabledSignal.value = initial;
    ctx.platform.emit('SETTINGS_CHANGED', { key: DISCORD_STORAGE_KEY, value: initial });

    const unregister = ctx.registerSettingsItem({
      id: 'discord-rpc-toggle',
      groupId: 'general',
      order: 60,
      platforms: ['electron'],
      title: 'Discord Rich Presence',
      description: 'Показывать текущий трек, обложку и качество звука в статусе Discord',
      render: () => <></>,
      renderRight: () => (
        <DiscordRpcToggle
          onChange={(enabled) => {
            discordEnabledSignal.value = enabled;
            try {
              localStorage.setItem(DISCORD_STORAGE_KEY, String(enabled));
            } catch {
              // Ignore storage errors
            }
            ctx.platform.emit('SETTINGS_CHANGED', { key: DISCORD_STORAGE_KEY, value: enabled });
          }}
        />
      ),
    });

    return () => {
      unregister();
    };
  },
};
