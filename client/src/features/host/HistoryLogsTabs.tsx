import { useState } from "react";
import type { HistoryEntry } from "@moc/shared";
import { Card } from "../../shared/ui/index.js";
import { HistoryTimeline } from "../history/HistoryTimeline.js";
import { LogsList } from "./LogsList.js";
import "./history-logs-tabs.css";

type Tab = "history" | "logs";

/** Единый блок пульта: «История года» и «Логи модели» переключаются табами. */
export function HistoryLogsTabs({ history }: { history: HistoryEntry[] }) {
  const [tab, setTab] = useState<Tab>("history");

  return (
    <Card className="hlt">
      <div className="hlt__bar" role="tablist" aria-label="История и логи">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "history"}
          className={"hlt__tab" + (tab === "history" ? " hlt__tab--on" : "")}
          onClick={() => setTab("history")}
        >
          История года
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "logs"}
          className={"hlt__tab" + (tab === "logs" ? " hlt__tab--on" : "")}
          onClick={() => setTab("logs")}
        >
          Логи модели
        </button>
      </div>
      <div className="hlt__panel" role="tabpanel">
        {tab === "history" ? <HistoryTimeline entries={history} /> : <LogsList />}
      </div>
    </Card>
  );
}
