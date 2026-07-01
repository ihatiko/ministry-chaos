import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricBar } from "./MetricBar.js";

describe("MetricBar", () => {
  it("без дельты показывает только значение", () => {
    render(<MetricBar label="Экономика" value={52} />);
    expect(screen.getByText("52")).toBeInTheDocument();
    expect(screen.queryByText(/[▲▼]/)).not.toBeInTheDocument();
  });

  it("положительная дельта — стрелка вверх и +N", () => {
    render(<MetricBar label="Экономика" value={55} delta={3} />);
    expect(screen.getByText("▲ +3")).toBeInTheDocument();
  });

  it("отрицательная дельта — стрелка вниз и −N", () => {
    render(<MetricBar label="Доверие" value={46} delta={-2} />);
    expect(screen.getByText("▼ −2")).toBeInTheDocument();
  });

  it("нулевая дельта не показывается", () => {
    render(<MetricBar label="Экология" value={39} delta={0} />);
    expect(screen.queryByText(/[▲▼]/)).not.toBeInTheDocument();
  });
});
