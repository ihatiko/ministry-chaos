# Схема ответа после обработки раунда

Верни строго один json-объект следующей структуры. Все числовые поля — целочисленные
**дельты** (на сколько изменить показатель), кроме явно оговорённого. Ключи в
`ministryChanges` и `politicalCapitalChanges`, а также `ministryId` в `rating` — это
идентификаторы министерств (ministryId), например "digital", "health".

```json
{
  "monthSummary": "строка — краткая сводка месяца для страны (нарратив)",
  "countryChanges": {
    "economy": 3,
    "trust": -2,
    "quality_of_life": 0,
    "security": 0,
    "infrastructure": 0,
    "ecology": 0,
    "international": 0,
    "governance": 1
  },
  "ministryChanges": {
    "digital": {
      "metrics": { "service_quality": 4, "adoption": 2 },
      "reputation": 3,
      "influence": 1,
      "visibility": 5,
      "summary": "строка — новая краткая сводка министерства",
      "newProblems": [{ "id": "d2", "text": "описание новой проблемы" }],
      "resolvedProblemIds": ["d1"]
    }
  },
  "newCountryProblems": [{ "id": "c5", "text": "описание новой проблемы страны" }],
  "resolvedCountryProblems": ["c2"],
  "externalEvent": "строка — внешнее событие месяца (может быть пустой строкой)",
  "politicalCapitalChanges": { "digital": 5, "health": -1 },
  "rating": [
    { "ministryId": "digital", "note": "почему это министерство сильно/слабо в этом месяце" }
  ],
  "hiddenConsequences": ["отложенное последствие, скрытое от министров, проявится позже"]
}
```

## Правила

- `monthSummary` — обязательная непустая строка.
- `countryChanges` — объект; включай только изменившиеся показатели из набора:
  economy, trust, quality_of_life, security, infrastructure, ecology, international,
  governance. Значения — дельты (могут быть отрицательными).
- `ministryChanges` — объект, ключ = ministryId. Все вложенные поля необязательны;
  включай только то, что меняется. `metrics` — дельты по существующим показателям
  министерства. `reputation`/`influence`/`visibility` — дельты 0..100.
- `newProblems`/`newCountryProblems` — массивы объектов `{ id, text }` с НОВЫМ id.
- `resolvedProblemIds`/`resolvedCountryProblems` — массивы id уже существующих проблем.
- `externalEvent` — строка (допускается пустая, если события нет).
- `politicalCapitalChanges` — объект, ключ = ministryId, значение = дельта капитала.
- `rating` — массив `{ ministryId, note }` (нарратив; порядок мест приложение считает само).
- `hiddenConsequences` — массив строк (может быть пустым).

Никакого текста вне json-объекта.
