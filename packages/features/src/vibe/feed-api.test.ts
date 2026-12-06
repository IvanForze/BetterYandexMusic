import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EDITORIAL_TRENDS_SECTIONS,
  extractMixesFromStatePatches,
  fetchLandingFeedData,
  parseMixesFromLandingHtml,
  resetFeedFetchCache,
} from './feed-api.ts';

describe('vibe/feed-api', () => {
  beforeEach(() => {
    resetFeedFetchCache();
  });

  describe('extractMixesFromStatePatches', () => {
    it('extracts mixes from matching state patch path', () => {
      const patches = [
        [
          {
            path: '/landing/tabs/data/1/blocks/0/data',
            value: {
              items: [
                { id: 'chill', title: 'Спокойная музыка', weblink: '/tag/chill' },
                { id: 'workout', title: 'Для тренировок', weblink: '/tag/workout' },
              ],
            },
          },
        ],
      ];
      const result = extractMixesFromStatePatches(patches);
      expect(result).toHaveLength(2);
      expect(result?.[0]?.title).toBe('Спокойная музыка');
    });

    it('returns null when patches are empty or unrelated', () => {
      expect(extractMixesFromStatePatches([])).toBeNull();
      expect(extractMixesFromStatePatches([[{ path: '/other', value: {} }]])).toBeNull();
    });
  });

  describe('parseMixesFromLandingHtml', () => {
    it('parses mixes JSON array from Next.js SSR HTML', () => {
      const html =
        '<script>{"path":"/landing/tabs/data/1/blocks/0/data","value":{"items":[{"id":"mood1","title":"Вечер","weblink":"/tag/evening"}]}}</script>';
      const mixes = parseMixesFromLandingHtml(html);
      expect(mixes).toHaveLength(1);
      expect(mixes?.[0]?.title).toBe('Вечер');
    });

    it('supports unicode-escaped slashes in SSR HTML', () => {
      const html =
        '<script>{"path":"\\u002Flanding\\u002Ftabs\\u002Fdata\\u002F1\\u002Fblocks\\u002F0\\u002Fdata","value":{"items":[{"id":"m2","title":"Фокус"}]}}</script>';
      const mixes = parseMixesFromLandingHtml(html);
      expect(mixes).toHaveLength(1);
      expect(mixes?.[0]?.title).toBe('Фокус');
    });

    it('returns null on malformed or missing data', () => {
      expect(parseMixesFromLandingHtml('')).toBeNull();
      expect(parseMixesFromLandingHtml('<html>no mixes here</html>')).toBeNull();
    });
  });

  describe('fetchLandingFeedData', () => {
    it('aggregates endpoints in parallel, tolerates partial failures, and caches results', async () => {
      const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/likes-and-history')) {
          return new Response(
            JSON.stringify({
              result: {
                favorites: { count: 120, url: '/playlists?playlistUuid=lk.1' },
                history: { subtitleElements: ['Artist A', 'Artist B'] },
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/mixes-waves')) {
          return new Response(
            JSON.stringify({ result: { waves: [{ id: 'mix', title: 'Миксы', items: [] }] } }),
            { status: 200 },
          );
        }
        if (url.includes('/landing/block/chart')) {
          return new Response(
            JSON.stringify({
              result: {
                chart: {
                  tracks: [
                    { track: { id: '99', title: 'Hit' }, chart: { position: 1, progress: 'up' } },
                  ],
                },
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/landing/block/editorial/compilation/ml_playlists')) {
          return new Response(
            JSON.stringify({
              result: {
                items: [{ type: 'liked_playlist_item', data: { playlist: { title: 'ML Mix' } } }],
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/landing/main?tab=popular')) {
          return new Response(
            '{"path":"/landing/tabs/data/1/blocks/0/data","items":[{"id":"pop","title":"Поп"}]}',
            { status: 200 },
          );
        }
        // Simulate partial failures for other endpoints
        return new Response('Error', { status: 500 });
      }) as unknown as typeof fetch;

      const data = await fetchLandingFeedData(mockFetch);
      expect(data.likesHistory?.favorites?.count).toBe(120);
      expect(data.mixesWaves).toHaveLength(1);
      expect(data.chart).toHaveLength(1);
      expect(data.chart[0]?.track?.title).toBe('Hit');
      expect(data.mixesMusic).toHaveLength(1);
      expect(data.editorialCompilations.ml_playlists).toHaveLength(1);
      expect(data.timestamp).toBeGreaterThan(0);

      // Total requests: 10 base endpoints + 9 editorial endpoints
      const expectedCount = 10 + EDITORIAL_TRENDS_SECTIONS.length;
      expect(mockFetch).toHaveBeenCalledTimes(expectedCount);

      // Second call within TTL returns cached result without additional fetches
      const cached = await fetchLandingFeedData(mockFetch);
      expect(cached).toBe(data);
      expect(mockFetch).toHaveBeenCalledTimes(expectedCount);
    });
  });
});
