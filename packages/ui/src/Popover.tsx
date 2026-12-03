import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

export interface PopoverProps {
  anchor: HTMLElement;
  onClose: () => void;
  children: ComponentChildren;
  className?: string;
}

export function Popover({ anchor, onClose, children, className }: PopoverProps) {
  const ref = useRef<HTMLDialogElement>(null);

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

  const rect = anchor.getBoundingClientRect();
  const left = Math.min(rect.right + 12, window.innerWidth - 310);
  const top = Math.max(12, Math.min(rect.top - 40, window.innerHeight - 420));

  return (
    <dialog
      ref={ref}
      open
      class={className ? `bym-popover ${className}` : 'bym-popover'}
      style={{
        left: `${left}px`,
        top: `${top}px`,
        margin: 0,
        maxHeight: 'calc(100vh - 24px)',
        overflowY: 'auto',
      }}
    >
      {children}
    </dialog>
  );
}
