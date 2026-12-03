import type { PlatformKind } from '@bym/types';
import { SettingsRow } from '@bym/ui';
import type { SettingsStore } from './store.ts';

export interface SettingsPanelProps {
  store: SettingsStore;
  platformKind: PlatformKind;
}

export function SettingsPanel({ store, platformKind }: SettingsPanelProps) {
  const sections = store.resolveForPlatform(platformKind);
  if (sections.length === 0) {
    return null;
  }

  return (
    <div class="bym-settings-sections">
      {sections.map(({ group, actions, items }) => (
        <section class="bym-settings-group" key={group.id} data-bym-settings-group={group.id}>
          <div class="bym-settings-group-header">
            <div class="bym-settings-group-title">{group.title}</div>
            {actions.length > 0 && (
              <div class="bym-settings-group-actions">
                {actions.map((action) => (
                  <span key={action.id}>{action.render()}</span>
                ))}
              </div>
            )}
          </div>

          {items.map((item) => (
            <SettingsRow
              key={item.id}
              title={item.title}
              description={item.description}
              right={item.renderRight?.()}
            >
              {item.render()}
            </SettingsRow>
          ))}
        </section>
      ))}
    </div>
  );
}
