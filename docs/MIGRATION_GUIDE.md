# BetterYandexMusic — Инструкция для продолжения миграции (Agent Handoff)

Этот документ предназначен для быстрого восстановления полного контекста проекта после сброса контекстного окна или в новой сессии.

---

## 1. Главные правила продукта (НЕ НАРУШАТЬ)

1. **Это рефакторинг, а не «v2».** В UI, манифестах, логах, `appId`, названиях кнопок и заголовках **никогда не писать «v2» / «2.0»**. Текущая версия — `1.4.1`, название — `BetterYandexMusic`. Для пользователя обновление должно пройти **незаметно**: он просто обновляет расширение или запускает установщик, и всё выглядит и работает привычно.
2. **100% обратная совместимость данных и патча:**
   - Все ключи `localStorage` и `chrome.storage.local` должны совпадать со старым проектом **1-в-1** (никаких новых префиксов вроде `bym_v2:`).
   - В `packages/patcher` сохраняется очистка старых маркеров (`// --- YM SYNC EXPORT PATCH ---`, `// --- YANDEX MUSIC SYNC INJECTION ---`, `desktop-sync-injected.js`).
3. **Оригинальный (legacy) код** лежит рядом для справки:
   - `/Users/ivan/Documents/BetterYandexMusic` (ветка `main`, только чтение как референс).
   - Текущий проект: `/Users/ivan/Documents/BetterYandexMusicRefactor` (ветка `refactor` того же GitHub-репозитория `IvanForze/BetterYandexMusic`).
4. **Безопасность и чистота кода:**
   - **Никакого `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `dangerouslySetInnerHTML`.** Весь наш UI пишется на **Preact JSX/TSX**.
   - **Никаких `alert()`, `confirm()`, `prompt()`.** Ошибки и статусы выводятся инлайн в компонентах Preact.
   - **Никаких захардкоженных секретов/ключей API** в исходниках.
   - В `PlatformBridge.net.fetch` разрешены только домены из allow-list в `packages/platform/src/security.ts`. Если новой фиче нужен новый внешний домен — добавить его туда и в `apps/extension/manifest.json` (`host_permissions`).
   - В Node/Electron использовать `execFile` с жёсткими аргументами, никогда не конкатенировать пользовательский ввод в `exec`.

---

## 2. Архитектура монорепозитория (`pnpm workspaces`)

Стек: **TypeScript (`strict: true`) + Preact 10 + `@preact/signals` + Vite 6 + Biome + Vitest**.

```text
packages/
  types/      (@bym/types)     — типы Sonata, RootModel, IPC (BridgeRequestMap/EventMap), FeatureModule
  platform/   (@bym/platform)  — PlatformBridge (Extension MAIN ↔ ISOLATED ↔ background; Electron Page ↔ Preload) + URL allowlist
  ym-bridge/  (@bym/ym-bridge) — ЕДИНСТВЕННОЕ место для селекторов ЯМ, React Fiber (Sonata/RootModel), playerSnapshot signals, DomObserver, getNativeVolume/setNativeVolume/pauseNativePlayback
  ui/         (@bym/ui)        — injectStyle, mountPreact, Popover, NavbarManager (клонирует нативные классы навбара ЯМ), примитивы настроек (SettingsRow, SettingsSwitch, SettingsSelect, SettingsInput, SettingsButton)
  features/   (@bym/features)  — FeatureRegistry, bootstrapBymPage() и все перенесённые фичи
  patcher/    (@bym/patcher)   — единый движок патчинга app.asar (используется CLI и apps/installer)

apps/
  extension/  (@bym/extension) — Chrome MV3 (background.js, isolated.js, main.js IIFE, popup.html)
  electron/   (@bym/electron)  — раздельные бандлы bym-page.js (IIFE) и bym-preload.cjs (Node CJS, Discord RPC и мост), автокопируются в apps/installer/assets/
  installer/  (@bym/installer) — Electron + Preact GUI-установщик поверх @bym/patcher
```

Справочники типов внутренней кухни Яндекс Музыки лежат в:
- `docs/sonata-player-types.md`
- `docs/ym-root-model-and-services-types.md`
- Текущий прогресс: `docs/migration-checklist.md`

---

## 3. Как устроен запуск и взаимодействие слоёв

- **Точка входа в браузерном контексте одинакова для обеих платформ:**
  - `apps/extension/src/main.ts` → `bootstrapBymPage(createExtensionPlatformBridge())`
  - `apps/electron/src/page.ts` → `bootstrapBymPage(createElectronPlatformBridge())`
- Вся логика фич живёт в `packages/features/src/<feature>/` и **не должна зависеть от платформы напрямую** (используйте `ctx.platform.net.fetch`, `ctx.platform.storage`, `ctx.platform.files`, `ctx.platformKind`).
- События плеера транслируются через единый сигнал `playerSnapshot` (`@bym/ym-bridge`), который также автоматически отправляется в хост (`PLAYER_STATE_CHANGED`) для `apps/extension/src/background.ts` (popup) и `apps/electron/src/preload.ts` (Discord RPC).
- Настройки в `/settings` управляются через модульный реестр `SettingsStore`:
  - `ctx.registerSettingsItem({ id, groupId: 'general' | 'scrobbling', order, platforms?, title, description?, render, renderRight? })`
  - `ctx.registerSettingsHeaderAction({ id, groupId, order, render })`
- Кнопки в левом меню регистрируются через `ctx.registerNavbarItem({ id, label, title, order, renderIcon, renderLabel?, onClick })`.

---

## 4. Пошаговый алгоритм переноса очередной фичи

1. **Прочитай оригинальный файл(ы)** в `/Users/ivan/Documents/BetterYandexMusic/shared/...` (и связанные куски CSS в `shared/styles.js` + настройки в `shared/settings-injector.js` + прокси-хендлеры в `background.js` / `preload/bridge.js`).
2. **Выпиши все legacy-ключи** (`localStorage`, `chrome.storage.local`, `IndexedDB`) и внешние домены, чтобы сохранить их 1-в-1.
3. **Если нужны новые селекторы ЯМ или методы Sonata/RootModel** — добавляй их в `packages/ym-bridge/src/` (не хардкодь селекторы внутри фич).
4. **Если нужны новые привилегированные операции хоста** (например, Node `fs`, локальный сервер, OAuth-токен из cookies) — расширяй `BridgeRequestMap` / `BridgeEventMap` в `packages/types/src/messages.ts`, затем реализуй обработчик в `apps/extension/src/{isolated,background}.ts` и `apps/electron/src/preload.ts`.
5. **Создай папку `packages/features/src/<feature-name>/`**:
   - `state.ts` — сигналы `@preact/signals`, чистые функции-утилиты, чтение/запись legacy-ключей.
   - `<feature>.css` — чистый CSS, импортируемый через Vite `?inline` и подключаемый через `injectStyle(id, css)`.
   - `*.tsx` — Preact-компоненты (подписанные напрямую на сигналы).
   - `index.tsx` — экспорт `<name>Feature: BymFeature` с аккуратной функцией очистки (`CleanupFn`).
   - `*.test.ts(x)` — юнит-тесты на чистую логику (парсеры, форматы, стейт-машины).
6. **Подключи фичу:**
   - Добавь в `DEFAULT_FEATURES` в `packages/features/src/bootstrap.ts`.
   - Экспортируй в `packages/features/src/index.ts`.
   - Отметь выполненной в `docs/migration-checklist.md`.
7. **Проверь всё одной командой:**
   ```bash
   pnpm lint:fix && pnpm lint && pnpm typecheck && pnpm test && pnpm build
   ```
   Все 4 проверки обязаны пройти с кодом 0!

---

## 5. Известные грабли (уже решены — не наступай повторно)

1. **`MutationObserver` feedback loop:** если наблюдаешь за контейнером ЯМ (`attributes: ['class'], subtree: true`), **всегда** игнорируй мутации внутри собственных инжектированных узлов, сравнивай предыдущее значение перед записью и батчь через `requestAnimationFrame` (см. `packages/ui/src/navbar.tsx`).
2. **Инлайн-стили перебивают `:hover` ЯМ:** если клонируешь нативные классы ЯМ на `<button>`, **не ставь** `style={{ background: 'transparent' }}` — используй `:where(...)` в CSS (0 специфичности), чтобы нативный `:hover` ЯМ работал без потерь.
3. **Нативный `<dialog open>` в Chrome:** браузерный UA-стиль ставит `<dialog>` в `position: absolute; inset-inline: 0;`. Для центрированных модалок обязательно задавать `position: relative; inset: auto;` (см. `packages/features/src/release-notes/release-notes.css`).
4. **Vite SSR build + `lib.fileName`:** в `apps/electron/scripts/build.ts` и `apps/installer/scripts/build.ts` при `ssr: true` имя выходного файла задаётся через `rollupOptions.output.entryFileNames`, а не `lib.fileName`.
5. **Vitest + Node 26 `localStorage`:** уже решено полифиллом в `vitest.setup.ts`.
6. **Biome a11y правила:** `<input type="checkbox" role="switch">` требует `aria-checked={checked}`; для статусных тостов используй `<output>` вместо `<div role="status">`; не используй `a` без `href` (только `<button type="button">`).

---

## 6. Карта оставшихся фич (оригинал → куда переносить)

### Волна 2 (осталось)
- **Тексты песен (`lyrics`)**
  - Источники: `shared/lyrics/lrclib-client.js`, `lyrics-sidebar.js`, `lyrics-highlight.js`, настройка `ymCustomLyricsMode` из `shared/settings-injector.js` (строки 184–199, 766–771).
  - Цель: `packages/features/src/lyrics/` (регистрация селекта «Текст песен (LRCLib / Genius)» в `/settings`, `lrclib.net` уже в allow-list).
- **Полноэкранный плеер + перевод + РЗТ + Genius (`fullscreen`, `translation`, `rzt`, `genius`)**
  - Источники: `shared/fullscreen/*`, `shared/translation/translation.js`, `shared/rzt-api.js`, `shared/genius-api.js`, стили из `shared/styles.js`.
  - Цель: `packages/features/src/lyrics-extras/` или отдельные модули `fullscreen/`, `translation/`, `rzt/`, `genius/` (домены `translate.googleapis.com`, `risazatvorchestvo.com`, `genius.com` уже в allow-list).

### Волна 3 (крупные подсистемы)
- **Local Wrapped (`wrapped`)**
  - Источники: `shared/wrapped/*` (`wrapped-db.js`, `wrapped-tracker.js`, `wrapped-ui.js`, `wrapped-charts.js`, `wrapped-stories.js`).
  - Цель: `packages/features/src/wrapped/` (установить `chart.js` как нормальную npm-зависимость, сохранить схему IndexedDB 1-в-1, UI на Preact + кнопка в навбаре).
- **SoundCloud (`soundcloud`)**
  - Источники: `shared/soundcloud-api.js`, `soundcloud-search.js`, `soundcloud-import.js`, `custom-audio.js`, `player-faker.js`, `yandex-sync-extension/src/isolated/soundcloud-bridge.js`, `background.js` / `preload/bridge.js`.
  - Цель: `packages/features/src/soundcloud/` (использовать `PlatformBridge.net.fetch`, домены `soundcloud.com`/`sndcdn.com` уже в allow-list).
- **Загрузчик треков и альбомов (`track-downloader`)**
  - Источники: `shared/track-downloader.js` (2673 строки!) + настройки `ymDownloadPreferredQuality`, `ymDownloadDirectory`, `ymDownloadAutoOpenFolder` из `settings-injector.js`.
  - Цель: разбить на чистые модули в `packages/features/src/track-downloader/`: `auth.ts`, `api.ts`, `decrypt.ts`, `zip.ts`, `queue.ts`, `ui/`.
- **Моя волна (`vibe`)**
  - Источники: `shared/vibe/*` (`vibe-core.js`, `vibe-services.js`, `vibe-popover.js`, `vibe-feed.js`, `vibe-context-menu.js`, `vibe-section-*.js`, `shared/vibe/styles/*.css`) + настройка `ymVibeDesignMode`.
  - Цель: вынести общие методы Sonata/MobX/Pins/Trailer/Likes в `packages/ym-bridge/`, а секции и поповер в `packages/features/src/vibe/` (CSS-файлы импортировать напрямую через `?inline`).
- **Совместная синхронизация (`sync` + `apps/server`)**
  - Источники: `server.js`, `server-tunnel.js`, `public/*`, `shared/sync-popover.js`, `socket-client.js`, `player-monitor.js` (часть синка), `preload/api-server.js`.
  - Цель: `apps/server` + `packages/features/src/sync/` (`socket.io-client` как npm-пакет).
