import { buildYmTagUrl, normalizeInternalYmPath, spaNavigate } from '@bym/ym-bridge';
import type { JSX } from 'preact';
import { formatYandexImg } from '../state.ts';
import type { MixMusicItem } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';

function normalizeMixLink(item: MixMusicItem): string {
  if (item.weblink) {
    return normalizeInternalYmPath(item.weblink) ?? item.weblink;
  }
  return buildYmTagUrl(item.id);
}

export function MixesMusicSection({ items }: { items: MixMusicItem[] }) {
  const validItems = items.filter((it) => it && (it.title || it.covers || it.weblink));
  const { listRef, atStart, atEnd, updateBounds, scrollByOne } = useCarouselScroll([
    validItems.length,
  ]);

  if (validItems.length === 0) return null;

  return (
    <section
      class="CarouselBlock_root__aeOla ym-vibe-feed-section ym-mixes-music-section"
      data-intersection-property-id="mixes_music"
    >
      <SectionBlockHeader
        title="Подборки музыки"
        headingId="_r_1nc_"
        href="/entities/mixes-music/mixes_music"
        controlsClassName="CarouselBlock_controls__vsHCR"
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol
        ref={listRef}
        class="IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-mixes-carousel"
        aria-labelledby="_r_1nc_"
        onScroll={updateBounds}
      >
        {validItems.map((item, idx) => {
          const title = item.title || 'Подборка';
          const weblink = normalizeMixLink(item);
          const primaryCover = item.covers?.[0];
          const coverUri = primaryCover?.uri || item.cover?.uri || '';
          const color = primaryCover?.color || item.color || '';

          const img100 = coverUri ? formatYandexImg(coverUri, '100x100') : '';
          const img200 = coverUri ? formatYandexImg(coverUri, '200x200') : '';

          const rootStyle = color
            ? ({ '--subcover-background-color': color } as JSX.CSSProperties)
            : undefined;

          return (
            <li
              key={`mix-${item.id ?? idx}-${title}`}
              class="VJ9IexhAEuYSCyGiMfN4 CarouselBlock_item__DatZ2 CarouselBlock_important__AARmP MixesMusic_item__9QVmW"
            >
              <a
                target="_self"
                class="buOTZq_TKQOVyjMLrXvB MixesGridMixCard_link__D3_S6 MixesMusic_item__9QVmW"
                href={weblink}
                onClick={(e) => spaNavigate(weblink, e)}
              >
                <div
                  class="qaIScXjx1qyXuaIHXQIo emVxQKB1wJc9FwuIBG8o ZcpulvHgF_wsgzB8Hye9 MixesGridMixCard_root__HHE7z"
                  style={rootStyle}
                >
                  <div class="MixesGridMixCard_plate__ONH3P">
                    <div class="MixesGridMixCard_subcover__z5sBj" />
                    {img100 && (
                      <img
                        class="qQ7GQU14EkggPBC6jdeS qq6y6t3GDqWHbY9QpSrd MixesGridMixCard_cover__Ra3ic"
                        alt=""
                        loading="eager"
                        srcSet={`${img100}, ${img200 || img100} 2x`}
                        src={img100}
                      />
                    )}
                  </div>
                  <div class="MixesGridMixCard_header__t24VH">
                    <h3
                      title={title}
                      class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 SehSa7OyRpC2nzYTVb2Q Vi7Rd0SZWqD17F0872TB MixesGridMixCard_title__fKTCy"
                      style={{ WebkitLineClamp: 2 }}
                    >
                      {title}
                    </h3>
                  </div>
                </div>
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
