import { getNativePlaybackTiming, playerSnapshot, seekNativePlayback } from '@bym/ym-bridge';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  type LyricLine,
  type LyricSegment,
  findActiveLyricIndex,
  isTimedLyricWord,
} from './lrc.ts';
import { getLeadVoice } from './voices.ts';

const MIN_INSTRUMENTAL_GAP = 4;
const MAX_PLAYBACK_EXTRAPOLATION = 0.25;
const UNSEGMENTED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

interface LyricWord {
  offset: number;
  parts: (LyricSegment & { offset: number })[];
  start?: number;
  end?: number;
}

type LyricRow =
  | { time: number; line: LyricLine; lineIndex: number; words?: (LyricWord | string)[] }
  | { time: number; end: number };

interface VocalCue {
  time: number;
  end: number;
  index: number;
}

function groupLyricWords(segments: readonly LyricSegment[]): (LyricWord | string)[] {
  const words: (LyricWord | string)[] = [];
  let word: LyricWord | undefined;
  let offset = 0;

  for (const part of segments) {
    const timing = isTimedLyricWord(part) ? part.timing : undefined;
    for (const text of part.text.match(/\s+|\S+/gu) ?? []) {
      if (!text.trim()) {
        words.push(text);
        word = undefined;
      } else {
        // Keep the provider's breaks in scripts where whitespace does not mark words.
        const keepBoundary = UNSEGMENTED_SCRIPT.test(text);
        if (!word || keepBoundary) {
          word = { offset, parts: [] };
          words.push(word);
        }
        word.parts.push({ offset, text, timing });
        if (timing) {
          word.start = Math.min(word.start ?? timing.start, timing.start);
          word.end = Math.max(word.end ?? timing.end, timing.end);
        }
        if (keepBoundary) word = undefined;
      }
      offset += text.length;
    }
  }

  return words;
}

function buildRows(lines: readonly LyricLine[]): LyricRow[] {
  const rows: LyricRow[] = [];
  let previousEnd: number | undefined = 0;
  lines.forEach((line, lineIndex) => {
    if (previousEnd !== undefined && line.time - previousEnd >= MIN_INSTRUMENTAL_GAP) {
      rows.push({ time: previousEnd, end: line.time });
    }
    const words = line.segments?.some(isTimedLyricWord)
      ? groupLyricWords(line.segments)
      : undefined;
    rows.push({ time: line.time, line, lineIndex, words });
    previousEnd = line.end === undefined ? undefined : Math.max(previousEnd ?? 0, line.end);
  });
  return rows;
}

function collectVocalCues(rows: readonly LyricRow[]) {
  const voices = new Map<string, VocalCue[]>();
  rows.forEach((row, index) => {
    if (!('line' in row) || !row.line.voice || row.line.voice.group) return;
    const { voice, end } = row.line;
    const cues = voices.get(voice.id) ?? [];
    cues.push({ index, time: row.time, end: end ?? row.time });
    voices.set(voice.id, cues);
  });
  return voices;
}

function updateTimedLyric(node: HTMLElement, position: number): void {
  const start = Number(node.dataset.lyricStart);
  const end = Number(node.dataset.lyricEnd);
  const progress = position < start ? 0 : position >= end ? 1 : (position - start) / (end - start);
  const phase = progress === 0 ? 'waiting' : progress === 1 ? 'sung' : 'singing';
  if (node.dataset.lyricPhase !== phase) node.dataset.lyricPhase = phase;

  if (node.classList.contains('bym-lyric-word')) {
    // Squaring the pulse brings its velocity to zero at both ends of a word.
    const motion = `${Math.round(Math.sin(Math.PI * progress) ** 2 * 1000) / 10}%`;
    if (node.style.getPropertyValue('--bym-lyric-word-motion') !== motion) {
      node.style.setProperty('--bym-lyric-word-motion', motion);
    }
    return;
  }

  const fill = `${Math.round(progress * 1000) / 10}%`;
  if (node.style.getPropertyValue('--bym-lyric-fill') !== fill) {
    node.style.setProperty('--bym-lyric-fill', fill);
  }
  if (phase === 'singing') {
    const glow = `${Math.round(Math.sin(Math.PI * progress) ** 0.65 * 100)}%`;
    if (node.style.getPropertyValue('--bym-lyric-energy') !== glow) {
      node.style.setProperty('--bym-lyric-energy', glow);
    }
  }
}

function findRow(container: HTMLElement | null, index: number) {
  return container?.querySelector<HTMLElement>(`[data-lyric-index="${index}"]`);
}

interface LinePresentation {
  className?: string;
  translation?: string;
  onClick?: () => void;
}

interface SyncedLyricsProps {
  trackId: string;
  lines: readonly LyricLine[];
  variant: 'fullscreen' | 'popover';
  artist?: string;
  coverUrl?: string;
  hasTranslation?: boolean;
  getLinePresentation?: (line: LyricLine, index: number) => LinePresentation;
  children?: ComponentChildren;
}

export function SyncedLyrics({
  trackId,
  lines,
  variant,
  artist = '',
  coverUrl,
  hasTranslation,
  getLinePresentation,
  children,
}: SyncedLyricsProps) {
  const rows = useMemo(() => buildRows(lines), [lines]);
  const lead = useMemo(() => getLeadVoice(lines, artist), [lines, artist]);
  const vocalCues = useMemo(() => (lead ? collectVocalCues(rows) : null), [lead, rows]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [otherActiveIndexes, setOtherActiveIndexes] = useState<number[]>([]);
  const [isFollowing, setIsFollowing] = useState(true);
  const shouldJumpRef = useRef(true);
  const isFullscreen = variant === 'fullscreen';

  useLayoutEffect(() => {
    let frame = 0;
    let lastIndex = -1;
    let lastPosition = -1;
    let lastVisualPosition = -1;
    let lastPlaying = false;
    let lastSpeed = 1;
    let sampledAt = 0;
    let otherIndexes: number[] = [];
    let timedNodes: HTMLElement[] = [];
    shouldJumpRef.current = true;
    setIsFollowing(true);
    setActiveIndex(-1);
    setOtherActiveIndexes([]);

    const update = (now: number) => {
      frame = 0;
      if (playerSnapshot.peek().track?.id !== trackId) return;
      const { positionSec, durationSec, isPlaying, speed } = getNativePlaybackTiming();
      const jumped = Math.abs(positionSec - lastPosition) > 0.75;
      const continuous = isPlaying && lastPlaying && !jumped && positionSec >= lastPosition;
      if (positionSec !== lastPosition || isPlaying !== lastPlaying || speed !== lastSpeed) {
        if (jumped) shouldJumpRef.current = true;
        lastPosition = positionSec;
        lastPlaying = isPlaying;
        lastSpeed = speed;
        sampledAt = now;
      }
      // Sonata reports discrete progress samples. Keep the fill moving between samples.
      const elapsed = isPlaying
        ? Math.min((now - sampledAt) / 1000, MAX_PLAYBACK_EXTRAPOLATION)
        : 0;
      const estimate = Math.min(
        positionSec + elapsed * speed,
        durationSec || Number.POSITIVE_INFINITY,
      );
      const position = continuous ? Math.max(lastVisualPosition, estimate) : estimate;
      lastVisualPosition = position;
      const index = findActiveLyricIndex(rows, position);
      const activeRow = rows[index];
      const activeVoice = activeRow && 'line' in activeRow ? activeRow.line.voice : undefined;
      const overlaps: number[] = [];
      if (vocalCues && activeVoice && !activeVoice.group) {
        for (const [voice, cues] of vocalCues) {
          if (voice === activeVoice.id) continue;
          const cue = cues[findActiveLyricIndex(cues, position)];
          if (cue && cue.end > position) overlaps.push(cue.index);
        }
      }
      if (
        index !== lastIndex ||
        overlaps.length !== otherIndexes.length ||
        overlaps.some((value, i) => value !== otherIndexes[i])
      ) {
        setActiveIndex(index);
        setOtherActiveIndexes(overlaps);
        lastIndex = index;
        otherIndexes = overlaps;
        timedNodes = [index, ...overlaps].flatMap((rowIndex) =>
          Array.from(
            findRow(containerRef.current, rowIndex)?.querySelectorAll<HTMLElement>(
              '[data-lyric-start]',
            ) ?? [],
          ),
        );
      }
      for (const node of timedNodes) {
        updateTimedLyric(node, position);
      }
      if (isPlaying) frame = requestAnimationFrame(update);
    };

    // Paused seeks still get a fresh frame, without a continuous loop while paused.
    const unsubscribe = playerSnapshot.subscribe(() => {
      if (!frame) frame = requestAnimationFrame(update);
    });
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [rows, trackId, vocalCues]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!isFollowing || !container) return;
    const active = findRow(container, activeIndex);
    const anchor = isFullscreen ? 0.44 : 0.5;
    const top = active
      ? active.offsetTop + active.offsetHeight / 2 - container.clientHeight * anchor
      : 0;
    const animate =
      !shouldJumpRef.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollTo({ top: Math.max(0, top), behavior: animate ? 'smooth' : 'instant' });
    shouldJumpRef.current = false;
  }, [activeIndex, isFollowing, isFullscreen]);

  const scrollClass = isFullscreen ? 'ym-fullscreen-lyrics-container' : 'bym-lyric-lines-container';
  const lineClass = isFullscreen ? 'ym-fullscreen-lyric-line' : 'bym-lyric-line';

  return (
    <div
      class={`bym-synced-lyrics bym-synced-lyrics--${variant}`}
      data-lyric-following={isFollowing}
    >
      {isFullscreen && (
        <div class="bym-lyrics-backdrop" aria-hidden="true">
          {coverUrl && <img key={coverUrl} src={coverUrl} alt="" />}
        </div>
      )}
      <div
        ref={containerRef}
        class={`bym-synced-lyrics-scroll ${scrollClass}${hasTranslation ? ' ym-has-translation' : ''}`}
        data-track-id={trackId}
        onWheel={() => setIsFollowing(false)}
        onTouchMove={() => setIsFollowing(false)}
        onPointerDown={(event) => {
          if (
            event.target === event.currentTarget &&
            event.offsetX >= event.currentTarget.clientWidth
          ) {
            setIsFollowing(false);
          }
        }}
        onKeyDown={(event) => {
          if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) {
            setIsFollowing(false);
          }
        }}
      >
        {rows.map((row, index) => {
          const isCurrent = index === activeIndex;
          const isActive = isCurrent || otherActiveIndexes.includes(index);
          const distance = Math.min(4, Math.abs(index - Math.max(0, activeIndex)));
          if (!('line' in row)) {
            const step = (row.end - row.time) / 3;
            return (
              <div
                key={`gap-${row.time}-${row.end}`}
                class={`bym-lyric-gap${isActive ? ' active' : ''}`}
                data-lyric-index={index}
                aria-hidden="true"
              >
                {[0, 1, 2].map((dot) => (
                  <span
                    key={dot}
                    data-lyric-start={row.time + dot * step}
                    data-lyric-end={row.time + (dot + 1) * step}
                  />
                ))}
              </div>
            );
          }

          const { line, lineIndex, words } = row;
          const voice = lead ? line.voice : undefined;
          const side = voice && (voice.group ? 'center' : voice.id === lead?.id ? 'left' : 'right');
          const singer = voice?.id !== lines[lineIndex - 1]?.voice?.id ? voice?.name : undefined;
          const presentation = getLinePresentation?.(line, lineIndex);
          const classes = `${lineClass}${isActive ? ' active' : ''}${presentation?.className ? ` ${presentation.className}` : ''}`;

          return (
            <button
              key={`${line.time}-${lineIndex}`}
              type="button"
              class={classes}
              data-lyric-index={index}
              data-lyric-distance={distance}
              data-lyric-side={side}
              data-idx={lineIndex}
              data-time={line.time}
              aria-current={isCurrent ? 'true' : undefined}
              onClick={(event) => {
                event.stopPropagation();
                setIsFollowing(true);
                if (presentation?.onClick) presentation.onClick();
                else seekNativePlayback(line.time, true);
              }}
            >
              {singer && (
                <span class="bym-lyric-singer" dir="auto">
                  {singer}
                </span>
              )}
              <span
                class={`bym-lyric-text${words ? ' bym-lyric-text--timed' : ''}${isFullscreen ? ' ym-fullscreen-lyric-original' : ''}`}
                dir="auto"
              >
                {words?.map((word) => {
                  if (typeof word === 'string') return word;
                  if (word.start === undefined) return word.parts.map((part) => part.text).join('');

                  return (
                    <span
                      key={word.offset}
                      class="bym-lyric-word"
                      data-lyric-start={word.start}
                      data-lyric-end={word.end}
                    >
                      {word.parts.map((part) =>
                        part.timing ? (
                          <span
                            key={part.offset}
                            class="bym-lyric-timed"
                            data-lyric-start={part.timing.start}
                            data-lyric-end={part.timing.end}
                          >
                            {part.text}
                          </span>
                        ) : (
                          part.text
                        ),
                      )}
                    </span>
                  );
                }) ?? line.text}
              </span>
              {presentation?.translation && (
                <span class="ym-fullscreen-lyric-translation" dir="auto">
                  {presentation.translation}
                </span>
              )}
            </button>
          );
        })}
        {children}
      </div>
      {!isFollowing && activeIndex >= 0 && (
        <button type="button" class="bym-lyrics-resume" onClick={() => setIsFollowing(true)}>
          К текущей строке
        </button>
      )}
    </div>
  );
}
