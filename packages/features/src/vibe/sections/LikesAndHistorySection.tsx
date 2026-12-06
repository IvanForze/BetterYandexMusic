import { buildYmPlaylistUrl, normalizeInternalYmPath, spaNavigate } from '@bym/ym-bridge';
import { formatYandexImg } from '../state.ts';
import type { LikesAndHistoryData, YandexCover } from '../types.ts';
import { SpriteIcon } from '../ui/SpriteIcon.tsx';

const FALLBACK_FAV_COVER =
  'https://avatars.yandex.net/get-music-user-playlist/11418140/favorit-playlist-cover.bb48fdb9b9f4/80x80';

function extractCoverUri(entry: YandexCover | string | undefined): string {
  if (!entry) return '';
  return typeof entry === 'string' ? entry : (entry.uri ?? '');
}

function renderCoversStrip(covers: Array<YandexCover | string> | undefined, keyPrefix: string) {
  const list = Array.isArray(covers) ? covers.slice(0, 2) : [];
  if (list.length === 0) return null;

  return (
    <div class="LikesAndHistoryItem_covers__9k_yw">
      {list.map((entry, idx) => {
        const uri = extractCoverUri(entry);
        if (!uri) return null;
        const img80 = formatYandexImg(uri, '80x80');
        const img200 = formatYandexImg(uri, '200x200');
        return (
          <div
            key={`${keyPrefix}-${idx}-${uri}`}
            class="qaIScXjx1qyXuaIHXQIo wdE2qVRIlWUesuBfzCis ZcpulvHgF_wsgzB8Hye9 LikesAndHistoryItem_coverContainer__fwXXJ"
            data-test-id="LIKES_HISTORY_COVERS"
          >
            <img
              class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG LikesAndHistoryItem_cover__QlRhz"
              alt=""
              loading="eager"
              srcSet={`${img80}, ${img200} 2x`}
              src={img80}
            />
          </div>
        );
      })}
    </div>
  );
}

export function LikesAndHistorySection({ data }: { data: LikesAndHistoryData | null }) {
  if (!data) return null;

  const fav = data.favorites ?? {};
  const hist = data.history ?? {};

  const favLink =
    (fav.url ? normalizeInternalYmPath(fav.url) : null) || buildYmPlaylistUrl(fav.playlistUuid);
  const histLink = hist.url || '/music-history';

  const favCountText = fav.count ? `${fav.count} треков` : 'Мне нравится';
  const histSubElements =
    Array.isArray(hist.subtitleElements) && hist.subtitleElements.length > 0
      ? hist.subtitleElements.slice(0, 3).join(', ')
      : 'Недавно прослушано';

  const favCoverRaw = fav.cover?.uri;
  const favCoverUrl = favCoverRaw ? formatYandexImg(favCoverRaw, '80x80') : FALLBACK_FAV_COVER;
  const favCover2x = favCoverRaw ? formatYandexImg(favCoverRaw, '200x200') : favCoverUrl;

  return (
    <section class="LikesAndHistory_root__KCuz_">
      <ol class="IZnFMW4gXBshJODnvB1P LikesAndHistory_carousel__579RD">
        <li class="VJ9IexhAEuYSCyGiMfN4 LikesAndHistory_carouselItem__Yq5Xw">
          <div class="LikesAndHistoryItem_root__oI1gk" data-test-id="LIKES_BLOCK">
            <a
              target="_self"
              class="buOTZq_TKQOVyjMLrXvB LikesAndHistoryItem_link__snTl_"
              href={favLink}
              id="ym-card-fav"
              onClick={(e) => spaNavigate(favLink, e)}
            >
              <div class="LikesAndHistoryItem_start__wdtiV">
                <div class="qaIScXjx1qyXuaIHXQIo emVxQKB1wJc9FwuIBG8o ZcpulvHgF_wsgzB8Hye9 LikesAndHistory_favoritesCoverContainer__UUIDf">
                  <img
                    class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG LikesAndHistory_favoritesCover__Nt7Gm"
                    alt="Мне нравится"
                    loading="eager"
                    srcSet={`${favCoverUrl}, ${favCover2x} 2x`}
                    src={favCoverUrl}
                  />
                </div>
                <div class="LikesAndHistoryItem_textContainer__yGdOu">
                  <h2
                    class="_MWOVuZRvUQdXKTMcOPx Ctk8dbecq31Qh7isOJPQ nSU6fV9y80WrZEfafvww LikesAndHistoryItem_title__hdi2H"
                    data-test-id="LIKES_HISTORY_TITLE"
                  >
                    Мне нравится
                    <SpriteIcon
                      name="arrowRight_xs"
                      className="LikesAndHistoryItem_titleIcon__2D_yS UwnL5AJBMMAp6NwMDdZk"
                    />
                  </h2>
                  <div
                    title={favCountText}
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR LikesAndHistoryItem_subtitle__ghuKi"
                    data-test-id="LIKES_HISTORY_SUBTITLE"
                    style={{ WebkitLineClamp: 1 }}
                  >
                    {favCountText}
                  </div>
                </div>
              </div>
              {renderCoversStrip(fav.trackCovers, 'fav')}
            </a>
          </div>
        </li>

        <li class="VJ9IexhAEuYSCyGiMfN4 LikesAndHistory_carouselItem__Yq5Xw">
          <div class="LikesAndHistoryItem_root__oI1gk" data-test-id="HISTORY_BLOCK">
            <a
              target="_self"
              class="buOTZq_TKQOVyjMLrXvB LikesAndHistoryItem_link__snTl_"
              href={histLink}
              id="ym-card-hist"
              onClick={(e) => spaNavigate(histLink, e)}
            >
              <div class="LikesAndHistoryItem_start__wdtiV">
                <div class="qaIScXjx1qyXuaIHXQIo emVxQKB1wJc9FwuIBG8o ZcpulvHgF_wsgzB8Hye9 LikesAndHistory_historyIconContainer__KPPbS">
                  <SpriteIcon
                    name="history_m"
                    className="LikesAndHistory_historyIcon__2FAMu o_v2ds2BaqtzAsRuCVjw"
                  />
                </div>
                <div class="LikesAndHistoryItem_textContainer__yGdOu">
                  <h2
                    class="_MWOVuZRvUQdXKTMcOPx Ctk8dbecq31Qh7isOJPQ nSU6fV9y80WrZEfafvww LikesAndHistoryItem_title__hdi2H"
                    data-test-id="LIKES_HISTORY_TITLE"
                  >
                    История
                    <SpriteIcon
                      name="arrowRight_xs"
                      className="LikesAndHistoryItem_titleIcon__2D_yS UwnL5AJBMMAp6NwMDdZk"
                    />
                  </h2>
                  <div
                    title={histSubElements}
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR LikesAndHistoryItem_subtitle__ghuKi"
                    data-test-id="LIKES_HISTORY_SUBTITLE"
                    style={{ WebkitLineClamp: 1 }}
                  >
                    {histSubElements}
                  </div>
                </div>
              </div>
              {renderCoversStrip(hist.trackCovers, 'hist')}
            </a>
          </div>
        </li>
      </ol>
    </section>
  );
}
