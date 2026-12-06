import type { JSX } from 'preact';

export interface SpriteIconProps {
  name: string;
  className?: string;
  width?: number | string;
  height?: number | string;
  viewBox?: string;
  ariaLabel?: string;
  style?: JSX.CSSProperties;
}

export function SpriteIcon({
  name,
  className,
  width,
  height,
  viewBox,
  ariaLabel,
  style,
}: SpriteIconProps) {
  const href = `/icons/sprite.svg#${name}`;
  if (ariaLabel) {
    return (
      <svg
        class={className}
        width={width}
        height={height}
        viewBox={viewBox}
        focusable="false"
        role="img"
        aria-label={ariaLabel}
        style={style}
      >
        <title>{ariaLabel}</title>
        <use href={href} xlinkHref={href} />
      </svg>
    );
  }
  return (
    <svg
      class={className}
      width={width}
      height={height}
      viewBox={viewBox}
      focusable="false"
      aria-hidden="true"
      style={style}
    >
      <use href={href} xlinkHref={href} />
    </svg>
  );
}

export function MenuExpandIcon() {
  return (
    <svg
      class="J9wTKytjOWG73QMoN5WP elJfazUBui03YWZgHCbW vqAVPWFJlhAOleK_SLk4 l3tE1hAMmBj2aoPPwU08"
      focusable="false"
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      style={{ marginRight: '12px' }}
    >
      <path d="M15 3h6v6" />
      <path d="M9 21H3v-6" />
      <path d="M21 3l-7 7" />
      <path d="M3 21l7-7" />
    </svg>
  );
}

export function MenuDownloadIcon() {
  return (
    <svg
      class="J9wTKytjOWG73QMoN5WP elJfazUBui03YWZgHCbW vqAVPWFJlhAOleK_SLk4 l3tE1hAMmBj2aoPPwU08"
      focusable="false"
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      style={{ marginRight: '12px' }}
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}
