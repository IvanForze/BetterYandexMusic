import { buildYmConcertUrl, spaNavigate } from '@bym/ym-bridge';
import type { JSX } from 'preact';
import { formatYandexImg, hexToRgb, rgbToHsl } from '../state.ts';
import type { ConcertEntry } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';

const MONTHS_SHORT_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

const DAYS_SHORT_RU = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'] as const;

const MONTHS_FULL_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

const DATE_BG_IMG_100 =
  'https://avatars.mds.yandex.net/get-music-misc/28052/img.69aab8c335547735b2df1c54/100x100';
const DATE_BG_IMG_200 =
  'https://avatars.mds.yandex.net/get-music-misc/28052/img.69aab8c335547735b2df1c54/200x200';

function parseConcertDate(datetime: string | undefined): {
  month: string;
  day: string;
  weekday: string;
  ariaDateLabel: string;
} {
  if (datetime) {
    const d = new Date(datetime);
    if (!Number.isNaN(d.getTime())) {
      const month = MONTHS_SHORT_RU[d.getMonth()] ?? 'ноя';
      const day = String(d.getDate());
      const weekday = DAYS_SHORT_RU[d.getDay()] ?? 'пт';
      const fullMonth = MONTHS_FULL_RU[d.getMonth()] ?? '';
      return {
        month,
        day,
        weekday,
        ariaDateLabel: `${day} ${fullMonth} ${d.getFullYear()} г.`,
      };
    }
  }
  return { month: 'ноя', day: '01', weekday: 'пт', ariaDateLabel: 'Концерт' };
}

export function ConcertsSection({ concerts }: { concerts: ConcertEntry[] }) {
  const { listRef, atStart, atEnd, updateBounds, scrollByOne } = useCarouselScroll([
    concerts.length,
  ]);

  if (!concerts || concerts.length === 0) return null;

  return (
    <section
      class="Concerts_root__12jay Concerts_root_withNewConcertCards__42M3w ym-vibe-feed-section ym-concerts-section"
      data-intersection-property-id="concerts_personal"
      data-test-id="CONCERTS_PERSONAL"
    >
      <SectionBlockHeader
        title="Концерты для вас"
        headingId="_r_concerts_heading_"
        controlsClassName="Concerts_controls__n4qr8"
        onTitleClick={(e) => spaNavigate('/concerts', e)}
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol
        ref={listRef}
        class="IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-concerts-carousel"
        aria-labelledby="_r_concerts_heading_"
        onScroll={updateBounds}
      >
        {concerts.map((c, idx) => {
          const date = parseConcertDate(c.datetime);
          const posterUrl = c.cover?.uri ? formatYandexImg(c.cover.uri, '960x690_noncrop') : '';

          let colorHsl = 'hsl(200, 1.5%, 39.8%)';
          if (c.cover?.color) {
            const rgb = hexToRgb(c.cover.color);
            const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
            colorHsl = `hsl(${Math.round(hsl.h)}, ${hsl.s}%, ${hsl.l}%)`;
          }

          const concertTitle = c.concertTitle || 'Концерт';
          const city = c.city || 'Москва';
          const rating = c.contentRating || '16+';
          const concertId = c.id || c.concertId || c.uuid;
          const concertUrl = buildYmConcertUrl(concertId);

          const imageStyle = {
            '--concert-image-date-background': colorHsl,
          } as JSX.CSSProperties;

          return (
            <li
              key={`${String(concertId ?? idx)}`}
              class="VJ9IexhAEuYSCyGiMfN4 Concerts_item__jetvg Concerts_important__rvXs6"
            >
              <a
                class="ConcertCardWithImage_root__NHF59"
                href={concertUrl}
                data-test-id="CONCERT_CARD"
                onClick={(e) => spaNavigate(concertUrl, e)}
              >
                <div class="_MWOVuZRvUQdXKTMcOPx Ai2iRN9elHpk_u5splD6 _3_Mxw7Si7j2g4kWjlpR eaYyesBmJL_NbkgoYR1c">
                  Концерт
                </div>
                <div class="ConcertCardWithImage_cover__3V2fk">
                  <div
                    class="ConcertImage_root__gZpOa ConcertImage_root_withMask__1ayfK"
                    style={imageStyle}
                  >
                    {posterUrl && (
                      <img
                        class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG ConcertImage_image__xtZCZ"
                        alt=""
                        loading="eager"
                        aria-hidden="true"
                        data-test-id="CONCERT_CARD_IMAGE"
                        srcSet={`${posterUrl}, ${posterUrl} 2x`}
                        src={posterUrl}
                      />
                    )}
                    <div class="ConcertImage_date__aH1IR ConcertImage_date_withEventType__QRb1o">
                      <img
                        class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG ConcertImage_dateBackground__GAONC"
                        alt=""
                        loading="eager"
                        aria-hidden="true"
                        srcSet={`${DATE_BG_IMG_100}, ${DATE_BG_IMG_200} 2x`}
                        src={DATE_BG_IMG_100}
                      />
                      <div
                        class="ConcertDate_root__xnVG1"
                        aria-label={date.ariaDateLabel}
                        data-test-id="CONCERT_DATE"
                      >
                        <div
                          class="_MWOVuZRvUQdXKTMcOPx SehSa7OyRpC2nzYTVb2Q Vi7Rd0SZWqD17F0872TB ConcertDate_month__ti5Na ConcertImage_month_withEventType__Thry7"
                          data-test-id="CONCERT_DATE_MONTH"
                        >
                          {date.month}
                        </div>
                        <div
                          class="_MWOVuZRvUQdXKTMcOPx Ai2iRN9elHpk_u5splD6 _3_Mxw7Si7j2g4kWjlpR ConcertDate_day__YibpP ConcertImage_day_withEventType__GI5B9"
                          data-test-id="CONCERT_DATE_DAY"
                        >
                          {date.day}
                        </div>
                        <div
                          class="_MWOVuZRvUQdXKTMcOPx SehSa7OyRpC2nzYTVb2Q Vi7Rd0SZWqD17F0872TB ConcertDate_weekday__fBZXo ConcertImage_weekday_withEventType__v4vMZ"
                          data-test-id="CONCERT_DATE_WEEKDAY"
                        >
                          {date.weekday}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="ConcertMeta_root__CkKU3">
                  <div
                    title={concertTitle}
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI V3WU123oO65AxsprotU9 _3_Mxw7Si7j2g4kWjlpR ConcertMeta_city__ngDq2"
                    data-test-id="CONCERT_CARD_TITLE"
                    style={{ WebkitLineClamp: 1 }}
                  >
                    {concertTitle}
                  </div>
                  <div class="ConcertMeta_info__czKlU">
                    <span
                      class="_MWOVuZRvUQdXKTMcOPx g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR"
                      data-test-id="CONCERT_CARD_EVENT_KIND"
                    >
                      Концерт
                    </span>
                    <span
                      class="_MWOVuZRvUQdXKTMcOPx g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR"
                      aria-hidden="true"
                    >
                      •
                    </span>
                    <span
                      class="_MWOVuZRvUQdXKTMcOPx g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR"
                      data-test-id="CONCERT_CARD_CONTENT_RATING"
                    >
                      {rating}
                    </span>
                  </div>
                  <span
                    title={city}
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR"
                    data-test-id="CONCERT_CARD_LOCATION"
                    style={{ WebkitLineClamp: 1 }}
                  >
                    {city}
                  </span>
                </div>
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
