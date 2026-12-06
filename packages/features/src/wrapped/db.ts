import { aggregateWrappedStats, filterListensByPeriod } from './analytics.ts';
import type {
  WrappedArtistRecord,
  WrappedExportPayload,
  WrappedListenRecord,
  WrappedPeriod,
  WrappedStats,
  WrappedTrackInput,
  WrappedTrackRecord,
} from './types.ts';

/** Legacy IndexedDB name & version preserved 1:1 for seamless history migration. */
const DB_NAME = 'BetterYandexMusic_WrappedDB';
const DB_VERSION = 1;

export class WrappedDatabase {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<IDBDatabase | null> | null = null;

  private ensureDb(): Promise<IDBDatabase | null> {
    if (this.db) return Promise.resolve(this.db);
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }

      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('listens')) {
          const listensStore = db.createObjectStore('listens', {
            keyPath: 'id',
            autoIncrement: true,
          });
          listensStore.createIndex('trackId', 'trackId', { unique: false });
          listensStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
        if (!db.objectStoreNames.contains('tracks')) {
          const tracksStore = db.createObjectStore('tracks', { keyPath: 'id' });
          tracksStore.createIndex('title', 'title', { unique: false });
        }
        if (!db.objectStoreNames.contains('artists')) {
          const artistsStore = db.createObjectStore('artists', { keyPath: 'id' });
          artistsStore.createIndex('name', 'name', { unique: false });
        }
      };

      request.onsuccess = () => {
        this.db = request.result;
        resolve(this.db);
      };

      request.onerror = () => {
        resolve(null);
      };
    });

    return this.initPromise;
  }

  async addListen(
    trackData: WrappedTrackInput,
    durationListenedSec?: number,
  ): Promise<number | null> {
    const db = await this.ensureDb();
    if (!db) return null;

    return new Promise<number | null>((resolve, reject) => {
      const tx = db.transaction(['listens', 'tracks', 'artists'], 'readwrite');
      const listensStore = tx.objectStore('listens');
      const tracksStore = tx.objectStore('tracks');
      const artistsStore = tx.objectStore('artists');

      const trackId = String(trackData.id);

      const trackGetReq = tracksStore.get(trackId);
      trackGetReq.onsuccess = () => {
        const existing = trackGetReq.result as WrappedTrackRecord | undefined;
        const merged: WrappedTrackRecord = {
          id: trackId,
          albumId: trackData.albumId || existing?.albumId || null,
          title: trackData.title || existing?.title || '',
          cover: trackData.cover || existing?.cover || null,
          duration: trackData.duration || existing?.duration || 0,
          artists:
            trackData.artists.length > 0
              ? trackData.artists.map((a) => String(a.id))
              : (existing?.artists ?? []),
          genre: trackData.genre || existing?.genre || null,
          year: trackData.year || existing?.year || null,
          explicit:
            trackData.explicit !== undefined
              ? Boolean(trackData.explicit)
              : Boolean(existing?.explicit),
        };
        tracksStore.put(merged);
      };

      for (const artist of trackData.artists) {
        const artistId = String(artist.id);
        const artistGetReq = artistsStore.get(artistId);
        artistGetReq.onsuccess = () => {
          const existing = artistGetReq.result as WrappedArtistRecord | undefined;
          const merged: WrappedArtistRecord = {
            id: artistId,
            name: artist.name || existing?.name || '',
            cover: artist.cover || existing?.cover || '',
          };
          artistsStore.put(merged);
        };
      }

      const listenRecord: WrappedListenRecord = {
        trackId,
        timestamp: Date.now(),
        durationListened:
          durationListenedSec !== undefined && durationListenedSec > 0
            ? Math.round(durationListenedSec)
            : trackData.duration,
      };
      let createdId: number | null = null;
      const addReq = listensStore.add(listenRecord);
      addReq.onsuccess = () => {
        createdId = typeof addReq.result === 'number' ? addReq.result : null;
      };

      tx.oncomplete = () => resolve(createdId);
      tx.onerror = () => reject(tx.error ?? new Error('WrappedDB write error'));
    });
  }

  async updateListenDuration(listenId: number, durationListenedSec: number): Promise<void> {
    const db = await this.ensureDb();
    if (!db || !Number.isFinite(listenId)) return;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['listens'], 'readwrite');
      const store = tx.objectStore('listens');
      const getReq = store.get(listenId);
      getReq.onsuccess = () => {
        const existing = getReq.result as WrappedListenRecord | undefined;
        if (!existing) return;
        store.put({
          ...existing,
          durationListened: Math.max(0, Math.round(durationListenedSec)),
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('WrappedDB update error'));
    });
  }

  async getStats(period: WrappedPeriod = 'all'): Promise<WrappedStats> {
    const db = await this.ensureDb();
    if (!db) {
      return aggregateWrappedStats([], new Map(), new Map());
    }

    return new Promise((resolve, reject) => {
      const tx = db.transaction(['listens', 'tracks', 'artists'], 'readonly');
      const listensReq = tx.objectStore('listens').getAll();
      const tracksReq = tx.objectStore('tracks').getAll();
      const artistsReq = tx.objectStore('artists').getAll();

      tx.oncomplete = () => {
        const allListens = (listensReq.result as WrappedListenRecord[]) ?? [];
        const tracks = new Map<string, WrappedTrackRecord>();
        for (const t of (tracksReq.result as WrappedTrackRecord[]) ?? []) {
          tracks.set(String(t.id), t);
        }
        const artists = new Map<string, WrappedArtistRecord>();
        for (const a of (artistsReq.result as WrappedArtistRecord[]) ?? []) {
          artists.set(String(a.id), a);
        }
        const { current, previous } = filterListensByPeriod(allListens, period);
        resolve(aggregateWrappedStats(current, tracks, artists, { previousListens: previous }));
      };

      tx.onerror = () => reject(tx.error ?? new Error('WrappedDB read error'));
    });
  }

  async exportData(source: 'web' | 'desktop'): Promise<string> {
    const db = await this.ensureDb();
    if (!db) {
      const empty: WrappedExportPayload = {
        version: 1,
        source,
        exportedAt: new Date().toISOString(),
        listens: [],
        tracks: [],
        artists: [],
      };
      return JSON.stringify(empty, null, 2);
    }

    return new Promise((resolve, reject) => {
      const tx = db.transaction(['listens', 'tracks', 'artists'], 'readonly');
      const listensReq = tx.objectStore('listens').getAll();
      const tracksReq = tx.objectStore('tracks').getAll();
      const artistsReq = tx.objectStore('artists').getAll();

      tx.oncomplete = () => {
        const payload: WrappedExportPayload = {
          version: 1,
          source,
          exportedAt: new Date().toISOString(),
          listens: (listensReq.result as WrappedListenRecord[]) ?? [],
          tracks: (tracksReq.result as WrappedTrackRecord[]) ?? [],
          artists: (artistsReq.result as WrappedArtistRecord[]) ?? [],
        };
        resolve(JSON.stringify(payload, null, 2));
      };

      tx.onerror = () => reject(tx.error ?? new Error('WrappedDB export error'));
    });
  }

  async importData(jsonData: string): Promise<{ addedCount: number; source: string }> {
    const db = await this.ensureDb();
    if (!db) {
      throw new Error('База данных IndexedDB недоступна');
    }

    let parsed: Partial<WrappedExportPayload>;
    try {
      parsed = JSON.parse(jsonData) as Partial<WrappedExportPayload>;
    } catch {
      throw new Error('Неверный формат JSON');
    }

    if (
      !Array.isArray(parsed.listens) ||
      !Array.isArray(parsed.tracks) ||
      !Array.isArray(parsed.artists)
    ) {
      throw new Error('Отсутствуют необходимые таблицы в JSON');
    }

    const source = typeof parsed.source === 'string' ? parsed.source : 'unknown';
    const incomingListens = parsed.listens;
    const incomingTracks = parsed.tracks;
    const incomingArtists = parsed.artists;

    return new Promise((resolve, reject) => {
      const tx = db.transaction(['listens', 'tracks', 'artists'], 'readwrite');
      const listensStore = tx.objectStore('listens');
      const tracksStore = tx.objectStore('tracks');
      const artistsStore = tx.objectStore('artists');

      for (const track of incomingTracks) {
        if (track?.id) tracksStore.put(track);
      }
      for (const artist of incomingArtists) {
        if (artist?.id) artistsStore.put(artist);
      }

      let addedCount = 0;
      const existingReq = listensStore.getAll();
      existingReq.onsuccess = () => {
        const existing = (existingReq.result as WrappedListenRecord[]) ?? [];
        const existingSet = new Set(existing.map((l) => `${l.trackId}-${l.timestamp}`));

        for (const item of incomingListens) {
          if (!item || item.trackId === undefined || item.timestamp === undefined) continue;
          const key = `${item.trackId}-${item.timestamp}`;
          if (!existingSet.has(key)) {
            existingSet.add(key);
            listensStore.add({
              trackId: String(item.trackId),
              timestamp: Number(item.timestamp),
              durationListened: Number(item.durationListened) || 0,
            });
            addedCount++;
          }
        }
      };

      tx.oncomplete = () => resolve({ addedCount, source });
      tx.onerror = () => reject(tx.error ?? new Error('WrappedDB import error'));
    });
  }

  async clearAllData(): Promise<void> {
    const db = await this.ensureDb();
    if (!db) return;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['listens', 'tracks', 'artists'], 'readwrite');
      tx.objectStore('listens').clear();
      tx.objectStore('tracks').clear();
      tx.objectStore('artists').clear();

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('WrappedDB clear error'));
    });
  }
}
