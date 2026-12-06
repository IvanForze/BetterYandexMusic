import { YM_SELECTORS, getCurrentTrackFullMeta, getTrackIdFromElementFiber } from '@bym/ym-bridge';
import type { TrackDownloadMeta } from './types.ts';

export interface LocationSnapshot {
  pathname: string;
  href: string;
  hash: string;
}

function getLocationSnapshot(loc?: LocationSnapshot): LocationSnapshot {
  if (loc) return loc;
  return {
    pathname: window.location.pathname || '',
    href: window.location.href || '',
    hash: window.location.hash || '',
  };
}

/**
 * Finds the enclosing track row element starting from any descendant node.
 */
export function findTrackRowFromElement(el: Element | null): Element | null {
  if (!el) return null;
  const standardRow = el.closest(YM_SELECTORS.trackRowFallback);
  if (standardRow) return standardRow;

  let curr: Element | null = el;
  while (curr && curr !== document.body && curr !== document.documentElement) {
    if (curr.querySelector('a[href*="/track/"], a[href*="/album/"][href*="track="]')) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return null;
}

/**
 * Extracts trackId, title, artist, and cover from a Yandex Music track row element
 * using React Fiber first, then data attributes and links.
 */
export function extractTrackMetadataFromRow(row: Element | null): TrackDownloadMeta | null {
  if (!row) return null;

  let trackId = getTrackIdFromElementFiber(row) ?? '';

  if (!trackId) {
    const attrId =
      row.getAttribute('data-entity-id') ??
      row.getAttribute('data-track-id') ??
      row.getAttribute('data-id') ??
      '';
    trackId = attrId.includes(':') ? (attrId.split(':')[1] ?? '') : attrId;
  }

  if (!trackId) {
    const links = row.querySelectorAll<HTMLAnchorElement>('a[href]');
    for (const link of links) {
      const href = link.getAttribute('href') ?? link.href ?? '';
      const m1 = href.match(/\/track\/(\d+)/);
      if (m1?.[1]) {
        trackId = m1[1];
        break;
      }
      const m2 = href.match(/[?&]track=(\d+)/);
      if (m2?.[1]) {
        trackId = m2[1];
        break;
      }
      const m3 = href.match(/\/album\/\d+\/(\d+)/);
      if (m3?.[1]) {
        trackId = m3[1];
        break;
      }
    }
  }

  if (!trackId) {
    const attrEls = row.querySelectorAll('[data-entity-id], [data-track-id], [data-id]');
    for (const attrEl of attrEls) {
      const val =
        attrEl.getAttribute('data-entity-id') ??
        attrEl.getAttribute('data-track-id') ??
        attrEl.getAttribute('data-id') ??
        '';
      const pure = val.includes(':') ? (val.split(':')[1] ?? '') : val;
      if (pure && /^\d+$/.test(pure)) {
        trackId = pure;
        break;
      }
    }
  }

  let title = '';
  const titleEl = row.querySelector(YM_SELECTORS.trackRowTitle);
  if (titleEl) {
    title = (titleEl.textContent ?? '').trim();
  } else {
    const trackLink = row.querySelector('a[href*="/track/"]');
    if (trackLink) title = (trackLink.textContent ?? '').trim();
  }
  if (!title) title = 'Трек';

  let artist = '';
  const artistLinks = row.querySelectorAll(YM_SELECTORS.trackRowArtistLinks);
  if (artistLinks.length > 0) {
    artist = Array.from(artistLinks)
      .map((el) => (el.textContent ?? '').trim())
      .filter(Boolean)
      .join(', ');
  } else {
    const artistContainer = row.querySelector(YM_SELECTORS.trackRowArtistContainer);
    if (artistContainer) {
      artist = (artistContainer.textContent ?? '').trim();
    }
  }
  if (!artist) artist = 'Неизвестный исполнитель';

  const coverImg = row.querySelector<HTMLImageElement>(YM_SELECTORS.trackRowCoverImg);
  const coverUri = coverImg?.src ?? '';

  return {
    trackId: String(trackId || ''),
    title,
    artist,
    album: '',
    year: '',
    coverUri,
  };
}

/**
 * Resolves the target track for an open Yandex Music track context menu.
 */
export function resolveContextTrack(
  contextMenu: Element | null,
  capturedTrack: TrackDownloadMeta | null,
): TrackDownloadMeta | null {
  if (capturedTrack && (capturedTrack.trackId || capturedTrack.title)) {
    return capturedTrack;
  }

  const expandedBtn = document.querySelector('button[aria-expanded="true"]');
  if (expandedBtn) {
    const row = findTrackRowFromElement(expandedBtn);
    if (row) {
      const meta = extractTrackMetadataFromRow(row);
      if (meta && (meta.trackId || meta.title)) return meta;
    }
  }

  if (contextMenu) {
    const trackLink = contextMenu.querySelector<HTMLAnchorElement>('a[href*="/track/"]');
    const href = trackLink?.getAttribute('href') ?? '';
    const match = href.match(/\/track\/(\d+)/);
    if (match?.[1]) {
      const title =
        contextMenu.querySelector('[class*="title"], [class*="Title"]')?.textContent?.trim() ||
        'Трек';
      const artist =
        contextMenu
          .querySelector(
            '[class*="subtitle"], [class*="Subtitle"], [class*="artist"], [class*="Artist"]',
          )
          ?.textContent?.trim() || '';
      return { trackId: match[1], title, artist, album: '', year: '', coverUri: '' };
    }
  }

  const current = getCurrentTrackFullMeta();
  if (current && (current.trackId || current.title)) {
    return current;
  }

  return null;
}

/**
 * Determines whether a page/block header represents an album/single/EP context.
 */
export function isAlbumHeaderContext(header: Element, loc?: LocationSnapshot): boolean {
  const { pathname, href, hash } = getLocationSnapshot(loc);
  const fullUrl = `${pathname} ${href} ${hash}`;
  const entityNameEl = header.querySelector(YM_SELECTORS.entityHeaderName);
  const entityName = (entityNameEl?.textContent ?? '').trim().toLowerCase();

  if (
    entityName.includes('концерт') ||
    entityName.includes('concert') ||
    entityName.includes('исполнитель') ||
    entityName.includes('artist') ||
    entityName.includes('лейбл') ||
    entityName.includes('label') ||
    entityName.includes('событие') ||
    entityName.includes('мероприятие')
  ) {
    return false;
  }

  return (
    /\/album\/\d+/.test(fullUrl) ||
    entityName.includes('альбом') ||
    entityName.includes('album') ||
    entityName.includes('сингл') ||
    entityName.includes('single') ||
    entityName.includes('ep') ||
    entityName.includes('сборник') ||
    header.matches(
      '[class*="CommonAlbumPage"], [class*="AlbumPageHeader"], [class*="PageHeaderAlbum"]',
    ) ||
    Boolean(header.closest('[class*="CommonAlbumPage"], [class*="AlbumPage"]')) ||
    Boolean(header.querySelector('[class*="PageHeaderAlbum_"], [class*="AlbumPageHeader_"]'))
  );
}

/**
 * Checks whether a header element should receive the batch "Скачать в ZIP / Скачать альбом" button.
 */
export function isEligiblePlaylistHeader(header: Element | null, loc?: LocationSnapshot): boolean {
  if (!header) return false;

  const { pathname, href, hash } = getLocationSnapshot(loc);
  const fullUrl = `${pathname} ${href} ${hash}`;
  const lowerPath = pathname.toLowerCase();

  // Never show batch download button on non-album/non-playlist entity pages (concerts, artists, labels, etc.)
  if (
    lowerPath === '/concert' ||
    lowerPath.startsWith('/concert/') ||
    lowerPath.startsWith('/concerts') ||
    lowerPath === '/artist' ||
    lowerPath.startsWith('/artist/') ||
    lowerPath.startsWith('/label') ||
    lowerPath.startsWith('/settings') ||
    lowerPath.startsWith('/search') ||
    lowerPath.startsWith('/vibe') ||
    lowerPath.startsWith('/landing') ||
    lowerPath.startsWith('/music-history') ||
    lowerPath.startsWith('/entities/') ||
    lowerPath.startsWith('/tag') ||
    lowerPath.startsWith('/genre')
  ) {
    return false;
  }

  const headerText = (header.textContent ?? '').toLowerCase();

  if (
    headerText.includes('похожие') ||
    headerText.includes('другие версии') ||
    headerText.includes('рекомендации')
  ) {
    return false;
  }

  if (
    header.matches('[class*="BlockHeader_root"]') &&
    !header.closest(
      '[data-test-id="ENTITY_HEADER"], [class*="PageHeaderBase_root"], [class*="AlbumPageHeader"], [class*="PlaylistPageHeader"]',
    )
  ) {
    return false;
  }

  const entityNameEl = header.querySelector(YM_SELECTORS.entityHeaderName);
  const entityName = (entityNameEl?.textContent ?? '').trim().toLowerCase();

  if (
    entityName.includes('концерт') ||
    entityName.includes('concert') ||
    entityName.includes('исполнитель') ||
    entityName.includes('artist') ||
    entityName.includes('лейбл') ||
    entityName.includes('label') ||
    entityName.includes('событие') ||
    entityName.includes('мероприятие')
  ) {
    return false;
  }

  // 1. On /collection, only the "Мне нравится" (Liked tracks) block is eligible
  const isCollection =
    pathname === '/collection' ||
    pathname.startsWith('/collection/') ||
    fullUrl.includes('/collection');
  if (isCollection) {
    return (
      headerText.includes('мне нравится') ||
      headerText.includes('любимые треки') ||
      headerText.includes('понравилось')
    );
  }

  // 2. Album / Single / EP page
  if (isAlbumHeaderContext(header, { pathname, href, hash })) {
    if (
      header.matches('[class*="BlockHeader_root"]') &&
      !header.closest(
        '[data-test-id="ENTITY_HEADER"], [class*="CommonAlbumPage"], [class*="AlbumPage"], [class*="PageHeaderBase_root"]',
      )
    ) {
      return false;
    }
    return true;
  }

  // 3. Playlist page
  const isPlaylist =
    /\/playlists\/|\/users\/[^/]+\/playlists\//.test(fullUrl) ||
    entityName.includes('плейлист') ||
    entityName.includes('playlist') ||
    header.matches('[class*="PlaylistPageHeader"], [class*="PageHeaderPlaylist"]') ||
    Boolean(header.closest('[class*="CommonPlaylistPage"], [class*="PlaylistPage"]')) ||
    Boolean(header.querySelector('[class*="PageHeaderPlaylist_"], [class*="PlaylistPageHeader_"]'));

  if (isPlaylist) return true;

  // 4. Generic ENTITY_HEADER (only if it is not an excluded page/entity and has a Play button)
  if (header.matches('[data-test-id="ENTITY_HEADER"], [class*="PageHeaderBase_root"]')) {
    if (!header.querySelector(YM_SELECTORS.entityHeaderPlayButton)) {
      return false;
    }
    return true;
  }

  return false;
}

export function extractHeaderTitle(
  header: Element,
  isAlbum: boolean,
): { title: string; contextHref: string | null } {
  const titleLink = header.querySelector<HTMLAnchorElement>(YM_SELECTORS.entityHeaderTitleLink);
  const titleEl = header.querySelector(YM_SELECTORS.entityHeaderTitle);
  const fallback = isAlbum ? 'Альбом' : 'Плейлист';
  const title = (titleLink?.textContent ?? titleEl?.textContent ?? fallback).trim() || fallback;
  const contextHref = titleLink?.getAttribute('href') ?? null;
  return { title, contextHref };
}

/**
 * Matches the playlist/album download button height to Yandex Music's adjacent "Слушать" button.
 */
export function syncPlaylistButtonHeight(btn: HTMLElement, header: Element): void {
  const controlsContainer = btn.parentElement ?? header;
  const candidateBtns = controlsContainer.querySelectorAll<HTMLElement>(
    'button:not(.ym-playlist-download-btn)',
  );

  let siblingBtn: HTMLElement | null = null;
  for (const candidate of candidateBtns) {
    const rect = candidate.getBoundingClientRect();
    if (rect.height >= 32 && rect.height <= 60) {
      const label = (
        candidate.getAttribute('aria-label') ??
        candidate.textContent ??
        ''
      ).toLowerCase();
      if (
        label.includes('слушать') ||
        label.includes('play') ||
        candidate.getAttribute('data-test-id') === 'PLAY_BUTTON'
      ) {
        siblingBtn = candidate;
        break;
      }
      if (!siblingBtn) siblingBtn = candidate;
    }
  }

  let targetHeight = window.innerWidth >= 1280 ? 48 : 44;
  if (siblingBtn) {
    const rect = siblingBtn.getBoundingClientRect();
    if (rect.height >= 32 && rect.height <= 60) {
      targetHeight = Math.round(rect.height);
    }
  }

  targetHeight = Math.min(52, Math.max(36, targetHeight));
  const h = `${targetHeight}px`;
  btn.style.setProperty('height', h, 'important');
  btn.style.setProperty('min-height', h, 'important');
  btn.style.setProperty('max-height', h, 'important');

  const svg = btn.querySelector<SVGSVGElement>('svg');
  if (targetHeight >= 46) {
    btn.style.setProperty('padding', '0 20px', 'important');
    btn.style.setProperty('font-size', '15px', 'important');
    svg?.style.setProperty('width', '18px', 'important');
    svg?.style.setProperty('height', '18px', 'important');
  } else {
    btn.style.setProperty('padding', '0 16px', 'important');
    btn.style.setProperty('font-size', '14px', 'important');
    svg?.style.setProperty('width', '16px', 'important');
    svg?.style.setProperty('height', '16px', 'important');
  }
}
