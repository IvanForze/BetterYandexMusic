import { toggleNativeFullscreen } from '@bym/ym-bridge';
import { useState } from 'preact/hooks';
import type { CustomAudioController } from './audio-controller.ts';
import { customAudioStateSignal, formatTrackDurationMs, spriteIconsSignal } from './state.ts';

export interface CustomPlayerBarProps {
  controller: CustomAudioController;
  nativeHeight: number;
}

function stopNativePropagation(e: Event): void {
  e.stopPropagation();
}

export function CustomPlayerBar({ controller, nativeHeight }: CustomPlayerBarProps) {
  const state = customAudioStateSignal.value;
  const sprites = spriteIconsSignal.value;
  const [draggingRatio, setDraggingRatio] = useState<number | null>(null);

  if (!state.active || !state.track) {
    return null;
  }

  const duration = state.duration > 0 ? state.duration : 0;
  const liveRatio = duration > 0 ? Math.max(0, Math.min(1, state.currentTime / duration)) : 0;
  const displayRatio = draggingRatio !== null ? draggingRatio : liveRatio;
  const progressPct = `${(displayRatio * 100).toFixed(2)}%`;

  const volumePct = Math.round(state.volume * 100);
  const isMuted = state.volume <= 0.001;

  const commitSeek = (ratio: number) => {
    setDraggingRatio(null);
    if (duration > 0) {
      controller.seek(ratio * duration);
    }
  };

  return (
    <div
      id="ym-sync-player-overlay"
      style={{ height: `${nativeHeight}px` }}
      onClick={stopNativePropagation}
      onMouseDown={stopNativePropagation}
      onMouseUp={stopNativePropagation}
      onKeyDown={stopNativePropagation}
      onKeyUp={stopNativePropagation}
    >
      {/* Top Full-Width Progress Scrubber */}
      <div id="sc-ov-progress-container" class={draggingRatio !== null ? 'is-dragging' : undefined}>
        <div
          id="sc-ov-progress-fill"
          style={{
            width: progressPct,
            transition: draggingRatio !== null ? 'none' : 'width 0.2s linear',
          }}
        />
        <input
          id="sc-ov-seek"
          type="range"
          min="0"
          max="1"
          step="0.001"
          aria-label="Перемотка трека SoundCloud"
          value={displayRatio}
          onMouseDown={(e) => {
            e.stopPropagation();
            setDraggingRatio(displayRatio);
          }}
          onMouseUp={(e) => {
            e.stopPropagation();
            const val = Number.parseFloat((e.currentTarget as HTMLInputElement).value);
            if (Number.isFinite(val)) {
              commitSeek(val);
            } else {
              setDraggingRatio(null);
            }
          }}
          onInput={(e) => {
            e.stopPropagation();
            const val = Number.parseFloat((e.currentTarget as HTMLInputElement).value);
            if (Number.isFinite(val)) {
              setDraggingRatio(val);
            }
          }}
          onChange={(e) => {
            e.stopPropagation();
            const val = Number.parseFloat((e.currentTarget as HTMLInputElement).value);
            if (Number.isFinite(val)) {
              commitSeek(val);
            }
          }}
        />
      </div>

      {/* Left Section: Cover + Title + SC Badge + Artist */}
      <div class="PlayerBarDesktopWithBackgroundProgressBar_info__YnvZ_">
        <div class="PlayerBarDesktopWithBackgroundProgressBar_infoCard__i0cbW">
          <div class="qaIScXjx1qyXuaIHXQIo _7gw1qGE6BeUAdSMbhRx ZcpulvHgF_wsgzB8Hye9 PlayerBarDesktopWithBackgroundProgressBar_coverContainer__dkNCG bym-sc-ov-cover-box">
            {state.artworkBlobUrl ? (
              <img
                id="sc-ov-cover"
                class="qQ7GQU14EkggPBC6jdeS fosYvyLDok3Kjj9OWmxG PlayerBarDesktopWithBackgroundProgressBar_cover__MKmEt bym-sc-ov-cover-img"
                alt=""
                loading="eager"
                src={state.artworkBlobUrl}
              />
            ) : (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
                style={{ opacity: 0.35 }}
                aria-hidden="true"
              >
                <path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3z" />
              </svg>
            )}
          </div>
          <div class="PlayerBarDesktopWithBackgroundProgressBar_description__5jHke">
            <div class="Meta_root__R8n1h Meta_root_withSecondaryColor___uENY">
              <div class="Meta_metaContainer__7i2dp">
                <div class="Meta_titleContainer__gDuXr">
                  <div
                    class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 oyQL2RSmoNbNQf3Vc6YI Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR Meta_text__Y5uYH"
                    style={{ WebkitLineClamp: 1 }}
                  >
                    <span
                      class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR Meta_text__Y5uYH Meta_title__GGBnH"
                      id="sc-ov-title"
                    >
                      {state.track.title || 'Unknown Track'}
                    </span>
                  </div>
                  <span class="Meta_explicitMarkContainer__BxMQg bym-sc-ov-badge">
                    <svg width="22" height="10" viewBox="0 0 22 10" fill="none" aria-hidden="true">
                      <rect width="22" height="10" rx="2" fill="#ff5500" />
                      <text
                        x="11"
                        y="7.5"
                        text-anchor="middle"
                        fill="white"
                        font-size="6"
                        font-weight="bold"
                        font-family="Arial,sans-serif"
                      >
                        SC
                      </text>
                    </svg>
                  </span>
                </div>
                <div
                  class="SeparatedArtists_root_variant_breakAll__34YbW SeparatedArtists_root_clamp__SyvjM Meta_text__Y5uYH Meta_artists__VnR52"
                  style={{ WebkitLineClamp: 1 }}
                >
                  <span
                    class="_MWOVuZRvUQdXKTMcOPx Z_WIr2W8JU4MPQek3hgR _3_Mxw7Si7j2g4kWjlpR Meta_text__Y5uYH Meta_artistCaption__JESZi"
                    id="sc-ov-artist"
                  >
                    {state.track.user?.username || 'SoundCloud'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        {state.error && (
          <span class="bym-sc-ov-error" title={state.error}>
            {state.error}
          </span>
        )}
      </div>

      {/* Center Section: Play / Pause / Loading + Elapsed/Total Time */}
      <div class="PlayerBarDesktopWithBackgroundProgressBar_sonata__mGFb_ PlayerBarDesktopWithBackgroundProgressBar_sonata_withReversedControls__9TjDN bym-sc-ov-center">
        <div class="BaseSonataControlsDesktop_root__E6wjA PlayerBarDesktopWithBackgroundProgressBar_sonataControls__rSmXQ PlayerBarDesktopWithBackgroundProgressBar_important__HzXrK SonataControls_root__w8uqu bym-sc-ov-controls-row">
          <div class="BaseSonataControlsDesktop_sonataButtons__7vLtw bym-sc-ov-buttons">
            <span class="bym-sc-ov-time">
              {formatTrackDurationMs(
                (draggingRatio !== null ? draggingRatio * duration : state.currentTime) * 1000,
              ) || '0:00'}
            </span>
            <button
              id="sc-ov-play"
              class="cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr qU2apWBO1yyEK0lZ3lPO WsKeF73pWotx9W1tWdYY BaseSonataControlsDesktop_sonataButton__GbwFt"
              type="button"
              aria-label={state.isPlaying ? 'Пауза' : 'Воспроизведение'}
              aria-busy={state.isLoading ? 'true' : 'false'}
              onClick={(e) => {
                e.stopPropagation();
                controller.togglePlayPause();
              }}
            >
              <span class="JjlbHZ4FaP9EAcR_1DxF">
                {state.isLoading ? (
                  <svg
                    class="bym-sc-spinner"
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="9"
                      stroke="currentColor"
                      stroke-width="2.5"
                      stroke-dasharray="30 12"
                      fill="none"
                      stroke-linecap="round"
                    />
                  </svg>
                ) : (
                  <svg
                    class="J9wTKytjOWG73QMoN5WP BaseSonataControlsDesktop_playButtonIcon__TlFqv YjRa1ZjM_lXFlrfS7jcu"
                    focusable="false"
                    aria-hidden="true"
                    id="sc-ov-play-svg"
                  >
                    <use
                      href={`/icons/sprite.svg#${state.isPlaying ? sprites.pause : sprites.play}`}
                    />
                  </svg>
                )}
              </span>
            </button>
            <span class="bym-sc-ov-time">{formatTrackDurationMs(duration * 1000) || '0:00'}</span>
          </div>
        </div>
      </div>

      {/* Right Section: Lyrics/Fullscreen + Synced Volume Control + Close */}
      <div class="PlayerBarDesktopWithBackgroundProgressBar_meta__FhKTC bym-sc-ov-right">
        <button
          id="sc-ov-lyrics"
          class="cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p eQt33MLDiQ6DRSuLaYEp qU2apWBO1yyEK0lZ3lPO"
          type="button"
          aria-label="Включить текстомузыку"
          onClick={(e) => {
            e.stopPropagation();
            toggleNativeFullscreen();
          }}
        >
          <span class="JjlbHZ4FaP9EAcR_1DxF">
            <svg
              class="J9wTKytjOWG73QMoN5WP UwnL5AJBMMAp6NwMDdZk"
              focusable="false"
              aria-hidden="true"
            >
              <use href="/icons/sprite.svg#syncLyrics_xs" />
            </svg>
          </span>
        </button>

        <div class="ChangeVolume_root__HDxtA">
          <div class="ChangeVolume_sliderContainer__pvOZa">
            <div class="ChangeVolume_wrapperSlider__9S1Vi">
              <input
                id="sc-ov-volume-slider"
                class="JkKcxRVvjK7lcakkEliC qpvIbN4_hF6CqK0bjCq7 SHvrm0VRiLVwGqJJjNO8 ChangeVolume_slider__fCKGZ ChangeVolume_important__ZIYpu"
                type="range"
                min="0"
                max="1"
                step="0.01"
                aria-label="Управление громкостью"
                value={state.volume}
                style={{
                  backgroundSize: `${volumePct}% 100%`,
                  '--seek-before-width': `${volumePct}%`,
                }}
                onInput={(e) => {
                  e.stopPropagation();
                  const vol = Number.parseFloat((e.currentTarget as HTMLInputElement).value);
                  if (Number.isFinite(vol)) {
                    controller.setVolume(vol, true);
                  }
                }}
              />
            </div>
          </div>
          <button
            id="sc-ov-volume-btn"
            class="cpeagBA1_PblpJn8Xgtv UDMYhpDjiAFT3xUx268O uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p HbaqudSqu7Q3mv3zMPGr eQt33MLDiQ6DRSuLaYEp qU2apWBO1yyEK0lZ3lPO ChangeVolume_button__4HLEr"
            type="button"
            aria-label={isMuted ? 'Включить звук' : 'Выключить звук'}
            onClick={(e) => {
              e.stopPropagation();
              controller.toggleMute();
            }}
          >
            <span class="JjlbHZ4FaP9EAcR_1DxF">
              <svg
                class="J9wTKytjOWG73QMoN5WP ChangeVolume_icon__5Zv2a UwnL5AJBMMAp6NwMDdZk"
                focusable="false"
                aria-hidden="true"
                id="sc-ov-volume-svg"
              >
                <use href={`/icons/sprite.svg#${isMuted ? sprites.mute : 'volume_xs'}`} />
              </svg>
            </span>
          </button>
        </div>

        <button
          type="button"
          class="bym-sc-ov-close-btn"
          title="Закрыть плеер SoundCloud"
          aria-label="Закрыть плеер SoundCloud"
          onClick={(e) => {
            e.stopPropagation();
            controller.stop();
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
