import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminSetupInput, AdminSetupView } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import { Card } from "../../shared/ui/index.js";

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
}

interface RowError {
  name?: boolean;
  pin?: boolean;
}

interface Validation {
  country: boolean;
  rows: Record<string, RowError>;
  messages: string[];
  valid: boolean;
}

function validate(countryName: string, rows: MinistryRow[]): Validation {
  const rowErrors: Record<string, RowError> = {};
  const messages: string[] = [];

  const countryBad = countryName.trim().length === 0;
  if (countryBad) messages.push("Название страны не может быть пустым.");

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
    () => validate(countryName, rows),
    [countryName, rows],
  );

  const enabledCount = rows.filter((r) => r.enabled).length;

  function patchRow(id: string, patch: Partial<MinistryRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setSavedAt(null);
  }

  function buildInput(): AdminSetupInput {
    return {
      countryName: countryName.trim(),
      countrySummary,
      ministries: rows.map((r) => ({
        id: r.id,
        isBot: r.isBot,
        enabled: r.enabled,
        name: r.name.trim(),
        playerName: r.playerName.trim(),
        pin: r.pin.trim(),
      })),
    };
  }

  async function handleSave() {
    setServerFields([]);
    if (!validation.valid) return;
    setSaving(true);
    try {
      const view = await api<AdminSetupView>("/admin/setup", {
        method: "PUT",
        body: JSON.stringify(buildInput()),
      });
      setCountryName(view.countryName);
      setCountrySummary(view.countrySummary);
      setRows(view.ministries.map((m) => ({ ...m })));
      setSavedAt(Date.now());
    } catch (err) {
      // Сервер — источник истины: показываем его список fields из 400, иначе — текст ошибки.
      if (err instanceof ApiError && err.fields.length > 0) {
        setServerFields(err.fields);
      } else {
        setServerFields([
          err instanceof ApiError ? err.message : "Не удалось сохранить настройку.",
        ]);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleStart() {
    setStarting(true);
    setServerFields([]);
    try {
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
      <div className="host__intro">
        <h1>Настройка игры</h1>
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
        </Card>

        <Card
          title="Кабинет министров"
          sub={`${enabledCount} из ${rows.length} в игре`}
        >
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
          «Начать игру» зафиксирует состав и откроет первый месяц. Сохраните
          изменения перед стартом.
        </p>
      </div>
    </div>
  );
}
