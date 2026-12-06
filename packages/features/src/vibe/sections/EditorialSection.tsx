import {
  buildYmAlbumUrl,
  buildYmArtistUrl,
  buildYmPlaylistUrl,
  handleTrailerPlay,
  isAlbumCurrentlyPlaying,
  isAlbumLiked,
  isAlbumPinned,
  isArtistCurrentlyPlaying,
  isArtistLiked,
  isArtistPinned,
  isPlaylistCurrentlyPlaying,
  isPlaylistPinned,
  isTrailerCurrentlyPlaying,
  playAlbumContext,
  playArtistWave,
  playPlaylistTrackContext,
  playerSnapshot,
  spaNavigate,
  toggleCurrentPlayback,
  toggleLikeArtist,
  togglePinAlbum,
  togglePinArtist,
  togglePinPlaylist,
} from '@bym/ym-bridge';
import { useState } from 'preact/hooks';
import {
  bumpVibeSyncTick,
  contextMenuSignal,
  formatYandexImg,
  vibeSyncTickSignal,
} from '../state.ts';
import type { EditorialItemWrapper, EditorialSectionConfig } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';
import { SpriteIcon } from '../ui/SpriteIcon.tsx';

function EditorialCard({ wrapper }: { wrapper: EditorialItemWrapper }) {
  void playerSnapshot.value;
  void vibeSyncTickSignal.value;

  const itemType = wrapper.type ?? '';
  const data = wrapper.data ?? {};

  const [pinnedOverride, setPinnedOverride] = useState<boolean | null>(null);
  const [likedOverride, setLikedOverride] = useState<boolean | null>(null);

  let kind: 'playlist' | 'album' | 'artist' | null = null;
  let title = '';
  let subtitle = '';
  let coverUri = '';
  let url = '';
  let itemId = '';
  let hasTrailer = false;

  if (itemType === 'liked_playlist_item' || data.playlist) {
    kind = 'playlist';
    const pl = data.playlist ?? {};
    title = pl.title || '';
    const likesCount = data.likesCount ?? pl.likesCount;
    subtitle = likesCount ? `${Number(likesCount).toLocaleString('ru-RU')} лайков` : '';
    coverUri = pl.cover?.uri || '';
    const uuid = pl.playlistUuid || pl.uuid;
    url = buildYmPlaylistUrl(uuid, pl.uid, pl.kind);
    itemId = String(uuid || pl.kind || '');
    hasTrailer = Boolean(data.trailer?.available || pl.trailer?.available);
  } else if (itemType === 'album_item' || data.album) {
    kind = 'album';
    const alb = data.album ?? {};
    title = alb.title || '';
    const artists = data.artists ?? alb.artists ?? [];
    subtitle = artists
      .map((a) => a.name ?? '')
      .filter(Boolean)
      .join(', ');
    coverUri = alb.cover?.uri || alb.coverUri || '';
    itemId = alb.id ? String(alb.id) : '';
    url = buildYmAlbumUrl(itemId);
    hasTrailer = Boolean(data.trailer?.available || alb.trailer?.available || alb.hasTrailer);
  } else if (itemType === 'artist_item' || data.artist) {
    kind = 'artist';
    const art = data.artist ?? {};
    title = art.name || '';
    subtitle = 'Исполнитель';
    coverUri = art.cover?.uri || '';
    itemId = art.id ? String(art.id) : '';
    url = buildYmArtistUrl(itemId);
    hasTrailer = Boolean(data.trailer?.available || art.trailer?.available);
  }

  if (!kind) return null;

  const cover200 = coverUri ? formatYandexImg(coverUri, '200x200') : '';
  const cover400 = coverUri ? formatYandexImg(coverUri, '400x400') : '';

  const isPinned =
    pinnedOverride ??
    (kind === 'album'
      ? isAlbumPinned(itemId)
      : kind === 'playlist'
        ? isPlaylistPinned(itemId, data.playlist)
        : isArtistPinned(itemId));

  const isLiked =
    likedOverride ??
    (kind === 'artist' ? isArtistLiked(itemId) : kind === 'album' ? isAlbumLiked(itemId) : false);

  const playStatus =
    kind === 'album'
      ? isAlbumCurrentlyPlaying(itemId)
      : kind === 'playlist'
        ? isPlaylistCurrentlyPlaying(itemId, data.playlist)
        : isArtistCurrentlyPlaying(itemId);

  const trailerTarget =
    kind === 'album'
      ? itemId
      : {
          type: itemType || (kind === 'playlist' ? 'liked_playlist_item' : 'artist_item'),
          id: itemId,
          uuid: itemId,
          uid: data.playlist?.uid,
          kind: data.playlist?.kind,
          playlist: data.playlist,
        };
  const trailerPlaying = hasTrailer ? isTrailerCurrentlyPlaying(trailerTarget) : false;

  const handlePin = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !isPinned;
    setPinnedOverride(next);
    if (kind === 'album') {
      void togglePinAlbum(itemId, next).then(() => bumpVibeSyncTick());
    } else if (kind === 'playlist') {
      void togglePinPlaylist(itemId, next, data.playlist).then(() => bumpVibeSyncTick());
    } else {
      void togglePinArtist(itemId, next).then(() => bumpVibeSyncTick());
    }
  };

  const handlePlay = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (playStatus.isMatch) {
      toggleCurrentPlayback();
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 200);
      return;
    }
    const action =
      kind === 'album'
        ? playAlbumContext(itemId)
        : kind === 'playlist'
          ? playPlaylistTrackContext(data.playlist ?? { playlistUuid: itemId })
          : playArtistWave(itemId);
    void action.then(() => {
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 250);
    });
  };

  const handleTrailer = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (trailerPlaying) {
      toggleCurrentPlayback();
      bumpVibeSyncTick();
      return;
    }
    void handleTrailerPlay(trailerTarget).then(() => {
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 250);
    });
  };

  const handleLikeArtist = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !isLiked;
    setLikedOverride(next);
    void toggleLikeArtist(itemId, isLiked).then(() => bumpVibeSyncTick());
  };

  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement | null;
    const rect = target ? target.getBoundingClientRect() : new DOMRect(e.clientX, e.clientY, 0, 0);

    if (kind === 'album') {
      contextMenuSignal.value = {
        kind: 'album',
        anchorRect: rect,
        album: data.album ?? { id: itemId, title },
        isPinned,
        isLiked,
        onPinChanged: (next) => setPinnedOverride(next),
        onLikeChanged: (next) => setLikedOverride(next),
      };
    } else if (kind === 'playlist') {
      contextMenuSignal.value = {
        kind: 'playlist',
        anchorRect: rect,
        playlist: data.playlist ?? { playlistUuid: itemId, title },
        isPinned,
        hasTrailer,
        onPinChanged: (next) => setPinnedOverride(next),
      };
    } else {
      contextMenuSignal.value = {
        kind: 'artist',
        anchorRect: rect,
        artist: data.artist ?? { id: itemId, name: title },
        isPinned,
        isLiked,
        hasTrailer,
        onPinChanged: (next) => setPinnedOverride(next),
        onLikeChanged: (next) => setLikedOverride(next),
      };
    }
  };

  if (kind === 'artist') {
    return (
      <li
        class={`VJ9IexhAEuYSCyGiMfN4 CarouselBlock_item__DatZ2 CarouselBlock_important__AARmP ${
          playStatus.isPlaying ? 'is-playing' : ''
        }`.trim()}
      >
        <div
          class={`laBJlJAaqEVS0i_4Ot3l ArtistCard_root__x67BK ${
            playStatus.isPlaying ? 'is-playing' : ''
          }`.trim()}
          aria-label={`Артист ${title}`}
          data-test-id="ARTIST_ITEM"
          onContextMenu={openMenu}
        >
          <a
            target="_self"
            class="buOTZq_TKQOVyjMLrXvB eaYyesBmJL_NbkgoYR1c ArtistCard_srTitleLink__jzfOW ym-editorial-link"
            href={url}
            onClick={(e) => spaNavigate(url, e)}
          >
            Артист {title}
          </a>
          <div>
            <div class="qaIScXjx1qyXuaIHXQIo QIWoHHDozGGG5w2JYImt ZcpulvHgF_wsgzB8Hye9 gtfPudKIIbfkwmuOBzwI ArtistCard_cover__29ShU">
              <div class="ArtistCard_coverBlock__dBL4x">
                <a
                  target="_self"
                  href={url}
                  style={{ display: 'block', width: '100%', height: '100%' }}
                  onClick={(e) => spaNavigate(url, e)}
                >
                  {cover200 && (
                    <img
                      class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG ArtistCard_image__pONJx"
                      alt={`Артист ${title}`}
                      loading="lazy"
                      aria-hidden="true"
                      srcSet={`${cover200}, ${cover400 || cover200} 2x`}
                      src={cover200}
                    />
                  )}
                </a>
                <div class="KL50tMDvfAdw_9MzcVht PBhQ1krUFiAybu_BS2YE kHUOlGxOaBwL4P3jEBXU ArtistCard_controls__jsqqI">
                  <div class="P6gOmyFtXyetUz0dqhF3">
                    <button
                      class={`cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO ${
                        isPinned
                          ? 'PinButton_animation_scaled__Aj6LA'
                          : 'PinButton_animation_unscaled__QM3sC'
                      } ArtistCard_pinButton__G_VOi ArtistCard_control___qv5j ym-editorial-pin-btn`}
                      type="button"
                      aria-label={isPinned ? 'Открепить' : 'Закрепить'}
                      aria-pressed={isPinned}
                      onClick={handlePin}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon
                          name={isPinned ? 'pin_filled_xxs' : 'pin_xxs'}
                          className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                        />
                      </span>
                    </button>
                  </div>

                  <div class="bL0wE1Bui8zpIZbvMVL3">
                    <div class="RvWjZle1erRBXzJEF9Zj">
                      {hasTrailer && (
                        <button
                          class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY ArtistCard_trailerButton__a2NHm ArtistCard_control___qv5j ym-editorial-trailer-btn"
                          type="button"
                          aria-label={trailerPlaying ? 'Пауза трейлера' : 'Запустить трейлер'}
                          onClick={handleTrailer}
                        >
                          <span class="JjlbHZ4FaP9EAcR_1DxF">
                            <SpriteIcon
                              name={trailerPlaying ? 'pause_xxs' : 'trailer_xxs'}
                              className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                            />
                          </span>
                        </button>
                      )}
                      <button
                        class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY ArtistCard_playButton__XZoTr ArtistCard_control___qv5j ym-editorial-play-btn"
                        type="button"
                        aria-label={playStatus.isPlaying ? 'Пауза' : 'Воспроизведение'}
                        onClick={handlePlay}
                      >
                        <span class="JjlbHZ4FaP9EAcR_1DxF">
                          <SpriteIcon
                            name={playStatus.isPlaying ? 'pause_filled_xl' : 'play_filled_xl'}
                            className="J9wTKytjOWG73QMoN5WP Seq0GowcqQmiA9LdLP_g"
                          />
                        </span>
                      </button>
                    </div>

                    <div class="bBh7lvgdfF7bqNqlK78Q">
                      <div>
                        <button
                          class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO zmtVwO34EPppZErNrlIC ArtistCard_menuButton__EynXG ArtistCard_control___qv5j ym-editorial-menu-btn"
                          type="button"
                          aria-label="Контекстное меню"
                          aria-haspopup="menu"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={openMenu}
                        >
                          <span class="JjlbHZ4FaP9EAcR_1DxF">
                            <SpriteIcon
                              name="more_xxs"
                              className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                            />
                          </span>
                        </button>
                      </div>

                      <button
                        class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 zIMibMuH7wcqUoW7KH1B IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO ArtistCard_likeButton__LU9TL ArtistCard_control___qv5j ym-editorial-like-btn"
                        type="button"
                        aria-label={isLiked ? 'Не нравится' : 'Нравится'}
                        aria-pressed={isLiked}
                        onClick={handleLikeArtist}
                      >
                        <span class="JjlbHZ4FaP9EAcR_1DxF">
                          <SpriteIcon
                            name={isLiked ? 'like_filled_xxs' : 'like_xxs'}
                            className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                          />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="IO4kvpDGNI2J0CHwcKSf">
            <div class="l8SktNpJd30JWp1owp_b Dp41JRuLGzwV3MHBYHMC PVBDIXF2RTUThmbNT9sV">
              <div class="LmhA6nlLyzxwYIX31gYa">
                <div
                  class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR FAmeEGy52GX1k0xZuPDn"
                  style={{ WebkitLineClamp: 2 }}
                >
                  <div
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR"
                    aria-hidden="true"
                    style={{ WebkitLineClamp: 2 }}
                  >
                    <a
                      target="_self"
                      class="buOTZq_TKQOVyjMLrXvB ArtistCard_titleLink__G8Puz ym-editorial-link"
                      tabIndex={-1}
                      aria-label={`Артист ${title}`}
                      href={url}
                      onClick={(e) => spaNavigate(url, e)}
                    >
                      {title}
                    </a>
                  </div>
                </div>
              </div>
              <div
                class="SeparatedArtists_root_variant_breakAll__34YbW SeparatedArtists_root_clamp__SyvjM"
                style={{ WebkitLineClamp: 1 }}
              >
                <span class="_MWOVuZRvUQdXKTMcOPx mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR">
                  Исполнитель
                </span>
              </div>
            </div>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li
      class={`VJ9IexhAEuYSCyGiMfN4 CarouselBlock_item__DatZ2 CarouselBlock_important__AARmP ${
        playStatus.isPlaying ? 'is-playing' : ''
      }`.trim()}
    >
      <div
        class={`laBJlJAaqEVS0i_4Ot3l PlaylistCard_root__i3pR4 ${
          playStatus.isPlaying ? 'is-playing' : ''
        }`.trim()}
        data-test-id={kind === 'album' ? 'ALBUM_ITEM' : 'PLAYLIST_ITEM'}
        onContextMenu={openMenu}
      >
        <div class="qaIScXjx1qyXuaIHXQIo _7gw1qGE6BeUAdSMbhRx ZcpulvHgF_wsgzB8Hye9 gtfPudKIIbfkwmuOBzwI PlaylistCard_cover__tpK5L withShadow">
          <div class="PlaylistCard_coverBlock__1slsN">
            <a
              target="_self"
              href={url}
              style={{ display: 'block', width: '100%', height: '100%' }}
              onClick={(e) => spaNavigate(url, e)}
            >
              {cover200 && (
                <img
                  class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG PlaylistCard_image__Li6oy"
                  alt={title}
                  loading="lazy"
                  aria-hidden="true"
                  srcSet={`${cover200}, ${cover400 || cover200} 2x`}
                  src={cover200}
                />
              )}
            </a>
            <div class="KL50tMDvfAdw_9MzcVht PBhQ1krUFiAybu_BS2YE cSCPJSa6Lx6OnpM4ljX9 PlaylistCard_controls__Ej8Rz">
              <div class="P6gOmyFtXyetUz0dqhF3">
                <button
                  class={`cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO ${
                    isPinned
                      ? 'PinButton_animation_scaled__Aj6LA'
                      : 'PinButton_animation_unscaled__QM3sC'
                  } AlbumCard_pinButton__Mdi_E AlbumCard_control__qx7Xh ym-editorial-pin-btn`}
                  type="button"
                  aria-label={isPinned ? 'Открепить' : 'Закрепить'}
                  aria-pressed={isPinned}
                  onClick={handlePin}
                >
                  <span class="JjlbHZ4FaP9EAcR_1DxF">
                    <SpriteIcon
                      name={isPinned ? 'pin_filled_xxs' : 'pin_xxs'}
                      className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                    />
                  </span>
                </button>
              </div>

              <div class="bL0wE1Bui8zpIZbvMVL3">
                <div class="RvWjZle1erRBXzJEF9Zj">
                  {hasTrailer && (
                    <button
                      class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY PlaylistCard_trailerButton__Qjg_U PlaylistCard_control__73YUq ym-editorial-trailer-btn"
                      type="button"
                      aria-label={trailerPlaying ? 'Пауза трейлера' : 'Запустить трейлер'}
                      onClick={handleTrailer}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon
                          name={trailerPlaying ? 'pause_xxs' : 'trailer_xxs'}
                          className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                        />
                      </span>
                    </button>
                  )}

                  <button
                    class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY PlaylistCard_playButton__eaduk PlaylistCard_control__73YUq ym-editorial-play-btn"
                    type="button"
                    aria-label={playStatus.isPlaying ? 'Пауза' : 'Воспроизведение'}
                    onClick={handlePlay}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon
                        name={playStatus.isPlaying ? 'pause_filled_xl' : 'play_filled_xl'}
                        className="J9wTKytjOWG73QMoN5WP Seq0GowcqQmiA9LdLP_g"
                        viewBox="0 0 24 24"
                        width={24}
                        height={24}
                      />
                    </span>
                  </button>
                </div>

                <div class="bBh7lvgdfF7bqNqlK78Q">
                  <button
                    class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO zmtVwO34EPppZErNrlIC AlbumCard_menuButton__pxkA6 AlbumCard_control__qx7Xh ym-editorial-menu-btn"
                    type="button"
                    aria-label="Контекстное меню"
                    aria-haspopup="menu"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={openMenu}
                  >
                    <span class="JjlbHZ4FaP9EAcR_1DxF">
                      <SpriteIcon
                        name="more_xxs"
                        className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                      />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="IO4kvpDGNI2J0CHwcKSf">
          <div class="l8SktNpJd30JWp1owp_b Mb33JzAWx9EjbQAeScFt PVBDIXF2RTUThmbNT9sV">
            <div class="LmhA6nlLyzxwYIX31gYa">
              <div
                class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR FAmeEGy52GX1k0xZuPDn"
                style={{ WebkitLineClamp: 2 }}
              >
                <div
                  class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR"
                  aria-hidden="true"
                  style={{ WebkitLineClamp: 2 }}
                >
                  <a
                    target="_self"
                    class="buOTZq_TKQOVyjMLrXvB PlaylistCard_titleLink__H8qEc ym-editorial-link"
                    aria-label={title}
                    tabIndex={-1}
                    href={url}
                    onClick={(e) => spaNavigate(url, e)}
                  >
                    {title}
                  </a>
                </div>
              </div>
            </div>
            {subtitle && (
              <div
                class="SeparatedArtists_root_variant_breakAll__34YbW SeparatedArtists_root_clamp__SyvjM"
                style={{ WebkitLineClamp: 1 }}
              >
                <span class="_MWOVuZRvUQdXKTMcOPx mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR">
                  {subtitle}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

export function EditorialSection({
  config,
  items,
}: {
  config: EditorialSectionConfig;
  items: EditorialItemWrapper[];
}) {
  const { listRef, atStart, atEnd, updateBounds, scrollByOne } = useCarouselScroll([items.length]);

  if (!items || items.length === 0) return null;

  const headingId = `_r_${config.id}_`;

  return (
    <section
      class="CarouselBlock_root__aeOla ym-vibe-feed-section ym-editorial-section"
      data-intersection-property-id={config.id}
      data-test-id={config.testId || 'EDITORIAL_COMPILATION'}
    >
      <SectionBlockHeader
        title={config.title}
        headingId={headingId}
        href={config.viewAllActionLink}
        description={config.description || undefined}
        controlsClassName="CarouselBlock_controls__vsHCR"
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol
        ref={listRef}
        class="IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-editorial-carousel"
        aria-labelledby={headingId}
        onScroll={updateBounds}
      >
        {items.map((wrapper, idx) => (
          <EditorialCard key={`${config.id}-${idx}`} wrapper={wrapper} />
        ))}
      </ol>
    </section>
  );
}
