import {
  buildYmAlbumUrl,
  buildYmArtistUrl,
  isAlbumCurrentlyPlaying,
  isTrailerCurrentlyPlaying,
  playAlbumContext,
  playAlbumTrailer,
  playerSnapshot,
  spaNavigate,
  toggleCurrentPlayback,
} from '@bym/ym-bridge';
import type { JSX } from 'preact';
import {
  bumpVibeSyncTick,
  formatRuDayMonth,
  formatYandexImg,
  hexToRgb,
  rgbToHsl,
  vibeSyncTickSignal,
} from '../state.ts';
import type { NewReleaseEntry } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';
import { SpriteIcon } from '../ui/SpriteIcon.tsx';

export interface ReleaseCardsSectionProps {
  title: string;
  href: string;
  testId: string;
  mode: 'new_releases' | 'albums_month';
  releases: NewReleaseEntry[];
}

export function ReleaseCardsSection({
  title,
  href,
  testId,
  mode,
  releases,
}: ReleaseCardsSectionProps) {
  void playerSnapshot.value;
  void vibeSyncTickSignal.value;

  const { listRef, atStart, atEnd, updateBounds, scrollByOne } = useCarouselScroll([
    releases.length,
  ]);

  if (!releases || releases.length === 0) return null;

  const isAlbumsMonth = mode === 'albums_month';
  const headingId = isAlbumsMonth ? '_r_albums_month_' : '_r_new_releases_';
  const sectionClass = isAlbumsMonth
    ? 'NewReleases_root__4ONiw ym-vibe-feed-section ym-albums-month-section'
    : 'NewReleases_root__4ONiw ym-vibe-feed-section';
  const carouselClass = isAlbumsMonth
    ? 'IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-albums-month-carousel'
    : 'IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-releases-carousel';

  return (
    <section
      class={sectionClass}
      data-intersection-property-id={isAlbumsMonth ? 'ALL_albums_of_the_month' : 'NEWRELEASES'}
      data-test-id={testId}
    >
      <SectionBlockHeader
        title={title}
        headingId={headingId}
        href={href}
        controlsClassName="NewReleases_controls__zlJZF"
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol ref={listRef} class={carouselClass} aria-labelledby={headingId} onScroll={updateBounds}>
        {releases.map((rel, idx) => {
          const album = rel.album ?? {};
          const artists =
            Array.isArray(rel.artists) && rel.artists.length > 0
              ? rel.artists
              : Array.isArray(album.artists) && album.artists.length > 0
                ? album.artists
                : [{ name: 'Артист', id: '' }];
          const primaryArtist = artists[0] ?? { name: 'Артист', id: '' };
          const primaryArtistName = primaryArtist.name || 'Артист';

          const artistCoverUri = isAlbumsMonth
            ? rel.cover?.uri || primaryArtist.cover?.uri || album.cover?.uri || album.coverUri
            : primaryArtist.cover?.uri || rel.cover?.uri || album.cover?.uri || album.coverUri;
          const artistCover300 = formatYandexImg(artistCoverUri, '300x300');
          const artistCover600 = formatYandexImg(artistCoverUri, '600x600');

          const albumCoverUri = album.cover?.uri || album.coverUri || rel.cover?.uri;
          const albumCover100 = formatYandexImg(albumCoverUri, '100x100');
          const albumCover200 = formatYandexImg(albumCoverUri, '200x200');

          const releaseColor = album.cover?.color || rel.color || rel.cover?.color || '#201c1d';
          const rgb = hexToRgb(releaseColor);
          const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
          const coverColor = `hsl(${hsl.h}, ${hsl.s}%, 20%)`;
          const fadeBg = `linear-gradient(180.14deg, rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0) 30.88%, rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.4) 70.8%, rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.9) 80.88%)`;

          const rawType = String(album.type || album.albumType || 'single').toLowerCase();
          const albumTypeStr = isAlbumsMonth
            ? 'альбом'
            : rawType === 'single'
              ? 'сингл'
              : rawType === 'podcast'
                ? 'подкаст'
                : 'альбом';
          const dateStr = formatRuDayMonth(rel.releaseDate || album.releaseDate);

          const isExplicit = Boolean(
            album.contentWarning === 'explicit' ||
              album.explicit ||
              rel.explicit ||
              album.contentRestrictions?.explicit,
          );
          const hasTrailer = Boolean(rel.trailer || album.trailer || album.hasTrailer);

          const albumId = album.id ? String(album.id) : '';
          const albumTitle = album.title || '';
          const ariaLabelAlbum = `${albumTypeStr.charAt(0).toUpperCase() + albumTypeStr.slice(1)} ${albumTitle}`;
          const albumUrl = albumId ? buildYmAlbumUrl(albumId) : href;
          const primaryArtistUrl = primaryArtist.id ? buildYmArtistUrl(primaryArtist.id) : href;

          const playStatus = albumId
            ? isAlbumCurrentlyPlaying(albumId)
            : { isMatch: false, isPlaying: false };
          const trailerPlaying = albumId ? isTrailerCurrentlyPlaying(albumId) : false;

          const cardStyle = {
            '--new-release-cover-color': coverColor,
            '--new-release-color': releaseColor,
          } as JSX.CSSProperties;

          return (
            <li
              key={`${mode}-${albumId || idx}`}
              class={`VJ9IexhAEuYSCyGiMfN4 NewReleases_item__Gv0iR NewReleases_important__qkt9x ${
                playStatus.isPlaying ? 'is-playing' : ''
              }`.trim()}
            >
              <div
                class={`NewRelease_root__W0T4a ${playStatus.isPlaying ? 'is-playing' : ''}`.trim()}
              >
                <div class="NewRelease_cover__EVFNR">
                  <div class="qaIScXjx1qyXuaIHXQIo QIWoHHDozGGG5w2JYImt ZcpulvHgF_wsgzB8Hye9 gtfPudKIIbfkwmuOBzwI NewRelease_coverImage__9x6Uk">
                    {artistCover300 && (
                      <img
                        class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG NewRelease_image__Vw6_k"
                        alt={primaryArtistName}
                        loading="eager"
                        aria-hidden="true"
                        data-test-id="ENTITY_COVER_IMAGE"
                        srcSet={`${artistCover300}, ${artistCover600 || artistCover300} 2x`}
                        src={artistCover300}
                      />
                    )}
                    <div class="NewRelease_fade__rVE0_" style={{ background: fadeBg }} />
                  </div>
                  <a
                    target="_self"
                    class="buOTZq_TKQOVyjMLrXvB NewRelease_fade__rVE0_"
                    aria-label={primaryArtistName}
                    href={primaryArtistUrl}
                    onClick={(e) => spaNavigate(primaryArtistUrl, e)}
                  >
                    <span class="eaYyesBmJL_NbkgoYR1c">{primaryArtistName}</span>
                  </a>
                  <div
                    class="SeparatedArtists_root_variant_breakWord__1sziE SeparatedArtists_root_clamp__SyvjM NewRelease_artists__wGTaP"
                    style={{ WebkitLineClamp: 2 }}
                  >
                    {artists.map((a, aIdx) => {
                      const artistHref = a.id ? buildYmArtistUrl(a.id) : primaryArtistUrl;
                      return (
                        <span key={`${a.id ?? aIdx}-${a.name ?? ''}`}>
                          {aIdx > 0 && ', '}
                          <a
                            target="_self"
                            class="buOTZq_TKQOVyjMLrXvB NewRelease_artistLink__CO3Zn"
                            aria-label={`Артист ${a.name || ''}`}
                            data-test-id="SEPARATED_ARTIST_TITLE"
                            href={artistHref}
                            onClick={(e) => spaNavigate(artistHref, e)}
                          >
                            <span class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR NewRelease_artistCaption__1F8A9">
                              {a.name || ''}
                            </span>
                          </a>
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div
                  class="qaIScXjx1qyXuaIHXQIo NFJAa_h_EAjwQVY7bU5J ZcpulvHgF_wsgzB8Hye9 NewReleaseCard_root__IY5m_ NewRelease_card__yn06x"
                  data-test-id="NEW_RELEASE_CARD"
                  style={cardStyle}
                >
                  <a
                    target="_self"
                    class="buOTZq_TKQOVyjMLrXvB NewReleaseCard_paperLink__NN_8o"
                    aria-label={ariaLabelAlbum}
                    href={albumUrl}
                    onClick={(e) => spaNavigate(albumUrl, e)}
                  >
                    <span class="eaYyesBmJL_NbkgoYR1c">{ariaLabelAlbum}</span>
                  </a>
                  {albumCover100 && (
                    <img
                      class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG NewReleaseCard_image__oxm2S"
                      alt={`Альбом ${albumTitle}`}
                      loading="eager"
                      data-test-id="ENTITY_COVER_IMAGE"
                      srcSet={`${albumCover100}, ${albumCover200 || albumCover100} 2x`}
                      src={albumCover100}
                    />
                  )}
                  <div class="NewReleaseCard_info__rcfoY">
                    <div
                      title={albumTitle}
                      class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR NewReleaseCard_title__N5soS"
                      aria-label={ariaLabelAlbum}
                      data-test-id="NEW_RELEASE_CARD_TITLE"
                      style={{ WebkitLineClamp: 2 }}
                    >
                      {albumTitle}
                    </div>
                    <div
                      class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI mxSPe5xpZnie9gpIqacd _3_Mxw7Si7j2g4kWjlpR NewReleaseCard_description__Daz5q"
                      data-test-id="NEW_RELEASE_CARD_DESCRIPTION"
                      style={{ WebkitLineClamp: 1 }}
                    >
                      <span class="_MWOVuZRvUQdXKTMcOPx Ai2iRN9elHpk_u5splD6 _3_Mxw7Si7j2g4kWjlpR NewRelease_descriptionContainer__g56GG">
                        <span class="_MWOVuZRvUQdXKTMcOPx Ai2iRN9elHpk_u5splD6 _3_Mxw7Si7j2g4kWjlpR">
                          {albumTypeStr}
                        </span>
                        {dateStr && (
                          <>
                            <span class="_MWOVuZRvUQdXKTMcOPx Ai2iRN9elHpk_u5splD6 _3_Mxw7Si7j2g4kWjlpR">
                              {' • '}
                            </span>
                            <span class="_MWOVuZRvUQdXKTMcOPx Ai2iRN9elHpk_u5splD6 _3_Mxw7Si7j2g4kWjlpR">
                              {dateStr}
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                  <div class="NewReleaseCard_container__XvwZC">
                    {isExplicit && (
                      <span class="NewReleaseCard_explicitMarkContainer__QHRoH">
                        <SpriteIcon
                          name="exclamation_xxxs"
                          className="ExplicitMarkIcon_explicitMark__0BPeQ NewReleaseCard_explicitMark__isgxE Rkdd2vKC_3xa1eUdRdHP"
                          ariaLabel="Возрастное ограничение 18+"
                        />
                      </span>
                    )}

                    {hasTrailer && albumId && (
                      <button
                        class="cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY NewRelease_trailerButton__OYAW6"
                        type="button"
                        aria-label={trailerPlaying ? 'Пауза трейлера' : 'Запустить трейлер'}
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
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
                            name={trailerPlaying ? 'pause_xs' : 'trailer_xs'}
                            className="J9wTKytjOWG73QMoN5WP UwnL5AJBMMAp6NwMDdZk"
                          />
                        </span>
                      </button>
                    )}

                    <button
                      class="cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY NewReleaseCard_button__WPk82 ym-vibe-release-play-btn"
                      type="button"
                      aria-label={playStatus.isPlaying ? 'Пауза' : 'Воспроизведение'}
                      data-test-id="PLAY_BUTTON"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        if (!albumId) {
                          spaNavigate(albumUrl);
                          return;
                        }
                        if (playStatus.isMatch) {
                          toggleCurrentPlayback();
                          bumpVibeSyncTick();
                          return;
                        }
                        void playAlbumContext(albumId).then((played) => {
                          if (!played) spaNavigate(albumUrl);
                          bumpVibeSyncTick();
                          window.setTimeout(bumpVibeSyncTick, 300);
                        });
                      }}
                    >
                      <span class="JjlbHZ4FaP9EAcR_1DxF">
                        <SpriteIcon
                          name={playStatus.isPlaying ? 'pause_filled_m' : 'play_filled_m'}
                          className="J9wTKytjOWG73QMoN5WP o_v2ds2BaqtzAsRuCVjw"
                        />
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
