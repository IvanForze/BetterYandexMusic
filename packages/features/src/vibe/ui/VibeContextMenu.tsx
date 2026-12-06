import type { PlatformBridge } from '@bym/platform';
import {
  type UserPlaylistSummary,
  addTrackToUserPlaylist,
  buildYmAlbumUrl,
  buildYmArtistUrl,
  dislikeTrack,
  fetchUserPlaylists,
  handleTrailerPlay,
  openTrackInfoModal,
  playAlbumTrailer,
  playArtistWave,
  playVibeStation,
  spaNavigate,
  toggleLikeAlbum,
  toggleLikeArtist,
  toggleLikeTrack,
  toggleNativeFullscreen,
  togglePinAlbum,
  togglePinArtist,
  togglePinPlaylist,
} from '@bym/ym-bridge';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { downloadSingleTrack } from '../../track-downloader/api.ts';
import { showDownloadToast } from '../../track-downloader/state.ts';
import { bumpVibeSyncTick, contextMenuSignal, showVibeToast, vibeToastSignal } from '../state.ts';
import { MenuDownloadIcon, MenuExpandIcon, SpriteIcon } from './SpriteIcon.tsx';

const MENU_BTN_CLASS =
  'cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr qU2apWBO1yyEK0lZ3lPO kc5CjvU5hT9KEj0iTt3C EiyUV4aCJzpfNzuihfMM';
const MENU_SUB_BTN_CLASS =
  'cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 j1jXIVckFgZECecFzZMe qU2apWBO1yyEK0lZ3lPO kc5CjvU5hT9KEj0iTt3C EiyUV4aCJzpfNzuihfMM';
const MENU_ICON_CLASS =
  'J9wTKytjOWG73QMoN5WP elJfazUBui03YWZgHCbW vqAVPWFJlhAOleK_SLk4 l3tE1hAMmBj2aoPPwU08';

async function copyText(text: string, okMsg: string, errMsg: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showVibeToast(okMsg);
  } catch {
    showVibeToast(errMsg);
  }
}

export function VibeToast() {
  const toast = vibeToastSignal.value;
  return (
    <output class={`ym-menu-toast ${toast.visible ? 'show' : ''}`} aria-live="polite">
      {toast.message}
    </output>
  );
}

export function VibeContextMenu({ platform }: { platform: PlatformBridge }) {
  const state = contextMenuSignal.value;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const [submenu, setSubmenu] = useState<'share' | 'playlists' | null>(null);
  const [subPos, setSubPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [playlists, setPlaylists] = useState<UserPlaylistSummary[] | null>(null);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);

  const closeMenu = useCallback(() => {
    setSubmenu(null);
    contextMenuSignal.value = null;
  }, []);

  useEffect(() => {
    setSubmenu(null);
    setPlaylists(null);
    setPlaylistsLoading(false);
    if (!state) return;

    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target) return;
      if (
        menuRef.current?.contains(target) ||
        subRef.current?.contains(target) ||
        target.closest(
          '.AlbumCard_menuButton__pxkA6, .ArtistCard_menuButton__EynXG, .ym-editorial-menu-btn, .ym-chart-menu-btn, .ym-track-menu-btn, .CommonControlsBar_contextMenu__EAq_c',
        )
      ) {
        return;
      }
      closeMenu();
    };
    const onScroll = () => closeMenu();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };

    document.addEventListener('click', onClick);
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [state, closeMenu]);

  if (!state) return null;

  const menuWidth = state.kind === 'track' ? 240 : 230;
  const menuHeight = state.kind === 'track' ? 440 : 240;
  let left = state.anchorRect.right - menuWidth;
  if (left < 10) left = 10;
  if (left + menuWidth > window.innerWidth - 10) left = window.innerWidth - menuWidth - 10;
  let top = state.anchorRect.bottom + 6;
  if (top + menuHeight > window.innerHeight - 10) {
    top = Math.max(10, state.anchorRect.top - menuHeight - 6);
  }

  const openSubmenuAt = (kind: 'share' | 'playlists', triggerEl: HTMLElement) => {
    const r = triggerEl.getBoundingClientRect();
    const subWidth = kind === 'playlists' ? 220 : 205;
    let sLeft = r.right + 4;
    if (sLeft + subWidth > window.innerWidth - 10) {
      sLeft = Math.max(10, r.left - subWidth - 4);
    }
    let sTop = r.top - 4;
    if (sTop + 120 > window.innerHeight - 10) {
      sTop = Math.max(10, window.innerHeight - 140);
    }
    setSubPos({ left: Math.round(sLeft), top: Math.round(sTop) });
    setSubmenu(kind);

    if (kind === 'playlists' && playlists === null && !playlistsLoading) {
      setPlaylistsLoading(true);
      void fetchUserPlaylists()
        .then((list) => setPlaylists(list))
        .finally(() => setPlaylistsLoading(false));
    }
  };

  return (
    <>
      <div
        ref={menuRef}
        class={`s7_MO4NdsYs7nPQALD8W ym-native-album-menu ${
          state.kind === 'track'
            ? 'ym-native-track-menu'
            : state.kind === 'playlist'
              ? 'ym-native-playlist-menu'
              : state.kind === 'artist'
                ? 'ym-native-artist-menu'
                : ''
        }`}
        role="menu"
        aria-orientation="vertical"
        data-bym-context-menu-patched="true"
        data-bym-download-menu-patched="true"
        style={{
          left: `${Math.round(left)}px`,
          top: `${Math.round(top)}px`,
          maxHeight: 'calc(100vh - 20px)',
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        <div class="ggP7WX2_erziDHFOo32s">
          {state.kind === 'album' && (
            <>
              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => {
                  const next = !state.isPinned;
                  closeMenu();
                  state.onPinChanged?.(next);
                  if (state.album.id) void togglePinAlbum(state.album.id, next);
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon
                    name={state.isPinned ? 'pin_filled_xxs' : 'pin_xxs'}
                    className={MENU_ICON_CLASS}
                  />
                  {state.isPinned ? 'Открепить' : 'Закрепить'}
                </span>
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={state.isLiked}
                class={MENU_BTN_CLASS}
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => {
                  const next = !state.isLiked;
                  closeMenu();
                  state.onLikeChanged?.(next);
                  if (state.album.id) {
                    void toggleLikeAlbum(state.album.id, state.isLiked);
                  }
                  showVibeToast(next ? 'Добавлено в коллекцию' : 'Удалено из коллекции');
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon
                    name={state.isLiked ? 'liked_xxs' : 'like_xxs'}
                    className={MENU_ICON_CLASS}
                  />
                  {state.isLiked ? 'Не нравится' : 'Нравится'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => {
                  closeMenu();
                  if (state.album.id) {
                    void playAlbumTrailer(state.album.id).then(() => bumpVibeSyncTick());
                  }
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="trailer_xxs" className={MENU_ICON_CLASS} />
                  Трейлер
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onMouseEnter={() => setSubmenu(null)}
                onClick={() => {
                  closeMenu();
                  if (state.album.id) {
                    void playVibeStation({
                      stationId: `album:${state.album.id}`,
                      seeds: [`album:${state.album.id}`],
                      title: state.album.title
                        ? `Моя волна: ${state.album.title}`
                        : 'Моя волна по альбому',
                    }).then(() => bumpVibeSyncTick());
                  }
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="vibe_xxs" className={MENU_ICON_CLASS} />
                  Моя волна по альбому
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={submenu === 'share'}
                class={MENU_SUB_BTN_CLASS}
                onMouseEnter={(e) => openSubmenuAt('share', e.currentTarget)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (submenu === 'share') setSubmenu(null);
                  else openSubmenuAt('share', e.currentTarget);
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="share_xxs" className={MENU_ICON_CLASS} />
                  Поделиться
                  <SpriteIcon
                    name="arrowRight_xxs"
                    className="KNLFZ4Jd_xKFInxHox4i l3tE1hAMmBj2aoPPwU08"
                    style={{ marginLeft: 'auto' }}
                  />
                </span>
              </button>
            </>
          )}

          {state.kind === 'playlist' && (
            <>
              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onClick={() => {
                  const next = !state.isPinned;
                  const uuid =
                    state.playlist.playlistUuid ?? state.playlist.uuid ?? state.playlist.kind;
                  closeMenu();
                  state.onPinChanged?.(next);
                  void togglePinPlaylist(uuid, next, state.playlist);
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon
                    name={state.isPinned ? 'pin_filled_xxs' : 'pin_xxs'}
                    className={MENU_ICON_CLASS}
                  />
                  {state.isPinned ? 'Открепить' : 'Закрепить'}
                </span>
              </button>

              {state.hasTrailer && (
                <button
                  type="button"
                  role="menuitem"
                  class={MENU_BTN_CLASS}
                  onClick={() => {
                    closeMenu();
                    void handleTrailerPlay({
                      type: 'liked_playlist_item',
                      uuid: state.playlist.playlistUuid ?? state.playlist.uuid,
                      uid: state.playlist.uid,
                      kind: state.playlist.kind,
                      playlist: state.playlist,
                    }).then(() => bumpVibeSyncTick());
                  }}
                >
                  <span class="JjlbHZ4FaP9EAcR_1DxF">
                    <SpriteIcon name="trailer_xxs" className={MENU_ICON_CLASS} />
                    Трейлер
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onClick={() => {
                  const uuid = state.playlist.playlistUuid ?? state.playlist.uuid ?? '';
                  const seed =
                    state.playlist.uid && state.playlist.kind
                      ? `playlist:${state.playlist.uid}:${state.playlist.kind}`
                      : `playlist:${uuid}`;
                  closeMenu();
                  void playVibeStation({
                    stationId: seed,
                    seeds: [seed],
                    title: state.playlist.title
                      ? `Моя волна: ${state.playlist.title}`
                      : 'Моя волна',
                  }).then(() => bumpVibeSyncTick());
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="vibe_xxs" className={MENU_ICON_CLASS} />
                  Моя волна по плейлисту
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                class={MENU_SUB_BTN_CLASS}
                onClick={() => {
                  const uuid = state.playlist.playlistUuid ?? state.playlist.uuid ?? '';
                  const link =
                    state.playlist.uid && state.playlist.kind
                      ? `https://music.yandex.ru/users/${state.playlist.uid}/playlists/${state.playlist.kind}`
                      : `https://music.yandex.ru/playlists/${uuid}`;
                  closeMenu();
                  void copyText(
                    link,
                    'Ссылка на плейлист скопирована',
                    'Не удалось скопировать ссылку',
                  );
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="share_xxs" className={MENU_ICON_CLASS} />
                  Поделиться
                </span>
              </button>
            </>
          )}

          {state.kind === 'artist' && (
            <>
              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onClick={() => {
                  const next = !state.isPinned;
                  closeMenu();
                  state.onPinChanged?.(next);
                  if (state.artist.id) void togglePinArtist(state.artist.id, next);
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon
                    name={state.isPinned ? 'pin_filled_xxs' : 'pin_xxs'}
                    className={MENU_ICON_CLASS}
                  />
                  {state.isPinned ? 'Открепить' : 'Закрепить'}
                </span>
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={state.isLiked}
                class={MENU_BTN_CLASS}
                onClick={() => {
                  const next = !state.isLiked;
                  closeMenu();
                  state.onLikeChanged?.(next);
                  if (state.artist.id) void toggleLikeArtist(state.artist.id, state.isLiked);
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon
                    name={state.isLiked ? 'like_filled_xxs' : 'like_xxs'}
                    className={MENU_ICON_CLASS}
                  />
                  {state.isLiked ? 'Не нравится' : 'Нравится'}
                </span>
              </button>

              {state.hasTrailer && (
                <button
                  type="button"
                  role="menuitem"
                  class={MENU_BTN_CLASS}
                  onClick={() => {
                    closeMenu();
                    if (state.artist.id) {
                      void handleTrailerPlay(state.artist.id).then(() => bumpVibeSyncTick());
                    }
                  }}
                >
                  <span class="JjlbHZ4FaP9EAcR_1DxF">
                    <SpriteIcon name="trailer_xxs" className={MENU_ICON_CLASS} />
                    Трейлер
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onClick={() => {
                  closeMenu();
                  if (state.artist.id) {
                    void playArtistWave(state.artist.id).then(() => bumpVibeSyncTick());
                  }
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="vibe_xxs" className={MENU_ICON_CLASS} />
                  Моя волна по артисту
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                class={MENU_SUB_BTN_CLASS}
                onClick={() => {
                  const id = state.artist.id ?? '';
                  closeMenu();
                  void copyText(
                    `https://music.yandex.ru/artist/${id}`,
                    'Ссылка на артиста скопирована',
                    'Не удалось скопировать ссылку',
                  );
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="share_xxs" className={MENU_ICON_CLASS} />
                  Поделиться
                </span>
              </button>
            </>
          )}

          {state.kind === 'track' &&
            (() => {
              const track = state.track;
              const trackId = String(track.id ?? track.realId ?? '');
              const album = track.albums?.[0];
              const albumId = album?.id ? String(album.id) : '';
              const firstArtist = track.artists?.[0];
              const hasTrailer = Boolean(
                track.hasTrailer || album?.hasTrailer || track.trailer?.available || albumId,
              );
              const artistStr = (track.artists ?? [])
                .map((a) => a.name ?? '')
                .filter(Boolean)
                .join(', ');

              return (
                <>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={state.isLiked}
                    class={MENU_BTN_CLASS}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => {
                      const next = !state.isLiked;
                      closeMenu();
                      state.onLikeChanged?.(next);
                      void toggleLikeTrack(trackId, state.isLiked, albumId || undefined).then(() =>
                        bumpVibeSyncTick(),
                      );
                      showVibeToast(next ? 'Добавлено в коллекцию' : 'Удалено из коллекции');
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon
                        name={state.isLiked ? 'liked_xxs' : 'like_xxs'}
                        className={MENU_ICON_CLASS}
                      />
                      {state.isLiked ? 'Удалить из «Мне нравится»' : 'Нравится'}
                    </span>
                  </button>

                  {hasTrailer && (
                    <button
                      type="button"
                      role="menuitem"
                      class={MENU_BTN_CLASS}
                      onMouseEnter={() => setSubmenu(null)}
                      onClick={() => {
                        closeMenu();
                        if (albumId) void handleTrailerPlay(albumId).then(() => bumpVibeSyncTick());
                      }}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon name="trailer_xxs" className={MENU_ICON_CLASS} />
                        Трейлер
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    class={MENU_BTN_CLASS}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => {
                      closeMenu();
                      void playVibeStation({
                        stationId: `track:${trackId}`,
                        seeds: [`track:${trackId}`],
                        title: track.title ? `Моя волна: ${track.title}` : 'Моя волна по треку',
                      }).then(() => bumpVibeSyncTick());
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon name="vibe_xxs" className={MENU_ICON_CLASS} />
                      Моя волна по треку
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    class={MENU_BTN_CLASS}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => {
                      closeMenu();
                      toggleNativeFullscreen();
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <MenuExpandIcon />
                      Развернуть на весь экран
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    class={`${MENU_BTN_CLASS} ym-context-menu-download-btn`}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => {
                      closeMenu();
                      const title = track.title || 'Трек';
                      showDownloadToast(`Скачивание: ${artistStr} - ${title}...`, 'info');
                      void downloadSingleTrack(
                        {
                          trackId,
                          title,
                          artist: artistStr || 'Неизвестный исполнитель',
                          album: album?.title ?? '',
                          year: '',
                          coverUri: track.coverUri ?? track.ogImage ?? album?.coverUri ?? '',
                        },
                        { platform },
                      )
                        .then((res) => {
                          showDownloadToast(`Сохранено: ${res.fileName}`, 'success');
                        })
                        .catch((err: unknown) => {
                          const msg = err instanceof Error ? err.message : String(err);
                          showDownloadToast(`Ошибка скачивания: ${msg}`, 'error');
                        });
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <MenuDownloadIcon />
                      Скачать трек
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    class={MENU_BTN_CLASS}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => {
                      closeMenu();
                      void dislikeTrack(trackId);
                      showVibeToast('Не рекомендовать этот трек');
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon name="dislike_xxs" className={MENU_ICON_CLASS} />
                      Не нравится
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={submenu === 'playlists'}
                    class={MENU_SUB_BTN_CLASS}
                    onMouseEnter={(e) => openSubmenuAt('playlists', e.currentTarget)}
                    onClick={(e) => {
                      e.stopPropagation();
                      openSubmenuAt('playlists', e.currentTarget);
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon name="addToPlaylist_xxs" className={MENU_ICON_CLASS} />
                      Добавить в плейлист
                      <SpriteIcon
                        name="arrowRight_xxs"
                        className="KNLFZ4Jd_xKFInxHox4i l3tE1hAMmBj2aoPPwU08"
                        style={{ marginLeft: 'auto' }}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={submenu === 'share'}
                    class={MENU_SUB_BTN_CLASS}
                    onMouseEnter={(e) => openSubmenuAt('share', e.currentTarget)}
                    onClick={(e) => {
                      e.stopPropagation();
                      openSubmenuAt('share', e.currentTarget);
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon name="share_xxs" className={MENU_ICON_CLASS} />
                      Поделиться
                      <SpriteIcon
                        name="arrowRight_xxs"
                        className="KNLFZ4Jd_xKFInxHox4i l3tE1hAMmBj2aoPPwU08"
                        style={{ marginLeft: 'auto' }}
                      />
                    </span>
                  </button>

                  {albumId && (
                    <button
                      type="button"
                      role="menuitem"
                      class={MENU_BTN_CLASS}
                      onMouseEnter={() => setSubmenu(null)}
                      onClick={() => {
                        closeMenu();
                        spaNavigate(buildYmAlbumUrl(albumId));
                      }}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon name="album_xxs" className={MENU_ICON_CLASS} />
                        Перейти к альбому
                      </span>
                    </button>
                  )}

                  {firstArtist?.id && (
                    <button
                      type="button"
                      role="menuitem"
                      class={MENU_BTN_CLASS}
                      onMouseEnter={() => setSubmenu(null)}
                      onClick={() => {
                        closeMenu();
                        spaNavigate(buildYmArtistUrl(firstArtist.id));
                      }}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon name="artist_xxs" className={MENU_ICON_CLASS} />
                        Перейти к исполнителю
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    class={MENU_BTN_CLASS}
                    onMouseEnter={() => setSubmenu(null)}
                    onClick={() => {
                      closeMenu();
                      openTrackInfoModal(trackId, albumId || null);
                    }}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon name="info_xxs" className={MENU_ICON_CLASS} />О треке
                    </span>
                  </button>
                </>
              );
            })()}
        </div>
      </div>

      {submenu === 'share' && (state.kind === 'album' || state.kind === 'track') && (
        <div
          ref={subRef}
          class="s7_MO4NdsYs7nPQALD8W ym-native-album-submenu"
          role="menu"
          aria-orientation="vertical"
          style={{ left: `${subPos.left}px`, top: `${subPos.top}px` }}
        >
          <div class="ggP7WX2_erziDHFOo32s">
            {state.kind === 'album' ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  class={MENU_BTN_CLASS}
                  onClick={() => {
                    const id = state.album.id ?? '';
                    closeMenu();
                    void copyText(
                      `https://music.yandex.ru/album/${id}`,
                      'Ссылка скопирована',
                      'Не удалось скопировать ссылку',
                    );
                  }}
                >
                  <span class="JjlbHZ4FaP9EAcR_1DxF">
                    <SpriteIcon name="chain_xxs" className={MENU_ICON_CLASS} />
                    Скопировать ссылку
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class={MENU_BTN_CLASS}
                  onClick={() => {
                    const id = state.album.id ?? '';
                    closeMenu();
                    void copyText(
                      `<iframe frameborder="0" style="border:none;width:100%;height:450px;" width="100%" height="450" src="https://music.yandex.ru/iframe/#album/${id}"></iframe>`,
                      'HTML-код скопирован',
                      'Не удалось скопировать код',
                    );
                  }}
                >
                  <span class="JjlbHZ4FaP9EAcR_1DxF">
                    <SpriteIcon name="code_xxs" className={MENU_ICON_CLASS} />
                    HTML-код
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                role="menuitem"
                class={MENU_BTN_CLASS}
                onClick={() => {
                  const trackId = String(state.track.id ?? state.track.realId ?? '');
                  const albumId = state.track.albums?.[0]?.id;
                  const link = albumId
                    ? `https://music.yandex.ru/album/${albumId}/track/${trackId}`
                    : `https://music.yandex.ru/track/${trackId}`;
                  closeMenu();
                  void copyText(
                    link,
                    'Ссылка на трек скопирована',
                    'Не удалось скопировать ссылку',
                  );
                }}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon name="link_xxs" className={MENU_ICON_CLASS} />
                  Скопировать ссылку
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {submenu === 'playlists' && state.kind === 'track' && (
        <div
          ref={subRef}
          class="s7_MO4NdsYs7nPQALD8W ym-native-album-submenu"
          role="menu"
          aria-orientation="vertical"
          style={{
            left: `${subPos.left}px`,
            top: `${subPos.top}px`,
            maxHeight: '320px',
            overflowY: 'auto',
          }}
        >
          <div class="ggP7WX2_erziDHFOo32s">
            {playlistsLoading ? (
              <div class="ym-vibe-submenu-status">Загрузка плейлистов...</div>
            ) : !playlists || playlists.length === 0 ? (
              <div class="ym-vibe-submenu-status">Плейлисты не найдены</div>
            ) : (
              playlists.map((pl) => (
                <button
                  key={String(pl.kind)}
                  type="button"
                  role="menuitem"
                  class={MENU_BTN_CLASS}
                  onClick={() => {
                    const trackId = String(state.track.id ?? state.track.realId ?? '');
                    const albumId = state.track.albums?.[0]?.id;
                    closeMenu();
                    void addTrackToUserPlaylist(pl.kind, trackId, albumId).then((ok) => {
                      showVibeToast(
                        ok
                          ? `Трек добавлен в «${pl.title || 'Плейлист'}»`
                          : 'Не удалось добавить трек в плейлист',
                      );
                    });
                  }}
                >
                  <span
                    class="JjlbHZ4FaP9EAcR_1DxF"
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {pl.title || 'Плейлист'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
