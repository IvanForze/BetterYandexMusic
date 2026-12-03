import { signal } from '@preact/signals';
import type { RztRatings } from './parser.ts';

export type RztLoadStatus = 'idle' | 'loading' | 'loaded' | 'empty' | 'error';

export interface RztState {
  trackId: string | null;
  status: RztLoadStatus;
  ratings: RztRatings | null;
}

const INITIAL_RZT_STATE: RztState = {
  trackId: null,
  status: 'idle',
  ratings: null,
};

export const rztStateSignal = signal<RztState>(INITIAL_RZT_STATE);

export function resetRztState(): void {
  rztStateSignal.value = INITIAL_RZT_STATE;
}
