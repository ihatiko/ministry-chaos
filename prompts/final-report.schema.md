# Схема финального отчёта

Верни строго один json-объект следующей структуры. Все ссылки на министерства — это
их идентификаторы (`ministryId`), например "digital", "health", а не названия.

```json
{
  "countryOutcome": "одно из: успех, стабильность, кризис, коллапс",
  "primeMinister": { "ministryId": "digital", "reason": "почему именно это министерство заслужило пост премьера" },
  "mostUsefulMinister": { "ministryId": "digital", "reason": "чем было полезнее всех" },
  "mostDangerousMinister": { "ministryId": "security", "reason": "чем было опаснее всех" },
  "chaosSource": { "ministryId": "finance", "reason": "что внесло больше всего хаоса" },
  "bestCrisisManager": { "ministryId": "health", "reason": "как лучше всех гасило кризисы" },
  "yearReview": "строка — исторический разбор года: ключевые повороты, решения, события",
  "collapseExplanation": {
    "whyNoWinner": "почему победителя/премьера нет",
    "mainCulprit": "ministryId или нарратив — кто главный виновник коллапса",
    "whoTriedToSave": "кто пытался спасти страну",
    "lesson": "какой урок преподнёс этот год"
  }
}
```

## Правила

- `countryOutcome` — строго одно из: `успех`, `стабильность`, `кризис`, `коллапс`.
- `primeMinister` — объект `{ ministryId, reason }` ИЛИ `null`. **При коллапсе страны
  премьер не назначается** (`primeMinister: null`), и тогда обязателен блок
  `collapseExplanation`. Если страна не в коллапсе — назначь премьера (не `null`).
- `mostUsefulMinister`, `mostDangerousMinister`, `chaosSource`, `bestCrisisManager` —
  объекты `{ ministryId, reason }`, ссылка по `ministryId`, обоснование непустое.
- `yearReview` — обязательная непустая строка (нарративный разбор всего года).
- `collapseExplanation` — объект `{ whyNoWinner, mainCulprit, whoTriedToSave, lesson }`;
  включай его только при коллапсе (иначе можно опустить).
- Будь справедлив и опирайся на итоговый рейтинг (абсолютный политический капитал),
  ключевые события и историю раундов.

Никакого текста вне json-объекта.
