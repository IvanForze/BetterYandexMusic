import type { PlatformBridge } from '@bym/platform';
import { spaNavigate } from '@bym/ym-bridge';
import { useEffect, useRef } from 'preact/hooks';
import { EDITORIAL_TRENDS_SECTIONS } from '../feed-api.ts';
import { ChartSection } from '../sections/ChartSection.tsx';
import { ConcertsSection } from '../sections/ConcertsSection.tsx';
import { EditorialSection } from '../sections/EditorialSection.tsx';
import { InStyleSection } from '../sections/InStyleSection.tsx';
import { LikesAndHistorySection } from '../sections/LikesAndHistorySection.tsx';
import { MixesMusicSection } from '../sections/MixesMusicSection.tsx';
import { PremiereSection } from '../sections/PremiereSection.tsx';
import { ReleaseCardsSection } from '../sections/ReleaseCardsSection.tsx';
import { WaveCardsSection } from '../sections/WaveCardsSection.tsx';
import {
  activeAiCategorySignal,
  activeLandingTabSignal,
  activeWavesCategorySignal,
  formatYandexImg,
  landingFeedDataSignal,
} from '../state.ts';
import type { LandingFeedData, YandexCover } from '../types.ts';

function extractCoverUri(entry: YandexCover | string | undefined): string {
  if (!entry) return '';
  return typeof entry === 'string' ? entry : (entry.uri ?? '');
}

function LandingTabsHeader({ data }: { data: LandingFeedData }) {
  const activeTab = activeLandingTabSignal.value;
  const isForYou = activeTab === 'for_you';
  const isTrends = activeTab === 'trends';

  const favTracks = data.likesHistory?.favorites?.trackCovers ?? [];
  const histArtists = data.likesHistory?.history?.subtitleElements ?? [];
  const forYouSub = `${histArtists[0] || 'Для вас'}, ${histArtists[1] || 'подборка'}`;
  const forYouImg1 = formatYandexImg(extractCoverUri(favTracks[0]), '50x50');
  const forYouImg2 = formatYandexImg(extractCoverUri(favTracks[1]), '50x50');

  const am0 = data.albumsMonth[0];
  const am1 = data.albumsMonth[1];
  const trendsArtist0 = am0?.artists?.[0]?.name || 'Женя Трофимов';
  const trendsArtist1 = am1?.artists?.[0]?.name || 'КлоуКома';
  const trendsSub = `${trendsArtist0}, ${trendsArtist1}`;

  const trendsImgRaw1 =
    am0?.cover?.uri || am0?.artists?.[0]?.cover?.uri || data.newReleases[0]?.cover?.uri;
  const trendsImgRaw2 =
    am1?.cover?.uri || am1?.artists?.[0]?.cover?.uri || data.newReleases[1]?.cover?.uri;
  const trendsImg1 = formatYandexImg(trendsImgRaw1, '50x50');
  const trendsImg2 = formatYandexImg(trendsImgRaw2, '50x50');

  return (
    <header class="Skeleton_header__Ir5f4 ym-landing-tabs-header">
      <ol
        class="TjoCDDIf5PrIGU4w8G6Z TabCarousel_root__8DoRy Skeleton_tabCarousel__E2kLf"
        role="tablist"
      >
        <li class="d50IqTKJZhJIMd5aTqAn">
          <button
            class={`cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 qU2apWBO1yyEK0lZ3lPO Yqh9GVOagMQpvymD877t ${
              isForYou ? 'cBxrIXbcPeS3kSzdJdhS' : ''
            } Tab_root__LUukY Tab_tab_size_m__c7tVg Skeleton_tab__Jn6By`}
            type="button"
            role="tab"
            id="_r_b2d_-0-tab"
            aria-selected={isForYou}
            aria-label="Для вас"
            tabIndex={isForYou ? 0 : -1}
            onClick={(e) => {
              e.preventDefault();
              activeLandingTabSignal.value = 'for_you';
            }}
          >
            <span class="Tab_covers__cvYeI">
              {forYouImg1 && (
                <img
                  class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG Tab_image__Hen3_"
                  alt=""
                  loading="eager"
                  srcSet={`${forYouImg1}, ${forYouImg1.replace('50x50', '100x100')} 2x`}
                  src={forYouImg1}
                />
              )}
              {forYouImg2 && (
                <img
                  class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG Tab_image__Hen3_"
                  alt=""
                  loading="eager"
                  srcSet={`${forYouImg2}, ${forYouImg2.replace('50x50', '100x100')} 2x`}
                  src={forYouImg2}
                />
              )}
            </span>
            <span class="Tab_description__p1fTO">
              <div
                title="Для вас"
                class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI tk7ahHRDYXJMMB879KUA Vi7Rd0SZWqD17F0872TB Tab_title__hAYZk"
                style={{ WebkitLineClamp: 1 }}
              >
                Для вас
              </div>
              <div
                title={forYouSub}
                class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI _oBLf5gprWsKjCw4Ce58 _3_Mxw7Si7j2g4kWjlpR Tab_subtitle__fLp9S"
                style={{ WebkitLineClamp: 1 }}
              >
                {forYouSub}
              </div>
            </span>
          </button>
        </li>

        <li class="d50IqTKJZhJIMd5aTqAn">
          <button
            class={`cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 qU2apWBO1yyEK0lZ3lPO Yqh9GVOagMQpvymD877t ${
              isTrends ? 'cBxrIXbcPeS3kSzdJdhS' : ''
            } Tab_root__LUukY Tab_tab_size_m__c7tVg Skeleton_tab__Jn6By`}
            type="button"
            role="tab"
            id="_r_b2d_-1-tab"
            aria-selected={isTrends}
            aria-label="Тренды"
            tabIndex={isTrends ? 0 : -1}
            onClick={(e) => {
              e.preventDefault();
              activeLandingTabSignal.value = 'trends';
            }}
          >
            <span class="Tab_covers__cvYeI">
              {trendsImg1 && (
                <img
                  class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG Tab_image__Hen3_"
                  alt=""
                  loading="eager"
                  srcSet={`${trendsImg1}, ${trendsImg1.replace('50x50', '100x100')} 2x`}
                  src={trendsImg1}
                />
              )}
              {trendsImg2 && (
                <img
                  class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG Tab_image__Hen3_"
                  alt=""
                  loading="eager"
                  srcSet={`${trendsImg2}, ${trendsImg2.replace('50x50', '100x100')} 2x`}
                  src={trendsImg2}
                />
              )}
            </span>
            <span class="Tab_description__p1fTO">
              <div
                title="Тренды"
                class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI tk7ahHRDYXJMMB879KUA Vi7Rd0SZWqD17F0872TB Tab_title__hAYZk"
                style={{ WebkitLineClamp: 1 }}
              >
                Тренды
              </div>
              <div
                title={trendsSub}
                class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI _oBLf5gprWsKjCw4Ce58 _3_Mxw7Si7j2g4kWjlpR Tab_subtitle__fLp9S"
                style={{ WebkitLineClamp: 1 }}
              >
                {trendsSub}
              </div>
            </span>
          </button>
        </li>
      </ol>
    </header>
  );
}

export function VibeLandingFeed({ platform }: { platform: PlatformBridge }) {
  const data = landingFeedDataSignal.value;
  const activeTab = activeLandingTabSignal.value;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const hasData = Boolean(data.timestamp);

  // Guard all anchor clicks inside the feed so Electron never drops out of SPA router
  useEffect(() => {
    if (!hasData) return;
    const root = wrapperRef.current;
    if (!root) return;
    const onFallbackClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const link = target?.closest('a');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      // Individual click handlers already call spaNavigate, but guard any fallback anchors
      if (!e.defaultPrevented) {
        e.preventDefault();
        e.stopPropagation();
        spaNavigate(href, e);
      }
    };
    root.addEventListener('click', onFallbackClick);
    return () => root.removeEventListener('click', onFallbackClick);
  }, [hasData]);

  if (!hasData) return null;

  return (
    <div ref={wrapperRef} style={{ display: 'contents' }}>
      <LandingTabsHeader data={data} />

      {activeTab === 'for_you' ? (
        <>
          <LikesAndHistorySection data={data.likesHistory} />
          <WaveCardsSection
            variant="ai"
            title="Свели в AI-сет"
            groups={data.mixesWaves}
            activeCategorySignal={activeAiCategorySignal}
          />
          <ReleaseCardsSection
            title="Новые релизы"
            href="/entities/new-releases/NEWRELEASES"
            testId="NEW_RELEASES"
            mode="new_releases"
            releases={data.newReleases}
          />
          <WaveCardsSection
            variant="waves"
            title="Больше открытий"
            testId="WAVES"
            groups={data.waves}
            activeCategorySignal={activeWavesCategorySignal}
          />
          <InStyleSection tabs={data.inStyle} />
          <ConcertsSection concerts={data.concerts} />
          <PremiereSection data={data.premiere} platform={platform} />
        </>
      ) : (
        <>
          <MixesMusicSection items={data.mixesMusic} />
          <ReleaseCardsSection
            title="Альбомы месяца"
            href="/entities/editorial-new-releases/ALL_albums_of_the_month"
            testId="EDITORIAL_NEW_RELEASES"
            mode="albums_month"
            releases={data.albumsMonth}
          />
          <ChartSection entries={data.chart} platform={platform} />
          {EDITORIAL_TRENDS_SECTIONS.map((cfg) => {
            const items = data.editorialCompilations[cfg.id];
            if (!items || items.length === 0) return null;
            return <EditorialSection key={cfg.id} config={cfg} items={items} />;
          })}
        </>
      )}
    </div>
  );
}
