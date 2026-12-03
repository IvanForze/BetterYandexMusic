# BetterYandexMusic — Инструкции для AI-агентов

Перед началом любой работы в этом репозитории **обязательно прочитай**:
1. [`docs/MIGRATION_GUIDE.md`](docs/MIGRATION_GUIDE.md) — полная архитектура, правила продукта, пошаговый алгоритм переноса фич, известные грабли и карта оставшихся фич из старого репозитория (`/Users/ivan/Documents/BetterYandexMusic`).
2. [`docs/migration-checklist.md`](docs/migration-checklist.md) — актуальный статус перенесённых и оставшихся фич.
3. При работе с плеером или MobX-моделями ЯМ — [`docs/sonata-player-types.md`](docs/sonata-player-types.md) и [`docs/ym-root-model-and-services-types.md`](docs/ym-root-model-and-services-types.md).

## Критичные правила (кратко)
- **Никаких упоминаний «v2» / «2.0»** — это бесшовный рефакторинг версии `1.4.1`, для пользователя интерфейс, версия и сохранённые настройки (`localStorage` / `chrome.storage.local`) не должны сбрасываться.
- **Только Preact JSX/TSX + `@preact/signals` + CSS `?inline`** — никакого `innerHTML`, `dangerouslySetInnerHTML`, `alert()`.
- **Проверка после каждого изменения:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
