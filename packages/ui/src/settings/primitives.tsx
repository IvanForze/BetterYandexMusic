import type { ComponentChildren, VNode } from 'preact';
import settingsCss from './settings.css?inline';

export const SETTINGS_STYLES = settingsCss;

export interface SettingsRowProps {
  title: string;
  description?: string;
  right?: VNode;
  children?: ComponentChildren;
}

export function SettingsRow({ title, description, right, children }: SettingsRowProps) {
  return (
    <div class="bym-settings-item">
      <div class="bym-settings-item-main">
        <div class="bym-settings-item-title">{title}</div>
        {description && <div class="bym-settings-item-desc">{description}</div>}
        {children && <div class="bym-settings-item-body">{children}</div>}
      </div>
      {right && <div class="bym-settings-item-right">{right}</div>}
    </div>
  );
}

export interface SettingsSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

export function SettingsSwitch({ checked, onChange, ariaLabel }: SettingsSwitchProps) {
  return (
    <label class="bym-switch">
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
      <span class="bym-slider" />
    </label>
  );
}

export interface SettingsSelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SettingsSelectProps<T extends string = string> {
  value: T;
  options: ReadonlyArray<SettingsSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

export function SettingsSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
}: SettingsSelectProps<T>) {
  return (
    <select
      class="bym-settings-select"
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value as T)}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export interface SettingsInputProps {
  value: string;
  placeholder?: string;
  type?: 'text' | 'password';
  readOnly?: boolean;
  onInput?: (value: string) => void;
}

export function SettingsInput({
  value,
  placeholder,
  type = 'text',
  readOnly,
  onInput,
}: SettingsInputProps) {
  return (
    <input
      class="bym-settings-input"
      type={type}
      value={value}
      placeholder={placeholder}
      readOnly={readOnly}
      onInput={(e) => onInput?.(e.currentTarget.value)}
    />
  );
}

export interface SettingsButtonProps {
  variant?: 'primary' | 'secondary' | 'pill';
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: ComponentChildren;
}

export function SettingsButton({
  variant = 'secondary',
  disabled,
  title,
  onClick,
  children,
}: SettingsButtonProps) {
  const cls =
    variant === 'primary'
      ? 'bym-settings-btn-primary'
      : variant === 'pill'
        ? 'bym-settings-btn-pill'
        : 'bym-settings-btn-secondary';

  return (
    <button type="button" class={cls} disabled={disabled} title={title} onClick={onClick}>
      {children}
    </button>
  );
}
