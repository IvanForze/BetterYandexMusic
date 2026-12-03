import { SettingsSwitch } from '@bym/ui';
import { useEffect, useRef, useState } from 'preact/hooks';
import { acquireFullscreenControlsKeepAlive } from '../fullscreen/keep-alive.ts';
import {
  TRANSLATION_LANGUAGES,
  type TranslationLanguage,
  saveTargetLang,
  saveTranslationEnabled,
  targetLangSignal,
  translationEnabledSignal,
} from './state.ts';

export function TranslateControls() {
  const enabled = translationEnabledSignal.value;
  const lang = targetLangSignal.value;

  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDialogElement>(null);
  const keepAliveReleaseRef = useRef<(() => void) | null>(null);
  const hoverReleaseRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (open) {
      keepAliveReleaseRef.current = acquireFullscreenControlsKeepAlive();
    } else {
      keepAliveReleaseRef.current?.();
      keepAliveReleaseRef.current = null;
    }
    return () => {
      keepAliveReleaseRef.current?.();
      keepAliveReleaseRef.current = null;
    };
  }, [open]);

  useEffect(() => {
    return () => {
      hoverReleaseRef.current?.();
      hoverReleaseRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const onHoverEnter = () => {
    if (!hoverReleaseRef.current) {
      hoverReleaseRef.current = acquireFullscreenControlsKeepAlive();
    }
  };
  const onHoverLeave = () => {
    hoverReleaseRef.current?.();
    hoverReleaseRef.current = null;
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        class={open ? 'ym-fullscreen-translate-btn active' : 'ym-fullscreen-translate-btn'}
        aria-label="Перевод текста"
        aria-pressed={open}
        title="Перевод текста"
        onMouseEnter={onHoverEnter}
        onMouseLeave={onHoverLeave}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m5 8 6 6" />
          <path d="m4 14 6-6 2-3" />
          <path d="M2 5h12" />
          <path d="M7 2h1" />
          <path d="m22 22-5-10-5 10" />
          <path d="M14 18h6" />
        </svg>
      </button>

      {open && (
        <dialog
          ref={popoverRef}
          open
          aria-label="Настройки перевода текста"
          class="ym-fullscreen-translate-popover"
          onMouseEnter={onHoverEnter}
          onMouseLeave={onHoverLeave}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <div class="ym-fullscreen-translate-header">
            <h3>Перевод текста</h3>
          </div>
          <div class="ym-fullscreen-translate-rows">
            <div class="ym-fullscreen-translate-row">
              <span>Включить перевод</span>
              <SettingsSwitch
                checked={enabled}
                ariaLabel="Включить перевод текста"
                onChange={(checked) => saveTranslationEnabled(checked)}
              />
            </div>
            <div class="ym-fullscreen-translate-row">
              <span>Язык перевода</span>
              <select
                class="ym-translate-select"
                aria-label="Язык перевода текста"
                value={lang}
                onChange={(event) =>
                  saveTargetLang((event.target as HTMLSelectElement).value as TranslationLanguage)
                }
              >
                {TRANSLATION_LANGUAGES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
