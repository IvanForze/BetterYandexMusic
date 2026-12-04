import { useState } from 'preact/hooks';
import { openOAuthPopupAndPoll } from '../auth.ts';
import { authPromptPendingSignal, showDownloadToast } from '../state.ts';
import { DownloadIcon } from './Icons.tsx';

export function AuthPromptModal() {
  const pending = authPromptPendingSignal.value;
  const [waiting, setWaiting] = useState(false);

  if (!pending) return null;

  const finish = (token: string | null) => {
    setWaiting(false);
    authPromptPendingSignal.value = null;
    pending.resolve(token);
  };

  const handleConfirm = () => {
    if (waiting) return;
    setWaiting(true);

    // Must be called synchronously inside user click gesture so browsers allow the OAuth popup
    const attempt = openOAuthPopupAndPoll();
    if (attempt.blocked) {
      showDownloadToast('Разрешите всплывающие окна в браузере', 'error');
      finish(null);
      return;
    }

    void attempt.promise.then((token) => {
      if (token) {
        showDownloadToast('Авторизация успешна! Полное скачивание разблокировано.', 'success');
      }
      finish(token);
    });
  };

  return (
    <div class="bym-dl-auth-overlay" id="ym-auth-modal">
      <dialog open class="bym-dl-auth-modal" aria-labelledby="bym-dl-auth-title">
        <div class="bym-dl-auth-icon">
          <DownloadIcon size={24} strokeWidth={2.2} />
        </div>
        <h3 id="bym-dl-auth-title" class="bym-dl-auth-title">
          Авторизация скачивания
        </h3>
        <p class="bym-dl-auth-desc">
          Для загрузки треков в полном качестве (FLAC / 320 kbps) не из очереди воспроизведения
          требуется подтвердить доступ Яндекс ID.
        </p>
        <div class="bym-dl-auth-actions">
          <button
            type="button"
            class="bym-dl-auth-cancel"
            onClick={() => finish(null)}
            disabled={waiting}
          >
            Отмена
          </button>
          <button
            type="button"
            class="bym-dl-auth-confirm"
            onClick={handleConfirm}
            disabled={waiting}
          >
            {waiting ? 'Ожидание входа...' : 'Войти через Яндекс ID'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
