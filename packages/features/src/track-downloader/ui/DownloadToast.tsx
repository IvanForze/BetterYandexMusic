import { isBottomLowSignal, toastSignal } from '../state.ts';
import { AlertCircleIcon, CheckIcon, InfoCircleIcon } from './Icons.tsx';

export function DownloadToast() {
  const toast = toastSignal.value;
  const isLow = isBottomLowSignal.value;

  const classes = [
    'bym-download-toast',
    toast.visible ? 'bym-download-toast--visible' : '',
    isLow ? 'bym-download-toast--low' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <output id="ym-download-toast" class={classes} aria-live="polite">
      {toast.type === 'success' ? (
        <CheckIcon size={16} color="#ffdb4d" />
      ) : toast.type === 'error' ? (
        <AlertCircleIcon size={16} color="#ff4d4d" />
      ) : (
        <InfoCircleIcon size={16} color="#ffffff" />
      )}
      <span>{toast.text}</span>
    </output>
  );
}
