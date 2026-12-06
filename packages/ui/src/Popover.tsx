import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface PopoverProps {
  anchor: HTMLElement;
  onClose: () => void;
  children: ComponentChildren;
  className?: string;
}

const VIEWPORT_MARGIN = 12;

interface PopoverPosition {
  left: number;
  top: number;
  maxHeight: number;
}

function computePopoverPosition(
  anchor: HTMLElement,
  dialogEl: HTMLDialogElement | null,
): PopoverPosition {
  const rect = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxAllowedHeight = Math.max(160, vh - VIEWPORT_MARGIN * 2);

  const width = dialogEl?.offsetWidth || 290;
  const naturalHeight = dialogEl ? Math.min(dialogEl.scrollHeight, maxAllowedHeight) : 360;

  const preferredLeft = rect.right + 12;
  const left = Math.max(VIEWPORT_MARGIN, Math.min(preferredLeft, vw - width - VIEWPORT_MARGIN));

  const preferredTop = rect.top - 40;
  const maxTop = Math.max(VIEWPORT_MARGIN, vh - naturalHeight - VIEWPORT_MARGIN);
  const top = Math.max(VIEWPORT_MARGIN, Math.min(preferredTop, maxTop));

  return {
    left,
    top,
    maxHeight: Math.max(160, vh - top - VIEWPORT_MARGIN),
  };
}

export function Popover({ anchor, onClose, children, className }: PopoverProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pos, setPos] = useState<PopoverPosition>(() => computePopoverPosition(anchor, null));

  useLayoutEffect(() => {
    const updatePosition = () => {
      const next = computePopoverPosition(anchor, ref.current);
      setPos((prev) =>
        prev.left === next.left && prev.top === next.top && prev.maxHeight === next.maxHeight
          ? prev
          : next,
      );
    };

    updatePosition();

    const dialogEl = ref.current;
    let resizeObserver: ResizeObserver | null = null;
    if (dialogEl && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updatePosition);
      resizeObserver.observe(dialogEl);
    }

    window.addEventListener('resize', updatePosition);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updatePosition);
    };
  }, [anchor]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (ref.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchor, onClose]);

  return (
    <dialog
      ref={ref}
      open
      class={className ? `bym-popover ${className}` : 'bym-popover'}
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
        margin: 0,
        maxHeight: `${pos.maxHeight}px`,
        overflowY: 'auto',
      }}
    >
      {children}
    </dialog>
  );
}
