import { getNativePlaybackTiming, playerSnapshot, seekNativePlayback } from '@bym/ym-bridge';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { SyncedLyrics } from './SyncedLyrics.tsx';

vi.mock('@bym/ym-bridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@bym/ym-bridge')>()),
  getNativePlaybackTiming: vi.fn(),
  seekNativePlayback: vi.fn(),
}));

const initialSnapshot = playerSnapshot.peek();
const host = document.createElement('div');

afterEach(() => {
  act(() => render(null, host));
  playerSnapshot.value = initialSnapshot;
  host.remove();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function preparePausedPlayback(start: number) {
  let nextFrame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    nextFrame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    nextFrame = undefined;
  });

  let position = start;
  vi.mocked(getNativePlaybackTiming).mockImplementation(() => ({
    positionSec: position,
    durationSec: 30,
    isPlaying: false,
    speed: 1,
  }));
  playerSnapshot.value = {
    ready: true,
    positionSec: position,
    durationSec: 30,
    isPlaying: false,
    track: {
      id: 'song',
      title: 'Song',
      artist: 'Band',
      album: '',
      durationMs: 30000,
      coverUrl: '',
      quality: '',
      codec: '',
      bitrate: 0,
      hasLyrics: false,
    },
  };

  document.body.appendChild(host);
  const runFrame = () =>
    act(() => {
      const callback = nextFrame;
      nextFrame = undefined;
      callback?.(100);
    });
  const seek = (time: number) => {
    position = time;
    playerSnapshot.value = { ...playerSnapshot.peek(), positionSec: time };
    runFrame();
  };
  return { seek, runFrame, hasPendingFrame: () => Boolean(nextFrame) };
}

it('grows the singing word across syllables and follows paused seeks and manual scrolling', () => {
  const { seek, runFrame, hasPendingFrame } = preparePausedPlayback(5.25);
  act(() =>
    render(
      <SyncedLyrics
        trackId="song"
        variant="fullscreen"
        lines={[
          {
            time: 5,
            end: 6,
            text: 'First line',
            segments: [
              { text: 'First ', timing: { start: 5, end: 5.5 } },
              { text: 'li', timing: { start: 5.5, end: 5.75 } },
              { text: 'ne', timing: { start: 5.75, end: 6 } },
            ],
          },
          {
            time: 12,
            end: 15,
            text: 'Second line',
            segments: [{ text: 'Second line', timing: { start: 12, end: 15 } }],
          },
        ]}
      />,
      host,
    ),
  );
  runFrame();

  const activeText = () => host.querySelector('[aria-current="true"]')?.textContent;
  const [first, second] = host.querySelectorAll<HTMLElement>('.bym-lyric-word');
  const [word, firstSyllable, secondSyllable] =
    host.querySelectorAll<HTMLElement>('.bym-lyric-timed');
  expect(activeText()).toBe('First line');
  expect(second?.textContent).toBe('line');
  expect(second?.querySelectorAll('.bym-lyric-timed')).toHaveLength(2);
  expect(first?.dataset.lyricPhase).toBe('singing');
  expect(first?.style.getPropertyValue('--bym-lyric-word-motion')).toBe('100%');
  expect(word?.style.getPropertyValue('--bym-lyric-fill')).toBe('50%');
  expect(word?.style.getPropertyValue('--bym-lyric-energy')).toBe('100%');
  expect(word?.dataset.lyricPhase).toBe('singing');
  expect(second?.dataset.lyricPhase).toBe('waiting');
  expect(hasPendingFrame()).toBe(false);

  act(() => {
    host
      .querySelector('.bym-synced-lyrics-scroll')
      ?.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
  });
  expect(host.querySelector('.bym-lyrics-resume')?.textContent).toBe('К текущей строке');

  seek(5.625);
  expect(first?.dataset.lyricPhase).toBe('sung');
  expect(first?.style.getPropertyValue('--bym-lyric-word-motion')).toBe('0%');
  expect(second?.dataset.lyricPhase).toBe('singing');
  expect(second?.style.getPropertyValue('--bym-lyric-word-motion')).toBe('50%');
  expect(firstSyllable?.dataset.lyricPhase).toBe('singing');
  expect(secondSyllable?.dataset.lyricPhase).toBe('waiting');

  seek(5.8);
  expect(word?.dataset.lyricPhase).toBe('sung');
  expect(second?.dataset.lyricPhase).toBe('singing');
  expect(firstSyllable?.dataset.lyricPhase).toBe('sung');
  expect(secondSyllable?.dataset.lyricPhase).toBe('singing');

  seek(12.5);
  expect(activeText()).toBe('Second line');
  expect(host.querySelector('[aria-current="true"] [data-lyric-start]')).toBeNull();
  expect(host.querySelector('.bym-lyrics-resume')).not.toBeNull();

  act(() => host.querySelector<HTMLButtonElement>('.bym-lyrics-resume')?.click());
  expect(host.querySelector('.bym-lyrics-resume')).toBeNull();
  act(() => host.querySelector<HTMLButtonElement>('[data-time="5"]')?.click());
  expect(seekNativePlayback).toHaveBeenCalledWith(5, true);

  seek(5.1);
  expect(activeText()).toBe('First line');
  expect(word?.style.getPropertyValue('--bym-lyric-fill')).toBe('20%');
  expect(first?.style.getPropertyValue('--bym-lyric-word-motion')).toBe('34.5%');
  expect(second?.dataset.lyricPhase).toBe('waiting');
});

it('keeps the credited lead on the left and highlights overlapping guest vocals on the right', () => {
  const { seek, runFrame } = preparePausedPlayback(6.5);
  act(() =>
    render(
      <SyncedLyrics
        trackId="song"
        variant="fullscreen"
        artist="Main, Guest"
        lines={[
          {
            time: 5,
            end: 7,
            text: 'Lead',
            voice: { id: 'v2', name: 'Main' },
            segments: [{ text: 'Lead', timing: { start: 5, end: 7 } }],
          },
          {
            time: 6,
            end: 8,
            text: 'Guest line',
            voice: { id: 'v1', name: 'Guest' },
            segments: [
              { text: 'Guest ', timing: { start: 6, end: 7 } },
              { text: 'line', timing: { start: 7, end: 8 } },
            ],
          },
          { time: 8, end: 9, text: 'Together', voice: { id: 'v1000', group: true } },
          { time: 9, text: 'Unmarked' },
        ]}
      />,
      host,
    ),
  );
  runFrame();

  const [lead, guest, chorus, unmarked] = host.querySelectorAll<HTMLElement>('[data-time]');
  expect(lead?.dataset.lyricSide).toBe('left');
  expect(guest?.dataset.lyricSide).toBe('right');
  expect(chorus?.dataset.lyricSide).toBe('center');
  expect(unmarked?.dataset.lyricSide).toBeUndefined();
  expect(guest?.querySelector('.bym-lyric-singer')?.textContent).toBe('Guest');
  expect(lead?.classList.contains('active')).toBe(true);
  expect(guest?.classList.contains('active')).toBe(true);
  expect(
    lead
      ?.querySelector<HTMLElement>('.bym-lyric-timed')
      ?.style.getPropertyValue('--bym-lyric-fill'),
  ).toBe('75%');
  expect(
    guest
      ?.querySelector<HTMLElement>('.bym-lyric-timed')
      ?.style.getPropertyValue('--bym-lyric-fill'),
  ).toBe('50%');

  seek(7.5);
  expect(lead?.classList.contains('active')).toBe(false);
  expect(guest?.classList.contains('active')).toBe(true);
});
