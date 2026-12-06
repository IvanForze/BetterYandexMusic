import type { PlatformBridge } from '@bym/platform';
import { buildYmPlaylistUrl } from '@bym/ym-bridge';
import { formatYandexImg } from '../state.ts';
import type { PremiereData, YandexTrackRef } from '../types.ts';
import { SectionBlockHeader, useCarouselScroll } from '../ui/CarouselSection.tsx';
import { TrackRowItem } from './TrackRowItem.tsx';

const DEFAULT_PREMIERE_UUID = 'ps.dcda6558-a32e-454c-a984-3b56eab31262';
const TRACKS_PER_COLUMN = 6;

export function PremiereSection({
  data,
  platform,
}: {
  data: PremiereData | null;
  platform: PlatformBridge;
}) {
  const tracks = Array.isArray(data?.tracks) ? data.tracks : [];
  const { listRef, atStart, atEnd, updateBounds, scrollByOne } = useCarouselScroll([tracks.length]);

  if (!data || tracks.length === 0) return null;

  const playlist = data.playlist ?? {};
  const playlistUuid = playlist.playlistUuid || DEFAULT_PREMIERE_UUID;
  const playlistTitle = playlist.title || 'Премьера';
  const playlistUrl = buildYmPlaylistUrl(playlistUuid);

  const rawCoverUri = data.cover?.uri || playlist.cover?.uri || '';
  const cover100 = formatYandexImg(rawCoverUri, '100x100');
  const cover200 = formatYandexImg(rawCoverUri, '200x200');

  const columns: YandexTrackRef[][] = [];
  for (let i = 0; i < tracks.length; i += TRACKS_PER_COLUMN) {
    columns.push(tracks.slice(i, i + TRACKS_PER_COLUMN));
  }

  return (
    <section
      class="CarouselWithColumnsBlock_root__v_qoo PlaylistWithTracks_root__jchZL ym-vibe-feed-section ym-premiere-section"
      data-intersection-property-id="premiere"
      data-test-id="SMART_OPEN_PLAYLIST"
    >
      <SectionBlockHeader
        title={playlistTitle}
        headingId="_r_premiere_"
        href={playlistUrl}
        description="Лучшие новые треки для вас"
        controlsClassName="CarouselWithColumnsBlock_controls__yCSFo"
        wrapControlsInColumnsContainer
        cover={
          cover100 ? (
            <div class="qaIScXjx1qyXuaIHXQIo _7gw1qGE6BeUAdSMbhRx ZcpulvHgF_wsgzB8Hye9 BlockHeader_coverContainer__lATZT">
              <img
                class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG BlockHeader_cover__koOXq"
                alt=""
                loading="eager"
                aria-hidden="true"
                srcSet={`${cover100}, ${cover200 || cover100} 2x`}
                src={cover100}
              />
            </div>
          ) : undefined
        }
        atStart={atStart}
        atEnd={atEnd}
        onPrev={() => scrollByOne(-1)}
        onNext={() => scrollByOne(1)}
      />

      <ol
        ref={listRef}
        class="IZnFMW4gXBshJODnvB1P SkeletonBlock_tracksContainer__uF8Tg ym-vibe-feed-premiere-carousel"
        aria-labelledby="_r_premiere_"
        onScroll={updateBounds}
      >
        {columns.map((col, colIdx) => {
          const firstTrack = col[0];
          const colKey = String(
            firstTrack?.id ?? firstTrack?.realId ?? firstTrack?.title ?? col.length,
          );
          return (
            <li
              key={`prem-col-${colKey}`}
              class="VJ9IexhAEuYSCyGiMfN4 CarouselWithColumnsBlock_item__RBGs4 CarouselWithColumnsBlock_item_columns_two__46rgZ"
            >
              <div class="CarouselWithColumnsBlock_column__oMRES">
                {col.map((track, innerIdx) => {
                  const absIdx = colIdx * TRACKS_PER_COLUMN + innerIdx;
                  return (
                    <TrackRowItem
                      key={`prem-${String(track.id ?? track.realId ?? track.title ?? absIdx)}`}
                      track={track}
                      playlist={playlist}
                      platform={platform}
                      variant="premiere"
                      trackIndex={absIdx}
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
