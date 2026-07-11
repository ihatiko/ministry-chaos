import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Decision } from "@moc/shared";

const apiMock = vi.fn();

vi.mock("../../shared/api/client.js", async () => {
  const actual = await vi.importActual<typeof import("../../shared/api/client.js")>(
    "../../shared/api/client.js",
  );
  return { ...actual, api: (...args: unknown[]) => apiMock(...args) };
});

import { DecisionForm } from "./DecisionForm.js";

const SAVED: Decision = {
  roundNumber: 1,
  ministerId: "digital",
  mainProblem: "Хрупкое доверие к госуслугам после крупной утечки данных.",
  action: "Запускаем независимый аудит безопасности всех сервисов.",
  style: "публично",
  successCriteria: "Доверие к цифре растёт минимум на пять пунктов.",
  risk: "Аудит вскроет новые дыры и публичный шум усилится.",
  publicExplanation: "Мы открыто признаём сбой и показываем каждый шаг.",
  submittedAt: "2026-06-30T14:32:00.000Z",
};

function renderEditable() {
  apiMock.mockResolvedValueOnce({ decision: null, editable: true });
  return render(<DecisionForm gameStatus="in_progress" roundStatus="collecting" />);
}

describe("DecisionForm", () => {
  beforeEach(() => {
    apiMock.mockReset();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("рендерит 6 полей и 9 чипов стиля", async () => {
    renderEditable();
    await screen.findByText("Главная проблема месяца");
    expect(screen.getByText("Что делаем")).toBeInTheDocument();
    expect(screen.getByText("Стиль исполнения")).toBeInTheDocument();
    expect(screen.getByText("Что считаем успехом")).toBeInTheDocument();
    expect(screen.getByText("Какой риск принимаем")).toBeInTheDocument();
    expect(screen.getByText("Как объясняем обществу")).toBeInTheDocument();

    const group = screen.getByRole("group", { name: "Стиль исполнения" });
    expect(within(group).getAllByRole("button")).toHaveLength(9);
  });

  it("на новый раунд подставляет проблему министерства в «Главную проблему»", async () => {
    apiMock.mockResolvedValueOnce({ decision: null, editable: true });
    render(
      <DecisionForm
        gameStatus="in_progress"
        roundStatus="collecting"
        defaultMainProblem="Госуслуги часто ломаются."
      />,
    );
    const field = (await screen.findByLabelText(/Главная проблема месяца/)) as HTMLTextAreaElement;
    expect(field.value).toBe("Госуслуги часто ломаются.");
  });

  it("если решение уже сохранено — показывает его, а не проблему по умолчанию", async () => {
    apiMock.mockResolvedValueOnce({ decision: SAVED, editable: true });
    render(
      <DecisionForm
        gameStatus="in_progress"
        roundStatus="collecting"
        defaultMainProblem="Госуслуги часто ломаются."
      />,
    );
    const field = (await screen.findByLabelText(/Главная проблема месяца/)) as HTMLTextAreaElement;
    expect(field.value).toBe(SAVED.mainProblem);
  });

  it("пустая отправка блокируется валидацией, PUT не вызывается", async () => {
    const user = userEvent.setup();
    renderEditable();
    await screen.findByText("Главная проблема месяца");

    await user.click(screen.getByRole("button", { name: "Отправить решение" }));

    expect(await screen.findAllByText("Поле обязательно")).not.toHaveLength(0);
    expect(screen.getByText("Выберите стиль исполнения")).toBeInTheDocument();
    // только GET при монтировании, PUT не было
    expect(apiMock).toHaveBeenCalledTimes(1);
  });

  it("выбор стиля помечает чип активным", async () => {
    const user = userEvent.setup();
    renderEditable();
    await screen.findByText("Стиль исполнения");

    const chip = screen.getByRole("button", { name: "жёстко" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
  });

  it("успешный сабмит вызывает PUT и показывает статус", async () => {
    const user = userEvent.setup();
    renderEditable();
    await screen.findByText("Главная проблема месяца");

    await user.type(
      screen.getByLabelText(/Главная проблема месяца/),
      SAVED.mainProblem,
    );
    await user.type(screen.getByLabelText(/Что делаем/), SAVED.action);
    await user.click(screen.getByRole("button", { name: "публично" }));
    await user.type(
      screen.getByLabelText(/Что считаем успехом/),
      SAVED.successCriteria,
    );
    await user.type(screen.getByLabelText(/Какой риск принимаем/), SAVED.risk);
    await user.type(
      screen.getByLabelText(/Как объясняем обществу/),
      SAVED.publicExplanation,
    );

    apiMock.mockResolvedValueOnce({ decision: SAVED });
    await user.click(screen.getByRole("button", { name: "Отправить решение" }));

    await waitFor(() => {
      expect(apiMock).toHaveBeenCalledWith(
        "/decision",
        expect.objectContaining({ method: "PUT" }),
      );
    });
    expect(await screen.findByText(/Решение отправлено/)).toBeInTheDocument();

    // тело PUT содержит выбранный стиль
    const putCall = apiMock.mock.calls.find((c) => c[1]?.method === "PUT")!;
    const body = JSON.parse(putCall[1].body as string);
    expect(body.style).toBe("публично");
    expect(body.mainProblem).toBe(SAVED.mainProblem);
  });

  it("при editable=false поля заблокированы и видно пояснение", async () => {
    apiMock.mockResolvedValueOnce({ decision: null, editable: false });
    render(<DecisionForm gameStatus="setup" roundStatus="setup" />);

    await screen.findByText("Игра ещё не началась");
    expect(screen.getByLabelText(/Главная проблема месяца/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Отправить решение" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "осторожно" })).toBeDisabled();
  });

  it("обработанный раунд → пояснение про закрытое решение", async () => {
    apiMock.mockResolvedValueOnce({ decision: SAVED, editable: false });
    render(<DecisionForm gameStatus="in_progress" roundStatus="processed" />);

    await screen.findByText("Раунд обработан — решение закрыто");
    expect(screen.getByText("Решение отправлено")).toBeInTheDocument();
  });

  it("истёкший дедлайн блокирует форму даже при editable=true с сервера", async () => {
    apiMock.mockResolvedValueOnce({ decision: null, editable: true });
    render(
      <DecisionForm
        gameStatus="in_progress"
        roundStatus="collecting"
        deadlineAt={new Date(Date.now() - 1000).toISOString()}
      />,
    );

    await screen.findByText("Время хода истекло — решение закрыто");
    expect(screen.getByRole("button", { name: "Отправить решение" })).toBeDisabled();
    expect(screen.getByLabelText(/Главная проблема месяца/)).toBeDisabled();
  });

  it("двойной submit в одном тике шлёт только один PUT (реентранси-гард)", async () => {
    const user = userEvent.setup();
    renderEditable();
    await screen.findByText("Главная проблема месяца");

    await user.type(screen.getByLabelText(/Главная проблема месяца/), SAVED.mainProblem);
    await user.type(screen.getByLabelText(/Что делаем/), SAVED.action);
    await user.click(screen.getByRole("button", { name: "публично" }));
    await user.type(screen.getByLabelText(/Что считаем успехом/), SAVED.successCriteria);
    await user.type(screen.getByLabelText(/Какой риск принимаем/), SAVED.risk);
    await user.type(screen.getByLabelText(/Как объясняем обществу/), SAVED.publicExplanation);

    // PUT «зависает» — держим saving активным, пока шлём второй submit.
    let resolvePut: (v: unknown) => void = () => {};
    apiMock.mockImplementationOnce(
      () => new Promise((r) => {
        resolvePut = r;
      }),
    );

    const form = document.querySelector("form.decision__form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);

    const puts = apiMock.mock.calls.filter((c) => c[1]?.method === "PUT");
    expect(puts).toHaveLength(1);

    resolvePut({ decision: SAVED });
    await waitFor(() => expect(screen.getByText(/Решение отправлено/)).toBeInTheDocument());
  });
});
