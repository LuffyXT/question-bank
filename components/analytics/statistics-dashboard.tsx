"use client";

import "./statistics.css";

import { useEffect, useState } from "react";
import { SOURCE_TYPES } from "@/lib/canonical-values";
import { ShieldCheck, Target } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { PageHeading } from "@/components/shell/page-heading";
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { StatisticsData, TopicPerformance } from "@/lib/types";

const sourceTypes = ["Todas", ...SOURCE_TYPES];

export function StatisticsDashboard() {
  const { t, formatPercent } = useI18n();
  const S = t.stats;
  const [period, setPeriod] = useState("30d");
  const [sourceType, setSourceType] = useState("Todas");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<StatisticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ period, sourceType });
        if (period === "custom" && from) params.set("from", from);
        if (period === "custom" && to) params.set("to", to);
        const response = await fetch(`/api/statistics?${params}`, { cache: "no-store", signal: controller.signal });
        const payload = (await response.json()) as StatisticsData & { error?: string };
        if (!response.ok) throw new Error(payload.error);
        setData(payload);
      } catch (reason) {
        if ((reason as Error).name !== "AbortError") setError(reason instanceof Error ? reason.message : S.unavailable);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [period, sourceType, from, to, S]);

  return (
    <div data-statistics="">
      <PageHeading eyebrow={S.eyebrow} title={S.title} description={S.description} />
      <section className="statistics-filters" aria-labelledby="statistics-filters-title">
        <header className="statistics-heading"><h2 id="statistics-filters-title">{S.filters}</h2><p>{S.filtersHint}</p></header>
        <div className="statistics-filter-controls">
          <div><Label htmlFor="statistics-period">{S.period}</Label><Select value={period} onValueChange={setPeriod}><SelectTrigger id="statistics-period" aria-label={S.period}><SelectValue /></SelectTrigger><SelectContent data-statistics-select=""><SelectItem value="today">{S.today}</SelectItem><SelectItem value="7d">{S.days7}</SelectItem><SelectItem value="30d">{S.days30}</SelectItem><SelectItem value="all">{S.all}</SelectItem><SelectItem value="custom">{S.custom}</SelectItem></SelectContent></Select></div>
          <div><Label htmlFor="statistics-source">{S.source}</Label><Select value={sourceType} onValueChange={setSourceType}><SelectTrigger id="statistics-source" aria-label={S.sourceLabel}><SelectValue /></SelectTrigger><SelectContent data-statistics-select="">{sourceTypes.map((item) => <SelectItem key={item} value={item}>{item === "Todas" ? S.allSources : enumLabel(t, "sourceType", item)}</SelectItem>)}</SelectContent></Select></div>
          {period === "custom" ? <><div><Label htmlFor="statistics-from">{S.from}</Label><Input id="statistics-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></div><div><Label htmlFor="statistics-to">{S.to}</Label><Input id="statistics-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></div></> : null}
        </div>
      </section>

      <div className="statistics-content" aria-busy={loading}>
      {error ? <div className="statistics-error" role="alert"><h2>{S.errorTitle}</h2><p>{error}</p></div> : loading || !data ? <div className="statistics-loading"><p role="status">{S.loading}</p><div>{[0,1,2,3].map((item) => <Skeleton key={item} className="statistics-skeleton" aria-hidden="true" />)}</div></div> : (
        <>
          <section className="statistics-overview" aria-labelledby="statistics-overview-title">
            <header className="statistics-heading"><h2 id="statistics-overview-title">{S.overview}</h2><p>{S.overviewHint}</p></header>
            <dl className="statistics-metrics">
              <Metric label={S.considered} value={data.summary.considered} detail={S.consideredDetail(data.summary.correct, data.summary.errors, data.summary.blanks)} />
              <Metric label={S.gross} value={formatPercent(data.summary.grossPercent)} detail={S.grossDetail} />
              <Metric label={S.mastery} value={formatPercent(data.summary.masteryPercent)} detail={S.masteryDetail} accent />
              <Metric label={S.confident} value={data.summary.safeCorrect} detail={S.confidentDetail(data.summary.doubts, data.summary.guesses)} />
            </dl>
            <p className="statistics-note">{S.note}</p>
            {data.summary.considered===0?<p className="statistics-no-basis" role="status">{S.noBasis}</p>:null}
          </section>

          <div className="statistics-analysis">
            <section className="statistics-timeline" aria-labelledby="statistics-timeline-title">
              <header className="statistics-heading"><h2 id="statistics-timeline-title">{S.timeline}</h2><p id="statistics-timeline-description">{S.timelineHint}</p></header>
              {data.timeline.length ? <>
                <div className="statistics-chart-description"><span>{S.grossLine}</span><span>{S.masteryLine}</span></div>
                <ChartContainer aria-label={S.chartLabel} aria-describedby="statistics-timeline-description" className="statistics-chart h-[300px] w-full aspect-auto" config={{ grossPercent: { label: S.grossShort, color: "var(--chart-1)" }, masteryPercent: { label: S.masteryShort, color: "var(--chart-2)" } }}>
                  <LineChart accessibilityLayer data={data.timeline} margin={{ left: 0, right: 36, top: 8, bottom: 0 }}><CartesianGrid vertical={false} /><XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={24} tick={{ fill: "var(--muted-foreground)" }} /><YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={34} tick={{ fill: "var(--muted-foreground)" }} /><ChartTooltip content={<ChartTooltipContent />} /><ChartLegend content={<ChartLegendContent />} /><Line isAnimationActive={false} type="monotone" dataKey="grossPercent" stroke="var(--color-grossPercent)" strokeWidth={2.5} dot={false} /><Line isAnimationActive={false} type="monotone" dataKey="masteryPercent" strokeDasharray="5 4" stroke="var(--color-masteryPercent)" strokeWidth={2.5} dot={{ r: 3, strokeWidth: 2, fill: "var(--card)" }} /></LineChart>
                </ChartContainer>
                <details className="statistics-timeline-values"><summary>{S.perDay}</summary><table><caption>{S.perDayCaption}</caption><thead><tr><th scope="col">{S.day}</th><th scope="col">{S.countedShort}</th><th scope="col">{S.grossShort}</th><th scope="col">{S.masteryShort}</th></tr></thead><tbody>{data.timeline.map((day)=><tr key={day.date}><th scope="row">{day.date}</th><td data-label={S.countedShort}>{day.considered}</td><td data-col="gross" data-label={S.grossShort}>{formatPercent(day.grossPercent)}</td><td data-col="mastery" data-label={S.masteryShort}>{formatPercent(day.masteryPercent)}</td></tr>)}</tbody></table></details>
              </> : <EmptyStats />}
            </section>
            <section className="statistics-insights" aria-labelledby="statistics-insights-title">
              <header className="statistics-heading"><h2 id="statistics-insights-title">{S.insights}</h2><p>{S.insightsHint}</p></header>
              <div><InsightCard icon={ShieldCheck} title={S.strongest} item={data.strongestTopic} empty={S.strongestEmpty} />
              <InsightCard icon={Target} title={S.review} item={data.reviewTopic} empty={S.reviewEmpty} review /></div>
            </section>
          </div>

          <section className="statistics-detail" aria-labelledby="statistics-detail-title">
            <header className="statistics-heading"><h2 id="statistics-detail-title">{S.detail}</h2><p id="statistics-current-classification">{S.detailHint}</p><p>{S.detailHint2}</p></header>
            <Tabs defaultValue="discipline"><TabsList aria-label={S.groupBy}><TabsTrigger value="discipline">{S.subject}</TabsTrigger><TabsTrigger value="topic">{S.topic}</TabsTrigger><TabsTrigger value="subtopic">{S.subtopic}</TabsTrigger></TabsList><TabsContent value="discipline"><PerformanceTable rows={data.byDiscipline} /></TabsContent><TabsContent value="topic"><PerformanceTable rows={data.byTopic} /></TabsContent><TabsContent value="subtopic"><PerformanceTable rows={data.bySubtopic} /></TabsContent></Tabs>
          </section>
        </>
      )}
      </div>
    </div>
  );
}

function Metric({ label, value, detail, accent = false }: { label: string; value: string | number; detail: string; accent?: boolean }) {
  return <div className="statistics-metric" data-accent={accent||undefined}><dt>{label}</dt><dd><strong>{value}</strong><p>{detail}</p></dd></div>;
}

function InsightCard({ icon: Icon, title, item, empty, review = false }: { icon: typeof ShieldCheck; title: string; item?: TopicPerformance | null; empty: string; review?: boolean }) {
  const { t, formatPercent } = useI18n();
  return <article className="statistics-insight"><h3><Icon aria-hidden="true" />{title}</h3>{item ? <><p className="statistics-insight-name">{topicLabel(t, item.topicName)}</p><p className="statistics-insight-discipline">{item.disciplineName}</p><div className="statistics-insight-values"><strong className={review ? "text-[var(--warning)]" : "text-[var(--success)]"}>{t.stats.masteryValue(formatPercent(item.masteryPercent))}</strong><span>{t.stats.answers(item.considered)}</span></div></> : <p className="statistics-insight-empty">{empty}</p>}</article>;
}

function PerformanceTable({ rows }: { rows: TopicPerformance[] }) {
  const { t, formatPercent } = useI18n();
  const S = t.stats;
  if (!rows.length) return <EmptyStats />;
  return <div className="statistics-performance overflow-x-auto"><Table className="responsive-table [--table-min-width:62rem]" aria-describedby="statistics-current-classification"><caption>{S.tableCaption}</caption><TableHeader><TableRow><TableHead scope="col">{S.group}</TableHead><TableHead scope="col">{S.answered}</TableHead><TableHead scope="col">{S.correct}</TableHead><TableHead scope="col">{S.errors}</TableHead><TableHead scope="col">{S.doubts}</TableHead><TableHead scope="col">{S.guesses}</TableHead><TableHead scope="col">{S.grossShort}</TableHead><TableHead scope="col">{S.masteryShort}</TableHead></TableRow></TableHeader><TableBody>{rows.map((row, index) => <TableRow key={`${row.disciplineId}-${row.topicId}-${row.subtopic}-${index}`}><TableCell data-col="scope" data-label={S.group}><p className="statistics-group-name">{row.subtopic || topicLabel(t, row.topicName)}</p><p className="statistics-group-context">{row.disciplineName}{row.subtopic ? ` · ${topicLabel(t, row.topicName)}` : ""}</p></TableCell><TableCell data-label={S.answered}>{row.considered}</TableCell><TableCell data-label={S.correct}>{row.correct}</TableCell><TableCell data-label={S.errors}>{row.errors}</TableCell><TableCell data-label={S.doubts}>{row.doubts}</TableCell><TableCell data-label={S.guesses}>{row.guesses}</TableCell><TableCell data-col="gross" data-label={S.grossShort}>{formatPercent(row.grossPercent)}</TableCell><TableCell data-col="mastery" data-label={S.masteryShort}><div className="statistics-mastery"><Progress value={row.masteryPercent} aria-label={S.rowMastery} /><strong>{formatPercent(row.masteryPercent)}</strong></div></TableCell></TableRow>)}</TableBody></Table></div>;
}

function EmptyStats() { const { t } = useI18n(); return <p className="statistics-empty">{t.stats.empty}</p>; }
