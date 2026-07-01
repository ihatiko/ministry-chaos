import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AdminSetupInput,
  AdminSetupView,
  CountryMetrics,
  Problem,
} from "@moc/shared";
import { COUNTRY_METRIC_KEYS } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import { Card } from "../../shared/ui/index.js";
import { COUNTRY_METRIC_LABELS } from "../../shared/country-status.js";
import { PromptsEditor } from "./PromptsEditor.js";
import { randomFlavor, type FlavorMode } from "./ministry-flavor.js";

// Клиентское дублирование серверного правила (server/src/routes/admin.ts).
// Сервер — источник истины; здесь подсказываем заранее.
const PIN_MIN = 4;

interface MinistryRow {
  id: string;
  name: string;
  isBot: boolean;
  enabled: boolean;
  playerName: string;
  pin: string;
  description: string;
  reputation: number;
  influence: number;
  visibility: number;
  metrics: Record<string, number>;
  strengths: string[];
  problems: Problem[];
}

// Короткий уникальный id для новой стороны/проблемы (клиентский, сервер их нормализует).
function freshId(prefix: string): string {
  return prefix + "-" + Math.random().toString(36).slice(2, 8);
}

interface RowError {
  name?: boolean;
  pin?: boolean;
}

interface Validation {
  country: boolean;
  turn: boolean;
  rounds: boolean;
  rows: Record<string, RowError>;
  messages: string[];
  valid: boolean;
}

function validate(
  countryName: string,
  turnMinutes: number,
  totalRounds: number,
  rows: MinistryRow[],
): Validation {
  const rowErrors: Record<string, RowError> = {};
  const messages: string[] = [];

  const countryBad = countryName.trim().length === 0;
  if (countryBad) messages.push("Название страны не может быть пустым.");

  const turnBad =
    !Number.isFinite(turnMinutes) || turnMinutes < 1 || turnMinutes > 1440;
  if (turnBad) messages.push("Время на ход: от 1 до 1440 минут.");

  const roundsBad =
    !Number.isFinite(totalRounds) || totalRounds < 1 || totalRounds > 36;
  if (roundsBad) messages.push("Количество раундов: от 1 до 36.");

  // Уникальность PIN считаем по всем непустым PIN-ам (как на сервере): коллизии
  // не допускаем даже для выключенных министерств — чтобы при включении не было пересечений.
  const pinCounts = new Map<string, number>();
  for (const r of rows) {
    const pin = r.pin.trim();
    if (pin) pinCounts.set(pin, (pinCounts.get(pin) ?? 0) + 1);
  }

  let enabledCount = 0;
  let enabledLiveCount = 0;
  for (const r of rows) {
    const err: RowError = {};
    const name = r.name.trim();
    const pin = r.pin.trim();
    const label = name || r.id;

    if (r.enabled) {
      enabledCount += 1;
      if (!r.isBot) enabledLiveCount += 1;
      if (!name) {
        err.name = true;
        messages.push(`«${label}»: название обязательно.`);
      }
    }

    // Строгая проверка PIN — только для включённых живых министерств.
    if (r.enabled && !r.isBot) {
      if (!pin) {
        err.pin = true;
        messages.push(`«${label}»: PIN обязателен.`);
      } else if (pin.length < PIN_MIN) {
        err.pin = true;
        messages.push(`«${label}»: PIN короче ${PIN_MIN} символов.`);
      } else if ((pinCounts.get(pin) ?? 0) > 1) {
        err.pin = true;
        messages.push(`«${label}»: PIN «${pin}» не уникален.`);
      }
    } else if (pin && (pinCounts.get(pin) ?? 0) > 1) {
      // выключенные/бот: PIN не обязателен, но коллизию подсветим
      err.pin = true;
      messages.push(`«${label}»: PIN «${pin}» не уникален.`);
    }

    if (err.name || err.pin) rowErrors[r.id] = err;
  }

  if (enabledCount < 2) {
    messages.push("В игре должно быть минимум 2 министерства.");
  }
  if (enabledLiveCount < 1) {
    messages.push("Нужен хотя бы один живой министр среди включённых.");
  }

  return {
    country: countryBad,
    turn: turnBad,
    rounds: roundsBad,
    rows: rowErrors,
    messages,
    valid: messages.length === 0,
  };
}

interface SetupScreenProps {
  /** Вызывается после успешного старта игры — родитель перезагружает состояние. */
  onStarted: () => void | Promise<void>;
}

/** Экран настройки игры (фаза setup): страна + 8 министерств, сохранение и старт. */
export function SetupScreen({ onStarted }: SetupScreenProps) {
  const [countryName, setCountryName] = useState("");
  const [countrySummary, setCountrySummary] = useState("");
  const [turnMinutes, setTurnMinutes] = useState(15);
  const [totalRounds, setTotalRounds] = useState(12);
  const [seriousness, setSeriousness] = useState(60);
  const [countryStatus, setCountryStatus] = useState("стабильность");
  const [countryMetrics, setCountryMetrics] = useState<CountryMetrics>(
    () => Object.fromEntries(COUNTRY_METRIC_KEYS.map((k) => [k, 50])) as CountryMetrics,
  );
  const [countryProblems, setCountryProblems] = useState<Problem[]>([]);
  const [showPrompts, setShowPrompts] = useState(false);
  // Режим случайной генерации сильных/слабых сторон министерств.
  const [flavorMode, setFlavorMode] = useState<FlavorMode>("serious");
  const [rows, setRows] = useState<MinistryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverFields, setServerFields] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const view = await api<AdminSetupView>("/admin/setup");
      setCountryName(view.countryName);
      setCountrySummary(view.countrySummary);
      setTurnMinutes(view.turnMinutes);
      setTotalRounds(view.totalRounds);
      setSeriousness(view.seriousness);
      setCountryStatus(view.countryStatus);
      setCountryMetrics(view.countryMetrics);
      setCountryProblems(view.countryProblems);
      setRows(view.ministries.map((m) => ({ ...m })));
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : "Не удалось загрузить настройку.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const validation = useMemo(
    () => validate(countryName, turnMinutes, totalRounds, rows),
    [countryName, turnMinutes, totalRounds, rows],
  );

  const enabledCount = rows.filter((r) => r.enabled).length;

  function patchRow(id: string, patch: Partial<MinistryRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setSavedAt(null);
  }

  function setMinistryMetric(id: string, key: string, value: number) {
    setRows((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, metrics: { ...r.metrics, [key]: value } } : r,
      ),
    );
    setSavedAt(null);
  }

  // --- Сильные стороны министерства (список строк) ---
  function addStrength(id: string) {
    patchRow(id, {
      strengths: [...(rows.find((r) => r.id === id)?.strengths ?? []), ""],
    });
  }
  function setStrength(id: string, index: number, text: string) {
    const cur = rows.find((r) => r.id === id)?.strengths ?? [];
    patchRow(id, { strengths: cur.map((s, i) => (i === index ? text : s)) });
  }
  function removeStrength(id: string, index: number) {
    const cur = rows.find((r) => r.id === id)?.strengths ?? [];
    patchRow(id, { strengths: cur.filter((_, i) => i !== index) });
  }

  // --- Слабые стороны/проблемы министерства (список {id, text}) ---
  function addMinProblem(id: string) {
    const cur = rows.find((r) => r.id === id)?.problems ?? [];
    patchRow(id, { problems: [...cur, { id: freshId(id), text: "" }] });
  }
  function setMinProblemText(id: string, pid: string, text: string) {
    const cur = rows.find((r) => r.id === id)?.problems ?? [];
    patchRow(id, {
      problems: cur.map((p) => (p.id === pid ? { ...p, text } : p)),
    });
  }
  function removeMinProblem(id: string, pid: string) {
    const cur = rows.find((r) => r.id === id)?.problems ?? [];
    patchRow(id, { problems: cur.filter((p) => p.id !== pid) });
  }

  // Случайно заполнить стороны из выбранного пула (перезаписывает текущие).
  function generateFlavor(id: string) {
    const f = randomFlavor(flavorMode);
    patchRow(id, {
      strengths: f.strengths,
      problems: f.weaknesses.map((text) => ({ id: freshId(id), text })),
    });
  }

  // Сгенерировать стороны сразу всем включённым министерствам.
  function generateAll() {
    setRows((prev) =>
      prev.map((r) => {
        if (!r.enabled) return r;
        const f = randomFlavor(flavorMode);
        return {
          ...r,
          strengths: f.strengths,
          problems: f.weaknesses.map((text) => ({ id: freshId(r.id), text })),
        };
      }),
    );
    setSavedAt(null);
  }

  function setCountryMetric(key: string, value: number) {
    setCountryMetrics((prev) => ({ ...prev, [key]: value }));
    setSavedAt(null);
  }

  function addProblem() {
    setCountryProblems((prev) => [
      ...prev,
      { id: "new-" + Math.random().toString(36).slice(2, 8), text: "" },
    ]);
    setSavedAt(null);
  }

  function setProblemText(id: string, text: string) {
    setCountryProblems((prev) =>
      prev.map((p) => (p.id === id ? { ...p, text } : p)),
    );
    setSavedAt(null);
  }

  function removeProblem(id: string) {
    setCountryProblems((prev) => prev.filter((p) => p.id !== id));
    setSavedAt(null);
  }

  // Развёрнутые «детали» министерства (id → открыт).
  const [openDetails, setOpenDetails] = useState<Set<string>>(new Set());
  function toggleDetails(id: string) {
    setOpenDetails((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Целое 0..100 из инпута.
  function clampMetric(raw: string): number {
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, n));
  }

  function buildInput(): AdminSetupInput {
    return {
      countryName: countryName.trim(),
      countrySummary,
      countryStatus: countryStatus.trim() || "стабильность",
      countryMetrics,
      countryProblems: countryProblems
        .map((p) => ({ ...p, text: p.text.trim() }))
        .filter((p) => p.text.length > 0),
      turnMinutes,
      totalRounds,
      seriousness,
      ministries: rows.map((r) => ({
        id: r.id,
        isBot: r.isBot,
        enabled: r.enabled,
        name: r.name.trim(),
        playerName: r.playerName.trim(),
        pin: r.pin.trim(),
        description: r.description,
        reputation: r.reputation,
        influence: r.influence,
        visibility: r.visibility,
        metrics: r.metrics,
        strengths: r.strengths.map((s) => s.trim()).filter((s) => s.length > 0),
        problems: r.problems
          .map((p) => ({ ...p, text: p.text.trim() }))
          .filter((p) => p.text.length > 0),
      })),
    };
  }

  // Единая точка записи настройки на сервер. Возвращает true при успехе,
  // false — если сервер отклонил (валидация/конфликт). Ошибки кладёт в serverFields.
  async function persistSetup(): Promise<boolean> {
    try {
      const view = await api<AdminSetupView>("/admin/setup", {
        method: "PUT",
        body: JSON.stringify(buildInput()),
      });
      setCountryName(view.countryName);
      setCountrySummary(view.countrySummary);
      setTurnMinutes(view.turnMinutes);
      setTotalRounds(view.totalRounds);
      setSeriousness(view.seriousness);
      setCountryStatus(view.countryStatus);
      setCountryMetrics(view.countryMetrics);
      setCountryProblems(view.countryProblems);
      setRows(view.ministries.map((m) => ({ ...m })));
      setSavedAt(Date.now());
      return true;
    } catch (err) {
      // Сервер — источник истины: показываем его список fields из 400, иначе — текст ошибки.
      if (err instanceof ApiError && err.fields.length > 0) {
        setServerFields(err.fields);
      } else {
        setServerFields([
          err instanceof ApiError ? err.message : "Не удалось сохранить настройку.",
        ]);
      }
      return false;
    }
  }

  async function handleSave() {
    setServerFields([]);
    if (!validation.valid) return;
    setSaving(true);
    try {
      await persistSetup();
    } finally {
      setSaving(false);
    }
  }

  async function handleStart() {
    if (!validation.valid) return;
    setStarting(true);
    setServerFields([]);
    try {
      // WYSIWYG: сначала фиксируем текущий состав кабинета (в т.ч. включённые/
      // выключенные министерства), иначе игра стартует с последней сохранённой
      // конфигурации, а не с той, что видит ведущий на экране.
      const saved = await persistSetup();
      if (!saved) {
        setStarting(false);
        return;
      }
      await api("/admin/start", { method: "POST" });
      await onStarted();
    } catch (err) {
      setServerFields([
        err instanceof ApiError ? err.message : "Не удалось начать игру.",
      ]);
      setStarting(false);
    }
  }

  if (loading) {
    return <div className="host__state">Загружаем настройку игры…</div>;
  }

  if (loadError) {
    return (
      <div className="host__state">
        <h2>Что-то пошло не так</h2>
        <p>{loadError}</p>
        <button className="host__retry" onClick={() => void load()}>
          Повторить
        </button>
      </div>
    );
  }

  return (
    <div className="host__wrap">
      {showPrompts && <PromptsEditor onClose={() => setShowPrompts(false)} />}
      <div className="host__intro">
        <div className="host__intro-top">
          <h1>Настройка игры</h1>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setShowPrompts(true)}
          >
            Промпты игрового мастера
          </button>
        </div>
        <p>
          Задайте страну и состав кабинета: включите нужные министерства в партию
          (минимум 2, из них хотя бы одно живое) и для каждого выберите живого
          игрока (имя и PIN) или бота. Эти поля можно менять только до старта партии.
        </p>
      </div>

      <div className="setup">
        <Card title="Страна">
          <div className="setup__country">
            <div className="setup__field">
              <label htmlFor="setup-country">Название страны</label>
              <input
                id="setup-country"
                className={validation.country ? "is-bad" : undefined}
                value={countryName}
                onChange={(e) => {
                  setCountryName(e.target.value);
                  setSavedAt(null);
                }}
                placeholder="Например, Вымышляндия"
              />
            </div>
            <div className="setup__field setup__field--turn">
              <label htmlFor="setup-turn">Время на ход, мин</label>
              <input
                id="setup-turn"
                type="number"
                min={1}
                max={1440}
                className={validation.turn ? "is-bad" : undefined}
                value={turnMinutes}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  setTurnMinutes(Number.isFinite(n) ? n : 0);
                  setSavedAt(null);
                }}
              />
              <span className="setup__hint-inline">
                По истечении раунд обрабатывается автоматически: кто не сдал —
                «прогулял» (технический ход).
              </span>
            </div>
            <div className="setup__field setup__field--turn">
              <label htmlFor="setup-rounds">Раундов (месяцев)</label>
              <input
                id="setup-rounds"
                type="number"
                min={1}
                max={36}
                className={validation.rounds ? "is-bad" : undefined}
                value={totalRounds}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  setTotalRounds(Number.isFinite(n) ? n : 0);
                  setSavedAt(null);
                }}
              />
              <span className="setup__hint-inline">
                Сколько месяцев длится партия. По умолчанию 12.
              </span>
            </div>
            <div className="setup__field">
              <label htmlFor="setup-serious">
                Серьёзность: {seriousness}/100
              </label>
              <input
                id="setup-serious"
                type="range"
                min={0}
                max={100}
                step={5}
                value={seriousness}
                className="setup__range"
                onChange={(e) => {
                  setSeriousness(Math.round(Number(e.target.value)));
                  setSavedAt(null);
                }}
              />
              <span className="setup__hint-inline">
                {seriousness <= 20
                  ? "Гротеск и хаос: жди нашествия котиков и абсурдных ЧП."
                  : seriousness >= 80
                    ? "Строгий деловой реализм — без шуток."
                    : "Реализм с долей юмора. Чем ниже — тем абсурднее события."}
              </span>
            </div>
            <div className="setup__field setup__field--turn">
              <label htmlFor="setup-status">Стартовый статус</label>
              <input
                id="setup-status"
                value={countryStatus}
                onChange={(e) => {
                  setCountryStatus(e.target.value);
                  setSavedAt(null);
                }}
                placeholder="напряжение / стабильность / кризис…"
                style={{ maxWidth: "220px" }}
              />
              <span className="setup__hint-inline">
                Нарративное настроение страны на старте (влияет на палитру города).
              </span>
            </div>
            <div className="setup__field">
              <label htmlFor="setup-summary">Стартовая сводка</label>
              <textarea
                id="setup-summary"
                value={countrySummary}
                onChange={(e) => {
                  setCountrySummary(e.target.value);
                  setSavedAt(null);
                }}
                placeholder="Короткое описание положения страны на старте…"
              />
            </div>
          </div>

          <div className="setup__subhead">Стартовые показатели страны (0–100)</div>
          <div className="setup__metrics">
            {COUNTRY_METRIC_KEYS.map((k) => (
              <label className="setup__metric" key={k}>
                <span>{COUNTRY_METRIC_LABELS[k]}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={countryMetrics[k]}
                  onChange={(e) => setCountryMetric(k, clampMetric(e.target.value))}
                />
              </label>
            ))}
          </div>

          <div className="setup__subhead">Стартовые проблемы страны</div>
          <div className="setup__problems">
            {countryProblems.length === 0 && (
              <p className="setup__hint-inline">Проблем нет.</p>
            )}
            {countryProblems.map((p) => (
              <div className="setup__problem" key={p.id}>
                <input
                  value={p.text}
                  onChange={(e) => setProblemText(p.id, e.target.value)}
                  placeholder="Формулировка проблемы…"
                />
                <button
                  type="button"
                  className="setup__prob-del"
                  onClick={() => removeProblem(p.id)}
                  aria-label="Удалить проблему"
                >
                  ✕
                </button>
              </div>
            ))}
            <button type="button" className="btn btn--ghost" onClick={addProblem}>
              + Добавить проблему
            </button>
          </div>
        </Card>

        <Card
          title="Кабинет министров"
          sub={`${enabledCount} из ${rows.length} в игре`}
        >
          <div className="setup__flavor">
            <span className="setup__flavor-lab">Генерация сторон:</span>
            <div
              className="toggle"
              role="group"
              aria-label="Режим генерации сторон"
            >
              <button
                type="button"
                className={
                  "toggle__opt" +
                  (flavorMode === "serious" ? " toggle__opt--on" : "")
                }
                aria-pressed={flavorMode === "serious"}
                onClick={() => setFlavorMode("serious")}
              >
                Серьёзный
              </button>
              <button
                type="button"
                className={
                  "toggle__opt" +
                  (flavorMode === "cats" ? " toggle__opt--on" : "")
                }
                aria-pressed={flavorMode === "cats"}
                onClick={() => setFlavorMode("cats")}
              >
                🐱 Котики
              </button>
            </div>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={generateAll}
            >
              🎲 Сгенерировать всем включённым
            </button>
            <span className="setup__hint-inline">
              {flavorMode === "cats"
                ? "Абсурдный набор: коты в серверной, принтер требует жертв."
                : "Правдоподобная бюрократия: кадры, финансирование, регламенты."}
            </span>
          </div>
          <div className="setup__rows">
            {rows.map((r, i) => {
              const err = validation.rows[r.id] ?? {};
              return (
                <div
                  className={"setup__row" + (r.enabled ? "" : " setup__row--off")}
                  key={r.id}
                >
                  <span className="setup__num">{String(i + 1).padStart(2, "0")}</span>
                  <div
                    className="toggle toggle--play"
                    role="group"
                    aria-label={`Участие министерства «${r.name || r.id}»`}
                  >
                    <button
                      type="button"
                      className={
                        "toggle__opt" + (r.enabled ? " toggle__opt--on" : "")
                      }
                      aria-pressed={r.enabled}
                      onClick={() => patchRow(r.id, { enabled: true })}
                    >
                      В игре
                    </button>
                    <button
                      type="button"
                      className={
                        "toggle__opt toggle__opt--off" +
                        (!r.enabled ? " toggle__opt--on" : "")
                      }
                      aria-pressed={!r.enabled}
                      onClick={() => patchRow(r.id, { enabled: false })}
                    >
                      Не в игре
                    </button>
                  </div>
                  {!r.enabled ? (
                    <span className="setup__offnote">
                      {r.name || r.id} — не участвует в этой партии.
                    </span>
                  ) : (
                    <>
                      <input
                        aria-label={`Название министерства ${i + 1}`}
                        className={err.name ? "is-bad" : undefined}
                        value={r.name}
                        onChange={(e) => patchRow(r.id, { name: e.target.value })}
                        placeholder="Название министерства"
                      />
                      <div
                        className="toggle"
                        role="group"
                        aria-label={`Тип игрока для «${r.name || r.id}»`}
                      >
                        <button
                          type="button"
                          className={
                            "toggle__opt" + (!r.isBot ? " toggle__opt--on" : "")
                          }
                          aria-pressed={!r.isBot}
                          onClick={() => patchRow(r.id, { isBot: false })}
                        >
                          Живой
                        </button>
                        <button
                          type="button"
                          className={
                            "toggle__opt toggle__opt--bot" +
                            (r.isBot ? " toggle__opt--on" : "")
                          }
                          aria-pressed={r.isBot}
                          onClick={() => patchRow(r.id, { isBot: true })}
                        >
                          Бот
                        </button>
                      </div>
                      {r.isBot ? (
                        <span className="setup__botnote">
                          Ходит за бота — ведёт игровой мастер.
                        </span>
                      ) : (
                        <>
                          <input
                            aria-label={`Имя игрока ${i + 1}`}
                            value={r.playerName}
                            onChange={(e) =>
                              patchRow(r.id, { playerName: e.target.value })
                            }
                            placeholder="Имя игрока"
                          />
                          <input
                            aria-label={`PIN ${i + 1}`}
                            className={"setup__pin" + (err.pin ? " is-bad" : "")}
                            value={r.pin}
                            onChange={(e) => patchRow(r.id, { pin: e.target.value })}
                            placeholder="PIN"
                            inputMode="numeric"
                          />
                        </>
                      )}
                      <button
                        type="button"
                        className="setup__more"
                        aria-expanded={openDetails.has(r.id)}
                        onClick={() => toggleDetails(r.id)}
                      >
                        {openDetails.has(r.id)
                          ? "Свернуть настройки ▾"
                          : "Настройки ▸"}
                      </button>
                      {openDetails.has(r.id) && (
                        <div className="setup__details">
                          <div className="setup__field">
                            <label>Описание ведомства</label>
                            <textarea
                              value={r.description}
                              onChange={(e) =>
                                patchRow(r.id, { description: e.target.value })
                              }
                              placeholder="Профиль министерства для игрового мастера…"
                            />
                          </div>
                          <div className="setup__triple">
                            <label className="setup__metric">
                              <span>Репутация</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={r.reputation}
                                onChange={(e) =>
                                  patchRow(r.id, {
                                    reputation: clampMetric(e.target.value),
                                  })
                                }
                              />
                            </label>
                            <label className="setup__metric">
                              <span>Влияние</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={r.influence}
                                onChange={(e) =>
                                  patchRow(r.id, {
                                    influence: clampMetric(e.target.value),
                                  })
                                }
                              />
                            </label>
                            <label className="setup__metric">
                              <span>Видимость</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={r.visibility}
                                onChange={(e) =>
                                  patchRow(r.id, {
                                    visibility: clampMetric(e.target.value),
                                  })
                                }
                              />
                            </label>
                          </div>
                          {Object.keys(r.metrics).length > 0 && (
                            <>
                              <div className="setup__subhead">
                                Стартовые метрики (0–100)
                              </div>
                              <div className="setup__metrics">
                                {Object.entries(r.metrics).map(([k, v]) => (
                                  <label className="setup__metric" key={k}>
                                    <span>{k}</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={v}
                                      onChange={(e) =>
                                        setMinistryMetric(
                                          r.id,
                                          k,
                                          clampMetric(e.target.value),
                                        )
                                      }
                                    />
                                  </label>
                                ))}
                              </div>
                            </>
                          )}

                          <div className="setup__sides">
                            <div className="setup__side">
                              <div className="setup__subhead setup__subhead--flush">
                                Сильные стороны
                              </div>
                              <div className="setup__problems">
                                {r.strengths.length === 0 && (
                                  <p className="setup__hint-inline">
                                    Не заданы.
                                  </p>
                                )}
                                {r.strengths.map((s, si) => (
                                  <div className="setup__problem" key={si}>
                                    <input
                                      value={s}
                                      onChange={(e) =>
                                        setStrength(r.id, si, e.target.value)
                                      }
                                      placeholder="Например, опытная команда"
                                    />
                                    <button
                                      type="button"
                                      className="setup__prob-del"
                                      onClick={() => removeStrength(r.id, si)}
                                      aria-label="Удалить сильную сторону"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  className="btn btn--ghost"
                                  onClick={() => addStrength(r.id)}
                                >
                                  + Сильная сторона
                                </button>
                              </div>
                            </div>
                            <div className="setup__side">
                              <div className="setup__subhead setup__subhead--flush">
                                Слабые стороны
                              </div>
                              <div className="setup__problems">
                                {r.problems.length === 0 && (
                                  <p className="setup__hint-inline">
                                    Не заданы.
                                  </p>
                                )}
                                {r.problems.map((p) => (
                                  <div className="setup__problem" key={p.id}>
                                    <input
                                      value={p.text}
                                      onChange={(e) =>
                                        setMinProblemText(
                                          r.id,
                                          p.id,
                                          e.target.value,
                                        )
                                      }
                                      placeholder="Например, госуслуги часто ломаются"
                                    />
                                    <button
                                      type="button"
                                      className="setup__prob-del"
                                      onClick={() =>
                                        removeMinProblem(r.id, p.id)
                                      }
                                      aria-label="Удалить слабую сторону"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  className="btn btn--ghost"
                                  onClick={() => addMinProblem(r.id)}
                                >
                                  + Слабая сторона
                                </button>
                              </div>
                            </div>
                          </div>
                          <div className="setup__gen-row">
                            <button
                              type="button"
                              className="btn btn--ghost"
                              onClick={() => generateFlavor(r.id)}
                            >
                              🎲 Сгенерировать стороны (
                              {flavorMode === "cats" ? "котики" : "серьёзно"})
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {(!validation.valid || serverFields.length > 0) && (
          <div className="setup__errors" role="alert">
            <h4>Проверьте настройку</h4>
            <ul>
              {(serverFields.length > 0
                ? serverFields
                : validation.messages
              ).map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="setup__actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => void handleSave()}
            disabled={!validation.valid || saving}
          >
            {saving ? "Сохраняем…" : "Сохранить настройки"}
          </button>
          {savedAt && !saving && (
            <span className="host__saved">
              <span className="host__saved-dot" />
              Настройки сохранены
            </span>
          )}
          <span className="host__spacer" />
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleStart()}
            disabled={!validation.valid || saving || starting}
          >
            {starting ? "Запускаем…" : "Начать игру"}
          </button>
        </div>
        <p className="host__hint">
          «Начать игру» сохранит текущий состав кабинета и откроет первый месяц.
          Менять список министерств можно только до старта партии.
        </p>
      </div>
    </div>
  );
}
