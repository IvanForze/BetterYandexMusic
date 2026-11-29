// ==========================================
// SCROBBLER SETTINGS UI INJECTOR (Polished & Resilient)
// ==========================================

// Имитация contextBridge для браузерного расширения через window.postMessage
if (!window.__ymSyncBridge && typeof window.ScrobblerService === 'undefined') {
  function callScrobblerApi(method, args) {
    return new Promise((resolve, reject) => {
      const nonce = Math.random().toString();
      const handler = (event) => {
        if (event.source !== window || !event.data || event.data.type !== 'YM_SCROBBLER_API_RESPONSE' || event.data.nonce !== nonce) return;
        window.removeEventListener('message', handler);
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data.result);
      };
      window.addEventListener('message', handler);
      window.postMessage({ type: 'YM_SCROBBLER_API_CALL', method, args, nonce }, '*');
    });
  }

  window.__ymSyncBridge = {
    sendScrobblerSettings: (settings) => window.postMessage({ type: 'YM_SCROBBLER_SETTINGS_CHANGED', settings }, '*'),
    lastFmGetToken: (k, s) => callScrobblerApi('lastFmGetToken', [k, s]),
    lastFmGetSession: (t, k, s) => callScrobblerApi('lastFmGetSession', [t, k, s]),
    listenBrainzValidateToken: (t) => callScrobblerApi('listenBrainzValidateToken', [t])
  };
}

let lastFmPendingToken = null;

function syncSettingsToPreload() {
  const settings = {
    lastfmEnabled: localStorage.getItem('ymScrobblerLastfmEnabled') === 'true',
    lastfmSessionKey: localStorage.getItem('ymScrobblerLastfmSessionKey') || '',
    lastfmUsername: localStorage.getItem('ymScrobblerLastfmUsername') || '',
    lastfmApiKey: localStorage.getItem('ymScrobblerLastfmApiKey') || '',
    lastfmSecret: localStorage.getItem('ymScrobblerLastfmSecret') || '',
    listenbrainzEnabled: localStorage.getItem('ymScrobblerListenbrainzEnabled') === 'true',
    listenbrainzToken: localStorage.getItem('ymScrobblerListenbrainzToken') || '',
    listenbrainzUsername: localStorage.getItem('ymScrobblerListenbrainzUsername') || ''
  };
  
  if (window.__ymSyncBridge && typeof window.__ymSyncBridge.sendScrobblerSettings === 'function') {
    window.__ymSyncBridge.sendScrobblerSettings(settings);
  } else {
    window.postMessage({
      type: 'YM_SCROBBLER_SETTINGS_CHANGED',
      settings: settings
    }, '*');
  }
}

// Первичная синхронизация при загрузке
setTimeout(syncSettingsToPreload, 2000);


function checkAndInjectSettings() {
  if (!window.location.pathname.includes('/settings')) {
    return;
  }
  
  // Проверяем, не внедрено ли уже в DOM
  if (document.getElementById('ym-scrobbler-settings-block')) {
    return;
  }
  
  // Ищем список настроек по data-test-id (надежный способ)
  let listContainer = document.querySelector('[data-test-id="SETTINGS_LIST"]');
  
  if (!listContainer) {
    // Резервный способ: ищем по тексту элементов
    const divs = Array.from(document.querySelectorAll('div, span, p, h2, h3'));
    const targetTextElement = divs.find(el => {
      if (el.children.length > 0) return false;
      const text = el.textContent || '';
      return text.includes('Офлайн-режим') || text.includes('Плавные переходы') || text.includes('О приложении') || text.includes('Внешний вид') || text.includes('Язык') || text.includes('Качество звука');
    });

    if (!targetTextElement) return;

    let itemNode = targetTextElement;
    while (itemNode && itemNode.parentElement && itemNode.parentElement.tagName !== 'UL' && itemNode.parentElement.children.length < 3) {
      itemNode = itemNode.parentElement;
    }

    listContainer = itemNode ? itemNode.parentElement : null;
  }

  if (!listContainer) return;

  // Создаем блок настроек скроблинга
  const block = document.createElement('div');
  block.id = 'ym-scrobbler-settings-block';
  block.className = 'ym-settings-section';
  block.style.width = '100%';
  block.style.boxSizing = 'border-box';
  block.style.fontFamily = 'Yandex Sans Text, Arial, sans-serif';

  // Загружаем сохраненные значения
  const lastfmEnabled = localStorage.getItem('ymScrobblerLastfmEnabled') === 'true';
  const lastfmUsername = localStorage.getItem('ymScrobblerLastfmUsername') || '';
  const lastfmSessionKey = localStorage.getItem('ymScrobblerLastfmSessionKey') || '';
  const lastfmApiKey = localStorage.getItem('ymScrobblerLastfmApiKey') || '';
  const lastfmSecret = localStorage.getItem('ymScrobblerLastfmSecret') || '';
  
  const listenbrainzEnabled = localStorage.getItem('ymScrobblerListenbrainzEnabled') === 'true';
  const listenbrainzToken = localStorage.getItem('ymScrobblerListenbrainzToken') || '';
  const listenbrainzUsername = localStorage.getItem('ymScrobblerListenbrainzUsername') || '';

  // Читаем настройку дизайна Моей волны
  const vibeDesignMode = localStorage.getItem('ymVibeDesignMode') || 'default';
  // Читаем настройку кастомных текстов
  const customLyricsMode = localStorage.getItem('ymCustomLyricsMode') || 'fallback';
  // Читаем настройку качества скачивания треков
  const downloadQuality = localStorage.getItem('ymDownloadPreferredQuality') || localStorage.getItem('ymDownloadQuality') || 'lossless';
  // Читаем настройки папки сохранения и автооткрытия
  const downloadDir = localStorage.getItem('ymDownloadDirectory') || '';
  const downloadAutoOpen = localStorage.getItem('ymDownloadAutoOpenFolder') === 'true';
  // Читаем настройку масштаба
  let savedScale = 1.0;
  try {
    if (window.ymScaleChanger && typeof window.ymScaleChanger.getScale === 'function') {
      savedScale = window.ymScaleChanger.getScale();
    } else {
      const stored = localStorage.getItem('ym-interface-scale') || localStorage.getItem('scale-changer/savedScale');
      if (stored) savedScale = parseFloat(stored) || 1.0;
    }
  } catch (e) {
    savedScale = 1.0;
  }

  block.innerHTML = `
    <!-- Заголовок секции BetterYandexMusic -->
    <div style="display: flex; align-items: center; justify-content: space-between; padding: 24px 0 8px 0;">
      <div class="ym-settings-section-title" style="font-size: 17px; font-weight: 700; letter-spacing: -0.2px;">BetterYandexMusic</div>
      <button type="button" id="ym-settings-whats-new-btn" class="ym-btn ym-settings-whats-new-btn" style="padding: 5px 12px; border-radius: 9999px; border: none; font-size: 12px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px; box-shadow: none; transform: none; transition: background 0.15s ease;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
        Что нового (v1.4.0)
      </button>
    </div>
    
    <!-- Секция Масштаб интерфейса -->
    <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Масштаб интерфейса</div>
        <div class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          Увеличение или уменьшение размера элементов приложения (<span style="opacity: 0.8;">Ctrl +, Ctrl -, Ctrl 0 или Ctrl + колесо мыши</span>)
        </div>
        <div style="display: flex; align-items: center; gap: 12px; max-width: 480px; margin-top: 10px;">
          <button type="button" id="ym-scale-dec-btn" class="ym-btn ym-scale-btn" style="width: 32px; height: 32px; padding: 0; border-radius: 8px; cursor: pointer; font-size: 16px; font-weight: bold; display: flex; align-items: center; justify-content: center;">−</button>
          <input type="range" id="ym-scale-slider" class="ym-scale-slider" min="0.4" max="2.0" step="0.05" value="${savedScale}" style="flex: 1; cursor: pointer;">
          <button type="button" id="ym-scale-inc-btn" class="ym-btn ym-scale-btn" style="width: 32px; height: 32px; padding: 0; border-radius: 8px; cursor: pointer; font-size: 16px; font-weight: bold; display: flex; align-items: center; justify-content: center;">+</button>
          <span id="ym-scale-val-label" class="ym-scale-val-label" style="min-width: 52px; font-size: 14px; font-weight: 700; text-align: center;">${Math.round(savedScale * 100)}%</span>
          <button type="button" id="ym-scale-reset-btn" class="ym-btn ym-scale-btn" style="padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600;">100%</button>
        </div>
        <div style="display: flex; gap: 6px; margin-top: 10px;">
          <button type="button" class="ym-scale-preset-btn ym-btn" data-scale="0.8" style="padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 11px;">80%</button>
          <button type="button" class="ym-scale-preset-btn ym-btn" data-scale="0.9" style="padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 11px;">90%</button>
          <button type="button" class="ym-scale-preset-btn ym-btn" data-scale="1.0" style="padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 11px;">100%</button>
          <button type="button" class="ym-scale-preset-btn ym-btn" data-scale="1.1" style="padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 11px;">110%</button>
          <button type="button" class="ym-scale-preset-btn ym-btn" data-scale="1.25" style="padding: 4px 10px; border-radius: 6px; cursor: pointer; font-size: 11px;">125%</button>
        </div>
      </div>
    </div>

    <!-- Секция Дизайн Моей волны -->
    <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Интерфейс Главной («Моя волна»)</div>
        <div class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          Внешний вид страницы Моей волны: скрыть вертикальное колесо жанров или оставить по умолчанию
        </div>
        <div style="max-width: 420px; margin-top: 8px;">
          <select id="ym-vibe-design-mode" class="ym-select">
            <option value="default" ${vibeDesignMode === 'default' ? 'selected' : ''}>По умолчанию (с колесом волны)</option>
            <option value="no_wheel" ${vibeDesignMode === 'no_wheel' ? 'selected' : ''}>Без карусели (компактный вид)</option>
            <option value="vibe_with_landing" ${vibeDesignMode === 'vibe_with_landing' ? 'selected' : ''}>Моя волна с лентой рекомендаций</option>
            <option value="classic" ${vibeDesignMode === 'classic' ? 'selected' : ''}>Старый дизайн (в разработке)</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Секция Текст Песен -->
    <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Текст песен (LRCLib / Genius)</div>
        <div class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          Замещение официальных текстов песен альтернативными источниками
        </div>
        <div style="max-width: 420px; margin-top: 8px;">
          <select id="ym-custom-lyrics-mode" class="ym-select">
            <option value="disabled" ${customLyricsMode === 'disabled' ? 'selected' : ''}>Выключить</option>
            <option value="fallback" ${customLyricsMode === 'fallback' ? 'selected' : ''}>Только если нет текста от Яндекса</option>
            <option value="always" ${customLyricsMode === 'always' ? 'selected' : ''}>Всегда заменять текст на свой</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Секция Скачивание треков -->
    <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Качество скачиваемых треков</div>
        <div class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          Формат и битрейт для загрузки одиночных треков и скачивания альбомов
        </div>
        <div style="max-width: 420px; margin-top: 8px;">
          <select id="ym-download-quality-select" class="ym-select">
            <option value="lossless" ${downloadQuality === 'lossless' ? 'selected' : ''}>FLAC Lossless (Максимальное качество звука)</option>
            <option value="nq" ${downloadQuality === 'nq' ? 'selected' : ''}>MP3 320 kbps (Высокое качество, экономия места)</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Секция Папка для сохранения (только для Electron Desktop) -->
    <div id="ym-download-dir-section" class="ym-settings-item" style="display: none; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Папка для сохранения музыки</div>
        <div class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          Куда сохранять скачанные треки (для альбомов внутри автоматически создаётся своя подпапка)
        </div>
        <div style="max-width: 540px; margin-top: 8px; display: flex; align-items: center; gap: 8px;">
          <input type="text" id="ym-download-dir-input" class="ym-input" value="${downloadDir}" placeholder="По умолчанию (Загрузки/BetterYandexMusic)" style="flex: 1; min-width: 0; padding: 7px 12px; font-size: 13px; border-radius: 8px;" readonly>
          <button type="button" id="ym-download-dir-browse-btn" class="ym-btn-secondary" style="white-space: nowrap; padding: 7px 14px; border-radius: 8px; font-size: 13px; cursor: pointer;">Обзор...</button>
          <button type="button" id="ym-download-dir-open-btn" class="ym-btn-secondary" style="white-space: nowrap; padding: 7px 10px; border-radius: 8px; font-size: 13px; cursor: pointer;" title="Открыть папку в Проводнике">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
          </button>
          <button type="button" id="ym-download-dir-reset-btn" class="ym-btn-secondary" style="white-space: nowrap; padding: 7px 12px; border-radius: 8px; font-size: 12px; cursor: pointer;" title="Сбросить на значение по умолчанию">Сброс</button>
        </div>
      </div>
    </div>

    <!-- Секция Автоматическое открытие папки после скачивания (только для Electron Desktop) -->
    <div id="ym-download-autoopen-section" class="ym-settings-item" style="display: none; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Открывать папку после скачивания</div>
        <div class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          Автоматически показывать файл в Проводнике Windows сразу после сохранения
        </div>
        <div style="max-width: 420px; margin-top: 8px;">
          <select id="ym-download-autoopen-select" class="ym-select">
            <option value="false" ${!downloadAutoOpen ? 'selected' : ''}>Не открывать автоматически (Рекомендуется)</option>
            <option value="true" ${downloadAutoOpen ? 'selected' : ''}>Открывать папку в Проводнике</option>
          </select>
        </div>
      </div>
    </div>

    <!-- Секция Локальный Сервер (только для Electron) -->
    <div id="ym-local-server-section" style="display: none;">
      <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
        <div style="flex: 1; padding-right: 16px;">
          <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Сервер синхронизации</div>
          <div id="ym-local-server-status" class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
            Остановлен
          </div>
          <div style="max-width: 420px; margin-top: 8px; display: flex; align-items: center; gap: 8px;">
            <button id="ym-local-server-btn" class="ym-btn-secondary" style="white-space: nowrap; padding: 6px 14px; border-radius: 999px; font-size: 13px; font-weight: 500; cursor: pointer; transition: background-color 0.2s, transform 0.1s;">Запустить сервер</button>
            <input id="ym-local-server-url" type="text" class="ym-input" readonly placeholder="Здесь появится ссылка" style="flex: 1; padding: 6px 12px; border-radius: 8px; font-size: 13px; outline: none; box-sizing: border-box; display: none;">
          </div>
          <div id="ym-local-server-error" style="color: #ff4d4d; font-size: 12px; margin-top: 6px; display: none;"></div>
        </div>
      </div>
    </div>

    <!-- Заголовок секции Скробблинг -->
    <div class="ym-settings-section-title" style="font-size: 17px; font-weight: 700; padding: 8px 0 8px 0; letter-spacing: -0.2px;">Скроблинг</div>
    
    <!-- Секция Last.fm -->
    <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">Last.fm</div>
        <div id="ym-lastfm-status" class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          ${lastfmSessionKey ? `Подключено как: <strong class="ym-settings-strong">${lastfmUsername}</strong>` : 'Не авторизован'}
        </div>
        
        <!-- Поля ввода собственных ключей Last.fm -->
        <div id="ym-lastfm-keys-container" style="max-width: 420px; margin-bottom: 12px; display: ${lastfmSessionKey ? 'none' : 'block'};">
          <div class="ym-settings-item-subtext" style="font-size:11px; margin-bottom: 6px;">
            Создайте приложение на <a href="https://www.last.fm/api/account/create" target="_blank" class="ym-settings-link">last.fm/api/account/create</a> и укажите ключи ниже:
          </div>
          <div style="display: flex; gap: 8px; margin-bottom: 8px;">
            <input type="text" id="ym-lastfm-apikey" value="${lastfmApiKey}" placeholder="API Key" class="ym-input" style="flex: 1; min-width: 0;">
            <input type="password" id="ym-lastfm-secret" value="${lastfmSecret}" placeholder="Shared Secret" class="ym-input" style="flex: 1; min-width: 0;">
          </div>
        </div>

        <div id="ym-lastfm-actions">
          ${lastfmSessionKey ? 
            `<button id="ym-lastfm-logout-btn" class="ym-btn-secondary">Выйти</button>` :
            `<button id="ym-lastfm-login-btn" class="ym-btn-primary">Войти через Last.fm</button>
             <button id="ym-lastfm-confirm-btn" class="ym-btn-secondary" style="display:none; margin-left: 8px;">Я подтвердил авторизацию</button>`
          }
        </div>
      </div>
      <div style="padding-top: 2px;">
        <label class="ym-switch">
          <input type="checkbox" role="switch" id="ym-lastfm-toggle" ${lastfmEnabled ? 'checked' : ''}>
          <span class="ym-slider"></span>
        </label>
      </div>
    </div>

    <!-- Секция ListenBrainz -->
    <div class="ym-settings-item" style="display: flex; justify-content: space-between; align-items: flex-start; padding: 14px 0; min-height: 52px; box-sizing: border-box;">
      <div style="flex: 1; padding-right: 16px;">
        <div class="ym-settings-item-title" style="font-size: 15px; font-weight: 600; margin-bottom: 3px;">ListenBrainz</div>
        <div id="ym-listenbrainz-status" class="ym-settings-item-status" style="font-size: 13px; line-height: 17px; margin-bottom: 8px;">
          ${listenbrainzUsername ? `Подключено как: <strong class="ym-settings-strong">${listenbrainzUsername}</strong>` : 'Не подключено'}
        </div>
        
        <div style="max-width: 420px; margin-top: 8px;">
          <div style="display: flex; gap: 8px; align-items: center;">
            <input type="password" id="ym-listenbrainz-token" value="${listenbrainzToken}" placeholder="Токен пользователя (User Token)" class="ym-input" style="flex: 1; min-width: 0;">
            <button id="ym-listenbrainz-save-btn" class="ym-btn-secondary">Сохранить</button>
          </div>
        </div>
      </div>
      <div style="padding-top: 2px;">
        <label class="ym-switch">
          <input type="checkbox" role="switch" id="ym-listenbrainz-toggle" ${listenbrainzEnabled ? 'checked' : ''}>
          <span class="ym-slider"></span>
        </label>
      </div>
    </div>

    <style>
      /* Изолированные токены для секции настроек BYM:
         1) При активной теме BYM (data-bym-theme) берутся --bym-* из themes.js.
         2) В стандартном режиме берутся нативные токены Яндекс Музыки (--ym-controls-color-*),
            что исключает конфликт с внешними переменными вроде --color-text-primary в браузере
            и с классом .ym-light-theme при включении темных/черных тем BYM. */
      #ym-scrobbler-settings-block {
        --ym-set-text-primary: var(--bym-text-primary, var(--ym-controls-color-primary-text-enabled_variant, #ffffff));
        --ym-set-text-secondary: var(--bym-text-secondary, var(--ym-controls-color-primary-text-enabled, rgba(255, 255, 255, 0.6)));
        --ym-set-text-tertiary: var(--bym-text-tertiary, var(--ym-controls-color-primary-text-enabled, rgba(255, 255, 255, 0.5)));
        --ym-set-bg-secondary: var(--bym-bg-secondary, var(--ym-controls-color-secondary-default-enabled, rgba(255, 255, 255, 0.08)));
        --ym-set-bg-tertiary: var(--bym-bg-tertiary, var(--ym-controls-color-secondary-default-hovered, rgba(255, 255, 255, 0.14)));
        --ym-set-divider: var(--bym-border-primary, var(--ym-outline-color-primary-disabled, rgba(255, 255, 255, 0.08)));
        --ym-set-border: var(--bym-border-primary, var(--ym-controls-color-secondary-outline-disabled_stroke, rgba(255, 255, 255, 0.14)));
        --ym-set-accent: var(--bym-accent, #ffdb4d);
        --ym-set-accent-text: var(--bym-accent, #ffdb4d);
        --ym-set-option-bg: var(--bym-option-bg, #202020);
        --ym-set-option-text: var(--bym-option-text, #ffffff);
        --ym-set-select-arrow: var(--bym-select-arrow, url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBvbHlsaW5lIHBvaW50cz0iNiA5IDEyIDE1IDE4IDkiPjwvcG9seWxpbmU+PC9zdmc+"));
        --ym-set-switch-bg: rgba(128, 128, 128, 0.25);
        color: var(--ym-set-text-primary);
      }

      /* Системная светлая тема (только когда не выбрана кастомная тема BYM и нет явного темного/черного класса) */
      @media (prefers-color-scheme: light) {
        :where(:root:not([data-bym-theme]):not(.ym-dark-theme):not(.ym-black-theme) body:not(.ym-dark-theme):not(.ym-black-theme)) #ym-scrobbler-settings-block {
          --ym-set-text-primary: var(--ym-controls-color-primary-text-enabled_variant, #1a1a1a);
          --ym-set-text-secondary: var(--ym-controls-color-primary-text-enabled, rgba(0, 0, 0, 0.6));
          --ym-set-text-tertiary: var(--ym-controls-color-primary-text-enabled, rgba(0, 0, 0, 0.5));
          --ym-set-bg-secondary: var(--ym-controls-color-secondary-default-enabled, rgba(0, 0, 0, 0.05));
          --ym-set-bg-tertiary: var(--ym-controls-color-secondary-default-hovered, rgba(0, 0, 0, 0.1));
          --ym-set-divider: var(--ym-outline-color-primary-disabled, rgba(0, 0, 0, 0.08));
          --ym-set-border: var(--ym-controls-color-secondary-outline-disabled_stroke, rgba(0, 0, 0, 0.15));
          --ym-set-accent-text: #9a6700;
          --ym-set-option-bg: #ffffff;
          --ym-set-option-text: #1a1a1a;
          --ym-set-select-arrow: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDAwMDAwIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBvbHlsaW5lIHBvaW50cz0iNiA5IDEyIDE1IDE4IDkiPjwvcG9seWxpbmU+PC9zdmc+");
          --ym-set-switch-bg: rgba(0, 0, 0, 0.15);
        }
      }

      /* Нативная светлая тема Яндекс Музыки (только когда не активна кастомная тема BYM) */
      :root:not([data-bym-theme]) .ym-light-theme #ym-scrobbler-settings-block,
      html.ym-light-theme:not([data-bym-theme]) #ym-scrobbler-settings-block {
        --ym-set-text-primary: var(--ym-controls-color-primary-text-enabled_variant, #1a1a1a);
        --ym-set-text-secondary: var(--ym-controls-color-primary-text-enabled, rgba(0, 0, 0, 0.6));
        --ym-set-text-tertiary: var(--ym-controls-color-primary-text-enabled, rgba(0, 0, 0, 0.5));
        --ym-set-bg-secondary: var(--ym-controls-color-secondary-default-enabled, rgba(0, 0, 0, 0.05));
        --ym-set-bg-tertiary: var(--ym-controls-color-secondary-default-hovered, rgba(0, 0, 0, 0.1));
        --ym-set-divider: var(--ym-outline-color-primary-disabled, rgba(0, 0, 0, 0.08));
        --ym-set-border: var(--ym-controls-color-secondary-outline-disabled_stroke, rgba(0, 0, 0, 0.15));
        --ym-set-accent-text: #9a6700;
        --ym-set-option-bg: #ffffff;
        --ym-set-option-text: #1a1a1a;
        --ym-set-select-arrow: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDAwMDAwIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBvbHlsaW5lIHBvaW50cz0iNiA5IDEyIDE1IDE4IDkiPjwvcG9seWxpbmU+PC9zdmc+");
        --ym-set-switch-bg: rgba(0, 0, 0, 0.15);
      }

      /* Нативная темная или черная тема Яндекс Музыки (перекрывает системный prefers-color-scheme: light) */
      :root:not([data-bym-theme]) .ym-dark-theme #ym-scrobbler-settings-block,
      :root:not([data-bym-theme]) .ym-black-theme #ym-scrobbler-settings-block,
      html.ym-dark-theme:not([data-bym-theme]) #ym-scrobbler-settings-block,
      html.ym-black-theme:not([data-bym-theme]) #ym-scrobbler-settings-block {
        --ym-set-text-primary: var(--ym-controls-color-primary-text-enabled_variant, #ffffff);
        --ym-set-text-secondary: var(--ym-controls-color-primary-text-enabled, rgba(255, 255, 255, 0.6));
        --ym-set-text-tertiary: var(--ym-controls-color-primary-text-enabled, rgba(255, 255, 255, 0.5));
        --ym-set-bg-secondary: var(--ym-controls-color-secondary-default-enabled, rgba(255, 255, 255, 0.08));
        --ym-set-bg-tertiary: var(--ym-controls-color-secondary-default-hovered, rgba(255, 255, 255, 0.14));
        --ym-set-divider: var(--ym-outline-color-primary-disabled, rgba(255, 255, 255, 0.08));
        --ym-set-border: var(--ym-controls-color-secondary-outline-disabled_stroke, rgba(255, 255, 255, 0.14));
        --ym-set-accent-text: #ffdb4d;
        --ym-set-option-bg: #202020;
        --ym-set-option-text: #ffffff;
        --ym-set-select-arrow: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmZmZmIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCI+PHBvbHlsaW5lIHBvaW50cz0iNiA5IDEyIDE1IDE4IDkiPjwvcG9seWxpbmU+PC9zdmc+");
        --ym-set-switch-bg: rgba(128, 128, 128, 0.25);
      }

      #ym-scrobbler-settings-block .ym-settings-section-title {
        color: var(--ym-set-text-primary) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-item-title {
        color: var(--ym-set-text-primary) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-item-status {
        color: var(--ym-set-text-secondary) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-item-status span {
        color: inherit !important;
      }
      #ym-scrobbler-settings-block .ym-settings-strong {
        color: var(--ym-set-text-primary) !important;
        font-weight: 600;
      }
      #ym-scrobbler-settings-block .ym-settings-item-subtext {
        color: var(--ym-set-text-tertiary) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-link {
        color: var(--ym-set-accent-text) !important;
        text-decoration: underline;
      }
      #ym-scrobbler-settings-block .ym-settings-whats-new-btn {
        background: var(--ym-set-bg-secondary) !important;
        color: var(--ym-set-accent-text) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-whats-new-btn:hover {
        background: var(--ym-set-bg-tertiary) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-whats-new-btn svg {
        color: inherit !important;
        stroke: currentColor !important;
      }
      #ym-scrobbler-settings-block .ym-scale-btn {
        background: var(--ym-set-bg-secondary) !important;
        border: 1px solid var(--ym-set-border) !important;
        color: var(--ym-set-text-primary) !important;
      }
      #ym-scrobbler-settings-block .ym-scale-btn:hover {
        background: var(--ym-set-bg-tertiary) !important;
      }
      #ym-scrobbler-settings-block .ym-scale-slider {
        accent-color: var(--ym-set-accent);
      }
      #ym-scrobbler-settings-block .ym-scale-val-label {
        color: var(--ym-set-accent-text) !important;
      }
      #ym-scrobbler-settings-block .ym-scale-preset-btn {
        background: var(--ym-set-bg-secondary) !important;
        border: 1px solid var(--ym-set-border) !important;
        color: var(--ym-set-text-secondary) !important;
      }
      #ym-scrobbler-settings-block .ym-scale-preset-btn:hover {
        background: var(--ym-set-bg-tertiary) !important;
        color: var(--ym-set-text-primary) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-item {
        border-bottom: 1px solid var(--ym-set-divider) !important;
      }
      #ym-scrobbler-settings-block .ym-settings-divider {
        background: var(--ym-set-divider) !important;
      }

      /* Кнопки в стиле Яндекс Музыки */
      #ym-scrobbler-settings-block .ym-btn-primary {
        background: var(--ym-set-accent) !important;
        color: #000000 !important;
        border: none;
        padding: 6px 16px;
        border-radius: 20px;
        font-weight: 600;
        font-size: 13px;
        cursor: pointer;
        transition: transform 0.1s, opacity 0.15s;
        font-family: inherit;
      }
      #ym-scrobbler-settings-block .ym-btn-primary:hover {
        opacity: 0.9;
      }
      #ym-scrobbler-settings-block .ym-btn-primary:active {
        transform: scale(0.97);
      }
      
      #ym-scrobbler-settings-block .ym-btn-secondary {
        background: var(--ym-set-bg-secondary) !important;
        color: var(--ym-set-text-primary) !important;
        border: 1px solid var(--ym-set-border) !important;
        padding: 6px 16px;
        border-radius: 20px;
        font-weight: 600;
        font-size: 13px;
        cursor: pointer;
        transition: transform 0.1s, background 0.15s;
        font-family: inherit;
      }
      #ym-scrobbler-settings-block .ym-btn-secondary:hover {
        background: var(--ym-set-bg-tertiary) !important;
      }
      #ym-scrobbler-settings-block .ym-btn-secondary:active {
        transform: scale(0.97);
      }

      /* Инпуты */
      #ym-scrobbler-settings-block .ym-input {
        background: var(--ym-set-bg-secondary) !important;
        border: 1px solid var(--ym-set-border) !important;
        color: var(--ym-set-text-primary) !important;
        padding: 7px 14px;
        border-radius: 20px;
        font-size: 13px;
        outline: none;
        transition: border-color 0.2s, background 0.2s;
        font-family: inherit;
        box-sizing: border-box;
        width: 100%;
      }
      #ym-scrobbler-settings-block .ym-input:focus {
        border-color: var(--ym-set-accent) !important;
        background: var(--ym-set-bg-tertiary) !important;
      }
      #ym-scrobbler-settings-block .ym-input::placeholder {
        color: var(--ym-set-text-tertiary) !important;
      }

      /* Свичи (Тумблеры) 1-в-1 как нативный switch Яндекс Музыки */
      #ym-scrobbler-settings-block .ym-switch {
        position: relative;
        display: inline-block;
        width: 2rem;
        height: 1.25rem;
        flex-shrink: 0;
      }
      #ym-scrobbler-settings-block .ym-switch input {
        position: absolute;
        opacity: 0;
        width: 0;
        height: 0;
        margin: 0;
      }
      #ym-scrobbler-settings-block .ym-slider {
        position: absolute;
        inset: 0;
        cursor: pointer;
        border: none;
        padding: 0;
        overflow: hidden;
        border-radius: var(--ym-radius-size-xxxl, 6.25rem);
        background-color: var(--ym-controls-color-secondary-default-enabled, hsla(0, 0%, 100%, 0.08)) !important;
        backdrop-filter: saturate(180%) blur(0.9375rem);
        -webkit-backdrop-filter: saturate(180%) blur(0.9375rem);
        transition: background-color var(--ym-duration-transition, 0.3s);
      }
      #ym-scrobbler-settings-block .ym-switch:hover .ym-slider {
        background-color: var(--ym-controls-color-secondary-default-hovered, hsla(0, 0%, 100%, 0.12)) !important;
      }
      #ym-scrobbler-settings-block .ym-switch input:focus-visible + .ym-slider {
        background-color: var(--ym-controls-color-secondary-default-hovered, hsla(0, 0%, 100%, 0.12)) !important;
        box-shadow: 0 0 0 0.125rem var(--ym-controls-color-secondary-default-focused_stroke, hsla(0, 0%, 100%, 0.5));
      }
      #ym-scrobbler-settings-block .ym-slider:before {
        position: absolute;
        content: "";
        width: 1rem;
        height: 1rem;
        top: 0.125rem;
        left: 0.125rem;
        border-radius: var(--ym-radius-size-round, 50%);
        background-color: var(--ym-controls-color-secondary-on_default-enabled_variant, hsla(0, 0%, 100%, 0.5));
        transition: transform var(--ym-duration-transition, 0.3s), background-color var(--ym-duration-transition, 0.3s);
      }
      #ym-scrobbler-settings-block .ym-switch:hover input:not(:checked) + .ym-slider:before,
      #ym-scrobbler-settings-block .ym-switch input:not(:checked):focus-visible + .ym-slider:before {
        background-color: var(--ym-controls-color-secondary-on_default-hovered, #e6e6e6);
      }
      #ym-scrobbler-settings-block .ym-switch input:checked + .ym-slider {
        background-color: var(--ym-controls-color-primary-default-enabled, #ff0) !important;
      }
      #ym-scrobbler-settings-block .ym-switch:hover input:checked + .ym-slider {
        background-color: var(--ym-controls-color-primary-default-hovered, #dada0b) !important;
      }
      #ym-scrobbler-settings-block .ym-switch input:checked:focus-visible + .ym-slider {
        background-color: var(--ym-controls-color-primary-default-hovered, #dada0b) !important;
        box-shadow: 0 0 0 0.125rem var(--ym-controls-color-primary-default-focused_stroke, rgba(255, 255, 0, 0.5));
      }
      #ym-scrobbler-settings-block .ym-switch input:checked + .ym-slider:before {
        transform: translateX(var(--ym-spacer-size-m, 0.75rem));
        background-color: var(--ym-controls-color-primary-on_default-enabled, #000000);
      }
      @media screen and (prefers-reduced-motion: reduce) {
        #ym-scrobbler-settings-block .ym-slider,
        #ym-scrobbler-settings-block .ym-slider:before {
          transition: none;
        }
      }

      /* Селект */
      #ym-scrobbler-settings-block .ym-select {
        background-color: var(--ym-set-bg-secondary) !important;
        border: 1px solid var(--ym-set-border) !important;
        color: var(--ym-set-text-primary) !important;
        padding: 7px 36px 7px 14px;
        border-radius: 8px;
        font-size: 13px;
        outline: none;
        transition: border-color 0.2s, background 0.2s;
        font-family: inherit;
        box-sizing: border-box;
        width: 100%;
        cursor: pointer;
        appearance: none;
        -webkit-appearance: none;
        background-image: var(--ym-set-select-arrow);
        background-repeat: no-repeat;
        background-position: right 14px center;
        background-size: 16px;
      }
      #ym-scrobbler-settings-block .ym-select:focus {
        border-color: var(--ym-set-accent) !important;
        background-color: var(--ym-set-bg-tertiary) !important;
      }
      #ym-scrobbler-settings-block .ym-select option {
        background: var(--ym-set-option-bg);
        color: var(--ym-set-option-text);
      }
    </style>
  `;

  // Находим самый первый элемент настроек в списке (обычно это ряд содержащий "Офлайн-режим" или первый дочерний элемент списка)
  // Вставляем НАШ блок строго ПЕРЕД первым элементом настроек, но ПОСЛЕ заголовка/хедера.
  // Это гарантирует, что блок попадет в прокручиваемый список настроек, не налезая на шапку «Настройки».
  const firstSettingsItem = listContainer.querySelector('div, li');
  if (firstSettingsItem) {
    listContainer.insertBefore(block, firstSettingsItem);
  } else {
    listContainer.appendChild(block);
  }

  // === Обработчики Масштаба Интерфейса ===
  const scaleSlider = block.querySelector('#ym-scale-slider');
  const scaleLabel = block.querySelector('#ym-scale-val-label');
  const scaleDecBtn = block.querySelector('#ym-scale-dec-btn');
  const scaleIncBtn = block.querySelector('#ym-scale-inc-btn');
  const scaleResetBtn = block.querySelector('#ym-scale-reset-btn');
  const scalePresetBtns = block.querySelectorAll('.ym-scale-preset-btn');

  function updateSettingsScaleUI(scale) {
    const rounded = Math.round(scale * 100) / 100;
    if (scaleSlider) scaleSlider.value = rounded;
    if (scaleLabel) scaleLabel.textContent = `${Math.round(rounded * 100)}%`;
  }

  function getCurrentScaleValue() {
    if (window.ymScaleChanger && typeof window.ymScaleChanger.getScale === 'function') {
      return window.ymScaleChanger.getScale();
    }
    const val = parseFloat(scaleSlider ? scaleSlider.value : localStorage.getItem('ym-interface-scale'));
    return (!isNaN(val) && val >= 0.4 && val <= 2.0) ? val : 1.0;
  }

  function setScaleValue(val, showToast = false) {
    const clamped = Math.min(2.0, Math.max(0.4, Math.round(val * 100) / 100));
    try {
      localStorage.setItem('ym-interface-scale', clamped.toString());
      localStorage.setItem('scale-changer/savedScale', clamped.toString());
    } catch (e) {}

    if (window.ymScaleChanger && typeof window.ymScaleChanger.setScale === 'function') {
      window.ymScaleChanger.setScale(clamped, showToast);
    } else {
      window.dispatchEvent(new CustomEvent('ym-set-scale', { detail: { scale: clamped, showToast } }));
      document.dispatchEvent(new CustomEvent('ym-set-scale', { detail: { scale: clamped, showToast } }));

      let styleEl = document.getElementById('ym-scale-changer-style');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'ym-scale-changer-style';
        (document.head || document.documentElement).appendChild(styleEl);
      }
      styleEl.textContent = `
        div[class*="DefaultLayout_root"],
        div[class*="CommonLayout_root"],
        div[class*="App_root"],
        div[class*="Layout_root"] {
          zoom: ${clamped} !important;
        }
      `;
    }
    updateSettingsScaleUI(clamped);
  }

  if (scaleSlider) {
    scaleSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (!isNaN(val)) {
        setScaleValue(val, false);
      }
    });
  }
  if (scaleDecBtn) {
    scaleDecBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const cur = getCurrentScaleValue();
      setScaleValue(cur - 0.05, true);
    });
  }
  if (scaleIncBtn) {
    scaleIncBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const cur = getCurrentScaleValue();
      setScaleValue(cur + 0.05, true);
    });
  }
  if (scaleResetBtn) {
    scaleResetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      setScaleValue(1.0, true);
    });
  }
  scalePresetBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const val = parseFloat(btn.getAttribute('data-scale'));
      if (!isNaN(val)) {
        setScaleValue(val, true);
      }
    });
  });

  const onScaleChanged = (e) => {
    if (e.detail && typeof e.detail.scale === 'number') {
      updateSettingsScaleUI(e.detail.scale);
    }
  };
  window.addEventListener('ym-scale-changed', onScaleChanged);
  document.addEventListener('ym-scale-changed', onScaleChanged);

  const vibeDesignSelect = document.getElementById('ym-vibe-design-mode');
  if (vibeDesignSelect) {
    vibeDesignSelect.addEventListener('change', (e) => {
      const mode = e.target.value;
      localStorage.setItem('ymVibeDesignMode', mode);
      if (mode === 'no_wheel') {
        document.body.classList.add('ym-vibe-no-wheel');
        document.documentElement.classList.add('ym-vibe-no-wheel');
      } else {
        document.body.classList.remove('ym-vibe-no-wheel');
        document.documentElement.classList.remove('ym-vibe-no-wheel');
      }
      if (mode === 'vibe_with_landing') {
        document.body.classList.add('ym-vibe-with-landing');
        document.documentElement.classList.add('ym-vibe-with-landing');
      } else {
        document.body.classList.remove('ym-vibe-with-landing');
        document.documentElement.classList.remove('ym-vibe-with-landing');
      }
      window.dispatchEvent(new CustomEvent('ym-vibe-mode-changed', { detail: { mode } }));
    });
  }

  const lyricsModeSelect = document.getElementById('ym-custom-lyrics-mode');
  if (lyricsModeSelect) {
    lyricsModeSelect.addEventListener('change', (e) => {
      localStorage.setItem('ymCustomLyricsMode', e.target.value);
    });
  }

  const downloadQualitySelect = document.getElementById('ym-download-quality-select');
  if (downloadQualitySelect) {
    downloadQualitySelect.addEventListener('change', (e) => {
      localStorage.setItem('ymDownloadPreferredQuality', e.target.value);
      localStorage.setItem('ymDownloadQuality', e.target.value);
    });
  }

  // === Обработчики папки сохранения и автооткрытия для Electron Desktop ===
  const isDesktopEnv = typeof window !== 'undefined' && 
    (window.navigator.userAgent.includes('Electron') || 
     (window.__ymSyncBridge && typeof window.__ymSyncBridge.sendState === 'function'));

  const dirSection = document.getElementById('ym-download-dir-section');
  const autoOpenSection = document.getElementById('ym-download-autoopen-section');

  if (isDesktopEnv) {
    if (dirSection) dirSection.style.display = 'flex';
    if (autoOpenSection) autoOpenSection.style.display = 'flex';

    const dirInput = document.getElementById('ym-download-dir-input');
    const browseBtn = document.getElementById('ym-download-dir-browse-btn');
    const openBtn = document.getElementById('ym-download-dir-open-btn');
    const resetBtn = document.getElementById('ym-download-dir-reset-btn');
    const autoOpenSelect = document.getElementById('ym-download-autoopen-select');

    function sendBridgeMsg(type, payload = {}) {
      return new Promise((resolve) => {
        const reqId = 'set_' + Math.random().toString(36).substring(2, 9);
        const timeout = setTimeout(() => {
          window.removeEventListener('message', handler);
          resolve({ ok: false, error: 'Timeout' });
        }, 5000);

        const handler = (event) => {
          if (!event.data || !event.data.__ym_sc_bridge_response || event.data.requestId !== reqId) return;
          clearTimeout(timeout);
          window.removeEventListener('message', handler);
          resolve(event.data.response || { ok: false });
        };

        window.addEventListener('message', handler);
        window.postMessage({
          __ym_sc_bridge: true,
          type,
          requestId: reqId,
          payload
        }, '*');
      });
    }

    // Если кастомный путь не задан, получаем путь по умолчанию из preload
    if (dirInput && !dirInput.value) {
      sendBridgeMsg('GET_DEFAULT_DOWNLOAD_DIR').then(res => {
        if (res && res.defaultDir && !localStorage.getItem('ymDownloadDirectory')) {
          dirInput.placeholder = res.defaultDir;
        }
      });
    }

    // Выбор папки через нативный системный диалог проводника
    if (browseBtn) {
      browseBtn.addEventListener('click', async () => {
        const current = localStorage.getItem('ymDownloadDirectory') || '';
        const res = await sendBridgeMsg('SELECT_DOWNLOAD_DIR', { defaultPath: current });
        if (res && res.ok && !res.canceled && res.folderPath) {
          localStorage.setItem('ymDownloadDirectory', res.folderPath);
          if (dirInput) dirInput.value = res.folderPath;
        }
      });
    }

    // Открыть текущую папку в Проводнике Windows
    if (openBtn) {
      openBtn.addEventListener('click', () => {
        const current = localStorage.getItem('ymDownloadDirectory') || '';
        sendBridgeMsg('OPEN_DOWNLOAD_DIR', { folderPath: current });
      });
    }

    // Сбросить путь к папке на значение по умолчанию
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        localStorage.removeItem('ymDownloadDirectory');
        if (dirInput) {
          dirInput.value = '';
          sendBridgeMsg('GET_DEFAULT_DOWNLOAD_DIR').then(res => {
            if (res && res.defaultDir) dirInput.placeholder = res.defaultDir;
          });
        }
      });
    }

    // Настройка автоматического открытия папки
    if (autoOpenSelect) {
      autoOpenSelect.addEventListener('change', (e) => {
        localStorage.setItem('ymDownloadAutoOpenFolder', e.target.value === 'true' ? 'true' : 'false');
      });
    }
  }

  const whatsNewBtn = document.getElementById('ym-settings-whats-new-btn');
  if (whatsNewBtn) {
    whatsNewBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof window.openBymReleaseNotes === 'function') {
        window.openBymReleaseNotes();
      }
    });
  }

  // === Обработчики Локального Сервера (Только для Electron) ===
  const localServerSection = document.getElementById('ym-local-server-section');
  if (window.__ymSyncBridge && window.__ymSyncBridge.startLocalServer) {
    localServerSection.style.display = 'block';
    
    const serverBtn = document.getElementById('ym-local-server-btn');
    const serverStatus = document.getElementById('ym-local-server-status');
    const serverUrl = document.getElementById('ym-local-server-url');
    const serverError = document.getElementById('ym-local-server-error');
    let isServerRunning = false;

    window.__ymSyncBridge.onServerStatus((statusData) => {
      if (statusData === true || statusData === false) return; // ignore old boolean statuses if any
      serverError.style.display = 'none';

      if (statusData.status === 'starting') {
        serverStatus.textContent = 'Запускается туннель...';
        serverBtn.textContent = 'Остановить';
        serverBtn.style.opacity = '0.5';
        serverBtn.style.pointerEvents = 'none';
        isServerRunning = true;
      } else if (statusData.status === 'running') {
        serverStatus.innerHTML = '<strong style="color: #4caf50;">Туннель открыт!</strong>';
        serverBtn.textContent = 'Остановить';
        serverBtn.style.opacity = '1';
        serverBtn.style.pointerEvents = 'auto';
        serverUrl.style.display = 'block';
        serverUrl.value = statusData.url;
        // Копируем в буфер
        navigator.clipboard.writeText(statusData.url).catch(console.error);
        isServerRunning = true;
      } else if (statusData.status === 'stopped') {
        serverStatus.textContent = 'Остановлен';
        serverBtn.textContent = 'Запустить сервер';
        serverBtn.style.opacity = '1';
        serverBtn.style.pointerEvents = 'auto';
        serverUrl.style.display = 'none';
        serverUrl.value = '';
        isServerRunning = false;
      } else if (statusData.status === 'error') {
        serverStatus.textContent = 'Ошибка запуска';
        serverBtn.textContent = 'Запустить сервер';
        serverBtn.style.opacity = '1';
        serverBtn.style.pointerEvents = 'auto';
        serverUrl.style.display = 'none';
        serverError.style.display = 'block';
        serverError.textContent = statusData.error;
        isServerRunning = false;
      }
    });

    serverBtn.addEventListener('click', () => {
      if (isServerRunning) {
        window.__ymSyncBridge.stopLocalServer();
      } else {
        serverError.style.display = 'none';
        serverStatus.textContent = 'Подготовка...';
        serverBtn.style.opacity = '0.5';
        serverBtn.style.pointerEvents = 'none';
        window.__ymSyncBridge.startLocalServer();
      }
    });
  }

  // === Обработчики Last.fm ===
  const lastfmToggle = document.getElementById('ym-lastfm-toggle');

  if (lastfmToggle) {
    lastfmToggle.addEventListener('change', (e) => {
      localStorage.setItem('ymScrobblerLastfmEnabled', e.target.checked ? 'true' : 'false');
      syncSettingsToPreload();
    });
  }

  const setupLastFmEvents = () => {
    const loginBtn = document.getElementById('ym-lastfm-login-btn');
    const confirmBtn = document.getElementById('ym-lastfm-confirm-btn');
    const logoutBtn = document.getElementById('ym-lastfm-logout-btn');

    if (loginBtn) {
      loginBtn.addEventListener('click', async () => {
        try {
          const userApiKey = document.getElementById('ym-lastfm-apikey').value.trim();
          const userSecret = document.getElementById('ym-lastfm-secret').value.trim();
          
          if (!userApiKey || !userSecret) {
            alert('Пожалуйста, введите API Key и Shared Secret от Last.fm перед авторизацией.');
            return;
          }

          loginBtn.textContent = 'Получение ссылки...';
          loginBtn.disabled = true;

          // Сохраняем ключи в localStorage
          localStorage.setItem('ymScrobblerLastfmApiKey', userApiKey);
          localStorage.setItem('ymScrobblerLastfmSecret', userSecret);
          syncSettingsToPreload();

          const bridge = window.__ymSyncBridge;
          if (!bridge || typeof bridge.lastFmGetToken !== 'function') {
            throw new Error('Функции моста недоступны');
          }

          const token = await bridge.lastFmGetToken(userApiKey, userSecret);
          lastFmPendingToken = token;

          // Открываем браузер на страницу авторизации с валидным ключом
          window.open(`https://www.last.fm/api/auth/?api_key=${userApiKey}&token=${token}`);

          loginBtn.style.display = 'none';
          confirmBtn.style.display = 'inline-block';
        } catch (err) {
          console.error(err);
          alert('Ошибка авторизации Last.fm: ' + err.message);
          loginBtn.textContent = 'Войти через Last.fm';
          loginBtn.disabled = false;
        }
      });
    }

    if (confirmBtn) {
      confirmBtn.addEventListener('click', async () => {
        try {
          confirmBtn.textContent = 'Проверка...';
          confirmBtn.disabled = true;

          const bridge = window.__ymSyncBridge;
          const userApiKey = localStorage.getItem('ymScrobblerLastfmApiKey');
          const userSecret = localStorage.getItem('ymScrobblerLastfmSecret');
          const session = await bridge.lastFmGetSession(lastFmPendingToken, userApiKey, userSecret);

          localStorage.setItem('ymScrobblerLastfmSessionKey', session.sessionKey);
          localStorage.setItem('ymScrobblerLastfmUsername', session.username);
          localStorage.setItem('ymScrobblerLastfmEnabled', 'true');

          // Обновляем UI
          document.getElementById('ym-lastfm-status').innerHTML = `Подключено как: <strong class="ym-settings-strong">${session.username}</strong>`;
          document.getElementById('ym-lastfm-actions').innerHTML = `<button id="ym-lastfm-logout-btn" class="ym-btn-secondary">Выйти</button>`;
          const keysContainer = document.getElementById('ym-lastfm-keys-container');
          if (keysContainer) keysContainer.style.display = 'none';
          if (lastfmToggle) lastfmToggle.checked = true;

          syncSettingsToPreload();
          setupLastFmEvents();
        } catch (err) {
          console.error(err);
          alert('Не удалось подтвердить авторизацию. Убедитесь, что вы нажали "Разрешить доступ" на открывшейся веб-странице Last.fm.');
          confirmBtn.textContent = 'Я подтвердил авторизацию';
          confirmBtn.disabled = false;
        }
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('ymScrobblerLastfmSessionKey');
        localStorage.removeItem('ymScrobblerLastfmUsername');
        localStorage.removeItem('ymScrobblerLastfmApiKey');
        localStorage.removeItem('ymScrobblerLastfmSecret');
        localStorage.setItem('ymScrobblerLastfmEnabled', 'false');

        document.getElementById('ym-lastfm-status').textContent = 'Не авторизован';
        document.getElementById('ym-lastfm-actions').innerHTML = `<button id="ym-lastfm-login-btn" class="ym-btn-primary">Войти через Last.fm</button>
           <button id="ym-lastfm-confirm-btn" class="ym-btn-secondary" style="display:none;">Я подтвердил авторизацию</button>`;
        
        const keysContainer = document.getElementById('ym-lastfm-keys-container');
        if (keysContainer) keysContainer.style.display = 'block';
        
        const keyInput = document.getElementById('ym-lastfm-apikey');
        const secInput = document.getElementById('ym-lastfm-secret');
        if (keyInput) keyInput.value = '';
        if (secInput) secInput.value = '';

        if (lastfmToggle) lastfmToggle.checked = false;

        syncSettingsToPreload();
        setupLastFmEvents();
      });
    }
  };

  setupLastFmEvents();

  // Настройка слушателей ListenBrainz
  const listenbrainzToggle = document.getElementById('ym-listenbrainz-toggle');
  if (listenbrainzToggle) {
    listenbrainzToggle.addEventListener('change', (e) => {
      localStorage.setItem('ymScrobblerListenbrainzEnabled', e.target.checked ? 'true' : 'false');
      syncSettingsToPreload();
    });
  }

  const saveBtn = document.getElementById('ym-listenbrainz-save-btn');
  const tokenInput = document.getElementById('ym-listenbrainz-token');
  const lbStatus = document.getElementById('ym-listenbrainz-status');

  if (saveBtn && tokenInput) {
    saveBtn.addEventListener('click', async () => {
      const token = tokenInput.value.trim();
      if (!token) {
        localStorage.removeItem('ymScrobblerListenbrainzToken');
        localStorage.removeItem('ymScrobblerListenbrainzUsername');
        localStorage.setItem('ymScrobblerListenbrainzEnabled', 'false');
        lbStatus.textContent = 'Не подключено';
        if (listenbrainzToggle) listenbrainzToggle.checked = false;
        syncSettingsToPreload();
        return;
      }

      try {
        saveBtn.textContent = 'Проверка...';
        saveBtn.disabled = true;

        const bridge = window.__ymSyncBridge;
        if (!bridge || typeof bridge.listenBrainzValidateToken !== 'function') {
          throw new Error('Функции моста недоступны');
        }

        const username = await bridge.listenBrainzValidateToken(token);
        
        localStorage.setItem('ymScrobblerListenbrainzToken', token);
        localStorage.setItem('ymScrobblerListenbrainzUsername', username);
        localStorage.setItem('ymScrobblerListenbrainzEnabled', 'true');

        lbStatus.innerHTML = `Подключено как: <strong class="ym-settings-strong">${username}</strong>`;
        if (listenbrainzToggle) listenbrainzToggle.checked = true;

        syncSettingsToPreload();
        alert('Токен ListenBrainz успешно сохранен и проверен!');
      } catch (err) {
        console.error(err);
        alert('Ошибка валидации токена ListenBrainz: ' + err.message);
      } finally {
        saveBtn.textContent = 'Сохранить';
        saveBtn.disabled = false;
      }
    });
  }
}

// Регулярно сканируем DOM на предмет нахождения на странице настроек
setInterval(checkAndInjectSettings, 1000);
