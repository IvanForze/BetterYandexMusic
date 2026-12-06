import {
  isStationCurrentlyPlaying,
  playVibeStation,
  playerSnapshot,
  toggleCurrentPlayback,
} from '@bym/ym-bridge';
import type { Signal } from '@preact/signals';
import type { JSX } from 'preact';
import { bumpVibeSyncTick, formatYandexImg, vibeSyncTickSignal } from '../state.ts';
import type { WaveCardItem, WaveCategoryGroup } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';
import { SpriteIcon } from '../ui/SpriteIcon.tsx';

export interface WaveCardsSectionProps {
  variant: 'ai' | 'waves';
  title: string;
  testId?: string;
  groups: WaveCategoryGroup[];
  activeCategorySignal: Signal<string>;
}

export function WaveCardsSection({
  variant,
  title,
  testId,
  groups,
  activeCategorySignal,
}: WaveCardsSectionProps) {
  void playerSnapshot.value;
  void vibeSyncTickSignal.value;

  const activeGroup = groups.find((g) => g.id === activeCategorySignal.value) ?? groups[0] ?? null;
  const items: WaveCardItem[] = Array.isArray(activeGroup?.items) ? activeGroup.items : [];

  const { listRef, atStart, atEnd, updateBounds, scrollByOne, resetScroll } = useCarouselScroll([
    activeGroup?.id,
    items.length,
  ]);

  if (!groups || groups.length === 0 || !activeGroup) return null;

  const isWaves = variant === 'waves';
  const defaultHeader = isWaves ? 'Моя волна' : 'Сет Моей волны под настроение';
  const carouselClass = isWaves
    ? 'IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-waves-carousel'
    : 'IZnFMW4gXBshJODnvB1P SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E ym-vibe-feed-ai-carousel';

  const handleCardClick = (item: WaveCardItem) => {
    const status = isStationCurrentlyPlaying(item);
    if (status.isMatch) {
      toggleCurrentPlayback();
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 180);
      return;
    }
    void playVibeStation(item).then(() => {
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 250);
      window.setTimeout(bumpVibeSyncTick, 600);
    });
  };

  return (
    <section
      class="Vibes_root__Bk6PF ym-vibe-feed-section"
      data-test-id={testId}
      data-intersection-property-id={testId}
    >
      <SectionBlockHeader
        title={title}
        headerClassName={
          isWaves
            ? 'Vibes_header__RcW5b Vibes_important__Vew_4 ym-vibe-feed-header'
            : 'Vibes_header__L5F6H ym-vibe-feed-header'
        }
        controlsClassName="Vibes_controls__bUp2H"
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      {groups.length > 0 && (
        <ol
          class="TjoCDDIf5PrIGU4w8G6Z TabCarousel_root__8DoRy SkeletonBlock_container__9IxUi SkeletonBlock_important__faY0E Vibes_tabCarousel__bSvp0 Vibes_important__Vew_4 ym-vibe-filter-chips-row"
          role="tablist"
          aria-label={title}
        >
          {groups.map((grp) => {
            const isSelected = grp.id === activeGroup.id;
            const label = grp.title || grp.id;
            return (
              <li key={grp.id} class="d50IqTKJZhJIMd5aTqAn ym-vibe-filter-chip-item">
                <button
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={label}
                  tabIndex={isSelected ? 0 : -1}
                  class={`ym-vibe-filter-chip-btn ${
                    isSelected ? 'is-active cBxrIXbcPeS3kSzdJdhS ' : ''
                  }cpeagBA1_PblpJn8Xgtv iJVAJMgccD4vj4E4o068 dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p nHWc2sto1C6Gm0Dpw_l0 qU2apWBO1yyEK0lZ3lPO Yqh9GVOagMQpvymD877t Tab_root__LUukY Tab_tab_size_m__c7tVg Vibes_tab__uOfqW Vibes_important__Vew_4`}
                  onClick={() => {
                    activeCategorySignal.value = grp.id;
                    resetScroll();
                  }}
                >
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
      )}

      <div class="oSPcFawW7MIQ9ZTANH9N" role="tabpanel">
        <ol ref={listRef} class={carouselClass} onScroll={updateBounds}>
          {items.map((item, idx) => {
            const status = isStationCurrentlyPlaying(item);
            const isPlaying = status.isPlaying;
            const avgColor = item.colors?.average || '#6b65a9';
            const textColor = item.colors?.waveText || item.colors?.text || '#c8c1ff';
            const bgImg400 = item.backgroundImageUrl
              ? formatYandexImg(item.backgroundImageUrl, 'm400x400')
              : '';
            const bgImg800 = item.backgroundImageUrl
              ? formatYandexImg(item.backgroundImageUrl, 'm800x800')
              : '';
            const cardTitle = item.title || '';
            const isLong = isWaves && cardTitle.length > 25;

            const cardStyle = {
              '--vibe-button-background': avgColor,
              '--vibe-button-text-color': textColor,
            } as JSX.CSSProperties;

            return (
              <li
                key={`${activeGroup.id}-${item.stationId ?? item.seeds?.join(',') ?? idx}`}
                class="VJ9IexhAEuYSCyGiMfN4 VibesCarousel_item__AupL0 VibesCarousel_important__JkzUC"
              >
                <button
                  type="button"
                  class={`cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p qU2apWBO1yyEK0lZ3lPO VibeButton_root___i3R5 VibeButton_button__tXFAm ${
                    isWaves ? 'ym-vibe-wave-btn' : 'ym-vibe-ai-card-btn'
                  } ${isPlaying ? 'is-playing' : ''}`.trim()}
                  style={cardStyle}
                  aria-label={`${isPlaying ? 'Пауза' : 'Включить'} ${cardTitle || defaultHeader}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCardClick(item);
                  }}
                >
                  {bgImg400 && (
                    <img
                      class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG VibeButton_image__GOwKJ"
                      alt=""
                      loading="eager"
                      srcSet={`${bgImg400}, ${bgImg800 || bgImg400} 2x`}
                      src={bgImg400}
                    />
                  )}
                  <span class="VibeButton_textContainer__j9nOW">
                    <span class="_MWOVuZRvUQdXKTMcOPx _oBLf5gprWsKjCw4Ce58 Vi7Rd0SZWqD17F0872TB VibeButton_subtitle__MQ_Ca">
                      {item.header || defaultHeader}
                    </span>
                    <span
                      class={`_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 Ai2iRN9elHpk_u5splD6 Vi7Rd0SZWqD17F0872TB VibeButton_title__sLC0I ${
                        isLong ? 'VibeButton_title_long__gSVM5' : ''
                      }`.trim()}
                      style={{ WebkitLineClamp: 2 }}
                    >
                      <SpriteIcon
                        name={isPlaying ? 'pause_xxs' : 'play_xxs'}
                        className={`VibeButton_icon__KIv7n l3tE1hAMmBj2aoPPwU08 ${
                          isWaves ? 'ym-vibe-wave-icon' : 'ym-vibe-ai-icon'
                        }`}
                        viewBox="0 0 16 16"
                        width={12}
                        height={12}
                      />
                      {cardTitle}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
