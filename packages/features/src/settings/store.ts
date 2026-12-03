import type {
  CleanupFn,
  PlatformKind,
  SettingsGroupDefinition,
  SettingsGroupId,
  SettingsHeaderActionDefinition,
  SettingsItemDefinition,
} from '@bym/types';
import { signal } from '@preact/signals';

const DEFAULT_GROUPS: ReadonlyArray<SettingsGroupDefinition> = [
  { id: 'general', title: 'BetterYandexMusic', order: 10 },
  { id: 'scrobbling', title: 'Скроблинг', order: 20 },
];

export interface ResolvedSettingsGroup {
  group: SettingsGroupDefinition;
  actions: ReadonlyArray<SettingsHeaderActionDefinition>;
  items: ReadonlyArray<SettingsItemDefinition>;
}

/**
 * Reactive registry of BetterYandexMusic settings sections, items, and header actions.
 * Backed by Preact Signals so any feature can register or unregister controls at any time
 * and the `/settings` UI re-renders automatically.
 */
export class SettingsStore {
  readonly groups = signal<SettingsGroupDefinition[]>([...DEFAULT_GROUPS]);
  readonly items = signal<SettingsItemDefinition[]>([]);
  readonly headerActions = signal<SettingsHeaderActionDefinition[]>([]);

  registerGroup(group: SettingsGroupDefinition): CleanupFn {
    const next = this.groups.value.filter((g) => g.id !== group.id);
    next.push(group);
    this.groups.value = next;

    return () => {
      this.groups.value = this.groups.value.filter((g) => g.id !== group.id);
    };
  }

  registerItem(item: SettingsItemDefinition): CleanupFn {
    const normalized: SettingsItemDefinition = {
      ...item,
      groupId: item.groupId ?? 'general',
    };
    const next = this.items.value.filter((i) => i.id !== normalized.id);
    next.push(normalized);
    this.items.value = next;

    return () => {
      this.items.value = this.items.value.filter((i) => i.id !== normalized.id);
    };
  }

  registerHeaderAction(action: SettingsHeaderActionDefinition): CleanupFn {
    const normalized: SettingsHeaderActionDefinition = {
      ...action,
      groupId: action.groupId ?? 'general',
    };
    const next = this.headerActions.value.filter((a) => a.id !== normalized.id);
    next.push(normalized);
    this.headerActions.value = next;

    return () => {
      this.headerActions.value = this.headerActions.value.filter((a) => a.id !== normalized.id);
    };
  }

  resolveForPlatform(platform: PlatformKind): ResolvedSettingsGroup[] {
    const sortedGroups = [...this.groups.value].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    const visibleItems = this.items.value.filter(
      (item) => !item.platforms || item.platforms.includes(platform),
    );

    const groupMap = new Map<SettingsGroupId, SettingsGroupDefinition>();
    for (const group of sortedGroups) {
      groupMap.set(group.id, group);
    }

    const result: ResolvedSettingsGroup[] = [];
    for (const group of sortedGroups) {
      const items = visibleItems
        .filter((item) => (item.groupId ?? 'general') === group.id)
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));

      const actions = this.headerActions.value
        .filter((action) => (action.groupId ?? 'general') === group.id)
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));

      if (items.length === 0 && actions.length === 0) continue;
      result.push({ group, actions, items });
    }

    return result;
  }
}
