import {
  buildYmAlbumUrl,
  buildYmArtistUrl,
  isAlbumCurrentlyPlaying,
  isAlbumLiked,
  isAlbumPinned,
  isTrailerCurrentlyPlaying,
  playAlbumContext,
  playAlbumTrailer,
  playerSnapshot,
  spaNavigate,
  toggleCurrentPlayback,
  togglePinAlbum,
} from '@bym/ym-bridge';
import { useState } from 'preact/hooks';
import {
  activeInStyleArtistIdSignal,
  bumpVibeSyncTick,
  contextMenuSignal,
  formatYandexImg,
  vibeSyncTickSignal,
} from '../state.ts';
import type { InStyleTab, InStyleTabItem } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';
import { SpriteIcon } from '../ui/SpriteIcon.tsx';

function InStyleAlbumCard({ item }: { item: InStyleTabItem }) {
  void playerSnapshot.value;
  void vibeSyncTickSignal.value;

  const album = item.album ?? {};
  const albumId = album.id ? String(album.id) : '';
  const albumTitle = album.title || '';
  const albumUrl = albumId ? buildYmAlbumUrl(albumId) : '#';
  const artists =
    (Array.isArray(item.artists) && item.artists.length > 0 ? item.artists : album.artists) ?? [];
  const albumCover200 = formatYandexImg(album.cover?.uri || album.coverUri, '200x200');
  const albumCover400 = formatYandexImg(album.cover?.uri || album.coverUri, '400x400');
  const isExplicit = album.contentWarning === 'explicit' || album.explicit === true;

  const [pinnedOverride, setPinnedOverride] = useState<boolean | null>(null);
  const [likedOverride, setLikedOverride] = useState<boolean | null>(null);

  const isPinned = pinnedOverride ?? (albumId ? isAlbumPinned(albumId) : false);
  const isLiked = likedOverride ?? (albumId ? isAlbumLiked(albumId) : false);
  const playStatus = albumId
    ? isAlbumCurrentlyPlaying(albumId)
    : { isMatch: false, isPlaying: false };
  const trailerPlaying = albumId ? isTrailerCurrentlyPlaying(albumId) : false;

  if (!albumId) return null;

  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement | null;
    const rect = target ? target.getBoundingClientRect() : new DOMRect(e.clientX, e.clientY, 0, 0);
    contextMenuSignal.value = {
      kind: 'album',
      anchorRect: rect,
      album,
      isPinned,
      isLiked,
      onPinChanged: (next) => setPinnedOverride(next),
      onLikeChanged: (next) => setLikedOverride(next),
    };
  };

  return (
    <li class="VJ9IexhAEuYSCyGiMfN4 InStyle_item__e5_Qz InStyle_important__msPsl">
      <div
        class={`laBJlJAaqEVS0i_4Ot3l AlbumCard_root__vP6k4 ${playStatus.isPlaying ? 'is-playing' : ''}`.trim()}
        aria-label={`Альбом ${albumTitle}`}
        onContextMenu={openMenu}
      >
        <a
          target="_self"
          class="buOTZq_TKQOVyjMLrXvB eaYyesBmJL_NbkgoYR1c AlbumCard_srTitleLink__TxBNz ym-instyle-album-link"
          href={albumUrl}
          onClick={(e) => spaNavigate(albumUrl, e)}
        >
          {albumTitle}
        </a>
        <div>
          <div class="qaIScXjx1qyXuaIHXQIo _7gw1qGE6BeUAdSMbhRx ZcpulvHgF_wsgzB8Hye9 gtfPudKIIbfkwmuOBzwI AlbumCard_cover__zXmdl">
            <div class="AlbumCard_coverBlock__94ZzY">
              {albumCover200 && (
                <img
                  class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG AlbumCard_image__Mm55s"
                  alt={`Альбом ${albumTitle}`}
                  loading="eager"
                  aria-hidden="true"
                  srcSet={`${albumCover200}, ${albumCover400 || albumCover200} 2x`}
                  src={albumCover200}
                />
              )}
              <div class="KL50tMDvfAdw_9MzcVht PBhQ1krUFiAybu_BS2YE cSCPJSa6Lx6OnpM4ljX9 AlbumCard_controls__yuO40">
                <div class="P6gOmyFtXyetUz0dqhF3">
                  <button
                    class={`cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO ${
                      isPinned
                        ? 'PinButton_animation_scaled__Aj6LA'
                        : 'PinButton_animation_unscaled__QM3sC'
                    } AlbumCard_pinButton__Mdi_E AlbumCard_control__qx7Xh`}
                    type="button"
                    aria-label={isPinned ? 'Открепить' : 'Закрепить'}
                    aria-pressed={isPinned}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const next = !isPinned;
                      setPinnedOverride(next);
                      void togglePinAlbum(albumId, next).then(() => bumpVibeSyncTick());
                    }}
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
                    <button
                      class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY AlbumCard_trailerButton__typHh AlbumCard_control__qx7Xh"
                      type="button"
                      aria-label={trailerPlaying ? 'Пауза трейлера' : 'Запустить трейлер'}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (trailerPlaying) {
                          toggleCurrentPlayback();
                          bumpVibeSyncTick();
                          return;
                        }
                        void playAlbumTrailer(albumId).then(() => {
                          bumpVibeSyncTick();
                          window.setTimeout(bumpVibeSyncTick, 250);
                        });
                      }}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon
                          name={trailerPlaying ? 'pause_xxs' : 'trailer_xxs'}
                          className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
                        />
                      </span>
                    </button>

                    <button
                      class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY AlbumCard_playButton__mYK9R AlbumCard_control__qx7Xh ym-vibe-instyle-play-btn"
                      type="button"
                      aria-label={playStatus.isPlaying ? 'Пауза' : 'Воспроизведение'}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (playStatus.isMatch) {
                          toggleCurrentPlayback();
                          bumpVibeSyncTick();
                          return;
                        }
                        void playAlbumContext(albumId).then(() => {
                          bumpVibeSyncTick();
                          window.setTimeout(bumpVibeSyncTick, 250);
                        });
                      }}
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
                      class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 WtFdWDF44egSVM_YiMUX qU2apWBO1yyEK0lZ3lPO zmtVwO34EPppZErNrlIC AlbumCard_menuButton__pxkA6 AlbumCard_control__qx7Xh"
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
        </div>

        <div class="IO4kvpDGNI2J0CHwcKSf">
          <div class="l8SktNpJd30JWp1owp_b Mb33JzAWx9EjbQAeScFt PVBDIXF2RTUThmbNT9sV">
            <div class="LmhA6nlLyzxwYIX31gYa">
              <div
                class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR FAmeEGy52GX1k0xZuPDn"
                style={{ WebkitLineClamp: 2 }}
              >
                <div
                  class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR AlbumCard_title__8YvhT"
                  aria-hidden="true"
                  style={{ WebkitLineClamp: 2 }}
                >
                  <a
                    target="_self"
                    class="buOTZq_TKQOVyjMLrXvB AlbumCard_titleLink__u_WLG ym-instyle-album-link"
                    aria-label={albumTitle}
                    tabIndex={-1}
                    href={albumUrl}
                    onClick={(e) => spaNavigate(albumUrl, e)}
                  >
                    {albumTitle}
                  </a>
                </div>
              </div>
              {isExplicit && (
                <span>
                  <SpriteIcon
                    name="exclamation_xxxs"
                    className="ExplicitMarkIcon_explicitMark__0BPeQ Rkdd2vKC_3xa1eUdRdHP"
                    ariaLabel="Возрастное ограничение 18+"
                  />
                </span>
              )}
            </div>
            <div
              class="SeparatedArtists_root_variant_breakAll__34YbW SeparatedArtists_root_clamp__SyvjM AlbumCard_artists__phKco"
              style={{ WebkitLineClamp: 1 }}
            >
              {artists.map((art, aIdx) => {
                const artHref = art.id ? buildYmArtistUrl(art.id) : '#';
                return (
                  <span key={`${art.id ?? aIdx}-${art.name ?? ''}`}>
                    {aIdx > 0 && ', '}
                    <a
                      target="_self"
                      class="buOTZq_TKQOVyjMLrXvB AlbumCard_artistLink__uPR_2 ym-instyle-artist-link"
                      aria-label={`Артист ${art.name || ''}`}
                      href={artHref}
                      onClick={(e) => spaNavigate(artHref, e)}
                    >
                      <span class="_MWOVuZRvUQdXKTMcOPx mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR">
                        {art.name || ''}
                      </span>
                    </a>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

export function InStyleSection({ tabs }: { tabs: InStyleTab[] }) {
  const activeTab =
    tabs.find((t) => String(t.id) === activeInStyleArtistIdSignal.value) ?? tabs[0] ?? null;
  const items = Array.isArray(activeTab?.items) ? activeTab.items : [];

  const { listRef, atStart, atEnd, updateBounds, scrollByOne, resetScroll } = useCarouselScroll([
    activeTab?.id,
    items.length,
  ]);

  if (!tabs || tabs.length === 0 || !activeTab) return null;

  return (
    <section
      class="InStyle_root__ZsdXE ym-vibe-feed-section"
      data-intersection-property-id="IN_STYLE"
      data-test-id="IN_STYLE"
    >
      <SectionBlockHeader
        title="В стиле"
        headerClassName="InStyle_header__C2AWP InStyle_important__msPsl ym-vibe-feed-header"
        controlsClassName="InStyle_controls__mGqhj"
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol
        class="TjoCDDIf5PrIGU4w8G6Z TabCarousel_root__8DoRy SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E InStyle_tabCarousel__SXqBO InStyle_important__msPsl ym-vibe-filter-chips-row"
        role="tablist"
        aria-label="В стиле"
      >
        {tabs.map((tab) => {
          const isSelected = String(tab.id) === String(activeTab.id);
          const cover50 = formatYandexImg(tab.cover?.uri, '50x50');
          const cover100 = formatYandexImg(tab.cover?.uri, '100x100');
          const label = tab.title || '';

          return (
            <li key={String(tab.id)} class="d50IqTKJZhJIMd5aTqAn ym-vibe-filter-chip-item">
              <button
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={label}
                tabIndex={isSelected ? 0 : -1}
                class={`ym-vibe-filter-chip-btn ${
                  isSelected ? 'cBxrIXbcPeS3kSzdJdhS is-active ' : ''
                }cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 qU2apWBO1yyEK0lZ3lPO Yqh9GVOagMQpvymD877t Tab_root__LUukY Tab_tab_size_s__zXitP Tab_tab_withCovers__dJzMH InStyle_tab__DeURY InStyle_important__msPsl`}
                onClick={() => {
                  activeInStyleArtistIdSignal.value = String(tab.id);
                  resetScroll();
                }}
              >
                {cover50 && (
                  <span class="Tab_covers__cvYeI">
                    <img
                      class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG Tab_image__Hen3_"
                      alt=""
                      loading="eager"
                      srcSet={`${cover50}, ${cover100} 2x`}
                      src={cover50}
                    />
                  </span>
                )}
                <span class="Tab_description__p1fTO">
                  <div
                    title={label}
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI tk7ahHRDYXJMMB879KUA Vi7Rd0SZWqD17F0872TB Tab_title__hAYZk"
                    style={{ WebkitLineClamp: 1 }}
                  >
                    {label}
                  </div>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div class="oSPcFawW7MIQ9ZTANH9N" role="tabpanel">
        <ol
          ref={listRef}
          class="IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-instyle-carousel"
          onScroll={updateBounds}
        >
          {items.map((item, idx) => (
            <InStyleAlbumCard
              key={`${String(activeTab.id)}-${item.album?.id ?? idx}`}
              item={item}
            />
          ))}
        </ol>
      </div>
    </section>
  );
}
