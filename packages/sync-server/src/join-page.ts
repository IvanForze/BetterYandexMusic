/**
 * Renders the `/join` landing page HTML served by the BetterYandexMusic Sync Server.
 * Uses a per-request CSP nonce so zero `unsafe-inline` directives are needed,
 * validates room IDs strictly, and uses `textContent` exclusively (zero `innerHTML`).
 */
export function renderJoinPageHtml(nonce: string): string {
  const safeNonce = nonce.replace(/[^a-zA-Z0-9+/=_-]/g, '');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>BetterYandexMusic — Синхронизация</title>
  <style nonce="${safeNonce}">
    :root {
      --bg: #111111;
      --surface: #181818;
      --surface-subtle: #1f1f1f;
      --border: #282828;
      --text: #f2f2f2;
      --text-muted: #8e8e93;
      --accent: #ffdb4d;
      --accent-hover: #f5ce38;
      --accent-text: #111111;
      --dot-idle: #ffdb4d;
      --dot-ok: #22c55e;
      --dot-warn: #f59e0b;
      --dot-err: #ef4444;
    }

    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f5f5f5;
        --surface: #ffffff;
        --surface-subtle: #f7f7f7;
        --border: #e5e5e5;
        --text: #141414;
        --text-muted: #6e6e73;
        --accent: #ffdb4d;
        --accent-hover: #f2cb35;
        --accent-text: #141414;
        --dot-idle: #c49b00;
        --dot-ok: #16a34a;
        --dot-warn: #d97706;
        --dot-err: #dc2626;
      }
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      padding: 24px;
      background-color: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .card {
      width: 100%;
      max-width: 400px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px;
    }

    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 24px;
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      letter-spacing: -0.01em;
    }

    .brand-icon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
    }

    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-muted);
    }

    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: var(--dot-idle);
      flex-shrink: 0;
    }

    .dot.ok {
      background-color: var(--dot-ok);
    }

    .dot.warn {
      background-color: var(--dot-warn);
    }

    .dot.err {
      background-color: var(--dot-err);
    }

    h1 {
      margin: 0 0 8px 0;
      font-size: 20px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.25;
    }

    .desc {
      margin: 0 0 20px 0;
      font-size: 14px;
      line-height: 1.5;
      color: var(--text-muted);
    }

    .meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      margin-bottom: 20px;
      background: var(--surface-subtle);
      border: 1px solid var(--border);
      border-radius: 10px;
      font-size: 13px;
    }

    .meta-label {
      color: var(--text-muted);
    }

    .meta-value {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      font-weight: 500;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 42px;
      padding: 0 16px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 500;
      font-family: inherit;
      text-decoration: none;
      cursor: pointer;
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }

    .btn-primary {
      background: var(--accent);
      color: var(--accent-text);
      border: 1px solid transparent;
    }

    .btn-primary:hover {
      background: var(--accent-hover);
    }

    .btn-secondary {
      background: transparent;
      color: var(--text-muted);
      border: 1px solid var(--border);
    }

    .btn-secondary:hover {
      color: var(--text);
      background: var(--surface-subtle);
    }

    .footer-link {
      display: block;
      margin-top: 14px;
      text-align: center;
      font-size: 12px;
      color: var(--text-muted);
      text-decoration: none;
      transition: color 0.15s ease;
    }

    .footer-link:hover {
      color: var(--text);
    }

    .hidden {
      display: none;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="top-bar">
      <div class="brand">
        <svg class="brand-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
        </svg>
        <span>BetterYandexMusic</span>
      </div>
      <div class="status">
        <span id="status-dot" class="dot"></span>
        <span id="status-text">Подключение</span>
      </div>
    </div>

    <h1 id="title-text">Вход в комнату</h1>
    <p id="desc-text" class="desc">Передаём параметры комнаты в десктопное приложение Яндекс Музыки…</p>

    <div id="room-meta" class="meta hidden">
      <span class="meta-label">Комната</span>
      <span id="room-code" class="meta-value"></span>
    </div>

    <div class="actions">
      <button id="main-btn" type="button" class="btn btn-primary hidden">Открыть в браузере</button>
    </div>
    <a href="https://github.com/IvanForze/BetterYandexMusic" target="_blank" rel="noopener noreferrer" class="footer-link">GitHub проекта</a>
  </main>

  <script nonce="${safeNonce}">
    (function () {
      var ROOM_RE = /^[a-zA-Z0-9_-]{1,64}$/;
      var params = new URLSearchParams(window.location.search);
      var room = (params.get('room') || '').trim();
      var server = (params.get('server') || window.location.origin).trim();

      var statusDot = document.getElementById('status-dot');
      var statusText = document.getElementById('status-text');
      var titleText = document.getElementById('title-text');
      var descText = document.getElementById('desc-text');
      var roomMeta = document.getElementById('room-meta');
      var roomCode = document.getElementById('room-code');
      var mainBtn = document.getElementById('main-btn');

      function setDotState(cls) {
        statusDot.className = cls ? 'dot ' + cls : 'dot';
      }

      function openInWeb() {
        var target = 'https://music.yandex.ru/?sync_code=' + encodeURIComponent(room) + '&sync_server=' + encodeURIComponent(server);
        window.location.href = target;
      }

      function handleSuccess() {
        setDotState('ok');
        statusText.textContent = 'Подключено';
        titleText.textContent = 'Готово';
        descText.textContent = 'Десктопное приложение Яндекс Музыки подключилось к комнате. Эту вкладку можно закрыть или также открыть комнату в браузере.';
        mainBtn.className = 'btn btn-secondary';
        mainBtn.textContent = 'Открыть в веб-версии';
      }

      function handleFail() {
        setDotState('warn');
        statusText.textContent = 'Нет ответа';
        titleText.textContent = 'Приложение не запущено';
        descText.textContent = 'Локальное приложение Яндекс Музыки не отвечает. Можно подключиться к комнате в веб-версии.';
        mainBtn.className = 'btn btn-primary';
        mainBtn.textContent = 'Открыть в браузере';
      }

      if (!ROOM_RE.test(room)) {
        setDotState('err');
        statusText.textContent = 'Ошибка';
        titleText.textContent = 'Некорректная ссылка';
        descText.textContent = 'В ссылке отсутствует корректный идентификатор комнаты. Попросите отправить приглашение ещё раз.';
        return;
      }

      roomCode.textContent = room;
      roomMeta.classList.remove('hidden');
      mainBtn.addEventListener('click', openInWeb);

      var localApiUrl = 'http://127.0.0.1:19090/join?room=' + encodeURIComponent(room) + '&server=' + encodeURIComponent(server);
      var settled = false;
      var timeoutId = setTimeout(function () {
        if (settled) return;
        settled = true;
        handleFail();
      }, 2000);

      fetch(localApiUrl)
        .then(function (res) { return res.json(); })
        .then(function (data) {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutId);
          if (data && data.success) {
            handleSuccess();
          } else {
            handleFail();
          }
        })
        .catch(function () {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutId);
          handleFail();
        });
    })();
  </script>
</body>
</html>`;
}
