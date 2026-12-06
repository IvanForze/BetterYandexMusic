import type { PlatformBridge } from '@bym/platform';
import type { PlaylistReference } from '@bym/ym-bridge';
import type { ChartEntry } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';
import { TrackRowItem } from './TrackRowItem.tsx';

const TRACKS_PER_COLUMN = 4;

const NATIVE_CHART_PLAYLIST: PlaylistReference = {
  id: '414787002:1076',
  uid: 414787002,
  kind: 1076,
  owner: { uid: 414787002, login: 'yamusic-top', name: 'Яндекс Музыка' },
  playlistUuid: 'ch.448df3eb-daee-408a-a60a-252259db2f3b',
  title: 'Чарт',
  from: 'web-landing-all_chart-default',
};

export function ChartSection({
  entries,
  platform,
}: {
  entries: ChartEntry[];
  platform: PlatformBridge;
}) {
  const { listRef, atStart, atEnd, updateBounds, scrollByOne } = useCarouselScroll([
    entries.length,
  ]);

  if (!entries || entries.length === 0) return null;

  const columns: ChartEntry[][] = [];
  for (let i = 0; i < entries.length; i += TRACKS_PER_COLUMN) {
    columns.push(entries.slice(i, i + TRACKS_PER_COLUMN));
  }

  return (
    <section
      class="CarouselWithColumnsBlock_root__v_qoo ym-vibe-feed-section ym-chart-section"
      data-intersection-property-id="ALL_chart"
      data-test-id="CHART_TRACKS"
    >
      <SectionBlockHeader
        title="Чарт"
        headingId="_r_s1_"
        href="/chart"
        controlsClassName="CarouselWithColumnsBlock_controls__yCSFo"
        wrapControlsInColumnsContainer
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol
        ref={listRef}
        class="IZnFMW4gXBshJODnvB1P SkeletonBlock_tracksContainer__uF8Tg ym-vibe-feed-chart-carousel"
        aria-labelledby="_r_s1_"
        onScroll={updateBounds}
      >
        {columns.map((col, colIdx) => {
          const firstEntry = col[0];
          const colKey = String(
            firstEntry?.track?.id ?? firstEntry?.chart?.position ?? `c-${col.length}`,
          );
          return (
            <li
              key={`chart-col-${colKey}`}
              class="VJ9IexhAEuYSCyGiMfN4 CarouselWithColumnsBlock_item__RBGs4 CarouselWithColumnsBlock_item_columns_two__46rgZ"
            >
              <div class="CarouselWithColumnsBlock_column__oMRES">
                {col.map((entry, innerIdx) => {
                  const absIdx = colIdx * TRACKS_PER_COLUMN + innerIdx;
                  const track = entry.track ?? (entry as unknown as ChartEntry['track']);
                  if (!track) return null;
                  const pos = entry.chart?.position ?? absIdx + 1;
                  const progress = entry.chart?.progress ?? 'same';
                  return (
                    <TrackRowItem
                      key={`chart-${pos}-${String(track.id ?? track.realId ?? pos)}`}
                      track={track}
                      playlist={NATIVE_CHART_PLAYLIST}
                      platform={platform}
                      variant="chart"
                      trackIndex={Math.max(0, pos - 1)}
                      chartBadge={{ position: pos, progress }}
                      hasTrailerOverride={Boolean(entry.trailer?.available)}
                    />
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
