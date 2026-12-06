import type { PlatformBridge } from '@bym/platform';
import {
  type PlaylistReference,
  buildYmAlbumUrl,
  buildYmArtistUrl,
  handleTrailerPlay,
  isTrackCurrentlyPlaying,
  isTrackLiked,
  openTrackInfoModal,
  playPlaylistTrackContext,
  playerSnapshot,
  spaNavigate,
  toggleCurrentPlayback,
  toggleLikeTrack,
} from '@bym/ym-bridge';
import { useState } from 'preact/hooks';
import { downloadSingleTrack } from '../../track-downloader/api.ts';
import { showDownloadToast } from '../../track-downloader/state.ts';
import {
  bumpVibeSyncTick,
  contextMenuSignal,
  formatAriaDuration,
  formatDurationMs,
  formatYandexImg,
  vibeSyncTickSignal,
} from '../state.ts';
import type { YandexTrackRef } from '../types.ts';
import { SpriteIcon } from '../ui/SpriteIcon.tsx';

export interface ChartBadgeInfo {
  position: number;
  progress: string;
}

export interface TrackRowItemProps {
  track: YandexTrackRef;
  playlist: PlaylistReference;
  platform: PlatformBridge;
  variant: 'premiere' | 'chart';
  trackIndex: number;
  chartBadge?: ChartBadgeInfo;
  hasTrailerOverride?: boolean;
}

function getProgressMeta(progress: string): { icon: string; cls: string; label: string } {
  if (progress === 'up') {
    return {
      icon: 'chartUp_xxs',
      cls: 'Chart_progress_up__bUfQz',
      label: 'Позиция в чарте выросла',
    };
  }
  if (progress === 'down') {
    return {
      icon: 'chartDown_xxs',
      cls: 'Chart_progress_down__uXh_g',
      label: 'Позиция в чарте снизилась',
    };
  }
  if (progress === 'new') {
    return {
      icon: 'chartNew_xxs',
      cls: 'Chart_progress_new__2j6Z_',
      label: 'Новый трек в чарте',
    };
  }
  return {
    icon: 'chartSame_xxs',
    cls: 'Chart_progress_same__Cnbdb',
    label: 'Позиция в чарте не изменилась',
  };
}

export function TrackRowItem({
  track,
  playlist,
  platform,
  variant,
  trackIndex,
  chartBadge,
  hasTrailerOverride,
}: TrackRowItemProps) {
  void playerSnapshot.value;
  void vibeSyncTickSignal.value;

  const trackId = String(track.id ?? track.realId ?? '');
  const trackTitle = track.title || 'Трек';
  const durationMs = track.durationMs ?? 0;
  const album = track.albums?.[0];
  const albumId = album?.id ? String(album.id) : '';
  const trackUrl = albumId ? buildYmAlbumUrl(albumId, trackId) : '#';

  const artists = Array.isArray(track.artists) ? track.artists : [];
  const primaryArtist = artists[0];
  const artistsStr = artists
    .map((a) => a.name ?? '')
    .filter(Boolean)
    .join(', ');

  const coverUri =
    track.coverUri || track.ogImage || album?.coverUri || primaryArtist?.cover?.uri || '';
  const cover100 = formatYandexImg(coverUri, '100x100');
  const cover200 = formatYandexImg(coverUri, '200x200');

  const isExplicit = Boolean(
    track.contentRestrictions?.explicit ||
      track.contentWarning === 'explicit' ||
      track.disclaimers?.includes('explicit'),
  );
  const showTrailer =
    variant === 'premiere'
      ? true
      : Boolean(hasTrailerOverride || track.trailer?.available || track.hasTrailer);

  const [likedOverride, setLikedOverride] = useState<boolean | null>(null);
  const [dlState, setDlState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');

  const isLiked = likedOverride ?? (isTrackLiked(trackId) || Boolean(track.liked));
  const playStatus = isTrackCurrentlyPlaying(trackId);
  const isPlaying = playStatus.isPlaying;
  const isMatched = playStatus.isMatch;

  const isChart = variant === 'chart';
  const ariaLabel = `${artistsStr || primaryArtist?.name || ''} ${trackTitle}`.trim();

  const handlePlay = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isMatched) {
      toggleCurrentPlayback();
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 180);
      return;
    }
    void playPlaylistTrackContext(playlist, trackId, track as unknown as Record<string, unknown>, {
      index: Math.max(0, trackIndex),
    }).then(() => {
      bumpVibeSyncTick();
      window.setTimeout(bumpVibeSyncTick, 250);
    });
  };

  const handleDownload = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (dlState === 'loading') return;
    if (!trackId) {
      showDownloadToast('Не удалось определить ID трека', 'error');
      return;
    }

    setDlState('loading');
    const artistLabel = artistsStr || 'Неизвестный исполнитель';
    showDownloadToast(`Скачивание: ${artistLabel} - ${trackTitle}...`, 'info');

    void downloadSingleTrack(
      {
        trackId,
        title: trackTitle,
        artist: artistLabel,
        album: album?.title ?? '',
        year: '',
        coverUri,
      },
      { platform },
    )
      .then((res) => {
        setDlState('success');
        showDownloadToast(`Сохранено: ${res.fileName}`, 'success');
        window.setTimeout(() => setDlState('idle'), 3000);
      })
      .catch((err: unknown) => {
        setDlState('error');
        const msg = err instanceof Error ? err.message : String(err);
        showDownloadToast(`Ошибка скачивания: ${msg}`, 'error');
        window.setTimeout(() => setDlState('idle'), 3000);
      });
  };

  const handleLike = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = !isLiked;
    setLikedOverride(next);
    void toggleLikeTrack(trackId, isLiked, albumId || undefined).then(() => bumpVibeSyncTick());
  };

  const handleTrailer = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!albumId) return;
    void handleTrailerPlay(albumId).then(() => bumpVibeSyncTick());
  };

  const openMenu = (e: MouseEvent, anchorEl?: HTMLElement | null) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = anchorEl
      ? anchorEl.getBoundingClientRect()
      : new DOMRect(e.clientX, e.clientY, 0, 0);
    contextMenuSignal.value = {
      kind: 'track',
      anchorRect: rect,
      track,
      playlist,
      isLiked,
      onLikeChanged: (next) => setLikedOverride(next),
    };
  };

  const handleRowOpenInfo = (e: MouseEvent) => {
    const target = e.target as Element | null;
    if (
      target?.closest(
        'button, a.ym-premiere-artist-link, a.ym-chart-artist-link, .ym-track-row-download-btn',
      )
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    openTrackInfoModal(trackId, albumId || null);
  };

  const progressMeta = chartBadge ? getProgressMeta(chartBadge.progress) : null;

  return (
    <div
      class={`HorizontalCardContainer_root__YoAAP CommonTrack_root__i6shE ${
        isChart ? 'ym-track-row' : 'ym-vibe-premiere-track'
      } ${isPlaying ? 'is-playing' : ''}`.trim()}
      aria-label={ariaLabel}
      data-track-id={trackId}
      onClick={handleRowOpenInfo}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if ((e.target as Element | null)?.closest('button, a')) return;
          e.preventDefault();
          openTrackInfoModal(trackId, albumId || null);
        }
      }}
      onContextMenu={(e) => openMenu(e, e.currentTarget)}
    >
      {chartBadge && progressMeta && (
        <div class="Chart_root__ODed_ TrackChart_chartCell__33_al">
          <div class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR ZYV27jeWd30QDXu4GhaH Chart_position__7UNY9">
            {chartBadge.position}
          </div>
          <SpriteIcon
            name={progressMeta.icon}
            className={`Chart_progress__sGj4s ${progressMeta.cls} l3tE1hAMmBj2aoPPwU08`}
            ariaLabel={progressMeta.label}
          />
        </div>
      )}

      <div
        class={`PlayButtonWithCover_root__s6Orw ${
          isChart ? 'TrackChart_playButtonCell__cvY7u' : 'TrackPlaylist_playButtonCell__Q6YT_'
        }`}
      >
        <div class="qaIScXjx1qyXuaIHXQIo wdE2qVRIlWUesuBfzCis ZcpulvHgF_wsgzB8Hye9 PlayButtonWithCover_cover__5__Ms">
          {cover100 && (
            <img
              class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG PlayButtonWithCover_coverImage__DhS1R"
              alt={`Трек ${trackTitle}`}
              loading="eager"
              srcSet={`${cover100}, ${cover200 || cover100} 2x`}
              src={cover100}
            />
          )}
          <div class="PlayButtonWithCover_control__iZy3t">
            <div
              class={`PlayingAnimation_root__YrWz7 ${
                isPlaying
                  ? 'PlayingAnimation_root_startAnimation__vW4gS'
                  : 'PlayingAnimation_root_stopAnimation__qOw_g'
              } PlayButtonWithCover_playingAnimation__HWuOW`}
            />
            <button
              class={`cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY PlayButtonWithCover_playButton__rV9pQ ${
                isChart ? 'ym-chart-play-btn' : 'ym-premiere-play-btn'
              }`}
              type="button"
              aria-label={isPlaying ? 'Пауза' : 'Воспроизведение'}
              onClick={handlePlay}
            >
              <span class="JjlbHZ4FaP9EAcR_1DxF">
                <SpriteIcon
                  name={isPlaying ? 'pause_filled_xs' : 'play_filled_xs'}
                  className="J9wTKytjOWG73QMoN5WP PlayButtonWithCover_playButtonIcon__DRjkN UwnL5AJBMMAp6NwMDdZk"
                />
              </span>
            </button>
          </div>
        </div>
      </div>

      <div class="Meta_root__R8n1h">
        <div class="Meta_metaContainer__7i2dp">
          <div class="Meta_titleContainer__gDuXr">
            <div
              class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR Meta_text__Y5uYH"
              style={{ WebkitLineClamp: 1 }}
            >
              <a
                target="_self"
                class={`buOTZq_TKQOVyjMLrXvB Meta_albumLink__gASh6 ${
                  isChart ? 'ym-chart-track-link' : 'ym-premiere-track-link'
                }`}
                aria-label={`Трек ${trackTitle}`}
                href={trackUrl}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (isChart) {
                    openTrackInfoModal(trackId, albumId || null);
                  } else {
                    spaNavigate(trackUrl, e);
                  }
                }}
              >
                <span class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR Meta_text__Y5uYH Meta_title__GGBnH">
                  {trackTitle}
                </span>
              </a>
            </div>
            {isExplicit && (
              <span class="Meta_explicitMarkContainer__BxMQg">
                <SpriteIcon
                  name="exclamation_xxxs"
                  className="ExplicitMarkIcon_explicitMark__0BPeQ Meta_explicitMark__ocnCV Rkdd2vKC_3xa1eUdRdHP"
                  ariaLabel="Возрастное ограничение 18+"
                />
              </span>
            )}
          </div>
          <div
            class="SeparatedArtists_root_variant_breakAll__34YbW SeparatedArtists_root_clamp__SyvjM Meta_text__Y5uYH Meta_artists__VnR52"
            style={{ WebkitLineClamp: 1 }}
          >
            {artists.map((a, aIdx) => {
              const artHref = a.id ? buildYmArtistUrl(a.id) : '#';
              return (
                <span key={`${a.id ?? aIdx}-${a.name ?? ''}`}>
                  {aIdx > 0 && ', '}
                  <a
                    target="_self"
                    class={`buOTZq_TKQOVyjMLrXvB Meta_text__Y5uYH Meta_link__IFDBA ${
                      isChart ? 'ym-chart-artist-link' : 'ym-premiere-artist-link'
                    }`}
                    aria-label={`Артист ${a.name || ''}`}
                    href={artHref}
                    onClick={(e) => {
                      e.stopPropagation();
                      spaNavigate(artHref, e);
                    }}
                  >
                    <span class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR Meta_text__Y5uYH Meta_artistCaption__JESZi">
                      {a.name || ''}
                    </span>
                  </a>
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <div
        class={`CommonControlsBar_root__N8b0F CommonControlsBar_controls__QrogT ${
          isChart ? 'TrackChart_controlsBarCell__Xd5pn' : 'TrackPlaylist_controlsBarCell__6clda'
        }`}
      >
        <button
          type="button"
          class={`ym-track-row-download-btn ${
            dlState === 'loading'
              ? 'ym-row-dl-loading'
              : dlState === 'success'
                ? 'ym-row-dl-success'
                : dlState === 'error'
                  ? 'ym-row-dl-error'
                  : ''
          }`.trim()}
          aria-label="Скачать трек"
          title="Скачать трек"
          onClick={handleDownload}
        >
          {dlState === 'loading' ? (
            <svg
              class="ym-download-spinner"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" stroke-opacity="0.25" />
              <path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round" />
            </svg>
          ) : dlState === 'success' ? (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ffdb4d"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : dlState === 'error' ? (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ff4d4d"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          ) : (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          )}
        </button>

        <button
          class={`cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O ${
            isLiked ? 'zIMibMuH7wcqUoW7KH1B' : ''
          } IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr j1jXIVckFgZECecFzZMe qU2apWBO1yyEK0lZ3lPO CommonControlsBar_item__qGErG CommonControlsBar_likeIcon__YqgZY ${
            isChart ? 'ym-chart-like-btn' : 'ym-premiere-like-btn ym-track-like-btn'
          }`}
          type="button"
          aria-label="Нравится"
          aria-pressed={isLiked}
          onClick={handleLike}
        >
          <span class="JjlbHZ4FaP9EAcR_1DxF">
            <SpriteIcon
              name={isLiked ? 'liked_xxs' : 'like_xxs'}
              className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08"
            />
          </span>
        </button>

        {showTrailer && (
          <button
            class={`cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O dgV08FKVLZKFsucuiryn IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY CommonControlsBar_item__qGErG CommonControlsBar_trailerIcon__ZHSBo ${
              isChart ? 'ym-chart-trailer-btn' : 'ym-premiere-trailer-btn'
            }`}
            type="button"
            aria-label="Запустить трейлер"
            onClick={handleTrailer}
          >
            <span class="JjlbHZ4FaP9EAcR_1DxF">
              <SpriteIcon name="trailer_xs" className="J9wTKytjOWG73QMoN5WP UwnL5AJBMMAp6NwMDdZk" />
            </span>
          </button>
        )}

        <div class="CommonControlsBar_item__qGErG CommonControlsBar_contextMenuWrapper__XjkaL">
          <span
            class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR CommonControlsBar_duration__un38A"
            aria-label={formatAriaDuration(durationMs)}
          >
            <span aria-hidden="true">{formatDurationMs(durationMs)}</span>
          </span>
          <div>
            <div>
              <button
                class={`cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr j1jXIVckFgZECecFzZMe qU2apWBO1yyEK0lZ3lPO zmtVwO34EPppZErNrlIC UOiSiy5boMAzphK1PFFN CommonControlsBar_contextMenu__EAq_c ${
                  isChart ? 'ym-chart-menu-btn' : 'ym-track-menu-btn'
                }`}
                type="button"
                aria-label="Контекстное меню"
                aria-haspopup="menu"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => openMenu(e, e.currentTarget)}
              >
                <span class="JjlbHZ4FaP9EAcR_1DxF">
                  <SpriteIcon
                    name="more_xs"
                    className="J9wTKytjOWG73QMoN5WP UwnL5AJBMMAp6NwMDdZk"
                  />
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
