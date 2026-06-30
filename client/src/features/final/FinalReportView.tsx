import type { ReactNode } from "react";
import type {
  CountryOutcome,
  FinalReport,
  LeaderboardEntry,
  MinisterAward,
  MinistrySummary,
} from "@moc/shared";
import { Card, Leaderboard, StatPill } from "../../shared/ui/index.js";
import "./final.css";

interface FinalReportViewProps {
  report: FinalReport;
  /** Министерства из GET /api/game — для резолва ministryId → название. */
  ministries: MinistrySummary[];
  /** Финальный лидерборд (политкапитал). */
  leaderboard: LeaderboardEntry[];
  countryName: string;
  /** id министерств-ботов — для тегов в лидерборде. */
  botMinistryIds: ReadonlySet<string>;
  /** Слот воксель-города: страница передаёт ленивый VoxelCity с финальным статусом. */
  cityVisual?: ReactNode;
}

interface OutcomeStyle {
  tone: "good" | "warn" | "bad";
  /** Модификатор корня — управляет тональностью (светлее/мрачнее). */
  mod: string;
  /** Крупный заголовок-нарратив итога. */
  headline: string;
}

const OUTCOME: Record<CountryOutcome, OutcomeStyle> = {
  успех: { tone: "good", mod: "success", headline: "Год успеха" },
  стабильность: { tone: "good", mod: "stability", headline: "Год стабильности" },
  кризис: { tone: "bad", mod: "crisis", headline: "Год кризиса" },
  коллапс: { tone: "bad", mod: "collapse", headline: "Коллапс государства" },
};

function nameOf(ministries: MinistrySummary[], id: string): string {
  return ministries.find((m) => m.id === id)?.name ?? id;
}

interface AwardSpec {
  key: string;
  label: string;
  tone: "good" | "bad";
  award: MinisterAward;
}

/** Итоговый отчёт игрового мастера: итог страны, премьер/коллапс, награды, разбор года. */
export function FinalReportView({
  report,
  ministries,
  leaderboard,
  countryName,
  botMinistryIds,
  cityVisual,
}: FinalReportViewProps) {
  const style = OUTCOME[report.countryOutcome];

  const awards: AwardSpec[] = [
    { key: "useful", label: "Самый полезный", tone: "good", award: report.mostUsefulMinister },
    { key: "dangerous", label: "Самый опасный", tone: "bad", award: report.mostDangerousMinister },
    { key: "chaos", label: "Главный источник хаоса", tone: "bad", award: report.chaosSource },
    { key: "crisis", label: "Лучший кризисный менеджер", tone: "good", award: report.bestCrisisManager },
  ];

  return (
    <div className={`final final--${style.mod}`}>
      <div className="final__hero">
        {cityVisual && <div className="final__city">{cityVisual}</div>}
        <div className="final__hero-grad" />
        <div className="final__hero-in">
          <div className="final__kicker">Итоги года · {countryName}</div>
          <h2 className="final__outcome">{style.headline}</h2>
          <StatPill tone={style.tone}>{report.countryOutcome}</StatPill>
        </div>
      </div>

      {report.primeMinister ? (
        <div className="final__premier">
          <span className="final__premier-crown" aria-hidden="true">
            ★
          </span>
          <div className="final__premier-lab">Премьер-министр</div>
          <div className="final__premier-name">
            {nameOf(ministries, report.primeMinister.ministryId)}
          </div>
          <p className="final__premier-reason">{report.primeMinister.reason}</p>
        </div>
      ) : (
        <div className="final__collapse">
          <div className="final__collapse-lab">Победителя нет</div>
          {report.collapseExplanation && (
            <div className="final__collapse-grid">
              <div className="final__collapse-cell">
                <h4>Почему нет победителя</h4>
                <p>{report.collapseExplanation.whyNoWinner}</p>
              </div>
              <div className="final__collapse-cell">
                <h4>Главный виновник</h4>
                <p>{report.collapseExplanation.mainCulprit}</p>
              </div>
              <div className="final__collapse-cell">
                <h4>Кто пытался спасти</h4>
                <p>{report.collapseExplanation.whoTriedToSave}</p>
              </div>
              <div className="final__collapse-cell">
                <h4>Урок</h4>
                <p>{report.collapseExplanation.lesson}</p>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="final__awards">
        {awards.map((a) => (
          <div className={`final__award final__award--${a.tone}`} key={a.key}>
            <div className="final__award-lab">{a.label}</div>
            <div className="final__award-name">{nameOf(ministries, a.award.ministryId)}</div>
            <p className="final__award-reason">{a.award.reason}</p>
          </div>
        ))}
      </div>

      <Card title="Исторический разбор года" className="final__review">
        {report.yearReview.split(/\n{2,}/).map((para, i) => (
          <p className="final__review-p" key={i}>
            {para}
          </p>
        ))}
      </Card>

      <Card title="Гонка за пост" sub="итоговый политкапитал">
        <Leaderboard entries={leaderboard} botMinistryIds={botMinistryIds} />
      </Card>
    </div>
  );
}
