import type { SonataPlayer } from '@bym/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as fiber from './fiber.ts';
import {
  buildYmAlbumUrl,
  buildYmArtistUrl,
  buildYmConcertUrl,
  buildYmPlaylistUrl,
  buildYmTagUrl,
  getCurrentlyPlayingTrackId,
  getYmRouter,
  isAlbumCurrentlyPlaying,
  isPlaylistCurrentlyPlaying,
  isSonataPlaying,
  isStationCurrentlyPlaying,
  isTrackCurrentlyPlaying,
  normalizeInternalYmPath,
  resetYmRouterCache,
  spaNavigate,
} from './ym-services.ts';

describe('ym-bridge/ym-services', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(fiber, 'getSonataCore').mockReturnValue(null);
    vi.spyOn(fiber, 'getRootModel').mockReturnValue(null);
  });

  describe('normalizeInternalYmPath', () => {
    it('normalizes relative and Yandex Music URLs to internal Web paths', () => {
      expect(normalizeInternalYmPath('/album?albumId=123')).toBe('/album/123');
      expect(normalizeInternalYmPath('/album?albumId=123&trackId=456')).toBe(
        '/album/123/track/456',
      );
      expect(normalizeInternalYmPath('/artist?artistId=4865954')).toBe('/artist/4865954');
      expect(normalizeInternalYmPath('/playlists?playlistUuid=lk.abc')).toBe('/playlists/lk.abc');
      expect(normalizeInternalYmPath('/tag?tagId=chill')).toBe('/tag/chill');
      expect(normalizeInternalYmPath('https://music.yandex.ru/artist/42?from=vibe')).toBe(
        '/artist/42?from=vibe',
      );
      expect(normalizeInternalYmPath('https://music.yandex.by/chart#top')).toBe('/chart#top');
      expect(normalizeInternalYmPath('concerts')).toBe('/concerts');
      expect(
        normalizeInternalYmPath('/concert?concertId=c764fac7-ad38-496a-9ba1-1ed802a7f7ad'),
      ).toBe('/concert/c764fac7-ad38-496a-9ba1-1ed802a7f7ad');
      expect(buildYmConcertUrl('c764fac7-ad38-496a-9ba1-1ed802a7f7ad')).toBe(
        '/concert/c764fac7-ad38-496a-9ba1-1ed802a7f7ad',
      );
      expect(buildYmConcertUrl('')).toBe('/concerts');
      expect(buildYmArtistUrl('4865954')).toBe('/artist/4865954');
      expect(buildYmAlbumUrl('123', '456')).toBe('/album/123/track/456');
      expect(buildYmPlaylistUrl('lk.abc')).toBe('/playlists/lk.abc');
      expect(buildYmTagUrl('chill')).toBe('/tag/chill');
    });

    it('rejects external origins and dangerous URI schemes', () => {
      expect(normalizeInternalYmPath('javascript:alert(1)')).toBeNull();
      expect(normalizeInternalYmPath('data:text/html,hi')).toBeNull();
      expect(normalizeInternalYmPath('https://evil.example/phish')).toBeNull();
      expect(normalizeInternalYmPath('//evil.example/path')).toBeNull();
      expect(normalizeInternalYmPath('')).toBeNull();
    });
  });

  describe('playback match helpers', () => {
    it('extracts current track id and playing status', () => {
      const playingPlayer = {
        playbackState: {
          playerState: {
            status: { value: 'playing' },
            track: { value: { id: '555' } },
          },
        },
        playContext: vi.fn(),
      } as unknown as SonataPlayer;

      vi.spyOn(fiber, 'getActivePlayer').mockReturnValue(playingPlayer);

      expect(getCurrentlyPlayingTrackId(playingPlayer)).toBe('555');
      expect(isSonataPlaying(playingPlayer)).toBe(true);
      expect(isTrackCurrentlyPlaying('555')).toEqual({ isMatch: true, isPlaying: true });
      expect(isTrackCurrentlyPlaying('999')).toEqual({ isMatch: false, isPlaying: false });
    });

    it('matches active album and playlist contexts', () => {
      const albumPlayer = {
        playbackState: {
          playerState: { status: { value: 'paused' } },
        },
        contextController: {
          currentContext: { type: 'album', id: '777', meta: { id: '777' } },
        },
        playContext: vi.fn(),
      } as unknown as SonataPlayer;

      vi.spyOn(fiber, 'getActivePlayer').mockReturnValue(albumPlayer);
      expect(isAlbumCurrentlyPlaying('777')).toEqual({ isMatch: true, isPlaying: false });

      const playlistPlayer = {
        playbackState: {
          playerState: { status: { value: 'playing' } },
        },
        contextController: {
          currentContext: {
            type: 'playlist',
            id: '414787002:1076',
            meta: { uid: 414787002, kind: 1076 },
          },
        },
        playContext: vi.fn(),
      } as unknown as SonataPlayer;

      vi.spyOn(fiber, 'getActivePlayer').mockReturnValue(playlistPlayer);
      expect(isPlaylistCurrentlyPlaying('ch.123', { uid: 414787002, kind: 1076 })).toEqual({
        isMatch: true,
        isPlaying: true,
      });
    });

    it('matches active vibe station by seeds', () => {
      const vibePlayer = {
        playbackState: {
          playerState: { status: { value: 'playing' } },
        },
        contextController: {
          currentContext: {
            type: 'vibe',
            meta: { id: 'genre:rock', seeds: ['genre:rock'] },
          },
        },
        playContext: vi.fn(),
      } as unknown as SonataPlayer;

      vi.spyOn(fiber, 'getActivePlayer').mockReturnValue(vibePlayer);
      expect(isStationCurrentlyPlaying({ seeds: ['genre:rock'] })).toEqual({
        isMatch: true,
        isPlaying: true,
      });
      expect(isStationCurrentlyPlaying({ seeds: ['mood:sad'] })).toEqual({
        isMatch: false,
        isPlaying: false,
      });
    });
  });

  describe('getYmRouter & spaNavigate', () => {
    it('discovers Next.js App Router via webpackChunk_N_E and navigates via router.push', () => {
      resetYmRouterCache();
      const win = window as unknown as {
        __ym_router?: unknown;
        webpackChunk_N_E?: unknown[];
      };
      win.__ym_router = undefined;

      const push = vi.fn();
      const fakeRouter = {
        push,
        replace: vi.fn(),
        back: vi.fn(),
        prefetch: vi.fn(),
      };

      const fakeChunk: unknown[] = [];
      fakeChunk.push = ((entry: unknown) => {
        const tuple = entry as [unknown, unknown, (r: unknown) => void];
        if (typeof tuple[2] === 'function') {
          tuple[2]({
            c: {
              '101': { exports: { publicAppRouterInstance: () => fakeRouter } },
            },
          });
        }
        return 1;
      }) as typeof fakeChunk.push;
      win.webpackChunk_N_E = fakeChunk;

      try {
        const router = getYmRouter();
        expect(router).toBe(fakeRouter);

        spaNavigate('/concert?concertId=abc-123');
        expect(push).toHaveBeenCalledWith('/concert/abc-123');
      } finally {
        win.webpackChunk_N_E = undefined;
        win.__ym_router = undefined;
        resetYmRouterCache();
      }
    });

    it('discovers Next.js App Router via React fiber context dependencies on aside links', () => {
      resetYmRouterCache();
      const win = window as unknown as { __ym_router?: unknown };
      win.__ym_router = undefined;

      const push = vi.fn();
      const fakeRouter = {
        push,
        replace: vi.fn(),
        back: vi.fn(),
        prefetch: vi.fn(),
        refresh: vi.fn(),
      };

      const aside = document.createElement('aside');
      const link = document.createElement('a');
      link.href = '/collection';
      aside.appendChild(link);
      document.body.appendChild(aside);

      (link as unknown as Record<string, unknown>).__reactFiber$test = {
        dependencies: {
          firstContext: {
            context: { _currentValue: fakeRouter },
            next: null,
          },
        },
        return: null,
      };

      try {
        const router = getYmRouter();
        expect(router).toBe(fakeRouter);
      } finally {
        aside.remove();
        win.__ym_router = undefined;
        resetYmRouterCache();
      }
    });

    it('prefers Yandex Music inner SPA router ({ router, core }) over outer Next.js App Router', () => {
      resetYmRouterCache();
      const win = window as unknown as {
        __ym_router?: unknown;
        __ym_spa_router?: unknown;
      };
      win.__ym_router = undefined;
      win.__ym_spa_router = undefined;

      const spaPush = vi.fn();
      const nextPush = vi.fn();
      const spaRouter = { push: spaPush, replace: vi.fn(), back: vi.fn() };
      const outerNextRouter = {
        push: nextPush,
        replace: vi.fn(),
        back: vi.fn(),
        prefetch: vi.fn(),
        refresh: vi.fn(),
        hmrRefresh: vi.fn(),
      };

      const aside = document.createElement('aside');
      const link = document.createElement('a');
      link.href = '/landing/main';
      aside.appendChild(link);
      document.body.appendChild(aside);

      // Outer Next.js AppRouter higher up, inner YM { router, core } closer to leaf
      const outerFiber = {
        memoizedProps: { value: outerNextRouter },
        return: null,
      };
      const innerSpaProviderFiber = {
        memoizedProps: { value: { router: spaRouter, core: {} } },
        return: outerFiber,
      };
      (link as unknown as Record<string, unknown>).__reactFiber$test = {
        memoizedProps: {},
        return: innerSpaProviderFiber,
      };

      try {
        const router = getYmRouter();
        expect(router).toBe(spaRouter);

        spaNavigate('/concert/c764fac7-ad38-496a-9ba1-1ed802a7f7ad');
        expect(spaPush).toHaveBeenCalledWith('/concert/c764fac7-ad38-496a-9ba1-1ed802a7f7ad');
        expect(nextPush).not.toHaveBeenCalled();
      } finally {
        aside.remove();
        win.__ym_router = undefined;
        win.__ym_spa_router = undefined;
        resetYmRouterCache();
      }
    });
  });
});
