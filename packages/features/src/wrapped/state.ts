import { signal } from '@preact/signals';

export const wrappedOpenSignal = signal<boolean>(false);
export const wrappedDataVersionSignal = signal<number>(0);

export function openWrappedModal(): void {
  wrappedOpenSignal.value = true;
}

export function closeWrappedModal(): void {
  wrappedOpenSignal.value = false;
}
