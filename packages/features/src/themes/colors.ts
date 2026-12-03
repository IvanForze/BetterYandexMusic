export function isValidHexColor(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(color);
}

export function adjustColorBrightness(hex: string, percent: number): string {
  if (!isValidHexColor(hex)) return '#000000';
  let r = Number.parseInt(hex.substring(1, 3), 16);
  let g = Number.parseInt(hex.substring(3, 5), 16);
  let b = Number.parseInt(hex.substring(5, 7), 16);

  r = Math.min(255, Math.max(0, Math.trunc((r * (100 + percent)) / 100)));
  g = Math.min(255, Math.max(0, Math.trunc((g * (100 + percent)) / 100)));
  b = Math.min(255, Math.max(0, Math.trunc((b * (100 + percent)) / 100)));

  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function isLightHexColor(hex: string): boolean {
  if (!isValidHexColor(hex)) return false;
  const r = Number.parseInt(hex.substring(1, 3), 16);
  const g = Number.parseInt(hex.substring(3, 5), 16);
  const b = Number.parseInt(hex.substring(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}
