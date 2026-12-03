import type { PlayerSnapshot } from '@bym/types';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './popup.css';

interface PopupState {
  version: string;
  snapshot: PlayerSnapshot | null;
}

function PopupApp() {
  const [state, setState] = useState<PopupState>({ version: '1.4.1', snapshot: null });

  useEffect(() => {
    chrome.runtime
      .sendMessage({ type: 'POPUP_GET_STATE' })
      .then((res) => {
        if (res?.ok) {
          setState({ version: res.version ?? '1.4.1', snapshot: res.snapshot ?? null });
        }
      })
      .catch(() => {});
  }, []);

  const track = state.snapshot?.track;

  return (
    <div class="popup">
      <div class="popup-header">
        <h1 class="popup-title">BetterYandexMusic</h1>
        <span class="popup-version">v{state.version}</span>
      </div>

      <div class="popup-card">
        {track ? (
          <div class="popup-track">
            <img class="popup-cover" src={track.coverUrl} alt={track.title} />
            <div>
              <div class="popup-track-title">{track.title}</div>
              <div class="popup-track-artist">{track.artist}</div>
            </div>
          </div>
        ) : (
          <p class="popup-muted">Откройте music.yandex.ru, чтобы активировать BetterYandexMusic.</p>
        )}
      </div>
    </div>
  );
}

const root = document.getElementById('app');
if (root) {
  render(<PopupApp />, root);
}
