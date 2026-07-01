// Роли и базовые перечисления
export type Role = "minister" | "admin";

export type GameStatus = "setup" | "in_progress" | "finalized";

export type RoundStatus = "collecting" | "ready" | "processing" | "processed";

export const EXECUTION_STYLES = [
  "осторожно", "быстро", "жёстко", "публично", "тихо",
  "системно", "популистски", "экспериментально", "антикризисно",
] as const;
export type ExecutionStyle = (typeof EXECUTION_STYLES)[number];

// Показатели страны (0..100)
export const COUNTRY_METRIC_KEYS = [
  "economy", "trust", "quality_of_life", "security",
  "infrastructure", "ecology", "international", "governance",
] as const;
export type CountryMetricKey = (typeof COUNTRY_METRIC_KEYS)[number];
export type CountryMetrics = Record<CountryMetricKey, number>;

export interface Problem {
  id: string;
  text: string;
}

// Пользователи и министерства
export interface User {
  id: string;
  name: string;
  pin: string;
  role: Role;
  ministryId: string | null;
}

// Пользователь без PIN — то, что уходит на клиент
export type AuthUser = Omit<User, "pin">;

// Полезная нагрузка JWT
export interface TokenPayload {
  sub: string;
  role: Role;
  name: string;
  ministryId: string | null;
}

// Ответ POST /api/auth/login
export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface MinistryState {
  metrics: Record<string, number>;
  strengths: string[];
  problems: Problem[];
  reputation: number;
  influence: number;
  visibility: number;
  summary: string;
}

export interface Ministry {
  id: string;
  name: string;
  description: string;
  playerId: string | null;
  isBot: boolean;
  // В партии участвуют только enabled-министерства (вкл/выкл на сетапе ведущим).
  enabled: boolean;
  state: MinistryState;
}

export interface CountryState {
  name: string;
  status: string;
  summary: string;
  metrics: CountryMetrics;
  problems: Problem[];
  events: string[];
}

// Решение министра
export interface Decision {
  roundNumber: number;
  ministerId: string;
  mainProblem: string;
  action: string;
  style: ExecutionStyle;
  successCriteria: string;
  risk: string;
  publicExplanation: string;
  submittedAt: string;
}

// Полезная нагрузка формы решения (то, что отправляет министр)
export interface DecisionInput {
  mainProblem: string;
  action: string;
  style: ExecutionStyle;
  successCriteria: string;
  risk: string;
  publicExplanation: string;
}

// Решение в том виде, в каком оно уходит на клиент
export type DecisionView = Decision;

// Контракт ответа модели после раунда (round-result.schema.md).
// ВСЁ в LLM-домене ключуется по ministryId ("digital","health",...).
// Числовые поля — это ДЕЛЬТЫ (насколько изменить показатель), движок
// прибавляет их к текущим значениям и клампит метрики в 0..100.
export interface MinistryChange {
  metrics?: Record<string, number>;
  reputation?: number;
  influence?: number;
  visibility?: number;
  summary?: string;
  newProblems?: Problem[];
  resolvedProblemIds?: string[];
}

export interface RoundResult {
  monthSummary: string;
  countryChanges: Partial<CountryMetrics>;
  // ключ = ministryId
  ministryChanges: Record<string, MinistryChange>;
  newCountryProblems: Problem[];
  resolvedCountryProblems: string[];
  externalEvent: string;
  // ключ = ministryId, значение = дельта политкапитала
  politicalCapitalChanges: Record<string, number>;
  // нарратив рейтинга от модели; порядок мест всё равно считает приложение по капиталу
  rating: Array<{ ministryId: string; note: string }>;
  hiddenConsequences: string[];
}

// --- DTO чтения состояния (этап 3A) ---

// Лёгкая карточка министерства для списка/карты города
export interface MinistrySummary {
  id: string;
  name: string;
  isBot: boolean;
  enabled: boolean;
  reputation: number;
  influence: number;
  visibility: number;
  problemsCount: number;
}

// Полная карточка министерства
export type MinistryDetail = Ministry;

// Строка лидерборда (порядок определяет политический капитал)
export interface LeaderboardEntry {
  ministerId: string;
  name: string;
  ministryId: string;
  capital: number;
}

// Состояние игры для текущего пользователя
export interface GameStateDTO {
  country: CountryState;
  round: {
    number: number;
    status: RoundStatus | "setup";
    // ISO-время дедлайна текущего раунда (сбор ходов). null — вне фазы сбора.
    deadlineAt: string | null;
  };
  gameStatus: GameStatus;
  // Всего раундов (месяцев) в партии — настраивается ведущим, по умолчанию 12.
  totalRounds: number;
  ministries: MinistrySummary[];
  leaderboard: LeaderboardEntry[];
  ownMinistry: MinistryDetail | null;
  // true, если идёт игра и текущий раунд ещё не обработан — форму решения можно менять
  decisionEditable: boolean;
}

// Решения всех министерств за ПОСЛЕДНИЙ обработанный раунд — прозрачность между
// командами (раскрываются только после обработки, не текущий сбор ходов).
export interface LastRoundDecisionEntry {
  ministryId: string;
  ministryName: string;
  isBot: boolean;
  decision: Decision | null; // null — команда не сдавала / бот без хода / нет данных
}

export interface LastRoundDecisionsDTO {
  roundNumber: number | null; // null, если ещё не было обработанных раундов
  entries: LastRoundDecisionEntry[];
}

// Запись истории для министра (без сырых решений других министров)
export interface HistoryEntry {
  roundNumber: number;
  monthSummary: string;
  externalEvent: string;
  countryChanges: Partial<CountryMetrics>;
  ratingSnapshot: LeaderboardEntry[];
  ownMinistryChange?: unknown;
}

// --- Финальный отчёт (этап 6) ---

// Итог страны по результатам 12 раундов
export type CountryOutcome = "успех" | "стабильность" | "кризис" | "коллапс";

// Ссылка на министерство с обоснованием (все ссылки в отчёте — по ministryId)
export interface MinisterAward {
  ministryId: string;
  reason: string;
}

// Объяснение коллапса (когда победителя/премьера нет)
export interface CollapseExplanation {
  whyNoWinner: string;
  mainCulprit: string;
  whoTriedToSave: string;
  lesson: string;
}

// Финальный отчёт игрового мастера (final-report.schema.md).
// Все ссылки на министерства — по ministryId. При коллапсе premierMinister=null
// и присутствует collapseExplanation.
export interface FinalReport {
  countryOutcome: CountryOutcome;
  primeMinister: { ministryId: string; reason: string } | null;
  mostUsefulMinister: MinisterAward;
  mostDangerousMinister: MinisterAward;
  chaosSource: MinisterAward;
  bestCrisisManager: MinisterAward;
  yearReview: string;
  collapseExplanation?: CollapseExplanation;
}

// --- DTO администратора-ведущего (этап 5B) ---

// Редактируемые стартовые поля министерства (кроме имени/PIN/типа).
export interface MinistrySetupFields {
  // Описание — краткий профиль ведомства (подаётся модели).
  description: string;
  // Стартовые репутация/влияние/видимость (0..100).
  reputation: number;
  influence: number;
  visibility: number;
  // Стартовые внутренние метрики министерства (ключи фиксированы сидом, значения 0..100).
  metrics: Record<string, number>;
  // Стартовые сильные стороны ведомства (свободный список строк).
  strengths: string[];
  // Стартовые слабые стороны/проблемы ведомства ({id, text}).
  problems: Problem[];
}

// Экран настройки игры: страна + по каждому министерству имя игрока и PIN
export interface AdminSetupView {
  countryName: string;
  countrySummary: string;
  // Стартовый нарративный статус страны (например, «напряжение»).
  countryStatus: string;
  // Стартовые показатели страны (8 ключей, 0..100).
  countryMetrics: CountryMetrics;
  // Стартовые проблемы страны.
  countryProblems: Problem[];
  // Время на один ход (сбор решений), в минутах. По истечении раунд обрабатывается
  // автоматически: не сдавшие живые министры получают технический ход. По умолчанию 15.
  turnMinutes: number;
  // Число раундов (месяцев) в партии. По умолчанию 12.
  totalRounds: number;
  // Серьёзность партии (0..100): ниже — абсурднее/смешнее события (на минимуме — гротеск,
  // напр. нашествие котиков), выше — строгий реализм. По умолчанию 60.
  seriousness: number;
  ministries: Array<
    {
      id: string;
      name: string;
      isBot: boolean;
      // включено ли министерство в партию (по умолчанию 8 министерств из ТЗ — да)
      enabled: boolean;
      playerName: string;
      pin: string;
    } & MinistrySetupFields
  >;
}

// Полезная нагрузка сохранения настройки (PUT /api/admin/setup)
export interface AdminSetupInput {
  countryName: string;
  countrySummary: string;
  countryStatus: string;
  countryMetrics: CountryMetrics;
  countryProblems: Problem[];
  turnMinutes: number;
  totalRounds: number;
  seriousness: number;
  ministries: Array<
    {
      id: string;
      isBot: boolean;
      enabled: boolean;
      name: string;
      playerName: string;
      pin: string;
    } & MinistrySetupFields
  >;
}

// Сводка по текущему раунду для ведущего: кто из министерств сдал решение
export interface AdminRoundView {
  roundNumber: number;
  roundStatus: RoundStatus | "setup";
  gameStatus: GameStatus;
  // ISO-время дедлайна текущего раунда; null вне фазы сбора.
  deadlineAt: string | null;
  submissions: Array<{
    ministryId: string;
    ministryName: string;
    isBot: boolean;
    submitted: boolean;
    decision: Decision | null;
  }>;
}

// Промпт игрового мастера для просмотра/редактирования ведущим.
export interface PromptView {
  name: string;
  // Текущий текст: кастом ведущего, иначе файл-дефолт.
  content: string;
  // Сохранён ли кастомный вариант (иначе используется файл-дефолт).
  isCustom: boolean;
}

// Запись лога обращения к модели (поля llm_logs) для просмотра ведущим
export interface LlmLogView {
  id: number;
  createdAt: string;
  type: string;
  roundNumber: number | null;
  input: string | null;
  finalPrompt: string | null;
  rawResponse: string | null;
  parsedResponse: string | null;
  error: string | null;
}

// Стартовые данные (config/seed.json)
export interface SeedData {
  country: {
    name: string;
    status: string;
    summary: string;
    metrics: CountryMetrics;
    problems: Problem[];
  };
  ministries: Array<{
    id: string;
    name: string;
    description: string;
    // включено ли министерство по умолчанию (если не задано — true)
    enabled?: boolean;
    metrics: Record<string, number>;
    strengths: string[];
    problems: Problem[];
  }>;
  users: User[];
}
