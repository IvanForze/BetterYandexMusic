import type { ComponentChild, VNode } from 'preact';
import type { PlatformKind } from './messages.ts';

export interface NavbarItemDefinition {
  id: string;
  label: string;
  title?: string;
  order?: number;
  renderIcon: () => VNode;
  /** Optional dynamic label renderer (e.g. reactive countdown via Preact Signals) */
  renderLabel?: () => ComponentChild;
  onClick: (anchor: HTMLElement) => void;
}

export type SettingsGroupId = 'general' | 'scrobbling' | (string & {});

export interface SettingsGroupDefinition {
  id: SettingsGroupId;
  title: string;
  order?: number;
}

export interface SettingsHeaderActionDefinition {
  id: string;
  groupId?: SettingsGroupId;
  order?: number;
  render: () => VNode;
}

export interface SettingsItemDefinition {
  id: string;
  groupId?: SettingsGroupId;
  title: string;
  description?: string;
  order?: number;
  /** Restrict visibility to specific platforms (defaults to all platforms) */
  platforms?: PlatformKind[];
  /** Main control area rendered under title & description */
  render: () => VNode;
  /** Optional right-side control (e.g. toggle switch for scrobblers) */
  renderRight?: () => VNode;
}

export type CleanupFn = () => void;

export interface FeatureRuntimeHost {
  readonly platformKind: PlatformKind;
  registerNavbarItem(item: NavbarItemDefinition): CleanupFn;
  registerSettingsGroup(group: SettingsGroupDefinition): CleanupFn;
  registerSettingsItem(item: SettingsItemDefinition): CleanupFn;
  registerSettingsHeaderAction(action: SettingsHeaderActionDefinition): CleanupFn;
}

export interface FeatureModule<TContext = unknown> {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly defaultEnabled?: boolean;
  init(
    ctx: TContext,
  ): CleanupFn | undefined | Promise<CleanupFn | undefined> | Promise<void> | void;
}
