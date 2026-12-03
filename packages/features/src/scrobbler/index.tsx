import { SettingsSwitch, injectStyle } from '@bym/ui';
import { playerSnapshot } from '@bym/ym-bridge';
import { effect } from '@preact/signals';
import type { BymFeature } from '../registry.ts';
import { LastFmSettingsControl, ListenBrainzSettingsControl } from './ScrobblerSettings.tsx';
import { ScrobblerApi } from './api.ts';
import scrobblerCss from './scrobbler.css?inline';
import { readScrobblerConfig, scrobblerConfigSignal, writeScrobblerConfig } from './state.ts';
import { ScrobbleTracker } from './tracker.ts';

const STYLE_ID = 'bym-scrobbler-styles';

function LastFmToggle() {
  const enabled = scrobblerConfigSignal.value.lastfmEnabled;
  return (
    <SettingsSwitch
      checked={enabled}
      ariaLabel="Включить скробблинг Last.fm"
      onChange={(checked) => {
        writeScrobblerConfig({ lastfmEnabled: checked });
      }}
    />
  );
}

function ListenBrainzToggle() {
  const enabled = scrobblerConfigSignal.value.listenbrainzEnabled;
  return (
    <SettingsSwitch
      checked={enabled}
      ariaLabel="Включить скробблинг ListenBrainz"
      onChange={(checked) => {
        writeScrobblerConfig({ listenbrainzEnabled: checked });
      }}
    />
  );
}

/**
 * Last.fm & ListenBrainz scrobbling feature.
 * Works identically in Chrome Extension and Electron Desktop via PlatformBridge.net.fetch.
 */
export const scrobblerFeature: BymFeature = {
  id: 'scrobbler',
  name: 'Скробблер',
  description: 'Скробблинг прослушиваний в Last.fm и ListenBrainz',
  init(ctx) {
    const removeCss = injectStyle(STYLE_ID, scrobblerCss);
    scrobblerConfigSignal.value = readScrobblerConfig();

    const api = new ScrobblerApi(ctx.platform);
    const tracker = new ScrobbleTracker({
      onNowPlaying: (track) => {
        const cfg = scrobblerConfigSignal.value;
        if (cfg.lastfmEnabled && cfg.lastfmSessionKey) {
          void api.lastFmNowPlaying(track, cfg).catch((err) => {
            console.warn('[BYM Scrobbler] Last.fm Now Playing failed:', err);
          });
        }
        if (cfg.listenbrainzEnabled && cfg.listenbrainzToken) {
          void api.listenBrainzSubmit(track, cfg, 'playing_now').catch((err) => {
            console.warn('[BYM Scrobbler] ListenBrainz Now Playing failed:', err);
          });
        }
      },
      onScrobble: (track) => {
        const cfg = scrobblerConfigSignal.value;
        if (cfg.lastfmEnabled && cfg.lastfmSessionKey) {
          void api.lastFmScrobble(track, cfg).catch((err) => {
            console.warn('[BYM Scrobbler] Last.fm Scrobble failed:', err);
          });
        }
        if (cfg.listenbrainzEnabled && cfg.listenbrainzToken) {
          void api.listenBrainzSubmit(track, cfg, 'single').catch((err) => {
            console.warn('[BYM Scrobbler] ListenBrainz Scrobble failed:', err);
          });
        }
      },
    });

    const stopTracking = effect(() => {
      tracker.onSnapshot(playerSnapshot.value);
    });

    const unregisterLastFm = ctx.registerSettingsItem({
      id: 'scrobbler-lastfm',
      groupId: 'scrobbling',
      order: 10,
      title: 'Last.fm',
      render: () => <LastFmSettingsControl api={api} />,
      renderRight: () => <LastFmToggle />,
    });

    const unregisterListenBrainz = ctx.registerSettingsItem({
      id: 'scrobbler-listenbrainz',
      groupId: 'scrobbling',
      order: 20,
      title: 'ListenBrainz',
      render: () => <ListenBrainzSettingsControl api={api} />,
      renderRight: () => <ListenBrainzToggle />,
    });

    return () => {
      stopTracking();
      tracker.reset();
      unregisterLastFm();
      unregisterListenBrainz();
      removeCss();
    };
  },
};
