import { SettingsButton, SettingsInput } from '@bym/ui';
import { useState } from 'preact/hooks';
import type { ScrobblerApi } from './api.ts';
import { scrobblerConfigSignal, writeScrobblerConfig } from './state.ts';

export function LastFmSettingsControl({ api }: { api: ScrobblerApi }) {
  const cfg = scrobblerConfigSignal.value;
  const [apiKey, setApiKey] = useState(cfg.lastfmApiKey);
  const [secret, setSecret] = useState(cfg.lastfmSecret);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const isConnected = Boolean(cfg.lastfmSessionKey);

  const handleLogin = async () => {
    const trimmedKey = apiKey.trim();
    const trimmedSecret = secret.trim();
    if (!trimmedKey || !trimmedSecret) {
      setFeedback({
        kind: 'error',
        text: 'Укажите API Key и Shared Secret от Last.fm перед авторизацией.',
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      writeScrobblerConfig({ lastfmApiKey: trimmedKey, lastfmSecret: trimmedSecret });
      const token = await api.lastFmGetToken(trimmedKey, trimmedSecret);
      setPendingToken(token);
      const authUrl = `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(trimmedKey)}&token=${encodeURIComponent(token)}`;
      window.open(authUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: `Ошибка авторизации: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!pendingToken) return;
    setBusy(true);
    setFeedback(null);
    try {
      const current = scrobblerConfigSignal.value;
      const session = await api.lastFmGetSession(
        pendingToken,
        current.lastfmApiKey,
        current.lastfmSecret,
      );
      writeScrobblerConfig({
        lastfmSessionKey: session.sessionKey,
        lastfmUsername: session.username,
        lastfmEnabled: true,
      });
      setPendingToken(null);
      setFeedback({ kind: 'ok', text: 'Аккаунт Last.fm успешно подключён.' });
    } catch {
      setFeedback({
        kind: 'error',
        text: 'Не удалось подтвердить авторизацию. Нажмите «Разрешить доступ» на странице Last.fm.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    writeScrobblerConfig({
      lastfmSessionKey: '',
      lastfmUsername: '',
      lastfmApiKey: '',
      lastfmSecret: '',
      lastfmEnabled: false,
    });
    setApiKey('');
    setSecret('');
    setPendingToken(null);
    setFeedback(null);
  };

  return (
    <div class="bym-scrobbler-block">
      <div class="bym-scrobbler-status">
        {isConnected ? (
          <>
            Подключено как: <strong>{cfg.lastfmUsername}</strong>
          </>
        ) : (
          'Не авторизован'
        )}
      </div>

      {!isConnected && (
        <div>
          <div class="bym-scrobbler-hint">
            Создайте приложение на{' '}
            <a
              href="https://www.last.fm/api/account/create"
              target="_blank"
              rel="noopener noreferrer"
              class="bym-scrobbler-link"
            >
              last.fm/api/account/create
            </a>{' '}
            и укажите ключи ниже:
          </div>
          <div class="bym-scrobbler-row">
            <SettingsInput value={apiKey} placeholder="API Key" onInput={setApiKey} />
            <SettingsInput
              type="password"
              value={secret}
              placeholder="Shared Secret"
              onInput={setSecret}
            />
          </div>
        </div>
      )}

      <div class="bym-scrobbler-actions">
        {isConnected ? (
          <SettingsButton variant="secondary" onClick={handleLogout}>
            Выйти
          </SettingsButton>
        ) : pendingToken ? (
          <SettingsButton variant="secondary" disabled={busy} onClick={() => void handleConfirm()}>
            {busy ? 'Проверка...' : 'Я подтвердил авторизацию'}
          </SettingsButton>
        ) : (
          <SettingsButton variant="primary" disabled={busy} onClick={() => void handleLogin()}>
            {busy ? 'Получение ссылки...' : 'Войти через Last.fm'}
          </SettingsButton>
        )}
      </div>

      {feedback && (
        <div
          class={
            feedback.kind === 'error'
              ? 'bym-scrobbler-msg bym-scrobbler-msg--error'
              : 'bym-scrobbler-msg bym-scrobbler-msg--ok'
          }
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}

export function ListenBrainzSettingsControl({ api }: { api: ScrobblerApi }) {
  const cfg = scrobblerConfigSignal.value;
  const [token, setToken] = useState(cfg.listenbrainzToken);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  const handleSave = async () => {
    const trimmed = token.trim();
    if (!trimmed) {
      writeScrobblerConfig({
        listenbrainzToken: '',
        listenbrainzUsername: '',
        listenbrainzEnabled: false,
      });
      setFeedback(null);
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const username = await api.listenBrainzValidateToken(trimmed);
      writeScrobblerConfig({
        listenbrainzToken: trimmed,
        listenbrainzUsername: username,
        listenbrainzEnabled: true,
      });
      setFeedback({ kind: 'ok', text: 'Токен ListenBrainz проверен и сохранён.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: `Ошибка валидации токена: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="bym-scrobbler-block">
      <div class="bym-scrobbler-status">
        {cfg.listenbrainzUsername ? (
          <>
            Подключено как: <strong>{cfg.listenbrainzUsername}</strong>
          </>
        ) : (
          'Не подключено'
        )}
      </div>

      <div class="bym-scrobbler-row">
        <SettingsInput
          type="password"
          value={token}
          placeholder="Токен пользователя (User Token)"
          onInput={setToken}
        />
        <SettingsButton variant="secondary" disabled={busy} onClick={() => void handleSave()}>
          {busy ? 'Проверка...' : 'Сохранить'}
        </SettingsButton>
      </div>

      {feedback && (
        <div
          class={
            feedback.kind === 'error'
              ? 'bym-scrobbler-msg bym-scrobbler-msg--error'
              : 'bym-scrobbler-msg bym-scrobbler-msg--ok'
          }
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
