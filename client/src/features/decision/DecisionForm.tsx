import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Decision, DecisionInput, ExecutionStyle, GameStatus, RoundStatus } from "@moc/shared";
import { EXECUTION_STYLES } from "@moc/shared";
import { api, ApiError } from "../../shared/api/client.js";
import { Card } from "../../shared/ui/index.js";
import { useCountdown } from "../turn-timer/useCountdown.js";
import "./DecisionForm.css";

// Минимальная длина текстового поля для клиентской подсказки.
// Сервер — источник истины (config.decisionMinLength), здесь дублируем дефолт.
const MIN_LEN = 10;

type TextKey = "mainProblem" | "action" | "successCriteria" | "risk" | "publicExplanation";

interface FieldDef {
  key: TextKey;
  label: string;
  placeholder: string;
  multiline: boolean;
}

const FIELDS: FieldDef[] = [
  {
    key: "mainProblem",
    label: "Главная проблема месяца",
    placeholder: "Что сейчас главный вызов для ведомства…",
    multiline: true,
  },
  {
    key: "action",
    label: "Что делаем",
    placeholder: "Главное действие министерства…",
    multiline: true,
  },
  {
    key: "successCriteria",
    label: "Что считаем успехом",
    placeholder: "Ожидаемый результат…",
    multiline: true,
  },
  {
    key: "risk",
    label: "Какой риск принимаем",
    placeholder: "Что может пойти не так…",
    multiline: true,
  },
  {
    key: "publicExplanation",
    label: "Как объясняем обществу",
    placeholder: "Публичная формулировка…",
    multiline: false,
  },
];

type TextState = Record<TextKey, string>;

const EMPTY_TEXT: TextState = {
  mainProblem: "",
  action: "",
  successCriteria: "",
  risk: "",
  publicExplanation: "",
};

interface DecisionFormProps {
  gameStatus: GameStatus;
  roundStatus: RoundStatus | "setup";
  /** Проблема министерства, подставляемая в «Главную проблему» на новый раунд
   *  (пока министр не сохранил своё решение). Министр может её изменить. */
  defaultMainProblem?: string;
  /** Дедлайн хода (ISO). По истечении форма блокируется синхронно с таймером —
   *  сервер тоже отвергает поздние решения (409), это лишь мгновенный UI-барьер. */
  deadlineAt?: string | null;
}

function lockReason(
  gameStatus: GameStatus,
  roundStatus: RoundStatus | "setup",
): string | null {
  if (gameStatus !== "in_progress") return "Игра ещё не началась";
  if (roundStatus === "processed") return "Раунд обработан — решение закрыто";
  return null;
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function DecisionForm({
  gameStatus,
  roundStatus,
  defaultMainProblem,
  deadlineAt = null,
}: DecisionFormProps) {
  const [text, setText] = useState<TextState>(EMPTY_TEXT);
  const [style, setStyle] = useState<ExecutionStyle | null>(null);
  const [editable, setEditable] = useState(false);
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<TextKey | "style", string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Синхронный барьер отправки: state `saving` обновляется лишь на ре-рендере,
  // поэтому два submit в одном тике (двойной Enter) оба увидели бы saving=false.
  // Ref меняется немедленно и надёжно отсекает вторую отправку.
  const savingRef = useRef(false);
  const [loading, setLoading] = useState(true);

  // Истечение дедлайна закрывает форму мгновенно, синхронно с обратным отсчётом,
  // не дожидаясь ре-фетча (сервер — источник истины и вернёт 409 на поздний PUT).
  const { expired } = useCountdown(deadlineAt);
  const reason = useMemo(() => {
    const base = lockReason(gameStatus, roundStatus);
    if (base) return base;
    if (expired) return "Время хода истекло — решение закрыто";
    return null;
  }, [gameStatus, roundStatus, expired]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ decision: Decision | null; editable: boolean }>(
        "/decision",
      );
      setEditable(res.editable);
      if (res.decision) {
        setText({
          mainProblem: res.decision.mainProblem,
          action: res.decision.action,
          successCriteria: res.decision.successCriteria,
          risk: res.decision.risk,
          publicExplanation: res.decision.publicExplanation,
        });
        setStyle(res.decision.style);
        setSubmittedAt(res.decision.submittedAt);
      } else if (defaultMainProblem) {
        // Новый раунд, решение ещё не сохранено: подставляем проблему министерства
        // как черновик «Главной проблемы». Министр может переписать текст.
        setText((prev) => ({ ...prev, mainProblem: defaultMainProblem }));
      }
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Не удалось загрузить решение",
      );
    } finally {
      setLoading(false);
    }
    // defaultMainProblem фиксируем на момент монтирования (форма пере-монтируется
    // по номеру раунда), поэтому не держим его в зависимостях — иначе опрос,
    // обновляющий проблему, перезагрузил бы форму и стёр правки министра.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // reason (из свежих gameStatus/roundStatus) блокирует форму, даже если разовый
  // GET /decision вернул editable=true, а раунд с тем же номером уже обработан
  // (на последнем раунде номер не сдвигается, форма не пере-монтируется).
  const disabled = !editable || saving || reason !== null;

  function setField(key: TextKey, value: string) {
    setText((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function pickStyle(s: ExecutionStyle) {
    if (disabled) return;
    setStyle(s);
    if (errors.style) setErrors((prev) => ({ ...prev, style: undefined }));
  }

  function validate(): DecisionInput | null {
    const next: Partial<Record<TextKey | "style", string>> = {};
    for (const { key, label } of FIELDS) {
      const v = text[key].trim();
      if (v.length === 0) {
        next[key] = "Поле обязательно";
      } else if (v.length < MIN_LEN) {
        next[key] = `Минимум ${MIN_LEN} символов`;
      }
      void label;
    }
    if (!style) {
      next.style = "Выберите стиль исполнения";
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !style) return null;
    return {
      mainProblem: text.mainProblem.trim(),
      action: text.action.trim(),
      successCriteria: text.successCriteria.trim(),
      risk: text.risk.trim(),
      publicExplanation: text.publicExplanation.trim(),
      style,
    };
  }

  async function handleSubmit() {
    // Реентранси-гард (ref, а не state): два быстрых Enter в одном тике не должны
    // отправить два PUT до ре-рендера, отключающего кнопку.
    if (savingRef.current) return;
    setServerError(null);
    const input = validate();
    if (!input) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await api<{ decision: Decision }>("/decision", {
        method: "PUT",
        body: JSON.stringify(input),
      });
      setSubmittedAt(res.decision.submittedAt);
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : "Не удалось сохранить решение",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const sub = editable ? "раунд открыт · можно менять" : "пока недоступно";

  return (
    <Card title="Решение на месяц" sub={sub} className="decision">
      {reason && (
        <p className="decision__lock">{reason}</p>
      )}

      <form
        className="decision__form"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        {FIELDS.slice(0, 2).map((f) => (
          <DecisionField
            key={f.key}
            def={f}
            value={text[f.key]}
            error={errors[f.key]}
            disabled={disabled}
            onChange={(v) => setField(f.key, v)}
          />
        ))}

        <div className="decision__field">
          <label>
            Стиль исполнения <span className="decision__req">*</span>
          </label>
          <div className="decision__chips" role="group" aria-label="Стиль исполнения">
            {EXECUTION_STYLES.map((s) => (
              <button
                type="button"
                key={s}
                className={
                  "decision__chip" + (style === s ? " decision__chip--on" : "")
                }
                aria-pressed={style === s}
                disabled={disabled}
                onClick={() => pickStyle(s)}
              >
                {s}
              </button>
            ))}
          </div>
          {errors.style && <p className="decision__err">{errors.style}</p>}
        </div>

        <div className="decision__cols">
          {FIELDS.slice(2, 4).map((f) => (
            <DecisionField
              key={f.key}
              def={f}
              value={text[f.key]}
              error={errors[f.key]}
              disabled={disabled}
              onChange={(v) => setField(f.key, v)}
            />
          ))}
        </div>

        <DecisionField
          def={FIELDS[4]}
          value={text.publicExplanation}
          error={errors.publicExplanation}
          disabled={disabled}
          onChange={(v) => setField("publicExplanation", v)}
        />

        {serverError && <p className="decision__server-err">{serverError}</p>}

        <div className="decision__actions">
          <button type="submit" className="decision__save" disabled={disabled}>
            {saving ? "Отправляем…" : "Отправить решение"}
          </button>
          {submittedAt && !saving && (
            <span className="decision__saved">
              <span className="decision__dot" />
              {editable
                ? `Решение отправлено ${timeLabel(submittedAt)} · можно изменить до обработки`
                : "Решение отправлено"}
            </span>
          )}
          {loading && <span className="decision__muted">Загрузка…</span>}
        </div>
      </form>
    </Card>
  );
}

interface DecisionFieldProps {
  def: FieldDef;
  value: string;
  error?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}

function DecisionField({ def, value, error, disabled, onChange }: DecisionFieldProps) {
  return (
    <div className="decision__field">
      <label htmlFor={`decision-${def.key}`}>
        {def.label} <span className="decision__req">*</span>
      </label>
      {def.multiline ? (
        <textarea
          id={`decision-${def.key}`}
          placeholder={def.placeholder}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={`decision-${def.key}`}
          placeholder={def.placeholder}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {error && <p className="decision__err">{error}</p>}
    </div>
  );
}
