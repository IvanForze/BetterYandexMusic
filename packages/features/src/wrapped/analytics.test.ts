import { describe, expect, it } from 'vitest';
import {
  aggregateWrappedStats,
  filterListensByPeriod,
  formatGenreName,
  normalizeCoverUrl,
} from './analytics.ts';
import type { WrappedArtistRecord, WrappedListenRecord, WrappedTrackRecord } from './types.ts';

describe('aggregateWrappedStats', () => {
  it('returns clean empty stats when there are no listens', () => {
    const stats = aggregateWrappedStats([], new Map(), new Map());
    expect(stats.totalListens).toBe(0);
    expect(stats.totalHours).toBe('0.0');
    expect(stats.topTracks).toEqual([]);
    expect(stats.topArtists).toEqual([]);
    expect(stats.explicitPercentage).toBe(0);
  });

  it('aggregates top tracks, artists, genres, eras, explicit %, and persona', () => {
    const tracks = new Map<string, WrappedTrackRecord>([
      [
        't1',
        {
          id: 't1',
          title: 'Track One',
          cover: 'avatars.yandex.net/cover1/400x400',
          duration: 180,
          artists: ['a1'],
          genre: 'rusrap',
          year: 2024,
          explicit: true,
        },
      ],
      [
        't2',
        {
          id: 't2',
          title: 'Track Two',
          cover: null,
          duration: 240,
          artists: ['a2'],
          genre: 'rock',
          year: 1998,
          explicit: false,
        },
      ],
    ]);

    const artists = new Map<string, WrappedArtistRecord>([
      ['a1', { id: 'a1', name: 'Artist One', cover: 'avatars.yandex.net/a1/200x200' }],
      ['a2', { id: 'a2', name: 'Artist Two', cover: '' }],
    ]);

    const ts1 = new Date(2026, 2, 15, 22, 30).getTime();
    const ts2 = new Date(2026, 2, 15, 22, 45).getTime();
    const ts3 = new Date(2026, 4, 10, 14, 0).getTime();

    const listens: WrappedListenRecord[] = [
      { id: 1, trackId: 't1', timestamp: ts1, durationListened: 180 },
      { id: 2, trackId: 't1', timestamp: ts2, durationListened: 180 },
      { id: 3, trackId: 't2', timestamp: ts3, durationListened: 240 },
    ];

    const stats = aggregateWrappedStats(listens, tracks, artists);

    expect(stats.totalListens).toBe(3);
    expect(stats.totalDurationSec).toBe(600);
    expect(stats.totalHours).toBe('0.2');
    expect(stats.explicitPercentage).toBe(67);

    expect(stats.topTracks[0]?.track?.title).toBe('Track One');
    expect(stats.topTracks[0]?.count).toBe(2);
    expect(stats.topTracks[0]?.track?.cover).toBe('https://avatars.yandex.net/cover1/400x400');

    expect(stats.topArtists[0]?.artist?.name).toBe('Artist One');
    expect(stats.topArtists[0]?.duration).toBe(360);

    expect(stats.eraCounts['2020s']).toBe(2);
    expect(stats.eraCounts['90s']).toBe(1);

    // 1 of 3 tracks is from 90s -> 33.3% > 30% -> Путешественник во времени
    expect(stats.listeningPersona.name).toBe('Путешественник во времени');

    expect(stats.monthlyTopTracks[2]?.title).toBe('Track One');
    expect(stats.monthlyTopTracks[4]?.title).toBe('Track Two');
    expect(stats.personalRecords.peakDayCount).toBe(2);
    expect(stats.top3Genres[0]?.name).toBe('Русский Рэп');
  });

  it('normalizes relative cover URLs safely', () => {
    expect(normalizeCoverUrl('//cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(normalizeCoverUrl('avatars.yandex.net/img.jpg')).toBe(
      'https://avatars.yandex.net/img.jpg',
    );
  });

  it('computes period filtering, obsession streaks, completion rate, collaborations, radar, and evolution', () => {
    const tracks = new Map<string, WrappedTrackRecord>([
      [
        't1',
        {
          id: 't1',
          title: 'Feat Anthem',
          cover: null,
          duration: 200,
          artists: ['a1', 'a2'],
          genre: 'rusrap',
          year: 2025,
          explicit: true,
        },
      ],
      [
        't2',
        {
          id: 't2',
          title: 'Skipped Track',
          cover: null,
          duration: 200,
          artists: ['a2'],
          genre: 'pop',
          year: 2024,
          explicit: false,
        },
      ],
    ]);

    const artists = new Map<string, WrappedArtistRecord>([
      ['a1', { id: 'a1', name: 'Alpha', cover: '' }],
      ['a2', { id: 'a2', name: 'Beta', cover: '' }],
    ]);

    const now = new Date(2026, 10, 20, 23, 0).getTime();
    const dayMs = 24 * 60 * 60 * 1000;

    const allListens: WrappedListenRecord[] = [
      // Previous 30d window listen (40 days ago)
      { id: 1, trackId: 't2', timestamp: now - 40 * dayMs, durationListened: 100 },
      // 3-day consecutive streak ending today + 3x consecutive repeat of t1 + continuous marathon
      { id: 2, trackId: 't2', timestamp: now - 2 * dayMs, durationListened: 100 }, // 50% (skip)
      { id: 3, trackId: 't1', timestamp: now - 1 * dayMs, durationListened: 195 }, // 97.5%
      { id: 4, trackId: 't1', timestamp: now - 6 * 60 * 1000, durationListened: 200 }, // 100%
      { id: 5, trackId: 't1', timestamp: now - 2 * 60 * 1000, durationListened: 190 }, // 95%
    ];

    const { current, previous } = filterListensByPeriod(allListens, '30d', now);
    expect(current).toHaveLength(4);
    expect(previous).toHaveLength(1);

    const stats = aggregateWrappedStats(current, tracks, artists, {
      previousListens: previous,
      now,
    });

    expect(formatGenreName('rusrap')).toBe('Русский Рэп');
    expect(stats.topGenres[0]?.name).toBe('Русский Рэп');

    // Period delta: 4 vs 1 = +300%
    expect(stats.periodComparison?.listensDeltaPct).toBe(300);

    // Obsession & streaks
    expect(stats.obsession.maxTrackStreak?.count).toBe(3);
    expect(stats.obsession.maxTrackStreak?.track.id).toBe('t1');
    expect(stats.obsession.longestMarathon?.tracksCount).toBe(2);
    expect(stats.obsession.listeningStreak.longestDays).toBe(3);
    expect(stats.obsession.listeningStreak.currentDays).toBe(3);

    // Completion rate: 3 of 4 >= 85% -> 75%
    expect(stats.completion.completionRate).toBe(75);
    expect(stats.completion.skipRate).toBe(25);
    expect(stats.completion.unskippableTrack?.track.id).toBe('t1');

    // Collaborations
    expect(stats.collaborations.pairs).toHaveLength(1);
    expect(stats.collaborations.pairs[0]?.sharedTracks).toBe(1);
    expect(stats.collaborations.pairs[0]?.listens).toBe(3);
    expect(stats.collaborations.nodes).toHaveLength(2);

    // Taste Radar & Evolution
    expect(stats.tasteRadar).toHaveLength(6);
    expect(stats.evolutionByMonth.genres.length).toBeGreaterThan(0);
    expect(stats.evolutionByMonth.artists.length).toBeGreaterThan(0);
  });
});
