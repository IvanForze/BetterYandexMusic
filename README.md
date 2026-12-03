# BetterYandexMusic

Модульная кодовая база BetterYandexMusic на **TypeScript + Preact + Vite** (`pnpm`-монорепозиторий). Полная обратная совместимость настроек и бесшовное обновление для текущих пользователей расширения и десктопного клиента.

## Архитектура

```text
BetterYandexMusicRefactor/
├── docs/
│   ├── architecture.md                      # Архитектура и правила добавления фич
│   ├── migration-checklist.md               # Чеклист переноса фич
│   ├── sonata-player-types.md               # Справочник типов Sonata Player
│   └── ym-root-model-and-services-types.md  # Справочник типов RootModel и сервисов ЯМ
├── packages/
│   ├── types/        # @bym/types     — типы Sonata, RootModel, IPC, настроек и фич
│   ├── platform/     # @bym/platform  — PlatformBridge (Extension MAIN & Electron Page)
│   ├── ym-bridge/    # @bym/ym-bridge — доступ к React Fiber, Sonata, RootModel, DOM Observer
│   ├── ui/           # @bym/ui        — Preact-хелперы, CSS-токены, слоты навбара и настроек
│   ├── features/     # @bym/features  — FeatureRegistry + модули фич
│   └── patcher/      # @bym/patcher   — единый движок патчинга app.asar (CLI + Installer)
└── apps/
    ├── extension/    # @bym/extension — Chrome Extension MV3 (main, isolated, background, popup)
    ├── electron/     # @bym/electron  — раздельные бандлы для ЯМ Desktop (bym-preload.cjs + bym-page.js)
    └── installer/    # @bym/installer — графический установщик (Electron + Vite + Preact)
```

## Команды

```bash
pnpm install              # Установить зависимости всего workspace
pnpm build                # Собрать расширение, бандлы для Electron и инсталлятор
pnpm build:extension      # Собрать только Chrome Extension -> apps/extension/dist
pnpm build:electron       # Собрать только Electron-инжект -> apps/electron/dist
pnpm build:installer      # Собрать инсталлятор -> apps/installer/dist
pnpm patch:desktop        # Собрать и пропатчить локальную Яндекс Музыку из CLI
pnpm unpatch:desktop      # Откатить патч локальной Яндекс Музыки из CLI
pnpm typecheck            # Проверка типов во всех пакетах
pnpm lint                 # Проверка Biome (линт + форматирование)
pnpm test                 # Запуск юнит-тестов Vitest
```
