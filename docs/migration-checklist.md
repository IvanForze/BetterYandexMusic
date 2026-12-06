# Чеклист переноса фич

## Этап 0 — Фундамент
- [x] Monorepo (`pnpm workspaces`) + TypeScript (`strict: true`) + Vite + Preact + Biome + Vitest
- [x] `@bym/types` — типы Sonata, RootModel, IPC-сообщений, настроек и `FeatureModule`
- [x] `@bym/platform` — `PlatformBridge` для Extension и Electron (совместимые ключи хранилища)
- [x] `@bym/ym-bridge` — `getSonataCore`, `getActivePlayer`, `getRootModel`, реактивный `playerStore` (Signals), единый `DomObserver`
- [x] `@bym/ui` — Preact-монтирование, CSS-токены, менеджер кнопок навбара, компоненты настроек
- [x] `@bym/patcher` — единый движок патчинга `app.asar` с бесшовным обновлением старых установок
- [x] `apps/extension` (MV3), `apps/electron` (`bym-preload.cjs` + `bym-page.js`), `apps/installer` (Electron + Preact)

## Волна 1 — Базовые фичи
- [x] Модульный реестр настроек в `/settings` (`settings` feature + UI-примитивы 1-в-1 в стиле ЯМ)
- [x] Масштабирование интерфейса (`scale-changer` — горячие клавиши, колесо мыши, HUD-тост и настройки)
- [x] Темы оформления + поповер тем (`themes` — пресеты, кастомная палитра, кнопка в навбаре и Preact-поповер)
- [x] Таймер сна (`sleep-timer` — поповер, обратный отсчёт в навбаре и плавное затухание громкости)
- [x] Индикатор качества (`quality-indicator` — бейдж FLAC/HQ и тултип в плеере)
- [x] Уведомления об обновлениях (`release-notes` — модалка «Что нового», кнопка в `/settings`, тост и GitHub Releases)

## Волна 2 — Интеграции и тексты
- [x] Скробблер Last.fm / ListenBrainz (`scrobbler` — MD5, API через `PlatformBridge`, трекер, секция «Скроблинг» в `/settings`)
- [x] Discord Rich Presence (`apps/electron/src/discord-rpc.ts` в Electron preload + тумблер в `/settings` для десктопа)
- [x] Синхронизированные тексты (`lyrics` — парсер LRC, клиент LRCLib, поповер с автоскроллом, клик-перемоткой, ручным поиском и настройкой в `/settings`)
- [x] Полноэкранный плеер (`fullscreen` — split-режим, синхронизированные тексты LRCLib внутри фуллскрина, кнопка переключения и пункт «Развернуть на весь экран» в контекстном меню)
- [x] Перевод текстов, оценки РЗТ и Genius (`translation`, `rzt`, `genius` — Google Translate для кастомных и нативных текстов, кружки оценок РЗТ, безопасный санитайзер HTML и панель аннотаций Genius)

## Волна 3 — Крупные подсистемы
- [x] Local Wrapped (`wrapped` — совместимая IndexedDB-база, трекер Sonata, SVG-графики, 53-недельная heatmap, экспорт/импорт JSON и «Итоги в Историях»)
- [x] SoundCloud (`soundcloud` — клиент API v2 с автопоиском `client_id` и HLS/progressive fallback, кастомный плеер-оверлей 1-в-1 с синхронизацией громкости ЯМ и таймером сна, поиск на `/search`, импорт с ID3v2.3/обложкой и автосозданием плейлиста `BetterYandexMusic`, настройка в `/settings`)
- [x] Загрузчик треков и альбомов (`track-downloader` — OAuth/перехват потоков, HMAC-SHA256, AES-CTR дешифровка, ID3v2.3/обложки, чанкованный PKZIP, очередь с виджетом прогресса, кнопки в плеере/строках/заголовках/контекстном меню и настройки в `/settings`)
- [x] Моя волна / Vibe Enhancer (`vibe` — 4 режима главной, прозрачный навбар с адаптацией ширины, перехват `/wheel/new` и поповер «Настройка волны», живая лента «Для вас»/«Тренды» со всеми 10 секциями и 9 редакционными подборками, контекстные меню с подменю и общие сервисы Sonata/MobX/Pins/Trailer/Likes в `@bym/ym-bridge`)
- [x] Совместная синхронизация (`sync` + `@bym/sync-server` + `apps/server` — клиент Socket.IO в host-слое, движок синхронизации Sonata и SoundCloud, поповер «Совместное прослушивание» с индикатором статуса, локальный HTTP deep-link API `127.0.0.1:19090` и встроенный сервер + Cloudflare Tunnel в Electron)
