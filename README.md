# Министерство хаоса (MVP)

Управленческая симуляция с LLM в роли игрового мастера.

## Запуск в Docker

```bash
JWT_SECRET=secret DEEPSEEK_API_KEY=sk-... docker compose up --build
```

Откройте http://localhost:3000

## Локальная разработка

```bash
npm install
npm run build --workspace shared
JWT_SECRET=dev npm run dev:server   # порт 3000
npm run dev:client                  # порт 5173, прокси /api на 3000
```

## Тесты

```bash
npm test
```

PIN-коды по умолчанию — в `config/seed.json` (ведущий 0000, министры 1111…8888).
