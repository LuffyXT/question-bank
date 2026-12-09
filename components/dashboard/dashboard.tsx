"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Preserve the existing native document navigation contract. */

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { PageHeading } from "@/components/shell/page-heading";
import { Button } from "@/components/ui/button";
import type { DashboardData, TopicPerformance } from "@/lib/types";
import { useI18n } from "@/components/providers/i18n-provider";
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
const resultTone: Record<string, string> = {
  ACERTO: "success",
  "ACERTO SEGURO": "success",
  "ACERTO COM DÚVIDA": "warning",
  "ACERTO POR CHUTE": "warning",
  ERRO: "error",
  BRANCO: "neutral",
};

export function Dashboard() {
  const loadFailed = useI18n().t.dashboard.loadFailed;
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as DashboardData & { error?: string };
        if (!response.ok) throw new Error(payload.error);
        setData(payload);
      })
      .catch((reason) => setError(reason.message || loadFailed));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, []);

  return <DashboardView data={data} error={error} />;
}

// The live page and isolated review fixtures use this same presentation.
// Percentages, topic selection and review counts always come from the API.
export function DashboardView({ data, error = "" }: { data: DashboardData | null; error?: string }) {
  const { t, formatNumber, formatPercent } = useI18n();
  const D = t.dashboard;
  const num = (value: number) => formatNumber(value);
  const today = data?.today;
  return (
    <div className="dashboard">
      <PageHeading
        title={D.title}
        description={D.description}
        actions={<>
          <Button asChild><a href="/practice">{D.practice} <ArrowRight aria-hidden="true" /></a></Button>
          <Button asChild variant="outline"><a href="/mock-exams">{D.mockExams}</a></Button>
        </>}
      />
      <div className="dashboard-session-link">
        <DashboardLink href="/practice?quantity=20">{D.session20}</DashboardLink>
      </div>

      {error ? (
        <section className="dashboard-error" role="alert">
          <h2>{D.unavailable}</h2>
          <p>{error}</p>
        </section>
      ) : !data ? (
        <section aria-label={D.summaryLabel} aria-busy="true">
          <p role="status" className="dashboard-note">{D.loading}</p>
          <div className="dashboard-metrics dashboard-loading" aria-hidden="true">
            {[0, 1, 2, 3].map((item) => <div key={item}><span /><strong /><span /></div>)}
          </div>
        </section>
      ) : (
        <>
          <section aria-label={D.todayLabel}>
            <dl className="dashboard-metrics">
              <Metric label={D.answeredToday} value={num(data.answeredToday)} detail={`${D.correct(num(data.correctToday), data.correctToday)} · ${D.wrong(num(data.wrongToday), data.wrongToday)}${today ? ` · ${D.blank(num(today.blanks), today.blanks)}` : ""}`} />
              <Metric label={D.grossToday} value={today ? formatPercent(today.grossPercent) : "—"} detail={today ? D.considered(num(today.considered), today.considered) : D.todayUnavailable} />
              <Metric label={D.masteryToday} value={today ? formatPercent(today.masteryPercent) : "—"} detail={today ? `${D.confident(num(today.safeCorrect), today.safeCorrect)} · ${D.doubts(num(today.doubts), today.doubts)} · ${D.guesses(num(today.guesses), today.guesses)}` : D.todayUnavailable} />
              <Metric label={D.inBank} value={num(data.questionCount)} detail={D.excludesAnnulled} />
            </dl>
            {data.answeredToday === 0 ? <p className="dashboard-period-note">{D.noneToday}</p> : null}
            {data.questionCount === 0 ? <p className="dashboard-period-note">{D.emptyBank} <DashboardLink href="/questions/new">{D.addQuestion}</DashboardLink> {D.or} <DashboardLink href="/import">{D.importExam}</DashboardLink>.</p> : null}
          </section>

          <div className="dashboard-columns">
            <section className="dashboard-activity" aria-labelledby="dashboard-activity-title">
              <header className="dashboard-section-heading">
                <h2 id="dashboard-activity-title">{D.recent}</h2>
                <DashboardLink href="/history">{D.viewHistory}</DashboardLink>
              </header>
              <p className="dashboard-note">{D.recentNote}</p>
              {data.recentAttempts.length ? (
                <ol className="dashboard-activity-list">
                  {data.recentAttempts.map((attempt) => (
                    <li key={attempt.id}>
                      <p className="dashboard-statement">{attempt.statement || D.questionFallback(attempt.questionId)}</p>
                      <p className="dashboard-taxonomy">
                        {attempt.disciplineName}
                        {attempt.topicName ? ` · ${topicLabel(t, attempt.topicName)}` : ""}
                      </p>
                      <div className="dashboard-attempt-detail">
                        <span>{D.option} {attempt.selectedOption || "—"}</span>
                        {attempt.confidence ? <span>{D.confidence} {enumLabel(t, "confidence", attempt.confidence)}</span> : null}
                        <span className={`dashboard-result dashboard-result-${resultTone[attempt.result] || "neutral"}`}>{enumLabel(t, "result", attempt.result)}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="dashboard-empty">
                  <h3>{D.noAttempts}</h3>
                  <p>{D.noAttemptsHint}</p>
                </div>
              )}
            </section>

            <div className="dashboard-insights">
              <section aria-labelledby="dashboard-review-title">
                <header className="dashboard-section-heading">
                  <h2 id="dashboard-review-title">{D.review}</h2>
                  <DashboardLink href="/review">{D.openReview}</DashboardLink>
                </header>
                <p className="dashboard-review-count"><strong>{num(data.needsReview)}</strong> {D.inReview(data.needsReview)}</p>
                <p className="dashboard-note">{D.reviewNote}</p>
                {data.needsReview === 0 ? <p className="dashboard-period-note">{D.noneInReview}</p> : null}
                <TopicSummary title={D.reviewTopic} topic={data.reviewTopic} empty={D.reviewTopicEmpty} tone="warning" />
                <TopicSummary title={D.strongTopic} topic={data.strongestTopic} empty={D.strongTopicEmpty} tone="success" />
              </section>

              <section className="dashboard-performance" aria-labelledby="dashboard-performance-title">
                <header className="dashboard-section-heading"><h2 id="dashboard-performance-title">{D.overall}</h2></header>
                <p className="dashboard-note">{D.allHistory}</p>
                <dl className="dashboard-history-metrics">
                  <div><dt>{D.consideredLabel}</dt><dd>{num(data.overallAttempts)}</dd></div>
                  <div><dt>{D.gross}</dt><dd>{formatPercent(data.grossAccuracy)}</dd></div>
                  <div><dt>{D.mastery}</dt><dd>{formatPercent(data.masteryRate)}</dd></div>
                </dl>
                <p className="dashboard-note">{D.metricsNote}</p>
              </section>
            </div>
          </div>

          <section className="dashboard-complementary" aria-labelledby="dashboard-actions-title">
            <h2 id="dashboard-actions-title">{D.library}</h2>
            <nav aria-label={D.libraryNav}>
              <DashboardLink href="/bank">{D.bank}</DashboardLink>
              <DashboardLink href="/questions/new">{D.newQuestion}</DashboardLink>
              <DashboardLink href="/import">{D.importExamLink}</DashboardLink>
              <DashboardLink href="/notebook">{D.notebook}</DashboardLink>
            </nav>
          </section>
        </>
      )}
    </div>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div><dt>{label}</dt><dd className="dashboard-metric-value">{value}</dd><dd className="dashboard-metric-detail">{detail}</dd></div>;
}

function TopicSummary({ title, topic, empty, tone }: { title: string; topic?: TopicPerformance | null; empty: string; tone: "success" | "warning" }) {
  const { t, formatNumber, formatPercent } = useI18n();
  return (
    <div className="dashboard-topic">
      <h3>{title}</h3>
      {topic ? <>
        <p className="dashboard-topic-name">{topicLabel(t, topic.topicName)}</p>
        <p className="dashboard-taxonomy">{topic.disciplineName}</p>
        <p className="dashboard-topic-metric"><span className={`dashboard-result-${tone}`}>{t.dashboard.masteryOf(formatPercent(topic.masteryPercent))}</span> · {t.dashboard.answers(formatNumber(topic.considered), topic.considered)}</p>
      </> : <p className="dashboard-note">{empty}</p>}
    </div>
  );
}

function DashboardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} className="dashboard-link control-focus">{children}</a>;
}
